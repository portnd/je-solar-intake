import { randomBytes } from 'node:crypto';
import {
  CORE_MIGRATIONS_DIRECTORY,
  createDatabase,
  loadMigrations,
  runMigrations,
} from '@je-solar/db';
import { withClient } from '@je-solar/db/testing';
import { CONSENT_VERSION, type SettingsId } from '@je-solar/domain';
import { uuidV7Generator, type Id, type IdGenerator } from '@je-solar/kernel';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NewIntake } from '../src/application/ports.js';
import { AesGcmSealer } from '../src/infrastructure/aes-gcm-sealer.js';
import {
  PostgresIntakeStore,
  PostgresSettingsReader,
} from '../src/infrastructure/postgres-survey-store.js';
import {
  HMAC_KEY,
  SEAL_KEYS,
  SETTINGS,
  appDatabase,
  asAdmin,
  postgres,
  saveSettings,
  silentLogger,
} from './support.js';

const sealer = new AesGcmSealer(SEAL_KEYS, HMAC_KEY);

function newIntake(overrides: Partial<NewIntake> = {}): NewIntake {
  const id = uuidV7Generator.next<'IntakeId'>();
  const user = `U${randomBytes(16).toString('hex')}`;
  const suffix = Array.from(randomBytes(5), (b) =>
    '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.charAt(b & 31),
  ).join('');
  return {
    id,
    referenceCode: `TS-${suffix}`,
    customer: { sealed: sealer.seal(user, id), hmac: sealer.hmac(user) },
    submission: {
      consentVersion: CONSENT_VERSION,
      location: { lat: 18.5, lng: 99.5 },
      addressNote: null,
      roofType: 'tile',
      daytimeUse: 'little',
      plannedLoads: [],
      batteryInterest: 'no',
      phase: 'three',
      usage: { kind: 'unsure' },
      surveySlots: [{ date: '2026-12-20', window: 'morning' }],
      note: 'โทรก่อนเข้า',
    },
    source: null,
    estimate: { kind: 'unavailable', reason: 'not_configured' },
    settingsId: null,
    now: new Date('2026-12-09T03:00:00Z'),
    ...overrides,
  };
}

const LIMIT = { dayStart: new Date('2026-12-08T17:00:00Z'), dailyLimit: 5 };

describe('PostgresIntakeStore', () => {
  const db = appDatabase();
  const store = new PostgresIntakeStore(db, uuidV7Generator);
  afterAll(() => db.destroy());

  it('inserts as the application role and leaves no audit details with personal data', async () => {
    const intake = newIntake();
    expect(await store.insert(intake, LIMIT)).toEqual({ kind: 'inserted' });
    const audit = await asAdmin(
      async (client) =>
        (
          await client.query<{ details: unknown }>(
            'SELECT details FROM survey.audit_events WHERE subject_id = $1',
            [intake.id],
          )
        ).rows,
    );
    expect(audit).toEqual([{ details: { usageKind: 'unsure', estimate: 'not_configured' } }]);
  });

  it('reports a taken reference code without storing anything', async () => {
    const first = newIntake();
    await store.insert(first, LIMIT);
    const clash = newIntake({ referenceCode: first.referenceCode });
    expect(await store.insert(clash, LIMIT)).toEqual({ kind: 'reference_taken' });
    const audits = await asAdmin(
      async (client) =>
        (await client.query('SELECT 1 FROM survey.audit_events WHERE subject_id = $1', [clash.id]))
          .rowCount,
    );
    expect(audits).toBe(0);
  });

  it('counts only surveys since the day started', async () => {
    const yesterday = newIntake({ now: new Date('2026-12-08T16:59:59Z') });
    await store.insert(yesterday, LIMIT);
    const today = newIntake({ customer: yesterday.customer });
    expect(await store.insert(today, { ...LIMIT, dailyLimit: 1 })).toEqual({ kind: 'inserted' });
    const again = newIntake({ customer: yesterday.customer });
    expect(await store.insert(again, { ...LIMIT, dailyLimit: 1 })).toEqual({
      kind: 'daily_limit_reached',
    });
  });

  it('rethrows any other database error', async () => {
    const failingIds: IdGenerator = { next: <B extends string>() => 'not-a-uuid' as Id<B> };
    const broken = new PostgresIntakeStore(db, failingIds);
    await expect(broken.insert(newIntake(), LIMIT)).rejects.toThrow();
  });
});

describe('PostgresSettingsReader', () => {
  // Settings are global (the newest version wins), so this suite owns a database of its own.
  let url: string;
  let name: string;
  let db: ReturnType<typeof createDatabase>;

  beforeAll(async () => {
    name = `settings_${randomBytes(6).toString('hex')}`;
    await asAdmin((client) => client.query(`CREATE DATABASE ${name}`));
    const admin = new URL(postgres().adminUrl);
    admin.pathname = `/${name}`;
    url = admin.href;
    const migrations = await loadMigrations(CORE_MIGRATIONS_DIRECTORY);
    if (!migrations.ok) throw migrations.error;
    await withClient(url, async (client) => {
      const report = await runMigrations(client, migrations.value);
      if (!report.ok) throw report.error;
    });
    const app = new URL(postgres().appUrl);
    app.pathname = `/${name}`;
    db = createDatabase({
      connectionString: app.href,
      applicationName: 'settings-tests',
      maxConnections: 2,
      connectionTimeoutMs: 5_000,
      idleTimeoutMs: 1_000,
      statementTimeoutMs: 10_000,
      lockTimeoutMs: 2_000,
      idleInTransactionTimeoutMs: 10_000,
      tls: 'disabled',
    });
  });
  afterAll(async () => {
    await db.destroy();
    await asAdmin((client) => client.query(`DROP DATABASE ${name} WITH (FORCE)`));
  });

  it('walks through none, valid, invalid and malformed versions (newest wins)', async () => {
    const reader = new PostgresSettingsReader(db, silentLogger());
    expect(await reader.active()).toBeNull();

    const valid = await saveSettings(SETTINGS, url);
    expect(await reader.active()).toEqual({ id: valid as SettingsId, estimator: SETTINGS });

    // A newer save the domain rejects shows no price rather than a wrong one.
    await saveSettings({ ...SETTINGS, yieldWhPerKwpDay: 99_999 }, url);
    expect(await reader.active()).toBeNull();

    // Missing nested objects would throw inside the parser; still "not configured".
    await saveSettings({ yieldWhPerKwpDay: 4_200 }, url);
    expect(await reader.active()).toBeNull();
  });
});
