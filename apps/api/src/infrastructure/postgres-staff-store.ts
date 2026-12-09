import type { Database } from '@je-solar/db';
import {
  parseEstimatorSettings,
  type EstimatorSettings,
  type IntakeStatus,
  type StaffRole,
} from '@je-solar/domain';
import type { IdGenerator } from '@je-solar/kernel';
import { sql, type Kysely } from 'kysely';
import type { SurveyEstimate } from '../application/ports.js';
import type {
  AddStaffOutcome,
  ChangeStatusOutcome,
  CurrentSettings,
  IntakeDetail,
  IntakeHistoryEntry,
  IntakeListQuery,
  IntakeReview,
  IntakeSummary,
  NewSettings,
  NewStaffMember,
  SaveSettingsOutcome,
  SettingsStore,
  SettingsVersion,
  StaffActor,
  StaffDirectory,
  StaffMember,
  StaffPatch,
  StatusDecision,
  UpdateStaffOutcome,
} from '../application/staff-ports.js';

/** The pool or a transaction on it (a Kysely transaction is a Kysely instance). */
type Db = Database extends Kysely<infer T> ? Kysely<T> : never;

/** Serialises allowlist changes, so two managers cannot remove the last manager at once. */
const STAFF_LOCK = sql`SELECT pg_advisory_xact_lock(hashtextextended('je-solar:survey.staff', 0))`;

/** Serialises settings saves, so two editors cannot both build on the same version. */
const SETTINGS_LOCK = sql`SELECT pg_advisory_xact_lock(hashtextextended('je-solar:survey.settings', 0))`;

const toNumber = (value: string | number | null): number | null =>
  value === null ? null : Number(value);

function toMember(row: {
  id: string;
  label: string;
  role: string;
  active: boolean;
  created_at: Date;
}): StaffMember {
  return {
    id: row.id,
    label: row.label,
    role: row.role as StaffRole,
    active: row.active,
    createdAt: row.created_at,
  };
}

/** The staff allowlist (ADR 0001 §9, ADR 0003). */
export class PostgresStaffDirectory implements StaffDirectory {
  readonly #db: Database;
  readonly #ids: IdGenerator;

  constructor(db: Database, ids: IdGenerator) {
    this.#db = db;
    this.#ids = ids;
  }

  async findActive(lineUserHmac: Buffer): Promise<StaffActor | null> {
    const row = await this.#db
      .selectFrom('survey.staff')
      .select(['id', 'label', 'role'])
      .where('line_user_hmac', '=', lineUserHmac)
      .where('active', '=', true)
      .executeTakeFirst();
    return row === undefined ? null : { id: row.id, label: row.label, role: row.role as StaffRole };
  }

  async list(): Promise<StaffMember[]> {
    const rows = await this.#db
      .selectFrom('survey.staff')
      .select(['id', 'label', 'role', 'active', 'created_at'])
      .orderBy('active', 'desc')
      .orderBy('created_at', 'asc')
      .execute();
    return rows.map(toMember);
  }

  async add(member: NewStaffMember): Promise<AddStaffOutcome> {
    return this.#db.transaction().execute(async (trx) => {
      await STAFF_LOCK.execute(trx);
      const inserted = await trx
        .insertInto('survey.staff')
        .values({
          id: member.id,
          line_user_hmac: member.lineUserHmac,
          label: member.label,
          role: member.role,
          added_by: member.addedBy,
          created_at: member.now,
          updated_at: member.now,
        })
        .onConflict((oc) => oc.column('line_user_hmac').doNothing())
        .returning('id')
        .executeTakeFirst();
      if (inserted === undefined) return { kind: 'already_staff' } as const;
      await trx
        .insertInto('survey.audit_events')
        .values({
          id: this.#ids.next<'AuditEventId'>(),
          occurred_at: member.now,
          actor_kind: member.addedBy === null ? 'system' : 'staff',
          actor_staff: member.addedBy,
          action: 'staff.added',
          subject_id: member.id,
          details: JSON.stringify({ role: member.role }),
        })
        .execute();
      return { kind: 'added' } as const;
    });
  }

  async update(
    id: string,
    patch: StaffPatch,
    actor: StaffActor,
    now: Date,
  ): Promise<UpdateStaffOutcome> {
    return this.#db.transaction().execute(async (trx) => {
      await STAFF_LOCK.execute(trx);
      const acting = await trx
        .selectFrom('survey.staff')
        .select('id')
        .where('id', '=', actor.id)
        .where('active', '=', true)
        .where('role', '=', 'manager')
        .executeTakeFirst();
      if (acting === undefined) return { kind: 'actor_not_manager' } as const;

      const target = await trx
        .selectFrom('survey.staff')
        .select(['id', 'label', 'role', 'active', 'created_at'])
        .where('id', '=', id)
        .executeTakeFirst();
      if (target === undefined) return { kind: 'not_found' } as const;

      const role = patch.role ?? (target.role as StaffRole);
      const active = patch.active ?? target.active;
      const wasManager = target.active && target.role === 'manager';
      if (wasManager && (role !== 'manager' || !active)) {
        const { count } = await trx
          .selectFrom('survey.staff')
          .select((eb) => eb.fn.countAll<string>().as('count'))
          .where('active', '=', true)
          .where('role', '=', 'manager')
          .where('id', '!=', id)
          .executeTakeFirstOrThrow();
        if (Number(count) === 0) return { kind: 'last_manager' } as const;
      }

      const updated = await trx
        .updateTable('survey.staff')
        .set({ label: patch.label ?? target.label, role, active })
        .where('id', '=', id)
        .returning(['id', 'label', 'role', 'active', 'created_at'])
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('survey.audit_events')
        .values({
          id: this.#ids.next<'AuditEventId'>(),
          occurred_at: now,
          actor_kind: 'staff',
          actor_staff: actor.id,
          action: 'staff.updated',
          subject_id: id,
          details: JSON.stringify({ fields: Object.keys(patch).sort(), role, active }),
        })
        .execute();
      return { kind: 'updated', member: toMember(updated) } as const;
    });
  }
}

const SUMMARY_COLUMNS = [
  'i.id',
  'i.reference_code',
  'i.created_at',
  'i.status',
  'i.usage_kind',
  'i.bill_amount_satang',
  'i.roof_type',
  'i.estimate',
  'i.source',
  'i.quote_satang',
] as const;

interface SummaryRow {
  id: string;
  reference_code: string;
  created_at: Date;
  status: string;
  usage_kind: string;
  bill_amount_satang: string | null;
  roof_type: string;
  estimate: unknown;
  source: string | null;
  quote_satang: string | null;
}

function toSummary(row: SummaryRow): IntakeSummary {
  return {
    id: row.id,
    referenceCode: row.reference_code,
    createdAt: row.created_at,
    status: row.status as IntakeStatus,
    usageKind: row.usage_kind,
    billAmountSatang: toNumber(row.bill_amount_satang),
    roofType: row.roof_type,
    // Written by the service from the same type; the column check keeps it an object.
    estimate: row.estimate as SurveyEstimate,
    source: row.source,
    quoteSatang: toNumber(row.quote_satang),
  };
}

/** Staff reads and status changes on surveys (ADR 0003 §4). */
export class PostgresIntakeReview implements IntakeReview {
  readonly #db: Database;
  readonly #ids: IdGenerator;

  constructor(db: Database, ids: IdGenerator) {
    this.#db = db;
    this.#ids = ids;
  }

  async list(query: IntakeListQuery): Promise<IntakeSummary[]> {
    let select = this.#db.selectFrom('survey.intakes as i').select(SUMMARY_COLUMNS);
    if (query.status !== null) select = select.where('i.status', '=', query.status);
    if (query.before !== null) select = select.where('i.id', '<', query.before);
    const rows = await select.orderBy('i.id', 'desc').limit(query.limit).execute();
    return rows.map(toSummary);
  }

  async open(referenceCode: string, actor: StaffActor, now: Date): Promise<IntakeDetail | null> {
    return this.#db.transaction().execute(async (trx) => {
      const detail = await this.#detail(trx, referenceCode);
      if (detail === null) return null;
      await this.#audit(trx, actor, 'intake.viewed', detail.id, {}, now);
      return detail;
    });
  }

  async changeStatus(
    referenceCode: string,
    decide: StatusDecision,
    note: { readonly set: boolean; readonly value: string | null },
    actor: StaffActor,
    now: Date,
  ): Promise<ChangeStatusOutcome> {
    return this.#db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('survey.intakes')
        .select(['id', 'status'])
        .where('reference_code', '=', referenceCode)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined) return { kind: 'not_found' } as const;
      const from = row.status as IntakeStatus;
      const decision = decide(from);
      if (!decision.ok) return { kind: 'rejected', error: decision.error } as const;
      const { status, quoteSatang } = decision.value;
      await trx
        .updateTable('survey.intakes')
        .set({
          status,
          status_changed_by: actor.id,
          status_changed_at: now,
          // A won (or lost) survey keeps the quote it was given.
          ...(quoteSatang !== null && { quote_satang: quoteSatang }),
          ...(note.set && { staff_note: note.value }),
        })
        .where('id', '=', row.id)
        .execute();
      await this.#audit(
        trx,
        actor,
        'intake.status_changed',
        row.id,
        { from, to: status, ...(quoteSatang !== null && { quoted: true }) },
        now,
      );
      const detail = await this.#detail(trx, referenceCode);
      /* c8 ignore next -- the row is locked by this transaction */
      if (detail === null) throw new Error('Survey vanished inside its own transaction');
      return { kind: 'changed', detail } as const;
    });
  }

  async #detail(trx: Db, referenceCode: string): Promise<IntakeDetail | null> {
    const row = await trx
      .selectFrom('survey.intakes as i')
      .leftJoin('survey.staff as s', 's.id', 'i.status_changed_by')
      .select([
        ...SUMMARY_COLUMNS,
        'i.lat',
        'i.lng',
        'i.address_note',
        'i.daytime_use',
        'i.planned_loads',
        'i.battery_interest',
        'i.phase',
        'i.customer_note',
        'i.staff_note',
        'i.consent_version',
        'i.status_changed_at',
        's.label as status_changed_by_label',
      ])
      .where('i.reference_code', '=', referenceCode)
      .executeTakeFirst();
    if (row === undefined) return null;
    const events = await trx
      .selectFrom('survey.audit_events as a')
      .leftJoin('survey.staff as s', 's.id', 'a.actor_staff')
      .select(['a.occurred_at', 'a.action', 'a.details', 's.label'])
      .where('a.subject_id', '=', row.id)
      .where('a.action', 'in', ['intake.submitted', 'intake.status_changed'])
      .orderBy('a.occurred_at', 'asc')
      .orderBy('a.id', 'asc')
      .execute();
    const history: IntakeHistoryEntry[] = events.map((event) => {
      const details = (event.details ?? {}) as { from?: string; to?: string };
      return {
        at: event.occurred_at,
        action: event.action,
        by: event.label,
        from: (details.from as IntakeStatus | undefined) ?? null,
        to: (details.to as IntakeStatus | undefined) ?? null,
      };
    });
    return {
      ...toSummary(row),
      location: { lat: Number(row.lat), lng: Number(row.lng) },
      addressNote: row.address_note,
      daytimeUse: row.daytime_use,
      plannedLoads: row.planned_loads,
      batteryInterest: row.battery_interest,
      phase: row.phase,
      customerNote: row.customer_note,
      staffNote: row.staff_note,
      consentVersion: row.consent_version,
      statusChangedAt: row.status_changed_at,
      statusChangedBy: row.status_changed_by_label,
      history,
    };
  }

  async #audit(
    trx: Db,
    actor: StaffActor,
    action: string,
    subjectId: string,
    details: Record<string, unknown>,
    now: Date,
  ): Promise<void> {
    await trx
      .insertInto('survey.audit_events')
      .values({
        id: this.#ids.next<'AuditEventId'>(),
        occurred_at: now,
        actor_kind: 'staff',
        actor_staff: actor.id,
        action,
        subject_id: subjectId,
        details: JSON.stringify(details),
      })
      .execute();
  }
}

/** The estimator settings for the staff pages: append-only versions, each save audited. */
export class PostgresSettingsStore implements SettingsStore {
  readonly #db: Db;
  readonly #ids: IdGenerator;

  constructor(db: Db, ids: IdGenerator) {
    this.#db = db;
    this.#ids = ids;
  }

  async current(): Promise<CurrentSettings | null> {
    const row = await this.#versions(this.#db)
      .select('settings.estimator')
      .limit(1)
      .executeTakeFirst();
    if (row === undefined) return null;
    return {
      version: Number(row.version),
      savedAt: row.created_at,
      savedBy: row.label,
      estimator: storedEstimator(row.estimator),
    };
  }

  async history(limit: number): Promise<SettingsVersion[]> {
    const rows = await this.#versions(this.#db).limit(limit).execute();
    return rows.map((row) => ({
      version: Number(row.version),
      savedAt: row.created_at,
      savedBy: row.label,
    }));
  }

  async save(settings: NewSettings): Promise<SaveSettingsOutcome> {
    return this.#db.transaction().execute(async (trx) => {
      await SETTINGS_LOCK.execute(trx);
      const acting = await trx
        .selectFrom('survey.staff')
        .select('id')
        .where('id', '=', settings.actor.id)
        .where('active', '=', true)
        .where('role', '=', 'manager')
        .executeTakeFirst();
      if (acting === undefined) return { kind: 'actor_not_manager' } as const;
      const latest = await trx
        .selectFrom('survey.settings')
        .select(['version', 'pea_lookup_enabled'])
        .orderBy('version', 'desc')
        .limit(1)
        .executeTakeFirst();
      const currentVersion = latest === undefined ? null : Number(latest.version);
      if (currentVersion !== settings.basedOnVersion) {
        return { kind: 'stale', currentVersion } as const;
      }
      const version = (currentVersion ?? 0) + 1;
      await trx
        .insertInto('survey.settings')
        .values({
          id: settings.id,
          version,
          estimator: JSON.stringify(settings.estimator),
          // Not edited here (the PEA lookup is not built yet): carried over as it was.
          pea_lookup_enabled: latest?.pea_lookup_enabled ?? false,
          created_by: settings.actor.id,
          created_at: settings.now,
        })
        .execute();
      await trx
        .insertInto('survey.audit_events')
        .values({
          id: this.#ids.next<'AuditEventId'>(),
          occurred_at: settings.now,
          actor_kind: 'staff',
          actor_staff: settings.actor.id,
          action: 'settings.saved',
          subject_id: settings.id,
          details: JSON.stringify({ version }),
        })
        .execute();
      return { kind: 'saved', version } as const;
    });
  }

  #versions(db: Db) {
    return db
      .selectFrom('survey.settings as settings')
      .innerJoin('survey.staff as staff', 'staff.id', 'settings.created_by')
      .select(['settings.version', 'settings.created_at', 'staff.label'])
      .orderBy('settings.version', 'desc');
  }
}

/** Stored figures as the domain accepts them; a bad row shows as `null`, never as figures. */
function storedEstimator(value: unknown): EstimatorSettings | null {
  try {
    const parsed = parseEstimatorSettings(value as EstimatorSettings);
    return parsed.ok ? parsed.value : null;
  } catch {
    return null;
  }
}
