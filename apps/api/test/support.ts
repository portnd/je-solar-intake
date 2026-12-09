import { randomBytes } from 'node:crypto';
import {
  CORE_MIGRATIONS_DIRECTORY,
  createDatabase,
  loadMigrations,
  runMigrations,
  type Database,
} from '@je-solar/db';
import { withClient, type ProvidedPostgres } from '@je-solar/db/testing';
import type { EstimatorSettings } from '@je-solar/domain';
import { AppError, err, ok, uuidV7Generator, type Clock, type IdGenerator } from '@je-solar/kernel';
import { createLogger, type Logger } from '@je-solar/observability';
import { inject } from 'vitest';
import type { ActiveSettings, IdTokenVerifier, SettingsReader } from '../src/application/ports.js';
import { StaffService } from '../src/application/staff-service.js';
import { SurveyService } from '../src/application/survey-service.js';
import { AesGcmSealer } from '../src/infrastructure/aes-gcm-sealer.js';
import {
  PostgresIntakeReview,
  PostgresSettingsStore,
  PostgresStaffDirectory,
} from '../src/infrastructure/postgres-staff-store.js';
import { PostgresIntakeStore } from '../src/infrastructure/postgres-survey-store.js';
import { buildApp, type ApiServer } from '../src/interface/http/app.js';

/** Test figures shaped like PEA's residential schedule. Test data only. */
export const SETTINGS: EstimatorSettings = {
  yieldWhPerKwpDay: 4_200,
  yieldVariationBp: 1_000,
  panelWatt: 620,
  offers: [
    { systemType: 'on_grid', watt: 3_000, priceMinSatang: 9_900_000, priceMaxSatang: 12_900_000 },
    { systemType: 'on_grid', watt: 5_000, priceMinSatang: 14_900_000, priceMaxSatang: 18_900_000 },
    { systemType: 'on_grid', watt: 10_000, priceMinSatang: 26_900_000, priceMaxSatang: 32_900_000 },
  ],
  daytimeShareBp: { most: 7_000, some: 5_000, little: 3_000 },
  plannedLoadKwh: { ev: 250, air_conditioner: 150 },
  tariff: {
    serviceChargeSatang: 2_462,
    tiers: [
      { uptoKwh: 150, centisatangPerKwh: 32_484 },
      { uptoKwh: 400, centisatangPerKwh: 42_218 },
      { uptoKwh: null, centisatangPerKwh: 44_217 },
    ],
    ftCentisatangPerKwh: 3_972,
    vatBasisPoints: 700,
  },
  exportCentisatangPerKwh: 22_000,
};

export const SEAL_KEYS = {
  activeKeyId: 'k1',
  keys: new Map([['k1', Buffer.alloc(32, 1)]]) as ReadonlyMap<string, Buffer>,
};
export const HMAC_KEY = Buffer.alloc(32, 2);

/** A LINE user id, unique per call. */
export const lineUserId = (): string => `U${randomBytes(16).toString('hex')}`;

export const fixedClock = (iso: string): Clock & { set(next: string): void } => {
  let now = new Date(iso);
  return {
    now: () => now,
    set: (next) => {
      now = new Date(next);
    },
  };
};

/** Accepts `valid.<lineUserId>.sig` tokens; anything else is 401. */
export const fakeVerifier: IdTokenVerifier = {
  verify: (token) => {
    const [head, sub] = token.split('.');
    return Promise.resolve(
      head === 'valid' && sub !== undefined
        ? ok({ lineUserId: sub })
        : err(new AppError('UNAUTHENTICATED', 'bad token')),
    );
  },
};

export const bearer = (user: string): string => `Bearer valid.${user}.sig`;

export const postgres = (): ProvidedPostgres => inject('postgres');

export function appDatabase(): Database {
  return createDatabase({
    connectionString: postgres().appUrl,
    applicationName: 'api-tests',
    maxConnections: 4,
    connectionTimeoutMs: 5_000,
    idleTimeoutMs: 1_000,
    statementTimeoutMs: 10_000,
    lockTimeoutMs: 2_000,
    idleInTransactionTimeoutMs: 10_000,
    tls: 'disabled',
  });
}

export interface IsolatedDatabase {
  readonly db: Database;
  /** Admin URL of the fresh database (for fixtures the app role may not write). */
  readonly adminUrl: string;
  drop(): Promise<void>;
}

/** A freshly migrated database of its own, for tests that need the whole table to themselves. */
export async function isolatedDatabase(prefix: string): Promise<IsolatedDatabase> {
  const name = `${prefix}_${randomBytes(6).toString('hex')}`;
  await asAdmin((client) => client.query(`CREATE DATABASE ${name}`));
  const admin = new URL(postgres().adminUrl);
  admin.pathname = `/${name}`;
  const migrations = await loadMigrations(CORE_MIGRATIONS_DIRECTORY);
  if (!migrations.ok) throw migrations.error;
  await withClient(admin.href, async (client) => {
    const report = await runMigrations(client, migrations.value);
    if (!report.ok) throw report.error;
  });
  const app = new URL(postgres().appUrl);
  app.pathname = `/${name}`;
  const db = createDatabase({
    connectionString: app.href,
    applicationName: `${prefix}-tests`,
    maxConnections: 4,
    connectionTimeoutMs: 5_000,
    idleTimeoutMs: 1_000,
    statementTimeoutMs: 10_000,
    lockTimeoutMs: 2_000,
    idleInTransactionTimeoutMs: 10_000,
    tls: 'disabled',
  });
  return {
    db,
    adminUrl: admin.href,
    drop: async () => {
      await db.destroy();
      await asAdmin((client) => client.query(`DROP DATABASE ${name} WITH (FORCE)`));
    },
  };
}

/** Runs `fn` as the admin against the database at `url` (an isolated one, say). */
export function withAdmin<T>(url: string, fn: Parameters<typeof withClient<T>>[1]): Promise<T> {
  return withClient(url, fn);
}

export function asAdmin<T>(fn: Parameters<typeof withClient<T>>[1]): Promise<T> {
  return withClient(postgres().adminUrl, fn);
}

export const silentLogger = (): Logger =>
  createLogger({ service: 'api-test', level: 'silent', environment: 'test' });

/**
 * Saves a settings version as JE would (staff row first: settings name their author), into the
 * database `url` (the shared one by default). Each call takes the next free version.
 */
export async function saveSettings(estimator: unknown, url = postgres().adminUrl): Promise<string> {
  const staffId = uuidV7Generator.next<'StaffId'>();
  const settingsId = uuidV7Generator.next<'SettingsId'>();
  await withClient(url, async (client) => {
    await client.query(
      `INSERT INTO survey.staff (id, line_user_hmac, label, role, active, created_at, updated_at)
       VALUES ($1, $2, 'tester', 'manager', true, now(), now())`,
      [staffId, randomBytes(32)],
    );
    await client.query(
      `INSERT INTO survey.settings (id, version, estimator, pea_lookup_enabled, created_by)
       VALUES ($1, (SELECT coalesce(max(version), 0) + 1 FROM survey.settings), $2, false, $3)`,
      [settingsId, JSON.stringify(estimator), staffId],
    );
  });
  return settingsId;
}

/** A settings reader that answers what the test says (the Postgres reader has its own tests). */
export const settingsReader = (active: ActiveSettings | null): SettingsReader => ({
  active: () => Promise.resolve(active),
});

export interface TestApi {
  readonly app: ApiServer;
  readonly db: Database;
  readonly clock: ReturnType<typeof fixedClock>;
  readonly staff: StaffService;
  close(): Promise<void>;
}

export async function testApi(
  options: {
    clock?: ReturnType<typeof fixedClock>;
    ids?: IdGenerator;
    random?: { bytes(count: number): Uint8Array };
    rateLimitPerMinute?: number;
    dailyIntakeLimit?: number;
    settings?: SettingsReader;
    surveyLimits?: { estimatePerMinute: number; intakePerMinute: number };
    readiness?: { isReady(): Promise<boolean> };
    /** A database the caller owns (and destroys); the shared one by default. */
    db?: Database;
  } = {},
): Promise<TestApi> {
  const ownsDb = options.db === undefined;
  const db = options.db ?? appDatabase();
  const logger = silentLogger();
  const clock = options.clock ?? fixedClock('2026-12-09T03:00:00Z');
  const ids = options.ids ?? uuidV7Generator;
  const survey = new SurveyService({
    clock,
    ids,
    random: options.random ?? { bytes: (count) => randomBytes(count) },
    settings: options.settings ?? settingsReader(null),
    intakes: new PostgresIntakeStore(db, uuidV7Generator),
    sealer: new AesGcmSealer(SEAL_KEYS, HMAC_KEY),
    referencePrefix: 'JE',
    business: { name: 'JE Solar', phone: '0935982979' },
    dailyIntakeLimit: options.dailyIntakeLimit ?? 5,
  });
  const staff = new StaffService({
    clock,
    ids,
    sealer: new AesGcmSealer(SEAL_KEYS, HMAC_KEY),
    directory: new PostgresStaffDirectory(db, uuidV7Generator),
    review: new PostgresIntakeReview(db, uuidV7Generator),
    settings: new PostgresSettingsStore(db, uuidV7Generator),
  });
  const app = await buildApp({
    logger,
    ids: uuidV7Generator,
    verifier: fakeVerifier,
    survey,
    staff,
    readiness: options.readiness ?? { isReady: () => Promise.resolve(true) },
    corsOrigins: [
      'https://survey.je.co.th',
      'https://jesurvey.how.co.th',
      'https://staff.survey.je.co.th',
    ],
    trustProxyHops: 1,
    rateLimitPerMinute: options.rateLimitPerMinute ?? 1_000,
    surveyLimits: options.surveyLimits ?? { estimatePerMinute: 1_000, intakePerMinute: 1_000 },
  });
  return {
    app,
    db,
    clock,
    staff,
    close: async () => {
      await app.close();
      if (ownsDb) await db.destroy();
    },
  };
}
