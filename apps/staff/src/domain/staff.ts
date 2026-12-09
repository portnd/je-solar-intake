import type {
  BatteryInterest,
  DaytimeUse,
  ElectricalPhase,
  Estimate,
  EstimatorSettings,
  IntakeStatus,
  PlannedLoad,
  RoofType,
  StaffRole,
  UsageKind,
} from '@je-solar/domain/contract';

/** What the staff API returns and takes (docs/api.md, "Staff API v1"). Plain data, no I/O. */

/** `GET /v1/staff/me`: a staff member, or someone who must send their code to a manager. */
export type StaffMe =
  | {
      readonly kind: 'staff';
      readonly id: string;
      readonly label: string;
      readonly role: StaffRole;
    }
  | { readonly kind: 'not_staff'; readonly enrolmentCode: string };

export type SignedInStaff = Extract<StaffMe, { kind: 'staff' }>;

/**
 * No number for this survey. `not_configured` is the API's (JE has not set its figures); unknown
 * future reasons are kept as text and read the same way.
 */
export interface EstimateUnavailableResult {
  readonly kind: 'unavailable';
  readonly reason: string;
}

export type EstimateResult = Estimate | EstimateUnavailableResult;

/** One row of the list: no location, notes or identifiers (ADR 0003 §4). */
export interface IntakeSummary {
  readonly referenceCode: string;
  /** ISO 8601 instant (UTC). */
  readonly createdAt: string;
  readonly status: IntakeStatus;
  readonly usageKind: UsageKind;
  readonly billAmountSatang: number | null;
  readonly roofType: RoofType;
  readonly estimate: EstimateResult;
  readonly source: string | null;
  readonly quoteSatang: number | null;
}

export interface IntakePage {
  readonly items: readonly IntakeSummary[];
  /** Pass as `before` for the next page; `null` on the last page. */
  readonly nextCursor: string | null;
}

export interface IntakeHistoryEntry {
  readonly at: string;
  /** `intake.submitted` or `intake.status_changed`; others are shown as a plain change. */
  readonly action: string;
  /** The staff member's label; `null` for the customer or the system. */
  readonly by: string | null;
  readonly from: IntakeStatus | null;
  readonly to: IntakeStatus | null;
}

/** Opening a survey: every answer, the pin and the notes. The API audits each read. */
export interface IntakeDetail extends IntakeSummary {
  readonly location: { readonly lat: number; readonly lng: number };
  readonly addressNote: string | null;
  readonly daytimeUse: DaytimeUse;
  readonly plannedLoads: readonly PlannedLoad[];
  readonly batteryInterest: BatteryInterest;
  readonly phase: ElectricalPhase;
  readonly customerNote: string | null;
  readonly staffNote: string | null;
  readonly consentVersion: string;
  readonly statusChangedAt: string | null;
  readonly statusChangedBy: string | null;
  readonly history: readonly IntakeHistoryEntry[];
}

export interface IntakeListQuery {
  readonly status?: IntakeStatus | undefined;
  readonly before?: string | undefined;
}

/**
 * Body of `POST /v1/staff/intakes/:reference/status`. A missing `note` leaves the staff note as
 * it is; `null` clears it.
 */
export interface StatusChangeRequest {
  readonly status: IntakeStatus;
  readonly quoteSatang?: number;
  readonly note?: string | null;
}

export interface StaffMember {
  readonly id: string;
  readonly label: string;
  readonly role: StaffRole;
  readonly active: boolean;
  readonly createdAt: string;
}

export interface NewStaffMember {
  readonly code: string;
  readonly label: string;
  readonly role: StaffRole;
}

export interface StaffMemberPatch {
  readonly label?: string;
  readonly role?: StaffRole;
  readonly active?: boolean;
}

/** One saved version of the estimator settings (`GET /v1/staff/settings`). */
export interface SettingsVersion {
  readonly version: number;
  /** ISO 8601 instant (UTC). */
  readonly savedAt: string;
  /** The manager's label. */
  readonly savedBy: string;
}

/**
 * The settings in use and the recent versions, newest first. `estimator` is `null` when the
 * stored figures no longer pass the domain's checks; `current` is `null` before the first save.
 */
export interface SettingsView {
  readonly current: (SettingsVersion & { readonly estimator: EstimatorSettings | null }) | null;
  readonly history: readonly SettingsVersion[];
}

/** The API's cap on the staff note (docs/api.md), counted in code points as the API does. */
export const MAX_STAFF_NOTE_CHARS = 2000;

/** Enrolment codes are 43 base64url characters (the HMAC of a LINE user id, ADR 0003 §3). */
export const ENROLMENT_CODE = /^[A-Za-z0-9_-]{43}$/u;

/** Text length as the API counts it: code points, so Thai combining marks count one each. */
export function textLength(value: string): number {
  return Array.from(value).length;
}
