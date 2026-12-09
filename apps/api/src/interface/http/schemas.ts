import {
  BATTERY_INTEREST,
  DAYTIME_USE,
  ELECTRICAL_PHASES,
  INTAKE_STATUSES,
  MAX_OFFERS,
  MAX_SURVEY_SLOTS,
  MAX_TARIFF_TIERS,
  PLANNED_LOADS,
  ROOF_TYPES,
  STAFF_ROLES,
  SURVEY_WINDOWS,
  SYSTEM_TYPES,
} from '@je-solar/domain';
import { z } from 'zod';

/**
 * Wire schemas (docs/api.md). They check shape and size only, strictly (unknown keys are refused);
 * the domain decides the rules (dates, Thailand, text lengths after cleaning).
 */

const usage = z.strictObject({
  kind: z.enum(['bill_amount', 'bill_photo', 'unsure', 'pea_lookup']),
  amountSatang: z.number().int().optional(),
});

const answers = {
  usage,
  daytimeUse: z.enum(DAYTIME_USE),
  plannedLoads: z.array(z.enum(PLANNED_LOADS)).max(PLANNED_LOADS.length),
  batteryInterest: z.enum(BATTERY_INTEREST),
};

export const estimateBody = z.strictObject(answers);

/** Generous caps: the domain applies the real limits to the cleaned text. */
const text = (max: number) => z.string().max(max).nullable().optional();

export const intakeBody = z.strictObject({
  ...answers,
  consentVersion: z.string().max(20),
  location: z.strictObject({ lat: z.number(), lng: z.number() }),
  addressNote: text(1_000),
  roofType: z.enum(ROOF_TYPES),
  phase: z.enum(ELECTRICAL_PHASES),
  surveySlots: z
    // Empty for a free estimate with no visit booked (ADR 0001 §8, amended 2026-12-09).
    .array(z.strictObject({ date: z.string().max(10), window: z.enum(SURVEY_WINDOWS) }))
    .max(MAX_SURVEY_SLOTS),
  note: text(2_500),
  source: z.string().max(40).nullable().optional(),
});

const range = z.object({ low: z.number().int(), high: z.number().int() });

export const surveyEstimate = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('estimate'),
    systemType: z.enum(SYSTEM_TYPES),
    watt: z.number().int(),
    panelCount: z.number().int(),
    demandKwh: z.number().int(),
    daytimeDemandKwh: z.number().int(),
    monthlyProductionKwh: range,
    monthlySavingSatang: range,
    priceSatang: range,
    paybackMonths: z.object({
      low: z.number().int().nullable(),
      high: z.number().int().nullable(),
    }),
  }),
  z.object({
    kind: z.literal('unavailable'),
    reason: z.enum(['no_usage', 'no_offer', 'not_configured']),
  }),
]);

export const configResponse = z.object({
  consentVersion: z.string(),
  consentText: z.array(z.string()),
  peaLookupEnabled: z.boolean(),
  estimatorAvailable: z.boolean(),
  today: z.string(),
  maxSurveySlots: z.number().int(),
  maxSurveyDaysAhead: z.number().int(),
  business: z.object({ name: z.string(), phone: z.string() }),
});

export const estimateResponse = z.object({ estimate: surveyEstimate });

export const intakeResponse = z.object({
  referenceCode: z.string(),
  estimate: surveyEstimate,
});

// ---- staff (ADR 0003) ------------------------------------------------------------------------

const iso = z.string();
const status = z.enum(INTAKE_STATUSES);
const role = z.enum(STAFF_ROLES);

export const staffMeResponse = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('staff'), id: z.string(), label: z.string(), role }),
  z.object({ kind: z.literal('not_staff'), enrolmentCode: z.string() }),
]);

export const staffIntakeListQuery = z.strictObject({
  status: z.string().max(40).optional(),
  before: z.string().max(40).optional(),
});

const intakeSummary = {
  referenceCode: z.string(),
  createdAt: iso,
  status,
  usageKind: z.string(),
  billAmountSatang: z.number().int().nullable(),
  roofType: z.string(),
  estimate: surveyEstimate,
  source: z.string().nullable(),
  quoteSatang: z.number().int().nullable(),
};

export const staffIntakeListResponse = z.object({
  items: z.array(z.object(intakeSummary)),
  nextCursor: z.string().nullable(),
});

export const staffIntakeDetailResponse = z.object({
  ...intakeSummary,
  location: z.object({ lat: z.number(), lng: z.number() }),
  addressNote: z.string().nullable(),
  daytimeUse: z.string(),
  plannedLoads: z.array(z.string()),
  batteryInterest: z.string(),
  phase: z.string(),
  customerNote: z.string().nullable(),
  staffNote: z.string().nullable(),
  consentVersion: z.string(),
  statusChangedAt: iso.nullable(),
  statusChangedBy: z.string().nullable(),
  history: z.array(
    z.object({
      at: iso,
      action: z.string(),
      by: z.string().nullable(),
      from: status.nullable(),
      to: status.nullable(),
    }),
  ),
});

export const staffReferenceParams = z.strictObject({ reference: z.string().max(20) });

export const staffStatusBody = z.strictObject({
  status: z.string().max(40),
  quoteSatang: z.number().int().nullable().optional(),
  note: z.string().max(4_000).nullable().optional(),
});

const staffMember = z.object({
  id: z.string(),
  label: z.string(),
  role,
  active: z.boolean(),
  createdAt: iso,
});

export const staffMemberListResponse = z.object({ members: z.array(staffMember) });
export const staffMemberResponse = staffMember;

export const staffAddBody = z.strictObject({
  code: z.string().max(100),
  label: z.string().max(200),
  role: z.string().max(20),
});

export const staffMemberParams = z.strictObject({ id: z.string().max(40) });

export const staffUpdateBody = z.strictObject({
  label: z.string().max(200).optional(),
  role: z.string().max(20).optional(),
  active: z.boolean().optional(),
});

// ---- estimator settings (ADR 0003 §7): the domain checks ranges; zod checks the shape.
const int = z.number().int();
const estimatorSettings = z.strictObject({
  yieldWhPerKwpDay: int,
  yieldVariationBp: int,
  panelWatt: int,
  offers: z
    .array(
      z.strictObject({
        systemType: z.enum(SYSTEM_TYPES),
        watt: int,
        priceMinSatang: int,
        priceMaxSatang: int,
      }),
    )
    .max(MAX_OFFERS),
  daytimeShareBp: z.strictObject({ most: int, some: int, little: int }),
  plannedLoadKwh: z.strictObject({ ev: int, air_conditioner: int }),
  tariff: z.strictObject({
    serviceChargeSatang: int,
    tiers: z
      .array(z.strictObject({ uptoKwh: int.nullable(), centisatangPerKwh: int }))
      .max(MAX_TARIFF_TIERS),
    ftCentisatangPerKwh: int,
    vatBasisPoints: int,
  }),
  exportCentisatangPerKwh: int,
});

const settingsVersion = { version: int, savedAt: iso, savedBy: z.string() };

export const staffSettingsResponse = z.object({
  current: z.object({ ...settingsVersion, estimator: estimatorSettings.nullable() }).nullable(),
  history: z.array(z.object(settingsVersion)),
});

export const staffSaveSettingsBody = z.strictObject({
  basedOnVersion: int.min(1).nullable(),
  estimator: estimatorSettings,
});

export const staffSaveSettingsResponse = z.object({ version: int });
