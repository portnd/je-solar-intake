import { randomBytes } from 'node:crypto';
import { loadConfig, readProcessEnvironment } from '@je-solar/config';
import { createDatabase, isDatabaseReachable } from '@je-solar/db';
import { systemClock, uuidV7Generator } from '@je-solar/kernel';
import { createLogger } from '@je-solar/observability';
import { StaffService } from './application/staff-service.js';
import { SurveyService } from './application/survey-service.js';
import { apiConfigSchema } from './config.js';
import { AesGcmSealer } from './infrastructure/aes-gcm-sealer.js';
import { LineIdTokenVerifier } from './infrastructure/line-id-token-verifier.js';
import {
  PostgresIntakeReview,
  PostgresSettingsStore,
  PostgresStaffDirectory,
} from './infrastructure/postgres-staff-store.js';
import {
  PostgresIntakeStore,
  PostgresSettingsReader,
} from './infrastructure/postgres-survey-store.js';
import { buildApp } from './interface/http/app.js';

/** Composition root: config, adapters, the HTTP server and a graceful shutdown. */
async function main(): Promise<void> {
  const config = loadConfig(apiConfigSchema, readProcessEnvironment());
  if (!config.ok) {
    createLogger({ service: 'je-solar-api', level: 'info', environment: 'unknown' }).fatal(
      { issues: config.error.details?.['issues'] },
      'invalid configuration',
    );
    process.exit(78);
  }
  const c = config.value;
  const logger = createLogger({
    service: 'je-solar-api',
    level: c.LOG_LEVEL,
    environment: c.NODE_ENV,
  });

  const db = createDatabase({
    connectionString: c.DATABASE_URL.reveal().href,
    applicationName: 'je-solar-api',
    maxConnections: c.DATABASE_MAX_CONNECTIONS,
    connectionTimeoutMs: 5_000,
    idleTimeoutMs: 30_000,
    statementTimeoutMs: 5_000,
    lockTimeoutMs: 2_000,
    idleInTransactionTimeoutMs: 10_000,
    // The database runs in the same private Compose network and is never published.
    tls: 'disabled',
  });
  const keys = c.SEAL_KEYS.reveal();
  const sealer = new AesGcmSealer(keys, c.HMAC_KEY.reveal());
  const survey = new SurveyService({
    clock: systemClock,
    ids: uuidV7Generator,
    random: { bytes: (count) => randomBytes(count) },
    settings: new PostgresSettingsReader(db, logger),
    intakes: new PostgresIntakeStore(db, uuidV7Generator),
    sealer,
    referencePrefix: c.REFERENCE_PREFIX,
    business: { name: c.BUSINESS_NAME, phone: c.BUSINESS_PHONE },
    dailyIntakeLimit: c.DAILY_INTAKE_LIMIT,
  });

  const staff = new StaffService({
    clock: systemClock,
    ids: uuidV7Generator,
    sealer,
    directory: new PostgresStaffDirectory(db, uuidV7Generator),
    review: new PostgresIntakeReview(db, uuidV7Generator),
    settings: new PostgresSettingsStore(db, uuidV7Generator),
  });

  const app = await buildApp({
    logger,
    ids: uuidV7Generator,
    verifier: new LineIdTokenVerifier({
      verifyUrl: c.LINE_VERIFY_URL,
      channelId: c.LINE_LOGIN_CHANNEL_ID,
      clock: systemClock,
    }),
    survey,
    staff,
    readiness: { isReady: () => isDatabaseReachable(db) },
    corsOrigins: c.CORS_ORIGINS.map((origin) => origin.origin),
    trustProxyHops: c.TRUST_PROXY_HOPS,
    rateLimitPerMinute: c.RATE_LIMIT_PER_MINUTE,
  });

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'shutting down');
    app
      .close()
      .then(() => db.destroy())
      .then(
        () => process.exit(0),
        (error: unknown) => {
          logger.error({ err: error }, 'shutdown failed');
          process.exit(1);
        },
      );
  };
  process.once('SIGTERM', () => {
    shutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    shutdown('SIGINT');
  });

  await app.listen({ host: c.HOST, port: c.PORT });
}

await main();
