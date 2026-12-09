-- A consent notice may change more than once a day (ADR 0001 §10, amended 2026-12-09), so a
-- version is a date with an optional revision: 2026-12-09, 2026-12-09.2, ...
-- The wider check is added NOT VALID here and validated in 0005; it replaces the old one.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE survey.intakes
  ADD CONSTRAINT intakes_consent_version_known
  CHECK (consent_version ~ '^\d{4}-\d{2}-\d{2}(\.[2-9]|\.[1-9]\d)?$') NOT VALID;

-- The guarantee is not removed: intakes_consent_version_known above enforces it for every new row
-- and 0005 validates it for the existing ones (all of which pass the narrower old check).
-- squawk-ignore ban-drop-constraint
ALTER TABLE survey.intakes DROP CONSTRAINT intakes_consent_version_format;
