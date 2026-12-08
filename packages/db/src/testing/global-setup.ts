import type { TestProject } from 'vitest/node';
import { CORE_MIGRATIONS_DIRECTORY, loadMigrations } from '../migrations/loader.js';
import { runMigrations } from '../migrations/runner.js';
import { createLoginRole, startPostgres, withClient } from './postgres.js';

export interface ProvidedPostgres {
  /** Superuser: bypasses every grant. Only for seeding fixtures and inspecting catalogs. */
  readonly adminUrl: string;
  /** Unprivileged login role that inherits `je_app`: what the API and worker use. */
  readonly appUrl: string;
}

declare module 'vitest' {
  export interface ProvidedContext {
    postgres: ProvidedPostgres;
  }
}

/**
 * Vitest global setup: one PostgreSQL container per test run, migrated to the latest schema,
 * with an application login role. Tests isolate themselves with fresh UUIDv7 ids, never by
 * truncating.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const postgres = await startPostgres();
  const migrations = await loadMigrations(CORE_MIGRATIONS_DIRECTORY);
  if (!migrations.ok) throw migrations.error;

  await withClient(postgres.adminUrl, async (client) => {
    const report = await runMigrations(client, migrations.value);
    if (!report.ok) throw report.error;
  });

  const appUrl = await createLoginRole(postgres.adminUrl, {
    name: 'je_app_login',
    password: 'je_app_login',
    memberOf: 'je_app',
  });

  project.provide('postgres', { adminUrl: postgres.adminUrl, appUrl });
  return () => postgres.stop();
}
