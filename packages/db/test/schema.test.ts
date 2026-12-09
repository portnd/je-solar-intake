import { uuidV7Generator } from '@je-solar/kernel';
import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { withClient } from '../src/testing/postgres.js';
import { asAdmin, postgres } from './support.js';

const id = (): string => uuidV7Generator.next();
const hmac = (): Buffer => randomBytes(32);
const sealed = (): Buffer => randomBytes(40);

function asApp<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  return withClient(postgres().appUrl, fn);
}

/** The Postgres error code a statement fails with, or undefined when it succeeds. */
async function failure(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

const CHECK = '23514';
const UNIQUE = '23505';
const FOREIGN_KEY = '23503';
const PRIVILEGE = '42501';
const RESTRICT = '23001';

async function insertStaff(role = 'manager'): Promise<string> {
  const staffId = id();
  await asApp((c) =>
    c.query('INSERT INTO survey.staff (id, line_user_hmac, label, role) VALUES ($1, $2, $3, $4)', [
      staffId,
      hmac(),
      'ช่างเอ',
      role,
    ]),
  );
  return staffId;
}

let referenceCounter = 0;
function referenceCode(): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  referenceCounter += 1;
  let n = referenceCounter + Math.floor(Math.random() * 1_000_000);
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += alphabet.charAt(n % 32);
    n = Math.floor(n / 32);
  }
  return `JE-${suffix}`;
}

interface IntakeOverrides {
  readonly usage_kind?: string;
  readonly bill_amount_satang?: number | null;
  readonly usage_lookup_id?: string | null;
  readonly lat?: number;
  readonly status?: string;
  readonly quote_satang?: number | null;
  readonly reference_code?: string;
  readonly consent_version?: string;
}

async function insertIntake(overrides: IntakeOverrides = {}): Promise<string> {
  const intakeId = id();
  const row = {
    usage_kind: 'bill_amount',
    bill_amount_satang: 250_000,
    usage_lookup_id: null,
    lat: 18.338188,
    status: 'new',
    quote_satang: null,
    reference_code: referenceCode(),
    consent_version: '2026-12-09',
    ...overrides,
  };
  await asApp((c) =>
    c.query(
      `INSERT INTO survey.intakes (
         id, reference_code, line_user_key_id, line_user_ciphertext, line_user_hmac, lat, lng,
         roof_type, daytime_use, battery_interest, phase, usage_kind, bill_amount_satang,
         usage_lookup_id, consent_version, consented_at, estimate, status, quote_satang,
         status_changed_by, status_changed_at, created_at)
       VALUES ($1, $2, 'k1', $3, $4, $5, 99.542938, 'metal_sheet', 'some', 'unsure', 'single',
         $6, $7, $8, $11, now(), '{"kind":"unavailable"}', $9, $10, NULL, NULL, now())`,
      [
        intakeId,
        row.reference_code,
        sealed(),
        hmac(),
        row.lat,
        row.usage_kind,
        row.bill_amount_satang,
        row.usage_lookup_id,
        row.status,
        row.quote_satang,
        row.consent_version,
      ],
    ),
  );
  return intakeId;
}

async function insertLookup(): Promise<string> {
  const lookupId = id();
  await asApp((c) =>
    c.query(
      `INSERT INTO survey.usage_lookups (id, line_user_hmac, account_key_id, account_ciphertext,
         next_attempt_at, consented_at, created_at)
       VALUES ($1, $2, 'k1', $3, now(), now(), now())`,
      [lookupId, hmac(), sealed()],
    ),
  );
  return lookupId;
}

describe('the application role', () => {
  it('owns nothing and cannot change the schema', async () => {
    const owned = await asAdmin(async (c) => {
      const result = await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_class cl JOIN pg_namespace ns ON ns.oid = cl.relnamespace
         WHERE ns.nspname = 'survey' AND pg_get_userbyid(cl.relowner) IN ('je_app', 'je_app_login')`,
      );
      return result.rows[0]?.n;
    });
    expect(owned).toBe(0);
    expect(await failure(() => asApp((c) => c.query('CREATE TABLE survey.x (id int)')))).toBe(
      PRIVILEGE,
    );
  });

  it('cannot delete from any table', async () => {
    const tables = [
      'staff',
      'settings',
      'usage_lookups',
      'usage_months',
      'intakes',
      'audit_events',
    ];
    const codes = await Promise.all(
      tables.map((table) =>
        failure(() => asApp((c) => c.query(`DELETE FROM survey.${table} WHERE false`))),
      ),
    );
    expect(Object.fromEntries(tables.map((table, i) => [table, codes[i]]))).toEqual(
      Object.fromEntries(tables.map((table) => [table, PRIVILEGE])),
    );
  });

  it('cannot change a survey answer after submit, only its staff columns', async () => {
    const intakeId = await insertIntake();
    expect(
      await failure(() =>
        asApp((c) =>
          c.query("UPDATE survey.intakes SET roof_type = 'tile' WHERE id = $1", [intakeId]),
        ),
      ),
    ).toBe(PRIVILEGE);
    const staffId = await insertStaff();
    await asApp((c) =>
      c.query(
        `UPDATE survey.intakes SET status = 'contacted', status_changed_by = $2,
           status_changed_at = now() WHERE id = $1`,
        [intakeId, staffId],
      ),
    );
    const status = await asApp(async (c) => {
      const result = await c.query<{ status: string }>(
        'SELECT status FROM survey.intakes WHERE id = $1',
        [intakeId],
      );
      return result.rows[0]?.status;
    });
    expect(status).toBe('contacted');
  });

  it('cannot change a staff member’s LINE identity', async () => {
    const staffId = await insertStaff();
    expect(
      await failure(() =>
        asApp((c) =>
          c.query('UPDATE survey.staff SET line_user_hmac = $2 WHERE id = $1', [staffId, hmac()]),
        ),
      ),
    ).toBe(PRIVILEGE);
  });
});

describe('append-only tables', () => {
  it('refuses to change a settings version even for the owner', async () => {
    const staffId = await insertStaff();
    const settingsId = id();
    const version = Math.floor(Math.random() * 900_000) + 1;
    await asApp((c) =>
      c.query(
        `INSERT INTO survey.settings (id, version, estimator, pea_lookup_enabled, created_by)
         VALUES ($1, $2, '{}', false, $3)`,
        [settingsId, version, staffId],
      ),
    );
    expect(
      await failure(() =>
        asAdmin((c) =>
          c.query('UPDATE survey.settings SET pea_lookup_enabled = true WHERE id = $1', [
            settingsId,
          ]),
        ),
      ),
    ).toBe(RESTRICT);
    expect(
      await failure(() =>
        asApp((c) =>
          c.query(
            `INSERT INTO survey.settings (id, version, estimator, pea_lookup_enabled, created_by)
             VALUES ($1, $2, '{}', false, $3)`,
            [id(), version, staffId],
          ),
        ),
      ),
    ).toBe(UNIQUE);
  });

  it('refuses to change or delete an audit event even for the owner', async () => {
    const eventId = id();
    await asApp((c) =>
      c.query(
        `INSERT INTO survey.audit_events (id, occurred_at, actor_kind, action)
         VALUES ($1, now(), 'system', 'intake.submitted')`,
        [eventId],
      ),
    );
    expect(
      await failure(() =>
        asAdmin((c) =>
          c.query("UPDATE survey.audit_events SET action = 'x.y' WHERE id = $1", [eventId]),
        ),
      ),
    ).toBe(RESTRICT);
    expect(
      await failure(() =>
        asAdmin((c) => c.query('DELETE FROM survey.audit_events WHERE id = $1', [eventId])),
      ),
    ).toBe(RESTRICT);
  });

  it('requires a staff actor exactly when the actor is staff', async () => {
    expect(
      await failure(() =>
        asApp((c) =>
          c.query(
            `INSERT INTO survey.audit_events (id, occurred_at, actor_kind, action)
             VALUES ($1, now(), 'staff', 'intake.read')`,
            [id()],
          ),
        ),
      ),
    ).toBe(CHECK);
  });
});

describe('intake constraints', () => {
  it('takes a consent version as a date with an optional same-day revision', async () => {
    await insertIntake({ consent_version: '2026-12-09.2' });
    await insertIntake({ consent_version: '2026-12-09.10' });
    for (const version of ['2026-12-09.1', '2026-12-09.', '2026-12-09.x', 'v2', '2026-12-9']) {
      expect(await failure(() => insertIntake({ consent_version: version }))).toBe(CHECK);
    }
  });

  it('ties the bill amount and the lookup to the usage kind', async () => {
    expect(await failure(() => insertIntake({ bill_amount_satang: null }))).toBe(CHECK);
    expect(
      await failure(() => insertIntake({ usage_kind: 'unsure', bill_amount_satang: 100_000 })),
    ).toBe(CHECK);
    expect(
      await failure(() => insertIntake({ usage_kind: 'bill_photo', bill_amount_satang: 100_000 })),
    ).toBe(CHECK);
    expect(
      await failure(() => insertIntake({ usage_kind: 'photo', bill_amount_satang: null })),
    ).toBe(CHECK);
    await insertIntake({ usage_kind: 'bill_photo', bill_amount_satang: null });
    expect(
      await failure(() => insertIntake({ usage_kind: 'pea_lookup', bill_amount_satang: null })),
    ).toBe(CHECK);
    const lookupId = await insertLookup();
    await insertIntake({
      usage_kind: 'pea_lookup',
      bill_amount_satang: null,
      usage_lookup_id: lookupId,
    });
    // A lookup feeds one survey only.
    expect(
      await failure(() =>
        insertIntake({
          usage_kind: 'pea_lookup',
          bill_amount_satang: null,
          usage_lookup_id: lookupId,
        }),
      ),
    ).toBe(UNIQUE);
  });

  it('refuses a lookup that does not exist', async () => {
    expect(
      await failure(() =>
        insertIntake({ usage_kind: 'pea_lookup', bill_amount_satang: null, usage_lookup_id: id() }),
      ),
    ).toBe(FOREIGN_KEY);
  });

  it('keeps the pin inside Thailand', async () => {
    expect(await failure(() => insertIntake({ lat: 1.3521 }))).toBe(CHECK);
  });

  it('requires a quote amount for quoted and won surveys', async () => {
    expect(await failure(() => insertIntake({ status: 'quoted' }))).toBe(CHECK);
  });

  it('refuses a malformed or duplicate reference code', async () => {
    expect(await failure(() => insertIntake({ reference_code: 'JE-ILOU1' }))).toBe(CHECK);
    const code = referenceCode();
    await insertIntake({ reference_code: code });
    expect(await failure(() => insertIntake({ reference_code: code }))).toBe(UNIQUE);
  });
});

describe('usage lookups', () => {
  it('keeps the status, failure code and completion time consistent', async () => {
    const lookupId = await insertLookup();
    expect(
      await failure(() =>
        asApp((c) =>
          c.query("UPDATE survey.usage_lookups SET status = 'failed' WHERE id = $1", [lookupId]),
        ),
      ),
    ).toBe(CHECK);
    await asApp((c) =>
      c.query(
        `UPDATE survey.usage_lookups SET status = 'failed', failure_code = 'unavailable',
           completed_at = now() WHERE id = $1`,
        [lookupId],
      ),
    );
  });

  it('stores one row per lookup and month, on the first of the month', async () => {
    const lookupId = await insertLookup();
    const insert = (month: string) =>
      asApp((c) =>
        c.query(
          'INSERT INTO survey.usage_months (lookup_id, month, kwh, amount_satang) VALUES ($1, $2, 410, 182000)',
          [lookupId, month],
        ),
      );
    await insert('2026-11-01');
    expect(await failure(() => insert('2026-11-01'))).toBe(UNIQUE);
    expect(await failure(() => insert('2026-10-15'))).toBe(CHECK);
  });
});
