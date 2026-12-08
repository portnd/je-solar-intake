-- The site-survey app's schema (ADR 0001). One business, so no tenant or brand columns.
--   staff          the LINE Login allowlist for JE's staff pages: an HMAC of the LINE user id
--                  and a role (ADR 0001 §9)
--   settings       JE's estimator figures, versioned and append-only (§4)
--   usage_lookups  a customer's opt-in PEA bill-history lookup, claimed by the worker (§5); the
--                  CA and PEA numbers are sealed by the application
--   usage_months   the months a lookup returned
--   intakes        one site survey: pin, answers, consent, estimate snapshot, staff lifecycle
--   audit_events   who did what, append-only
-- Personal data is sealed by the application (AES-256-GCM); only HMACs are searchable.
-- The application connects as a login role in `je_app`, which owns nothing, cannot change the
-- schema and has no DELETE until the retention job ships (§10).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'je_app') THEN
    CREATE ROLE je_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

CREATE SCHEMA survey;
COMMENT ON SCHEMA survey IS 'JE Solar site-survey app (ADR 0001).';
REVOKE ALL ON SCHEMA survey FROM PUBLIC;
GRANT USAGE ON SCHEMA survey TO je_app;

CREATE FUNCTION survey.set_updated_at() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, pg_temp
  AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END
$$;

CREATE FUNCTION survey.forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog, pg_temp
  AS $$
BEGIN
  RAISE EXCEPTION 'table %.% is append-only (% is not allowed)', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END
$$;
REVOKE ALL ON FUNCTION survey.set_updated_at(), survey.forbid_mutation() FROM PUBLIC;

-- ---- staff ------------------------------------------------------------------------------------
CREATE TABLE survey.staff (
  id             uuid        PRIMARY KEY,
  line_user_hmac bytea       NOT NULL,
  -- How the staff pages name the person ("ช่างเอ"): a label, never the LINE display name.
  label          text        NOT NULL,
  role           text        NOT NULL,
  active         boolean     NOT NULL DEFAULT true,
  -- NULL only for the first manager, added from the command line.
  added_by       uuid        REFERENCES survey.staff (id) ON DELETE RESTRICT,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_line_user_hmac_key UNIQUE (line_user_hmac),
  CONSTRAINT staff_line_user_hmac_length CHECK (octet_length(line_user_hmac) = 32),
  CONSTRAINT staff_label_length CHECK (char_length(label) BETWEEN 1 AND 60),
  CONSTRAINT staff_role_valid CHECK (role IN ('viewer', 'manager'))
);
COMMENT ON TABLE survey.staff IS 'LINE Login allowlist for the staff pages (ADR 0001 §9).';
CREATE INDEX staff_added_by_idx ON survey.staff (added_by) WHERE added_by IS NOT NULL;

-- ---- settings ---------------------------------------------------------------------------------
CREATE TABLE survey.settings (
  id                 uuid        PRIMARY KEY,
  version            bigint      NOT NULL,
  -- The estimator figures (systems, yield, tariff, shares), validated by the domain.
  estimator          jsonb       NOT NULL,
  pea_lookup_enabled boolean     NOT NULL,
  created_by         uuid        NOT NULL REFERENCES survey.staff (id) ON DELETE RESTRICT,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settings_version_key UNIQUE (version),
  CONSTRAINT settings_version_range CHECK (version BETWEEN 1 AND 1000000),
  CONSTRAINT settings_estimator_shape
    CHECK (jsonb_typeof(estimator) = 'object' AND pg_column_size(estimator) <= 32768)
);
COMMENT ON TABLE survey.settings IS 'JE''s estimator figures; each change is a new version (ADR 0001 §4).';
CREATE INDEX settings_created_by_idx ON survey.settings (created_by);

-- ---- usage lookups ----------------------------------------------------------------------------
CREATE TABLE survey.usage_lookups (
  id                 uuid        PRIMARY KEY,
  line_user_hmac     bytea       NOT NULL,
  account_key_id     text        NOT NULL,
  account_ciphertext bytea       NOT NULL,
  status             text        NOT NULL DEFAULT 'pending',
  failure_code       text,
  attempts           bigint      NOT NULL DEFAULT 0,
  -- The worker claims a pending lookup by moving claimed_until ahead; nothing is held open
  -- while PEA answers.
  next_attempt_at    timestamptz NOT NULL,
  claimed_until      timestamptz,
  consented_at       timestamptz NOT NULL,
  completed_at       timestamptz,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usage_lookups_line_user_hmac_length CHECK (octet_length(line_user_hmac) = 32),
  CONSTRAINT usage_lookups_account_key_id_format CHECK (account_key_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  CONSTRAINT usage_lookups_account_ciphertext_length
    CHECK (octet_length(account_ciphertext) BETWEEN 29 AND 1024),
  CONSTRAINT usage_lookups_status_valid CHECK (status IN ('pending', 'succeeded', 'failed')),
  CONSTRAINT usage_lookups_failure_code_valid CHECK (
    failure_code IN ('disabled', 'not_found', 'unavailable', 'invalid_response', 'no_usage')
  ),
  CONSTRAINT usage_lookups_failed_has_code CHECK ((status = 'failed') = (failure_code IS NOT NULL)),
  CONSTRAINT usage_lookups_completed_dated CHECK ((status = 'pending') = (completed_at IS NULL)),
  CONSTRAINT usage_lookups_attempts_range CHECK (attempts BETWEEN 0 AND 10)
);
COMMENT ON TABLE survey.usage_lookups IS
  'Opt-in PEA bill-history lookups (ADR 0001 §5). PII: the CA and PEA numbers, sealed by the application.';
-- The worker's queue: pending lookups that are due.
CREATE INDEX usage_lookups_due_idx ON survey.usage_lookups (next_attempt_at)
  WHERE status = 'pending';
-- The per-customer rate limit.
CREATE INDEX usage_lookups_customer_idx ON survey.usage_lookups (line_user_hmac, created_at);

-- ---- usage months -----------------------------------------------------------------------------
CREATE TABLE survey.usage_months (
  lookup_id     uuid    NOT NULL REFERENCES survey.usage_lookups (id) ON DELETE RESTRICT,
  -- The billing month, as its first day.
  month         date    NOT NULL,
  kwh           bigint  NOT NULL,
  amount_satang bigint  NOT NULL,
  PRIMARY KEY (lookup_id, month),
  CONSTRAINT usage_months_first_of_month CHECK (EXTRACT(DAY FROM month) = 1),
  CONSTRAINT usage_months_kwh_range CHECK (kwh BETWEEN 0 AND 100000),
  CONSTRAINT usage_months_amount_range CHECK (amount_satang BETWEEN 0 AND 100000000)
);
COMMENT ON TABLE survey.usage_months IS 'Monthly kWh and amount a PEA lookup returned (ADR 0001 §5).';

-- ---- intakes ----------------------------------------------------------------------------------
CREATE TABLE survey.intakes (
  id                   uuid         PRIMARY KEY,
  reference_code       text         NOT NULL,
  line_user_key_id     text         NOT NULL,
  line_user_ciphertext bytea        NOT NULL,
  line_user_hmac       bytea        NOT NULL,
  lat                  numeric(9,6) NOT NULL,
  lng                  numeric(9,6) NOT NULL,
  address_note         text,
  roof_type            text         NOT NULL,
  daytime_use          text         NOT NULL,
  planned_loads        text[]       NOT NULL DEFAULT '{}',
  battery_interest     text         NOT NULL,
  phase                text         NOT NULL,
  usage_kind           text         NOT NULL,
  bill_amount_satang   bigint,
  usage_lookup_id      uuid         REFERENCES survey.usage_lookups (id) ON DELETE RESTRICT,
  -- [{ date, window }], at most three, validated by the domain.
  survey_slots         jsonb        NOT NULL DEFAULT '[]',
  customer_note        text,
  -- The source the LIFF URL carried (utm_source or a short code), for the lead summary (§11).
  source               text,
  consent_version      text         NOT NULL,
  consented_at         timestamptz  NOT NULL,
  -- The estimate shown to the customer (or why there was none) and the settings it used.
  estimate             jsonb        NOT NULL,
  settings_id          uuid         REFERENCES survey.settings (id) ON DELETE RESTRICT,
  status               text         NOT NULL DEFAULT 'new',
  quote_satang         bigint,
  staff_note           text,
  status_changed_by    uuid         REFERENCES survey.staff (id) ON DELETE RESTRICT,
  status_changed_at    timestamptz,
  created_at           timestamptz  NOT NULL,
  updated_at           timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT intakes_reference_code_key UNIQUE (reference_code),
  -- A lookup feeds at most one survey.
  CONSTRAINT intakes_usage_lookup_key UNIQUE (usage_lookup_id),
  CONSTRAINT intakes_reference_code_format
    CHECK (reference_code ~ '^[A-Z]{2,4}-[0-9A-HJKMNP-TV-Z]{5}$'),
  CONSTRAINT intakes_line_user_key_id_format CHECK (line_user_key_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  CONSTRAINT intakes_line_user_ciphertext_length
    CHECK (octet_length(line_user_ciphertext) BETWEEN 29 AND 512),
  CONSTRAINT intakes_line_user_hmac_length CHECK (octet_length(line_user_hmac) = 32),
  CONSTRAINT intakes_in_thailand CHECK (lat BETWEEN 5.5 AND 20.5 AND lng BETWEEN 97.3 AND 105.7),
  CONSTRAINT intakes_address_note_length CHECK (char_length(address_note) BETWEEN 1 AND 200),
  CONSTRAINT intakes_roof_type_valid
    CHECK (roof_type IN ('tile', 'metal_sheet', 'concrete_deck', 'unsure')),
  CONSTRAINT intakes_daytime_use_valid CHECK (daytime_use IN ('most', 'some', 'little')),
  CONSTRAINT intakes_planned_loads_valid CHECK (
    planned_loads <@ ARRAY['ev', 'air_conditioner']::text[] AND cardinality(planned_loads) <= 2
  ),
  CONSTRAINT intakes_battery_interest_valid CHECK (battery_interest IN ('yes', 'no', 'unsure')),
  CONSTRAINT intakes_phase_valid CHECK (phase IN ('single', 'three', 'unsure')),
  CONSTRAINT intakes_usage_kind_valid CHECK (usage_kind IN ('pea_lookup', 'bill_amount', 'unsure')),
  CONSTRAINT intakes_bill_amount_fits_kind CHECK (
    (usage_kind = 'bill_amount') = (bill_amount_satang IS NOT NULL)
    AND (bill_amount_satang IS NULL OR bill_amount_satang BETWEEN 100 AND 100000000)
  ),
  CONSTRAINT intakes_lookup_fits_kind
    CHECK ((usage_kind = 'pea_lookup') = (usage_lookup_id IS NOT NULL)),
  CONSTRAINT intakes_survey_slots_shape
    CHECK (jsonb_typeof(survey_slots) = 'array' AND jsonb_array_length(survey_slots) <= 3),
  CONSTRAINT intakes_customer_note_length CHECK (char_length(customer_note) BETWEEN 1 AND 500),
  CONSTRAINT intakes_source_format CHECK (source ~ '^[a-z0-9_-]{1,40}$'),
  CONSTRAINT intakes_consent_version_format CHECK (consent_version ~ '^\d{4}-\d{2}-\d{2}$'),
  CONSTRAINT intakes_estimate_shape
    CHECK (jsonb_typeof(estimate) = 'object' AND pg_column_size(estimate) <= 8192),
  CONSTRAINT intakes_status_valid CHECK (
    status IN ('new', 'contacted', 'survey_scheduled', 'surveyed', 'quoted', 'won', 'lost', 'withdrawn')
  ),
  -- A quote carries its amount, and keeps it when won.
  CONSTRAINT intakes_quote_present CHECK (status NOT IN ('quoted', 'won') OR quote_satang IS NOT NULL),
  CONSTRAINT intakes_quote_range CHECK (quote_satang BETWEEN 1 AND 100000000000),
  CONSTRAINT intakes_staff_note_length CHECK (char_length(staff_note) BETWEEN 1 AND 2000),
  CONSTRAINT intakes_status_change_consistent CHECK (
    (status_changed_by IS NULL) = (status_changed_at IS NULL)
    AND (status = 'new' OR status_changed_at IS NOT NULL)
  )
);
COMMENT ON TABLE survey.intakes IS
  'Site surveys from the LIFF app (ADR 0001). PII: the sealed LINE user id, the home location, answers and notes.';
-- The staff list by status, newest first (keyset on id, a UUIDv7).
CREATE INDEX intakes_status_idx ON survey.intakes (status, id);
-- A customer's own surveys and the per-customer submit limit.
CREATE INDEX intakes_customer_idx ON survey.intakes (line_user_hmac, created_at);
CREATE INDEX intakes_settings_idx ON survey.intakes (settings_id) WHERE settings_id IS NOT NULL;
CREATE INDEX intakes_status_changed_by_idx ON survey.intakes (status_changed_by)
  WHERE status_changed_by IS NOT NULL;

-- ---- audit events -----------------------------------------------------------------------------
CREATE TABLE survey.audit_events (
  id          uuid        PRIMARY KEY,
  occurred_at timestamptz NOT NULL,
  actor_kind  text        NOT NULL,
  -- The staff member, when a staff member acted.
  actor_staff uuid        REFERENCES survey.staff (id) ON DELETE RESTRICT,
  action      text        NOT NULL,
  subject_id  uuid,
  -- Ids and closed values only: never personal data.
  details     jsonb       NOT NULL DEFAULT '{}',
  CONSTRAINT audit_events_actor_kind_valid CHECK (actor_kind IN ('staff', 'customer', 'system')),
  CONSTRAINT audit_events_staff_actor CHECK ((actor_kind = 'staff') = (actor_staff IS NOT NULL)),
  CONSTRAINT audit_events_action_format CHECK (action ~ '^[a-z]+(_[a-z]+)*\.[a-z]+(_[a-z]+)*$'),
  CONSTRAINT audit_events_details_shape
    CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 4096)
);
COMMENT ON TABLE survey.audit_events IS 'Append-only record of staff and customer actions (ADR 0001 §9).';
CREATE INDEX audit_events_subject_idx ON survey.audit_events (subject_id, occurred_at)
  WHERE subject_id IS NOT NULL;
CREATE INDEX audit_events_actor_staff_idx ON survey.audit_events (actor_staff)
  WHERE actor_staff IS NOT NULL;

-- ---- triggers and grants ----------------------------------------------------------------------
CREATE TRIGGER staff_set_updated_at BEFORE UPDATE ON survey.staff
  FOR EACH ROW EXECUTE FUNCTION survey.set_updated_at();
CREATE TRIGGER settings_append_only BEFORE UPDATE OR DELETE ON survey.settings
  FOR EACH ROW EXECUTE FUNCTION survey.forbid_mutation();
CREATE TRIGGER usage_lookups_set_updated_at BEFORE UPDATE ON survey.usage_lookups
  FOR EACH ROW EXECUTE FUNCTION survey.set_updated_at();
CREATE TRIGGER usage_months_append_only BEFORE UPDATE ON survey.usage_months
  FOR EACH ROW EXECUTE FUNCTION survey.forbid_mutation();
CREATE TRIGGER intakes_set_updated_at BEFORE UPDATE ON survey.intakes
  FOR EACH ROW EXECUTE FUNCTION survey.set_updated_at();
CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON survey.audit_events
  FOR EACH ROW EXECUTE FUNCTION survey.forbid_mutation();

-- No DELETE anywhere: the retention job (ADR 0001 §10) ships with its own grant.
GRANT SELECT, INSERT ON survey.settings, survey.usage_months, survey.intakes,
  survey.audit_events, survey.usage_lookups, survey.staff TO je_app;
GRANT UPDATE (label, role, active) ON survey.staff TO je_app;
GRANT UPDATE (status, failure_code, attempts, next_attempt_at, claimed_until, completed_at)
  ON survey.usage_lookups TO je_app;
-- A survey's answers never change after submit; only its staff columns do.
GRANT UPDATE (status, quote_satang, staff_note, status_changed_by, status_changed_at)
  ON survey.intakes TO je_app;
