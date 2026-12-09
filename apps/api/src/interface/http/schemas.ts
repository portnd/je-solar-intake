import {
  BATTERY_INTEREST,
  DAYTIME_USE,
  ELECTRICAL_PHASES,
  MAX_SURVEY_SLOTS,
  PLANNED_LOADS,
  ROOF_TYPES,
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
