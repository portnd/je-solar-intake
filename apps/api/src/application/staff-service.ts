import {
  INTAKE_STATUSES,
  changeStatus,
  enrolmentCodeFor,
  hasRole,
  normaliseReferenceCode,
  parseEnrolmentCode,
  parseEstimatorSettings,
  parseStaffLabel,
  parseStaffRole,
  type EstimatorSettings,
  type IntakeStatus,
  type StaffRole,
} from '@je-solar/domain';
import { AppError, err, ok, type Clock, type IdGenerator, type Result } from '@je-solar/kernel';
import type { CustomerSealer, VerifiedCustomer } from './ports.js';
import type {
  CurrentSettings,
  IntakeDetail,
  IntakeReview,
  IntakeSummary,
  StaffActor,
  StaffDirectory,
  StaffMember,
  SettingsStore,
  SettingsVersion,
  StaffPatch,
} from './staff-ports.js';

export interface StaffServiceDependencies {
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly sealer: CustomerSealer;
  readonly directory: StaffDirectory;
  readonly review: IntakeReview;
  readonly settings: SettingsStore;
}

export interface SettingsView {
  readonly current: CurrentSettings | null;
  readonly history: SettingsVersion[];
}

export const SETTINGS_HISTORY_SIZE = 20;

/** Who is signed in: an active staff member, or a person with the code to send a manager. */
export type SignedIn =
  | { readonly kind: 'staff'; readonly actor: StaffActor }
  | { readonly kind: 'not_staff'; readonly enrolmentCode: string };

export interface IntakePage {
  readonly items: IntakeSummary[];
  readonly nextCursor: string | null;
}

export const STAFF_PAGE_SIZE = 50;
export const MAX_STAFF_NOTE_CHARS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

const invalid = (field: string, reason: string): AppError =>
  new AppError('VALIDATION_FAILED', `Invalid request: ${reason}`, { details: { field, reason } });
const notFound = (what: string): AppError => new AppError('NOT_FOUND', `${what} not found`);
const forbidden = (reason: string): AppError =>
  new AppError('FORBIDDEN', reason, { details: { reason } });

function parseStatus(value: string, field: string): Result<IntakeStatus, AppError> {
  const status = INTAKE_STATUSES.find((s) => s === value);
  return status === undefined ? err(invalid(field, 'unknown status')) : ok(status);
}

function parseNote(value: string | null): Result<string | null, AppError> {
  if (value === null) return ok(null);
  const note = value.replaceAll('\r\n', '\n').trim();
  if (note === '') return ok(null);
  if (Array.from(note).length > MAX_STAFF_NOTE_CHARS) {
    return err(invalid('note', `at most ${String(MAX_STAFF_NOTE_CHARS)} characters`));
  }
  return ok(note);
}

/**
 * The staff pages' use cases (ADR 0003). Sign-in maps a verified LINE user to the allowlist;
 * the routes check roles, and this service re-checks them so a wiring slip cannot widen access.
 */
export class StaffService {
  readonly #deps: StaffServiceDependencies;

  constructor(deps: StaffServiceDependencies) {
    this.#deps = deps;
  }

  async signIn(user: VerifiedCustomer): Promise<SignedIn> {
    const hmac = this.#deps.sealer.hmac(user.lineUserId);
    const actor = await this.#deps.directory.findActive(hmac);
    return actor === null
      ? { kind: 'not_staff', enrolmentCode: enrolmentCodeFor(hmac) }
      : { kind: 'staff', actor };
  }

  async listIntakes(
    actor: StaffActor,
    query: { status?: string | undefined; before?: string | undefined },
  ): Promise<Result<IntakePage, AppError>> {
    const allowed = this.#require(actor, 'viewer');
    if (!allowed.ok) return allowed;
    let status: IntakeStatus | null = null;
    if (query.status !== undefined) {
      const parsed = parseStatus(query.status, 'status');
      if (!parsed.ok) return parsed;
      status = parsed.value;
    }
    if (query.before !== undefined && !UUID.test(query.before)) {
      return err(invalid('before', 'not a cursor'));
    }
    // One extra row says whether there is a next page without a count query.
    const rows = await this.#deps.review.list({
      status,
      before: query.before ?? null,
      limit: STAFF_PAGE_SIZE + 1,
    });
    const items = rows.slice(0, STAFF_PAGE_SIZE);
    const last = items.at(-1);
    return ok({
      items,
      nextCursor: rows.length > STAFF_PAGE_SIZE && last !== undefined ? last.id : null,
    });
  }

  async openIntake(actor: StaffActor, reference: string): Promise<Result<IntakeDetail, AppError>> {
    const allowed = this.#require(actor, 'viewer');
    if (!allowed.ok) return allowed;
    const code = normaliseReferenceCode(reference);
    if (code === null) return err(notFound('Survey'));
    const detail = await this.#deps.review.open(code, actor, this.#deps.clock.now());
    return detail === null ? err(notFound('Survey')) : ok(detail);
  }

  async changeIntakeStatus(
    actor: StaffActor,
    reference: string,
    request: {
      readonly status: string;
      readonly quoteSatang?: number | null | undefined;
      readonly note?: string | null | undefined;
    },
  ): Promise<Result<IntakeDetail, AppError>> {
    const allowed = this.#require(actor, 'manager');
    if (!allowed.ok) return allowed;
    const code = normaliseReferenceCode(reference);
    if (code === null) return err(notFound('Survey'));
    const to = parseStatus(request.status, 'status');
    if (!to.ok) return to;
    const note = parseNote(request.note ?? null);
    if (!note.ok) return note;
    const outcome = await this.#deps.review.changeStatus(
      code,
      (current) =>
        changeStatus(current, { to: to.value, quoteSatang: request.quoteSatang ?? null }),
      { set: request.note !== undefined, value: note.value },
      actor,
      this.#deps.clock.now(),
    );
    switch (outcome.kind) {
      case 'changed':
        return ok(outcome.detail);
      case 'not_found':
        return err(notFound('Survey'));
      case 'rejected':
        return err(outcome.error);
    }
  }

  async listStaff(actor: StaffActor): Promise<Result<StaffMember[], AppError>> {
    const allowed = this.#require(actor, 'manager');
    if (!allowed.ok) return allowed;
    return ok(await this.#deps.directory.list());
  }

  async addStaff(
    actor: StaffActor | null,
    request: { readonly code: string; readonly label: string; readonly role: string },
  ): Promise<Result<StaffMember[], AppError>> {
    if (actor !== null) {
      const allowed = this.#require(actor, 'manager');
      if (!allowed.ok) return allowed;
    }
    const hmac = parseEnrolmentCode(request.code);
    if (!hmac.ok) return hmac;
    const label = parseStaffLabel(request.label);
    if (!label.ok) return label;
    const role = parseStaffRole(request.role);
    if (!role.ok) return role;
    const outcome = await this.#deps.directory.add({
      id: this.#deps.ids.next<'StaffId'>(),
      lineUserHmac: hmac.value,
      label: label.value,
      role: role.value,
      addedBy: actor?.id ?? null,
      now: this.#deps.clock.now(),
    });
    if (outcome.kind === 'already_staff') {
      return err(
        new AppError('CONFLICT', 'Already on the staff list', {
          details: { reason: 'already_staff' },
        }),
      );
    }
    return ok(await this.#deps.directory.list());
  }

  async updateStaff(
    actor: StaffActor,
    id: string,
    request: {
      readonly label?: string | undefined;
      readonly role?: string | undefined;
      readonly active?: boolean | undefined;
    },
  ): Promise<Result<StaffMember, AppError>> {
    const allowed = this.#require(actor, 'manager');
    if (!allowed.ok) return allowed;
    if (!UUID.test(id)) return err(notFound('Staff member'));
    if (id === actor.id && (request.role !== undefined || request.active !== undefined)) {
      return err(forbidden('cannot_change_own_access'));
    }
    const patch: { label?: string; role?: StaffRole; active?: boolean } = {};
    if (request.label !== undefined) {
      const label = parseStaffLabel(request.label);
      if (!label.ok) return label;
      patch.label = label.value;
    }
    if (request.role !== undefined) {
      const role = parseStaffRole(request.role);
      if (!role.ok) return role;
      patch.role = role.value;
    }
    if (request.active !== undefined) patch.active = request.active;
    if (Object.keys(patch).length === 0) return err(invalid('body', 'nothing to change'));
    const outcome = await this.#deps.directory.update(
      id,
      patch satisfies StaffPatch,
      actor,
      this.#deps.clock.now(),
    );
    switch (outcome.kind) {
      case 'updated':
        return ok(outcome.member);
      case 'not_found':
        return err(notFound('Staff member'));
      case 'last_manager':
        return err(
          new AppError('CONFLICT', 'Would leave no active manager', {
            details: { reason: 'last_manager' },
          }),
        );
      case 'actor_not_manager':
        return err(forbidden('not_manager'));
    }
  }

  /** The figures in use and who saved the recent versions (managers only: ADR 0003 §7). */
  async getSettings(actor: StaffActor): Promise<Result<SettingsView, AppError>> {
    const allowed = this.#require(actor, 'manager');
    if (!allowed.ok) return allowed;
    const [current, history] = await Promise.all([
      this.#deps.settings.current(),
      this.#deps.settings.history(SETTINGS_HISTORY_SIZE),
    ]);
    return ok({ current, history });
  }

  /**
   * Saves the figures as a new version once the domain accepts them. Estimates use the newest
   * version from the next request on; old surveys keep the version they were priced with.
   */
  async saveSettings(
    actor: StaffActor,
    input: { readonly basedOnVersion: number | null; readonly estimator: EstimatorSettings },
  ): Promise<Result<{ readonly version: number }, AppError>> {
    const allowed = this.#require(actor, 'manager');
    if (!allowed.ok) return allowed;
    const parsed = parseEstimatorSettings(input.estimator);
    if (!parsed.ok) return parsed;
    const outcome = await this.#deps.settings.save({
      id: this.#deps.ids.next<'SettingsId'>(),
      estimator: parsed.value,
      basedOnVersion: input.basedOnVersion,
      actor,
      now: this.#deps.clock.now(),
    });
    switch (outcome.kind) {
      case 'saved':
        return ok({ version: outcome.version });
      case 'stale':
        return err(
          new AppError('CONFLICT', 'The settings changed since they were loaded', {
            details: { reason: 'settings_changed', currentVersion: outcome.currentVersion },
          }),
        );
      case 'actor_not_manager':
        return err(forbidden('not_manager'));
    }
  }

  #require(actor: StaffActor, needed: StaffRole): Result<true, AppError> {
    return hasRole(actor.role, needed) ? ok(true) : err(forbidden(`needs_${needed}`));
  }
}
