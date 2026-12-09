import {
  MAX_OFFERS,
  MAX_TARIFF_TIERS,
  parseEstimatorSettings,
  type DaytimeUse,
  type EstimatorSettings,
  type Offer,
  type PlannedLoad,
  type SystemType,
  type TariffTier,
} from '@je-solar/domain/contract';
import { DECIMALS, formatScaled, parseScaled, type ScaledParse } from './units.ts';

/**
 * The price settings form: what staff type (text in normal units) and how it becomes the API's
 * `EstimatorSettings`. Every problem names a field in the API's dotted form (`offers.2.watt`,
 * `tariff.tiers.1`), so a refusal from the browser check and one from the API land on the same
 * box. The domain's `parseEstimatorSettings` is the authority on ranges; this file only turns
 * text into integers and its findings into Thai.
 */

export const MIN_OFFERS = 1;
export const MIN_TARIFF_TIERS = 1;
export { MAX_OFFERS, MAX_TARIFF_TIERS };

export interface OfferRow {
  /** Stable within the form, for React keys; not sent. */
  readonly id: number;
  readonly systemType: SystemType;
  readonly kw: string;
  readonly priceMin: string;
  readonly priceMax: string;
}

export interface TierRow {
  readonly id: number;
  /** "ถึงหน่วยที่"; ignored for the last tier, which has no upper bound. */
  readonly upto: string;
  readonly rate: string;
}

export interface SettingsForm {
  readonly offers: readonly OfferRow[];
  readonly serviceCharge: string;
  readonly tiers: readonly TierRow[];
  readonly ft: string;
  readonly vat: string;
  readonly yieldKwh: string;
  readonly variation: string;
  readonly panelWatt: string;
  readonly shares: Readonly<Record<DaytimeUse, string>>;
  readonly loads: Readonly<Record<PlannedLoad, string>>;
  readonly exportRate: string;
}

export const emptyOffer = (id: number): OfferRow => ({
  id,
  systemType: 'on_grid',
  kw: '',
  priceMin: '',
  priceMax: '',
});

/**
 * Where a first save starts: PEA's residential tariff (type 1.2) and typical figures for a
 * Thai home. Ft, the panel size and the offers are JE's own and left for them to fill in.
 */
export const STARTING_FORM: SettingsForm = {
  offers: [emptyOffer(0)],
  serviceCharge: '24.62',
  tiers: [
    { id: 0, upto: '150', rate: '3.2484' },
    { id: 1, upto: '400', rate: '4.2218' },
    { id: 2, upto: '', rate: '4.4217' },
  ],
  ft: '',
  vat: '7',
  yieldKwh: '4',
  variation: '10',
  panelWatt: '',
  shares: { most: '70', some: '50', little: '30' },
  loads: { ev: '250', air_conditioner: '150' },
  exportRate: '2.2',
};

/** The id for a new row: one above the highest in use. */
export function nextRowId(rows: readonly { readonly id: number }[]): number {
  return rows.reduce((highest, row) => Math.max(highest, row.id), -1) + 1;
}

/** The stored figures as the boxes show them. */
export function formFromSettings(settings: EstimatorSettings): SettingsForm {
  return {
    offers: settings.offers.map((offer, id) => ({
      id,
      systemType: offer.systemType,
      kw: formatScaled(offer.watt, DECIMALS.kilo),
      priceMin: formatScaled(offer.priceMinSatang, DECIMALS.baht),
      priceMax: formatScaled(offer.priceMaxSatang, DECIMALS.baht),
    })),
    serviceCharge: formatScaled(settings.tariff.serviceChargeSatang, DECIMALS.baht),
    tiers: settings.tariff.tiers.map((tier, id) => ({
      id,
      upto: tier.uptoKwh === null ? '' : String(tier.uptoKwh),
      rate: formatScaled(tier.centisatangPerKwh, DECIMALS.bahtPerKwh),
    })),
    ft: formatScaled(settings.tariff.ftCentisatangPerKwh, DECIMALS.bahtPerKwh),
    vat: formatScaled(settings.tariff.vatBasisPoints, DECIMALS.percent),
    yieldKwh: formatScaled(settings.yieldWhPerKwpDay, DECIMALS.kilo),
    variation: formatScaled(settings.yieldVariationBp, DECIMALS.percent),
    panelWatt: String(settings.panelWatt),
    shares: {
      most: formatScaled(settings.daytimeShareBp.most, DECIMALS.percent),
      some: formatScaled(settings.daytimeShareBp.some, DECIMALS.percent),
      little: formatScaled(settings.daytimeShareBp.little, DECIMALS.percent),
    },
    loads: {
      ev: String(settings.plannedLoadKwh.ev),
      air_conditioner: String(settings.plannedLoadKwh.air_conditioner),
    },
    exportRate: formatScaled(settings.exportCentisatangPerKwh, DECIMALS.bahtPerKwh),
  };
}

export interface FieldProblem {
  /** The API's dotted field name, e.g. `offers.0.watt` or `tariff.tiers.1`. */
  readonly field: string;
  readonly message: string;
}

export type SettingsBuild =
  | { readonly ok: true; readonly settings: EstimatorSettings }
  | ({ readonly ok: false } & FieldProblem);

function typingMessage(reason: Exclude<ScaledParse, { ok: true }>['reason'], decimals: number) {
  switch (reason) {
    case 'empty':
      return 'ใส่ตัวเลข';
    case 'malformed':
      return 'ใส่เป็นตัวเลข';
    case 'too_precise':
      return decimals === 0 ? 'ใส่เป็นจำนวนเต็ม' : `ทศนิยมไม่เกิน ${String(decimals)} ตำแหน่ง`;
    case 'too_large':
      return 'ตัวเลขมากเกินไป';
  }
}

/** Thrown inside `settingsFromForm` only, to stop at the first box that is not a number. */
class TypingProblem extends Error {
  readonly problem: FieldProblem;
  constructor(problem: FieldProblem) {
    super(problem.field);
    this.problem = problem;
  }
}

function read(field: string, raw: string, decimals: number, signed = false): number {
  const parsed = parseScaled(raw, decimals, { signed });
  if (!parsed.ok) {
    throw new TypingProblem({ field, message: typingMessage(parsed.reason, decimals) });
  }
  return parsed.value;
}

/** The domain's field names for tariff fields have no `tariff.` prefix; the form's do. */
const TARIFF_FIELD = /^(?:serviceChargeSatang|tiers|ftCentisatangPerKwh|vatBasisPoints)(?:\.|$)/u;

/**
 * A field name from the domain or the API in the form's terms: no `estimator.` prefix (the API's
 * shape check), and tariff fields under `tariff.`.
 */
export function formField(field: string): string {
  const bare = field.startsWith('estimator.') ? field.slice('estimator.'.length) : field;
  return TARIFF_FIELD.test(bare) ? `tariff.${bare}` : bare;
}

/**
 * What is wrong with a field, in Thai, for a field the domain or the API refused. `reason` is
 * the domain's English reason when known: it tells apart the two row-level problems.
 */
export function problemText(field: string, reason?: string): string {
  const name = formField(field);
  const rules: readonly (readonly [RegExp, string])[] = [
    [/^offers$/u, `ใส่แพ็กเกจ ${String(MIN_OFFERS)}–${String(MAX_OFFERS)} แถว`],
    [/^offers\.\d+\.systemType$/u, 'เลือกระบบ'],
    [/^offers\.\d+\.watt$/u, 'ขนาดต้องอยู่ระหว่าง 0.1–1,000 kW'],
    [/^offers\.\d+\.price(?:Min|Max)Satang$/u, 'ราคาต้องมากกว่า 0'],
    [/^tariff\.serviceChargeSatang$/u, 'ใส่ 0–1,000 บาท'],
    [/^tariff\.ftCentisatangPerKwh$/u, 'ใส่ระหว่าง -100 ถึง 100 บาท'],
    [/^tariff\.vatBasisPoints$/u, 'ใส่ 0–30 %'],
    [/^tariff\.tiers$/u, `ใส่ ${String(MIN_TARIFF_TIERS)}–${String(MAX_TARIFF_TIERS)} ขั้น`],
    [/^tariff\.tiers\.\d+\.centisatangPerKwh$/u, 'ต้องมากกว่า 0 และไม่เกิน 1,000 บาท'],
    [/^tariff\.tiers\.\d+\.uptoKwh$/u, 'ต้องมากกว่าขั้นก่อนหน้า และไม่เกิน 99,999'],
    [/^yieldWhPerKwpDay$/u, 'ใส่ 1–8 kWh'],
    [/^yieldVariationBp$/u, 'ใส่ 0–50 %'],
    [/^panelWatt$/u, 'ใส่ 50–2,000 W'],
    [/^daytimeShareBp\.[a-z_]+$/u, 'ใส่ 0–100 %'],
    [/^daytimeShareBp$/u, 'ช่องมากต้องไม่น้อยกว่าปานกลาง และปานกลางต้องไม่น้อยกว่าน้อย'],
    [/^plannedLoadKwh\.[a-z_]+$/u, 'ใส่ 0–2,000 หน่วย'],
    [/^exportCentisatangPerKwh$/u, 'ใส่ 0–1,000 บาท'],
  ];
  for (const [pattern, text] of rules) if (pattern.test(name)) return text;
  if (/^offers\.\d+$/u.test(name)) {
    if (reason?.includes('twice') === true) return 'ระบบและขนาดนี้ซ้ำกับแถวอื่น';
    if (reason?.includes('lowest') === true) return 'ราคาต่ำสุดต้องไม่เกินราคาสูงสุด';
    return 'ตรวจขนาดและราคาในแถวนี้';
  }
  if (/^tariff\.tiers\.\d+$/u.test(name)) {
    if (reason?.includes('bound') === true || reason?.includes('open-ended') === true) {
      return 'ใส่จำนวนหน่วยให้ครบทุกขั้น ยกเว้นขั้นสุดท้าย';
    }
    return 'ค่าไฟขั้นนี้รวมค่า Ft แล้วต้องมากกว่า 0';
  }
  return 'ตัวเลขนี้ยังไม่ถูกต้อง';
}

function convert(form: SettingsForm): EstimatorSettings {
  const offers = form.offers.map((row, index): Offer => ({
    systemType: row.systemType,
    watt: read(`offers.${String(index)}.watt`, row.kw, DECIMALS.kilo),
    priceMinSatang: read(`offers.${String(index)}.priceMinSatang`, row.priceMin, DECIMALS.baht),
    priceMaxSatang: read(`offers.${String(index)}.priceMaxSatang`, row.priceMax, DECIMALS.baht),
  }));
  const serviceChargeSatang = read('tariff.serviceChargeSatang', form.serviceCharge, DECIMALS.baht);
  const tiers = form.tiers.map((row, index): TariffTier => {
    const field = `tariff.tiers.${String(index)}`;
    const last = index === form.tiers.length - 1;
    return {
      uptoKwh: last ? null : read(`${field}.uptoKwh`, row.upto, DECIMALS.whole),
      centisatangPerKwh: read(`${field}.centisatangPerKwh`, row.rate, DECIMALS.bahtPerKwh),
    };
  });
  const tariff = {
    serviceChargeSatang,
    tiers,
    ftCentisatangPerKwh: read('tariff.ftCentisatangPerKwh', form.ft, DECIMALS.bahtPerKwh, true),
    vatBasisPoints: read('tariff.vatBasisPoints', form.vat, DECIMALS.percent),
  };
  const yieldWhPerKwpDay = read('yieldWhPerKwpDay', form.yieldKwh, DECIMALS.kilo);
  const yieldVariationBp = read('yieldVariationBp', form.variation, DECIMALS.percent);
  const panelWatt = read('panelWatt', form.panelWatt, DECIMALS.whole);
  const share = (use: DaytimeUse): number =>
    read(`daytimeShareBp.${use}`, form.shares[use], DECIMALS.percent);
  const daytimeShareBp = { most: share('most'), some: share('some'), little: share('little') };
  const load = (name: PlannedLoad): number =>
    read(`plannedLoadKwh.${name}`, form.loads[name], DECIMALS.whole);
  const plannedLoadKwh = { ev: load('ev'), air_conditioner: load('air_conditioner') };
  return {
    yieldWhPerKwpDay,
    yieldVariationBp,
    panelWatt,
    offers,
    daytimeShareBp,
    plannedLoadKwh,
    tariff,
    exportCentisatangPerKwh: read('exportCentisatangPerKwh', form.exportRate, DECIMALS.bahtPerKwh),
  };
}

/**
 * The form as `EstimatorSettings`, checked by the domain exactly as the API will check it; or
 * the first problem, in the order the page shows its sections for typing problems.
 */
export function settingsFromForm(form: SettingsForm): SettingsBuild {
  let converted: EstimatorSettings;
  try {
    converted = convert(form);
  } catch (error) {
    if (error instanceof TypingProblem) return { ok: false, ...error.problem };
    throw error;
  }
  const parsed = parseEstimatorSettings(converted);
  if (parsed.ok) return { ok: true, settings: parsed.value };
  const rawField = parsed.error.details?.['field'];
  const field = formField(typeof rawField === 'string' ? rawField : '');
  const reason = parsed.error.message.replace(/^[^:]*: /u, '');
  return { ok: false, field, message: problemText(field, reason) };
}

/**
 * The input that should take focus for a problem: the box itself, or the first box of the row or
 * group a row-level or group-level problem is about.
 */
export function focusField(field: string): string {
  if (field === 'offers') return 'offers.0.watt';
  if (/^offers\.\d+$/u.test(field)) return `${field}.priceMinSatang`;
  if (field === 'tariff.tiers') return 'tariff.tiers.0.centisatangPerKwh';
  if (/^tariff\.tiers\.\d+$/u.test(field)) return `${field}.centisatangPerKwh`;
  if (field === 'daytimeShareBp') return 'daytimeShareBp.most';
  return field;
}

/** The page section a field belongs to, for the preview's "fill this in first". */
export function sectionOf(field: string): string {
  if (field.startsWith('offers')) return 'แพ็กเกจที่ขาย';
  if (field.startsWith('tariff')) return 'ค่าไฟการไฟฟ้า';
  if (field.startsWith('daytimeShareBp') || field.startsWith('plannedLoadKwh')) {
    return 'พฤติกรรมการใช้ไฟ';
  }
  if (field === 'exportCentisatangPerKwh') return 'ราคารับซื้อไฟคืน';
  return 'การผลิตไฟ';
}

/** Whether a field the API named is one of the form's boxes, rows or groups. */
export function isFormField(field: string): boolean {
  return /^(?:offers|tariff\.|yieldWhPerKwpDay$|yieldVariationBp$|panelWatt$|daytimeShareBp|plannedLoadKwh\.|exportCentisatangPerKwh$)/u.test(
    field,
  );
}

const boundOf = (raw: string): number | null => {
  const parsed = parseScaled(raw, DECIMALS.whole);
  return parsed.ok ? parsed.value : null;
};

/**
 * The units a tier covers, as PEA writes them: "หน่วยที่ 0–150", "หน่วยที่ 401 ขึ้นไป". A bound
 * that is not a number yet shows as "…".
 */
export function tierRangeText(tiers: readonly TierRow[], index: number): string {
  const previous = index === 0 ? -1 : boundOf(tiers[index - 1]?.upto ?? '');
  const start = previous === null ? '…' : String(previous + 1);
  if (index === tiers.length - 1) return `หน่วยที่ ${start} ขึ้นไป`;
  const end = boundOf(tiers[index]?.upto ?? '');
  return `หน่วยที่ ${start}–${end === null ? '…' : String(end)}`;
}
