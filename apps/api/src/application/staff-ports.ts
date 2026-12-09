import type { EstimatorSettings, IntakeStatus, StaffRole } from '@je-solar/domain';
import type { AppError, Result } from '@je-solar/kernel';
import type { SurveyEstimate } from './ports.js';

/** A signed-in, active staff member (ADR 0003). */
export interface StaffActor {
  readonly id: string;
  readonly label: string;
  readonly role: StaffRole;
}

export interface StaffMember extends StaffActor {
  readonly active: boolean;
  readonly createdAt: Date;
}

export interface NewStaffMember {
  readonly id: string;
  readonly lineUserHmac: Buffer;
  readonly label: string;
  readonly role: StaffRole;
  /** `null` only when added from the server's command line. */
  readonly addedBy: string | null;
  readonly now: Date;
}

export interface StaffPatch {
  readonly label?: string;
  readonly role?: StaffRole;
  readonly active?: boolean;
}

export type AddStaffOutcome = { readonly kind: 'added' } | { readonly kind: 'already_staff' };

export type UpdateStaffOutcome =
  | { readonly kind: 'updated'; readonly member: StaffMember }
  | { readonly kind: 'not_found' }
  /** The change would leave no active manager. */
  | { readonly kind: 'last_manager' }
  /** The acting manager is no longer an active manager. */
  | { readonly kind: 'actor_not_manager' };

/** The allowlist (ADR 0001 §9). Every change writes its audit event in the same transaction. */
export interface StaffDirectory {
  findActive(lineUserHmac: Buffer): Promise<StaffActor | null>;
  list(): Promise<StaffMember[]>;
  add(member: NewStaffMember): Promise<AddStaffOutcome>;
  update(id: string, patch: StaffPatch, actor: StaffActor, now: Date): Promise<UpdateStaffOutcome>;
}

/** A survey in the staff list: no location, notes or identifiers (ADR 0003 §4). */
export interface IntakeSummary {
  readonly id: string;
  readonly referenceCode: string;
  readonly createdAt: Date;
  readonly status: IntakeStatus;
  readonly usageKind: string;
  readonly billAmountSatang: number | null;
  readonly roofType: string;
  readonly estimate: SurveyEstimate;
  readonly source: string | null;
  readonly quoteSatang: number | null;
}

export interface IntakeHistoryEntry {
  readonly at: Date;
  readonly action: string;
  /** The staff member's label, or null for the customer or the system. */
  readonly by: string | null;
  readonly from: IntakeStatus | null;
  readonly to: IntakeStatus | null;
}

export interface IntakeDetail extends IntakeSummary {
  readonly location: { readonly lat: number; readonly lng: number };
  readonly addressNote: string | null;
  readonly daytimeUse: string;
  readonly plannedLoads: readonly string[];
  readonly batteryInterest: string;
  readonly phase: string;
  readonly customerNote: string | null;
  readonly staffNote: string | null;
  readonly consentVersion: string;
  readonly statusChangedAt: Date | null;
  readonly statusChangedBy: string | null;
  readonly history: readonly IntakeHistoryEntry[];
}

export interface IntakeListQuery {
  readonly status: IntakeStatus | null;
  /** Keyset cursor: the id of the last survey on the previous page (ids are UUIDv7). */
  readonly before: string | null;
  readonly limit: number;
}

/** Decides a status change against the survey's current status (the domain's lifecycle). */
export type StatusDecision = (
  current: IntakeStatus,
) => Result<{ readonly status: IntakeStatus; readonly quoteSatang: number | null }, AppError>;

export type ChangeStatusOutcome =
  | { readonly kind: 'changed'; readonly detail: IntakeDetail }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'rejected'; readonly error: AppError };

export interface IntakeReview {
  list(query: IntakeListQuery): Promise<IntakeSummary[]>;
  /** Reads one survey and writes `intake.viewed` in the same transaction. */
  open(referenceCode: string, actor: StaffActor, now: Date): Promise<IntakeDetail | null>;
  /** Locks the survey, applies `decide` to its current status and audits the change. */
  changeStatus(
    referenceCode: string,
    decide: StatusDecision,
    note: { readonly set: boolean; readonly value: string | null },
    actor: StaffActor,
    now: Date,
  ): Promise<ChangeStatusOutcome>;
}

/** One saved version of the brand's estimator figures (ADR 0003 §7). */
export interface SettingsVersion {
  readonly version: number;
  readonly savedAt: Date;
  /** The label of the staff member who saved it. */
  readonly savedBy: string;
}

export interface CurrentSettings extends SettingsVersion {
  /** As stored; `null` when the stored figures no longer pass the domain's checks. */
  readonly estimator: EstimatorSettings | null;
}

export interface NewSettings {
  readonly id: string;
  readonly estimator: EstimatorSettings;
  /** The version the editor started from (`null` for the first); a newer one means a clash. */
  readonly basedOnVersion: number | null;
  readonly actor: StaffActor;
  readonly now: Date;
}

export type SaveSettingsOutcome =
  | { readonly kind: 'saved'; readonly version: number }
  /** Someone saved a newer version since the editor loaded. */
  | { readonly kind: 'stale'; readonly currentVersion: number | null }
  | { readonly kind: 'actor_not_manager' };

/** The estimator settings, append-only: each save is a new version, audited. */
export interface SettingsStore {
  current(): Promise<CurrentSettings | null>;
  history(limit: number): Promise<SettingsVersion[]>;
  save(settings: NewSettings): Promise<SaveSettingsOutcome>;
}
