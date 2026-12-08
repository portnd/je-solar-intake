import { SYSTEM_TYPES } from '@je-solar/domain/contract';
import * as z from 'zod/mini';

/**
 * The API's responses are checked before the app uses them (ENGINEERING_STANDARDS §3): a proxy
 * error page or a changed field shows the retry screen instead of a broken page. Unknown keys
 * are dropped.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
/** Same pattern as the domain's reference codes (`JE-7K3QX`). */
const REFERENCE_CODE = /^[A-Z]{2,4}-[0-9A-HJKMNP-TV-Z]{5}$/u;
const PHONE = /^[0-9+\- ]{3,20}$/u;

const count = z.int().check(z.nonnegative());
const range = z.object({ low: count, high: count });

export const estimateSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('estimate'),
    systemType: z.enum(SYSTEM_TYPES),
    watt: z.int().check(z.positive()),
    panelCount: z.int().check(z.positive()),
    demandKwh: count,
    daytimeDemandKwh: count,
    monthlyProductionKwh: range,
    monthlySavingSatang: range,
    priceSatang: range,
    paybackMonths: z.object({ low: z.nullable(count), high: z.nullable(count) }),
  }),
  z.object({
    kind: z.literal('unavailable'),
    reason: z.string().check(z.maxLength(60)),
  }),
]);

export const configSchema = z.object({
  consentVersion: z.string().check(z.minLength(1), z.maxLength(40)),
  consentText: z
    .array(z.string().check(z.minLength(1), z.maxLength(2000)))
    .check(z.minLength(1), z.maxLength(20)),
  peaLookupEnabled: z.boolean(),
  estimatorAvailable: z.boolean(),
  today: z.string().check(z.regex(ISO_DATE)),
  maxSurveySlots: z.int().check(z.minimum(1), z.maximum(10)),
  maxSurveyDaysAhead: z.int().check(z.minimum(1), z.maximum(366)),
  business: z.object({
    name: z.string().check(z.minLength(1), z.maxLength(100)),
    phone: z.string().check(z.regex(PHONE)),
  }),
});

export const estimateResponseSchema = z.object({ estimate: estimateSchema });

export const intakeCreatedSchema = z.object({
  referenceCode: z.string().check(z.regex(REFERENCE_CODE)),
  estimate: estimateSchema,
});

/** problem+json; only what the app acts on. */
export const problemSchema = z.object({
  code: z.optional(z.string()),
  details: z.optional(z.object({ field: z.optional(z.string()), reason: z.optional(z.string()) })),
});
