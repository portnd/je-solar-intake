import {
  MAX_ADDRESS_NOTE_CHARS,
  MAX_CUSTOMER_NOTE_CHARS,
  MAX_SURVEY_SLOTS,
  parseIntakeSubmission,
  parseLocation,
  type BatteryInterest,
  type DaytimeUse,
  type ElectricalPhase,
  type Location,
  type PlannedLoad,
  type RoofType,
  type SurveySlot,
} from '@je-solar/domain/contract';
import { parseBillBaht } from './money.ts';
import type { EstimateRequest, IntakeBody, SurveyConfig, UsageBody } from './survey.ts';

/**
 * The survey as the customer fills it in, one screen per step. It lives in memory only: a reload
 * starts again, so nothing personal is left in the phone's storage.
 */

export const STEPS = [
  'consent',
  'location',
  'roof',
  'usage',
  'household',
  'estimate',
  'schedule',
  'confirm',
] as const;
export type Step = (typeof STEPS)[number];

/** `bill_photo`: the customer sends the bill in the LINE chat after submitting (ADR 0001 §6). */
export type UsageChoice = 'bill_amount' | 'bill_photo' | 'unsure';

export interface SurveyDraft {
  readonly consent: boolean;
  /** `null` until the customer moves the map or uses their position. */
  readonly location: Location | null;
  readonly addressNote: string;
  readonly roofType: RoofType | null;
  readonly phase: ElectricalPhase | null;
  readonly usageKind: UsageChoice | null;
  /** As typed, so the input keeps what the customer sees. */
  readonly billBaht: string;
  readonly daytimeUse: DaytimeUse | null;
  readonly plannedLoads: readonly PlannedLoad[];
  readonly batteryInterest: BatteryInterest | null;
  /**
   * The free estimate needs no visit (ADR 0001 §8, amended 2026-12-09). `true` once the customer
   * asks for a site visit on the estimate step; only then is the schedule step shown and sent.
   */
  readonly wantsVisit: boolean;
  readonly surveySlots: readonly SurveySlot[];
  readonly note: string;
}

export const EMPTY_DRAFT: SurveyDraft = {
  consent: false,
  location: null,
  addressNote: '',
  roofType: null,
  phase: null,
  usageKind: null,
  billBaht: '',
  daytimeUse: null,
  plannedLoads: [],
  batteryInterest: null,
  wantsVisit: false,
  surveySlots: [],
  note: '',
};

/** The steps this customer walks: the schedule only when they asked for a visit. */
export function stepsFor(draft: SurveyDraft): readonly Step[] {
  return draft.wantsVisit ? STEPS : STEPS.filter((step) => step !== 'schedule');
}

/** The step after `step` on this customer's path (the last step stays put). */
export function stepAfter(step: Step, draft: SurveyDraft): Step {
  const steps = stepsFor(draft);
  return steps[steps.indexOf(step) + 1] ?? step;
}

/** The step before `step` on this customer's path (the first step stays put). */
export function stepBefore(step: Step, draft: SurveyDraft): Step {
  const steps = stepsFor(draft);
  return steps[Math.max(0, steps.indexOf(step) - 1)] ?? 'consent';
}

/** Every field that can carry a message, in screen order. */
export const FIELD_KEYS = [
  'consent',
  'location',
  'addressNote',
  'roofType',
  'phase',
  'usage',
  'billBaht',
  'daytimeUse',
  'plannedLoads',
  'batteryInterest',
  'surveySlots',
  'note',
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export type FieldErrors = Partial<Record<FieldKey, string>>;

/** The first field with a message, in screen order. */
export function firstError(
  errors: FieldErrors,
): { readonly field: FieldKey; readonly message: string } | null {
  for (const field of FIELD_KEYS) {
    const message = errors[field];
    if (message !== undefined) return { field, message };
  }
  return null;
}

export const FIELD_STEP: Readonly<Record<FieldKey, Step>> = {
  consent: 'consent',
  location: 'location',
  addressNote: 'location',
  roofType: 'roof',
  phase: 'roof',
  usage: 'usage',
  billBaht: 'usage',
  daytimeUse: 'usage',
  plannedLoads: 'household',
  batteryInterest: 'household',
  surveySlots: 'schedule',
  note: 'schedule',
};

export const MESSAGES = {
  consent: 'กรุณาติ๊กยินยอมก่อนเริ่ม',
  locationMissing: 'กรุณาเลื่อนแผนที่ให้หมุดอยู่บนหลังคาบ้านของคุณ',
  locationOutside: 'ตำแหน่งนี้อยู่นอกประเทศไทย กรุณาเลื่อนหมุดให้อยู่บนบ้านของคุณ',
  addressNote: `รายละเอียดที่อยู่ยาวได้ไม่เกิน ${String(MAX_ADDRESS_NOTE_CHARS)} ตัวอักษร`,
  roofType: 'กรุณาเลือกประเภทหลังคา',
  phase: 'กรุณาเลือกระบบไฟของบ้าน',
  usage: 'กรุณาเลือกวิธีบอกค่าไฟของบ้าน',
  billEmpty: 'กรุณาเลื่อนแถบหรือพิมพ์ค่าไฟต่อเดือนโดยประมาณ',
  billNotWhole: 'กรอกเป็นจำนวนเงินเต็มบาท เช่น 2500',
  billRange: 'ค่าไฟต้องอยู่ระหว่าง 1 ถึง 1,000,000 บาท',
  daytimeUse: 'กรุณาเลือกการใช้ไฟช่วงกลางวัน',
  plannedLoads: 'กรุณาตรวจสอบแผนการใช้ไฟอีกครั้ง',
  batteryInterest: 'กรุณาเลือกความสนใจแบตเตอรี่',
  surveySlots: 'กรุณาเลือกวันและช่วงเวลาที่สะดวกอย่างน้อย 1 ช่วง',
  surveySlotsInvalid: 'วันที่เลือกไม่อยู่ในช่วงที่นัดได้ กรุณาเลือกใหม่',
  note: `หมายเหตุยาวได้ไม่เกิน ${String(MAX_CUSTOMER_NOTE_CHARS)} ตัวอักษร`,
  consentOutdated: 'ข้อความยินยอมมีการปรับปรุง กรุณาปิดแล้วเปิดหน้านี้ใหม่',
} as const;

/** Six decimals (about 11 cm), the API's precision. */
export function roundCoordinate(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Length as PostgreSQL and the domain count it: code points, after trimming. */
export function textLength(value: string): number {
  return Array.from(value.trim()).length;
}

/** The most slots a customer may pick: the API's number, never above the contract's. */
export function maxSlots(config: SurveyConfig): number {
  return Math.max(1, Math.min(config.maxSurveySlots, MAX_SURVEY_SLOTS));
}

function usageErrors(draft: SurveyDraft): FieldErrors {
  if (draft.usageKind === null) return { usage: MESSAGES.usage };
  if (draft.usageKind !== 'bill_amount') return {};
  const bill = parseBillBaht(draft.billBaht);
  if (bill.ok) return {};
  switch (bill.reason) {
    case 'empty':
      return { billBaht: MESSAGES.billEmpty };
    case 'not_whole':
      return { billBaht: MESSAGES.billNotWhole };
    case 'out_of_range':
      return { billBaht: MESSAGES.billRange };
  }
}

/** What stops the customer leaving a step; an empty object means they may go on. */
export function validateStep(step: Step, draft: SurveyDraft, config: SurveyConfig): FieldErrors {
  const errors: FieldErrors = {};
  switch (step) {
    case 'consent':
      if (!draft.consent) errors.consent = MESSAGES.consent;
      break;
    case 'location':
      if (draft.location === null) errors.location = MESSAGES.locationMissing;
      else if (!parseLocation(draft.location).ok) errors.location = MESSAGES.locationOutside;
      if (textLength(draft.addressNote) > MAX_ADDRESS_NOTE_CHARS) {
        errors.addressNote = MESSAGES.addressNote;
      }
      break;
    case 'roof':
      if (draft.roofType === null) errors.roofType = MESSAGES.roofType;
      if (draft.phase === null) errors.phase = MESSAGES.phase;
      break;
    case 'usage':
      Object.assign(errors, usageErrors(draft));
      if (draft.daytimeUse === null) errors.daytimeUse = MESSAGES.daytimeUse;
      break;
    case 'household':
      if (draft.batteryInterest === null) errors.batteryInterest = MESSAGES.batteryInterest;
      break;
    case 'estimate':
      break;
    case 'schedule':
      if (
        draft.wantsVisit &&
        (draft.surveySlots.length === 0 || draft.surveySlots.length > maxSlots(config))
      ) {
        errors.surveySlots = MESSAGES.surveySlots;
      }
      if (textLength(draft.note) > MAX_CUSTOMER_NOTE_CHARS) errors.note = MESSAGES.note;
      break;
    case 'confirm':
      break;
  }
  return errors;
}

/** The first step with something missing, so a broken draft can never be submitted. */
export function firstIncompleteStep(draft: SurveyDraft, config: SurveyConfig): Step | null {
  return STEPS.find((step) => Object.keys(validateStep(step, draft, config)).length > 0) ?? null;
}

function usageBody(draft: SurveyDraft): UsageBody | null {
  if (draft.usageKind === null) return null;
  if (draft.usageKind !== 'bill_amount') return { kind: draft.usageKind };
  const bill = parseBillBaht(draft.billBaht);
  return bill.ok ? { kind: 'bill_amount', amountSatang: bill.satang } : null;
}

/** The estimate preview's body, or `null` while an answer it needs is missing. */
export function buildEstimateRequest(draft: SurveyDraft): EstimateRequest | null {
  const usage = usageBody(draft);
  if (usage === null || draft.daytimeUse === null || draft.batteryInterest === null) return null;
  return {
    usage,
    daytimeUse: draft.daytimeUse,
    plannedLoads: [...draft.plannedLoads],
    batteryInterest: draft.batteryInterest,
  };
}

/** A stable key for an estimate request, so going back without changes does not call again. */
export function estimateRequestKey(request: EstimateRequest): string {
  return JSON.stringify([
    request.usage,
    request.daytimeUse,
    [...request.plannedLoads].sort(),
    request.batteryInterest,
  ]);
}

function optional(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export type BuildIntakeResult =
  | { readonly ok: true; readonly body: IntakeBody }
  | { readonly ok: false; readonly field: FieldKey; readonly message: string };

/** Maps an API or domain field path (`surveySlots.0.date`) to the field on screen. */
export function fieldKeyFor(path: string): FieldKey | null {
  const head = path.split('.')[0] ?? '';
  switch (head) {
    case 'consentVersion':
      return 'consent';
    case 'location':
      return 'location';
    case 'addressNote':
      return 'addressNote';
    case 'roofType':
      return 'roofType';
    case 'phase':
      return 'phase';
    case 'usage':
      return path === 'usage.amountSatang' ? 'billBaht' : 'usage';
    case 'daytimeUse':
      return 'daytimeUse';
    case 'plannedLoads':
      return 'plannedLoads';
    case 'batteryInterest':
      return 'batteryInterest';
    case 'surveySlots':
      return 'surveySlots';
    case 'note':
      return 'note';
    default:
      return null;
  }
}

/** The message shown at a field the API or the domain rejected. */
export function rejectedFieldMessage(field: FieldKey): string {
  switch (field) {
    case 'consent':
      return MESSAGES.consentOutdated;
    case 'location':
      return MESSAGES.locationOutside;
    case 'billBaht':
      return MESSAGES.billRange;
    case 'surveySlots':
      return MESSAGES.surveySlotsInvalid;
    case 'usage':
    case 'addressNote':
    case 'roofType':
    case 'phase':
    case 'daytimeUse':
    case 'plannedLoads':
    case 'batteryInterest':
    case 'note':
      return MESSAGES[field];
  }
}

/**
 * The submission body, checked with the same `parseIntakeSubmission` the API runs, so the app
 * never sends something the API will refuse for a reason the customer could have fixed.
 */
export function buildIntake(
  draft: SurveyDraft,
  config: SurveyConfig,
  source: string | null,
): BuildIntakeResult {
  const incomplete = firstIncompleteStep(draft, config);
  const usage = usageBody(draft);
  if (
    incomplete !== null ||
    draft.location === null ||
    draft.roofType === null ||
    draft.phase === null ||
    draft.daytimeUse === null ||
    draft.batteryInterest === null ||
    usage === null
  ) {
    const first = firstError(incomplete === null ? {} : validateStep(incomplete, draft, config));
    return first === null
      ? { ok: false, field: 'consent', message: MESSAGES.consent }
      : { ok: false, ...first };
  }
  const body: IntakeBody = {
    consentVersion: config.consentVersion,
    location: draft.location,
    addressNote: optional(draft.addressNote),
    roofType: draft.roofType,
    daytimeUse: draft.daytimeUse,
    plannedLoads: [...draft.plannedLoads],
    batteryInterest: draft.batteryInterest,
    phase: draft.phase,
    usage,
    // Dates picked before the customer chose the estimate only are not sent.
    surveySlots: draft.wantsVisit
      ? draft.surveySlots.map((slot) => ({ date: slot.date, window: slot.window }))
      : [],
    note: optional(draft.note),
    ...(source === null ? {} : { source }),
  };
  const checked = parseIntakeSubmission(body, config.today);
  if (!checked.ok) {
    const path = checked.error.details?.['field'];
    const field = (typeof path === 'string' ? fieldKeyFor(path) : null) ?? 'consent';
    return { ok: false, field, message: rejectedFieldMessage(field) };
  }
  return {
    ok: true,
    body: { ...body, location: checked.value.location, surveySlots: checked.value.surveySlots },
  };
}
