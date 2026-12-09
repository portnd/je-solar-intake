import {
  BATTERY_INTEREST,
  DAYTIME_USE,
  ELECTRICAL_PHASES,
  INTAKE_STATUSES,
  MAX_OFFERS,
  MAX_TARIFF_TIERS,
  PLANNED_LOADS,
  ROOF_TYPES,
  STAFF_ROLES,
  SYSTEM_TYPES,
  USAGE_KINDS,
} from '@je-solar/domain/contract';
import * as z from 'zod/mini';
import { ENROLMENT_CODE } from '../domain/staff.ts';

/**
 * The staff API's responses are checked before the page uses them (ENGINEERING_STANDARDS §3): a
 * proxy error page or a changed field shows the retry screen instead of a broken page. Unknown keys
 * are dropped. Text is capped so a bad response cannot flood the screen. The client's return
 * types are the domain's (src/domain/staff.ts), so a schema that drifts from them fails to compile.
 */

/** Same pattern as the domain's reference codes (`JE-7K3QX`). */
const REFERENCE_CODE = /^[A-Z]{2,4}-[0-9A-HJKMNP-TV-Z]{5}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

const count = z.int().check(z.nonnegative());
const range = z.object({ low: count, high: count });
const instant = z.iso.datetime({ offset: true });
const text = (max: number) => z.string().check(z.maxLength(max));
const note = (max: number) => z.nullable(text(max));
const status = z.enum(INTAKE_STATUSES);
const role = z.enum(STAFF_ROLES);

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
  z.object({ kind: z.literal('unavailable'), reason: text(60) }),
]);

const summaryShape = {
  referenceCode: z.string().check(z.regex(REFERENCE_CODE)),
  createdAt: instant,
  status,
  usageKind: z.enum(USAGE_KINDS),
  billAmountSatang: z.nullable(count),
  roofType: z.enum(ROOF_TYPES),
  estimate: estimateSchema,
  source: note(40),
  quoteSatang: z.nullable(count),
};

export const meSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('staff'),
    id: z.string().check(z.regex(UUID)),
    label: text(200),
    role,
  }),
  z.object({
    kind: z.literal('not_staff'),
    enrolmentCode: z.string().check(z.regex(ENROLMENT_CODE)),
  }),
]);

export const intakePageSchema = z.object({
  items: z.array(z.object(summaryShape)).check(z.maxLength(200)),
  nextCursor: z.nullable(z.string().check(z.regex(UUID))),
});

export const intakeDetailSchema = z.object({
  ...summaryShape,
  location: z.object({
    lat: z.number().check(z.gte(-90), z.lte(90)),
    lng: z.number().check(z.gte(-180), z.lte(180)),
  }),
  addressNote: note(2_000),
  daytimeUse: z.enum(DAYTIME_USE),
  plannedLoads: z.array(z.enum(PLANNED_LOADS)).check(z.maxLength(PLANNED_LOADS.length)),
  batteryInterest: z.enum(BATTERY_INTEREST),
  phase: z.enum(ELECTRICAL_PHASES),
  customerNote: note(5_000),
  staffNote: note(4_000),
  consentVersion: text(40),
  statusChangedAt: z.nullable(instant),
  statusChangedBy: note(200),
  history: z
    .array(
      z.object({
        at: instant,
        action: text(60),
        by: note(200),
        from: z.nullable(status),
        to: z.nullable(status),
      }),
    )
    .check(z.maxLength(1_000)),
});

export const memberSchema = z.object({
  id: z.string().check(z.regex(UUID)),
  label: text(200),
  role,
  active: z.boolean(),
  createdAt: instant,
});

export const memberListSchema = z.object({
  members: z.array(memberSchema).check(z.maxLength(500)),
});

/**
 * The estimator settings: the shape only (whole numbers, closed lists, list lengths). The ranges
 * are the domain's; the page checks them with `parseEstimatorSettings` before showing a preview.
 */
const whole = z.int();
const estimatorSchema = z.object({
  yieldWhPerKwpDay: whole,
  yieldVariationBp: whole,
  panelWatt: whole,
  offers: z
    .array(
      z.object({
        systemType: z.enum(SYSTEM_TYPES),
        watt: whole,
        priceMinSatang: whole,
        priceMaxSatang: whole,
      }),
    )
    .check(z.maxLength(MAX_OFFERS)),
  daytimeShareBp: z.object({ most: whole, some: whole, little: whole }),
  plannedLoadKwh: z.object({ ev: whole, air_conditioner: whole }),
  tariff: z.object({
    serviceChargeSatang: whole,
    tiers: z
      .array(z.object({ uptoKwh: z.nullable(whole), centisatangPerKwh: whole }))
      .check(z.maxLength(MAX_TARIFF_TIERS)),
    ftCentisatangPerKwh: whole,
    vatBasisPoints: whole,
  }),
  exportCentisatangPerKwh: whole,
});

const settingsVersionShape = {
  version: z.int().check(z.positive()),
  savedAt: instant,
  savedBy: text(200),
};

export const settingsViewSchema = z.object({
  current: z.nullable(
    z.object({ ...settingsVersionShape, estimator: z.nullable(estimatorSchema) }),
  ),
  history: z.array(z.object(settingsVersionShape)).check(z.maxLength(100)),
});

export const savedSettingsSchema = z.object({ version: z.int().check(z.positive()) });

/** problem+json; only what the page acts on. */
export const problemSchema = z.object({
  code: z.optional(z.string()),
  details: z.optional(z.object({ field: z.optional(text(64)), reason: z.optional(text(160)) })),
});
