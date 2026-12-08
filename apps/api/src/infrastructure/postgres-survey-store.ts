import type { Database } from '@je-solar/db';
import { parseEstimatorSettings, type EstimatorSettings, type SettingsId } from '@je-solar/domain';
import type { IdGenerator } from '@je-solar/kernel';
import type { Logger } from '@je-solar/observability';
import { sql } from 'kysely';
import type {
  ActiveSettings,
  InsertIntakeOutcome,
  IntakeStore,
  NewIntake,
  SettingsReader,
} from '../application/ports.js';

/**
 * Reads JE's newest estimator settings. A row the domain rejects is logged and treated as "not
 * configured", so a bad save never shows a customer a wrong price.
 */
export class PostgresSettingsReader implements SettingsReader {
  readonly #db: Database;
  readonly #logger: Logger;

  constructor(db: Database, logger: Logger) {
    this.#db = db;
    this.#logger = logger;
  }

  async active(): Promise<ActiveSettings | null> {
    const row = await this.#db
      .selectFrom('survey.settings')
      .select(['id', 'version', 'estimator'])
      .orderBy('version', 'desc')
      .limit(1)
      .executeTakeFirst();
    if (row === undefined) return null;
    let parsed: ReturnType<typeof parseEstimatorSettings>;
    try {
      parsed = parseEstimatorSettings(row.estimator as unknown as EstimatorSettings);
    } catch (cause) {
      this.#logger.error({ settingsVersion: row.version, cause }, 'estimator settings malformed');
      return null;
    }
    if (!parsed.ok) {
      this.#logger.error(
        { settingsVersion: row.version, field: parsed.error.details?.['field'] },
        'estimator settings invalid',
      );
      return null;
    }
    return { id: row.id as SettingsId, estimator: parsed.value };
  }
}

const REFERENCE_UNIQUE = 'intakes_reference_code_key';

function isReferenceClash(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === '23505' && constraint === REFERENCE_UNIQUE;
}

/** Stores surveys. The id, the reference code and every timestamp come from the service. */
export class PostgresIntakeStore implements IntakeStore {
  readonly #db: Database;
  readonly #ids: IdGenerator;

  constructor(db: Database, ids: IdGenerator) {
    this.#db = db;
    this.#ids = ids;
  }

  async insert(
    intake: NewIntake,
    limit: { dayStart: Date; dailyLimit: number },
  ): Promise<InsertIntakeOutcome> {
    const { submission: s } = intake;
    try {
      return await this.#db.transaction().execute(async (trx) => {
        // One customer's submits run one at a time, so two taps cannot both pass the limit.
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(encode(${intake.customer.hmac}::bytea, 'hex'), 0))`.execute(
          trx,
        );
        const { count } = await trx
          .selectFrom('survey.intakes')
          .select((eb) => eb.fn.countAll<string>().as('count'))
          .where('line_user_hmac', '=', intake.customer.hmac)
          .where('created_at', '>=', limit.dayStart)
          .executeTakeFirstOrThrow();
        if (Number(count) >= limit.dailyLimit) return { kind: 'daily_limit_reached' } as const;

        await trx
          .insertInto('survey.intakes')
          .values({
            id: intake.id,
            reference_code: intake.referenceCode,
            line_user_key_id: intake.customer.sealed.keyId,
            line_user_ciphertext: intake.customer.sealed.ciphertext,
            line_user_hmac: intake.customer.hmac,
            lat: s.location.lat,
            lng: s.location.lng,
            address_note: s.addressNote,
            roof_type: s.roofType,
            daytime_use: s.daytimeUse,
            planned_loads: [...s.plannedLoads],
            battery_interest: s.batteryInterest,
            phase: s.phase,
            usage_kind: s.usage.kind,
            bill_amount_satang: s.usage.kind === 'bill_amount' ? s.usage.amountSatang : null,
            survey_slots: JSON.stringify(s.surveySlots),
            customer_note: s.note,
            source: intake.source,
            consent_version: s.consentVersion,
            consented_at: intake.now,
            estimate: JSON.stringify(intake.estimate),
            settings_id: intake.settingsId,
            created_at: intake.now,
            updated_at: intake.now,
          })
          .execute();
        await trx
          .insertInto('survey.audit_events')
          .values({
            id: this.#ids.next<'AuditEventId'>(),
            occurred_at: intake.now,
            actor_kind: 'customer',
            action: 'intake.submitted',
            subject_id: intake.id,
            details: JSON.stringify({
              usageKind: s.usage.kind,
              estimate: intake.estimate.kind === 'estimate' ? 'shown' : intake.estimate.reason,
              ...(intake.source !== null && { source: intake.source }),
            }),
          })
          .execute();
        return { kind: 'inserted' } as const;
      });
    } catch (error) {
      if (isReferenceClash(error)) return { kind: 'reference_taken' };
      throw error;
    }
  }
}
