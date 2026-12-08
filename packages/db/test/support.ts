import { randomBytes } from 'node:crypto';
import { inject } from 'vitest';
import { createDatabase, type Database } from '../src/database.js';
import type { ProvidedPostgres } from '../src/testing/global-setup.js';
import { withClient } from '../src/testing/postgres.js';

export const postgres = (): ProvidedPostgres => inject('postgres');

/** Kysely connected as the unprivileged application role (grants apply). */
export function appDatabase(): Database {
  return createDatabase({
    connectionString: postgres().appUrl,
    applicationName: 'db-tests',
    maxConnections: 4,
    connectionTimeoutMs: 5_000,
    idleTimeoutMs: 1_000,
    statementTimeoutMs: 10_000,
    lockTimeoutMs: 2_000,
    idleInTransactionTimeoutMs: 10_000,
    tls: 'disabled',
  });
}

export function asAdmin<T>(fn: Parameters<typeof withClient<T>>[1]): Promise<T> {
  return withClient(postgres().adminUrl, fn);
}

/** A throwaway database for tests that must start from an empty schema. */
export async function scratchDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `scratch_${randomBytes(6).toString('hex')}`;
  await asAdmin((client) => client.query(`CREATE DATABASE ${name}`));
  const url = new URL(postgres().adminUrl);
  url.pathname = `/${name}`;
  return {
    url: url.href,
    drop: () =>
      asAdmin((client) => client.query(`DROP DATABASE ${name} WITH (FORCE)`)).then(() => undefined),
  };
}
