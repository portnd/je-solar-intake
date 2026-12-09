import { loadConfig, readProcessEnvironment } from '@je-solar/config';
import { createDatabase } from '@je-solar/db';
import { systemClock, uuidV7Generator } from '@je-solar/kernel';
import { StaffService } from '../application/staff-service.js';
import { apiConfigSchema } from '../config.js';
import { AesGcmSealer } from '../infrastructure/aes-gcm-sealer.js';
import {
  PostgresIntakeReview,
  PostgresSettingsStore,
  PostgresStaffDirectory,
} from '../infrastructure/postgres-staff-store.js';
import { runAddStaff } from './add-staff.js';

/** `node dist/cli/add-staff-main.js --code … --label …`, run in the api container. */
const config = loadConfig(apiConfigSchema, readProcessEnvironment());
if (!config.ok) {
  process.stderr.write('invalid configuration\n');
  process.exit(78);
}
const c = config.value;
const db = createDatabase({
  connectionString: c.DATABASE_URL.reveal().href,
  applicationName: 'je-solar-add-staff',
  maxConnections: 1,
  connectionTimeoutMs: 5_000,
  idleTimeoutMs: 1_000,
  statementTimeoutMs: 5_000,
  lockTimeoutMs: 2_000,
  idleInTransactionTimeoutMs: 10_000,
  tls: 'disabled',
});
const staff = new StaffService({
  clock: systemClock,
  ids: uuidV7Generator,
  sealer: new AesGcmSealer(c.SEAL_KEYS.reveal(), c.HMAC_KEY.reveal()),
  directory: new PostgresStaffDirectory(db, uuidV7Generator),
  review: new PostgresIntakeReview(db, uuidV7Generator),
  settings: new PostgresSettingsStore(db, uuidV7Generator),
});
const code = await runAddStaff(staff, process.argv.slice(2), (line) => {
  process.stdout.write(`${line}\n`);
});
await db.destroy();
process.exit(code);
