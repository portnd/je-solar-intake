import { describe, expect, it } from 'vitest';
import { ESTIMATOR } from '../test/fixtures.ts';
import {
  STARTING_FORM,
  focusField,
  formField,
  formFromSettings,
  isFormField,
  nextRowId,
  problemText,
  sectionOf,
  settingsFromForm,
  tierRangeText,
  type OfferRow,
  type SettingsForm,
} from './settings.ts';

/** The starting values with what JE must add themselves filled in. */
const FILLED: SettingsForm = {
  ...STARTING_FORM,
  offers: [{ id: 0, systemType: 'on_grid', kw: '5', priceMin: '139,000', priceMax: '159,000' }],
  ft: '0.1972',
  panelWatt: '580',
};

function problemOf(form: SettingsForm) {
  const result = settingsFromForm(form);
  if (result.ok) throw new Error('expected a problem');
  return { field: result.field, message: result.message };
}

describe('starting values', () => {
  it('are PEA type 1.2 and typical home figures, in the units the API takes', () => {
    const result = settingsFromForm(FILLED);
    if (!result.ok) throw new Error(result.message);
    expect(result.settings).toEqual({
      yieldWhPerKwpDay: 4_000,
      yieldVariationBp: 1_000,
      panelWatt: 580,
      offers: [
        {
          systemType: 'on_grid',
          watt: 5_000,
          priceMinSatang: 13_900_000,
          priceMaxSatang: 15_900_000,
        },
      ],
      daytimeShareBp: { most: 7_000, some: 5_000, little: 3_000 },
      plannedLoadKwh: { ev: 250, air_conditioner: 150 },
      tariff: {
        serviceChargeSatang: 2_462,
        tiers: [
          { uptoKwh: 150, centisatangPerKwh: 32_484 },
          { uptoKwh: 400, centisatangPerKwh: 42_218 },
          { uptoKwh: null, centisatangPerKwh: 44_217 },
        ],
        ftCentisatangPerKwh: 1_972,
        vatBasisPoints: 700,
      },
      exportCentisatangPerKwh: 22_000,
    });
  });

  it('leave the offers, Ft and panel size for JE, asked for in page order', () => {
    expect(problemOf(STARTING_FORM)).toEqual({ field: 'offers.0.watt', message: 'ใส่ตัวเลข' });
    expect(problemOf({ ...FILLED, ft: '' })).toEqual({
      field: 'tariff.ftCentisatangPerKwh',
      message: 'ใส่ตัวเลข',
    });
    expect(problemOf({ ...FILLED, panelWatt: '' })).toEqual({
      field: 'panelWatt',
      message: 'ใส่ตัวเลข',
    });
  });
});

describe('stored figures', () => {
  it('show in the boxes as staff type them', () => {
    const form = formFromSettings(ESTIMATOR);
    expect(form.offers[0]).toEqual({
      id: 0,
      systemType: 'on_grid',
      kw: '3',
      priceMin: '99000',
      priceMax: '119000',
    });
    expect(form.tiers.map((tier) => [tier.upto, tier.rate])).toEqual([
      ['150', '3.2484'],
      ['400', '4.2218'],
      ['', '4.4217'],
    ]);
    expect(form).toMatchObject({
      serviceCharge: '24.62',
      ft: '0.1972',
      vat: '7',
      yieldKwh: '4',
      variation: '10',
      panelWatt: '580',
      shares: { most: '70', some: '50', little: '30' },
      loads: { ev: '250', air_conditioner: '150' },
      exportRate: '2.2',
    });
  });

  it('come back unchanged when saved as they are', () => {
    expect(settingsFromForm(formFromSettings(ESTIMATOR))).toEqual({
      ok: true,
      settings: ESTIMATOR,
    });
  });

  it('ignore a bound left in the last tier', () => {
    const tiers = FILLED.tiers.map((tier, i) => (i === 2 ? { ...tier, upto: '999' } : tier));
    const form = { ...FILLED, tiers };
    const result = settingsFromForm(form);
    expect(result.ok && result.settings.tariff.tiers.at(-1)?.uptoKwh).toBeNull();
  });
});

describe('typing problems', () => {
  it('name the box and say what to type', () => {
    const tiers = FILLED.tiers.map((tier, i) => (i === 1 ? { ...tier, rate: '4.22181' } : tier));
    expect(problemOf({ ...FILLED, tiers })).toEqual({
      field: 'tariff.tiers.1.centisatangPerKwh',
      message: 'ทศนิยมไม่เกิน 4 ตำแหน่ง',
    });
    expect(problemOf({ ...FILLED, panelWatt: '580.5' })).toEqual({
      field: 'panelWatt',
      message: 'ใส่เป็นจำนวนเต็ม',
    });
    expect(problemOf({ ...FILLED, vat: 'เจ็ด' })).toEqual({
      field: 'tariff.vatBasisPoints',
      message: 'ใส่เป็นตัวเลข',
    });
    expect(problemOf({ ...FILLED, exportRate: '1'.repeat(16) })).toEqual({
      field: 'exportCentisatangPerKwh',
      message: 'ตัวเลขมากเกินไป',
    });
    expect(problemOf({ ...FILLED, ft: '-' })).toEqual({
      field: 'tariff.ftCentisatangPerKwh',
      message: 'ใส่เป็นตัวเลข',
    });
    expect(problemOf({ ...FILLED, shares: { ...FILLED.shares, little: '' } })).toEqual({
      field: 'daytimeShareBp.little',
      message: 'ใส่ตัวเลข',
    });
    expect(problemOf({ ...FILLED, loads: { ...FILLED.loads, air_conditioner: '1.5' } })).toEqual({
      field: 'plannedLoadKwh.air_conditioner',
      message: 'ใส่เป็นจำนวนเต็ม',
    });
  });

  it('take a negative Ft', () => {
    const result = settingsFromForm({ ...FILLED, ft: '-0.1' });
    expect(result.ok && result.settings.tariff.ftCentisatangPerKwh).toBe(-1_000);
  });
});

describe('domain problems', () => {
  const offer: OfferRow = {
    id: 0,
    systemType: 'on_grid',
    kw: '5',
    priceMin: '139,000',
    priceMax: '159,000',
  };

  it('come back at the row or box, in Thai', () => {
    expect(problemOf({ ...FILLED, offers: [{ ...offer, priceMin: '200000' }] })).toEqual({
      field: 'offers.0',
      message: 'ราคาต่ำสุดต้องไม่เกินราคาสูงสุด',
    });
    expect(problemOf({ ...FILLED, offers: [offer, { ...offer, id: 1 }] })).toEqual({
      field: 'offers.1',
      message: 'ระบบและขนาดนี้ซ้ำกับแถวอื่น',
    });
    expect(problemOf({ ...FILLED, offers: [{ ...offer, kw: '0.05' }] })).toEqual({
      field: 'offers.0.watt',
      message: 'ขนาดต้องอยู่ระหว่าง 0.1–1,000 kW',
    });
    expect(problemOf({ ...FILLED, shares: { most: '40', some: '50', little: '30' } })).toEqual({
      field: 'daytimeShareBp',
      message: 'ช่องมากต้องไม่น้อยกว่าปานกลาง และปานกลางต้องไม่น้อยกว่าน้อย',
    });
    expect(problemOf({ ...FILLED, ft: '-3.2484' })).toEqual({
      field: 'tariff.tiers.0',
      message: 'ค่าไฟขั้นนี้รวมค่า Ft แล้วต้องมากกว่า 0',
    });
    const tiers = FILLED.tiers.map((tier, i) => (i === 1 ? { ...tier, upto: '100' } : tier));
    expect(problemOf({ ...FILLED, tiers })).toEqual({
      field: 'tariff.tiers.1.uptoKwh',
      message: 'ต้องมากกว่าขั้นก่อนหน้า และไม่เกิน 99,999',
    });
    expect(problemOf({ ...FILLED, vat: '31' })).toEqual({
      field: 'tariff.vatBasisPoints',
      message: 'ใส่ 0–30 %',
    });
    expect(problemOf({ ...FILLED, yieldKwh: '9' })).toEqual({
      field: 'yieldWhPerKwpDay',
      message: 'ใส่ 1–8 kWh',
    });
    expect(problemOf({ ...FILLED, offers: [] })).toEqual({
      field: 'offers',
      message: 'ใส่แพ็กเกจ 1–30 แถว',
    });
  });
});

describe('field names', () => {
  it('read the API and domain names in the form terms', () => {
    expect(formField('estimator.offers.0.watt')).toBe('offers.0.watt');
    expect(formField('tiers.1')).toBe('tariff.tiers.1');
    expect(formField('estimator.tariff.tiers.1')).toBe('tariff.tiers.1');
    expect(formField('serviceChargeSatang')).toBe('tariff.serviceChargeSatang');
    expect(formField('ftCentisatangPerKwh')).toBe('tariff.ftCentisatangPerKwh');
    expect(formField('vatBasisPoints')).toBe('tariff.vatBasisPoints');
    expect(formField('panelWatt')).toBe('panelWatt');
    expect(formField('tiersome')).toBe('tiersome');
  });

  it('tell form fields from the rest', () => {
    for (const field of [
      'offers',
      'offers.3.priceMaxSatang',
      'tariff.tiers.0',
      'yieldWhPerKwpDay',
      'yieldVariationBp',
      'panelWatt',
      'daytimeShareBp',
      'daytimeShareBp.some',
      'plannedLoadKwh.ev',
      'exportCentisatangPerKwh',
    ]) {
      expect({ field, form: isFormField(field) }).toEqual({ field, form: true });
    }
    for (const field of ['', 'body', 'basedOnVersion', 'tariff', 'panelWattage']) {
      expect({ field, form: isFormField(field) }).toEqual({ field, form: false });
    }
  });

  it('say in Thai what each field needs', () => {
    expect(problemText('offers.2.systemType')).toBe('เลือกระบบ');
    expect(problemText('offers.2.priceMinSatang')).toBe('ราคาต้องมากกว่า 0');
    expect(problemText('offers.2.priceMaxSatang')).toBe('ราคาต้องมากกว่า 0');
    expect(problemText('offers.2')).toBe('ตรวจขนาดและราคาในแถวนี้');
    expect(problemText('serviceChargeSatang')).toBe('ใส่ 0–1,000 บาท');
    expect(problemText('tariff.ftCentisatangPerKwh')).toBe('ใส่ระหว่าง -100 ถึง 100 บาท');
    expect(problemText('tiers')).toBe('ใส่ 1–10 ขั้น');
    expect(problemText('tiers.0.centisatangPerKwh')).toBe('ต้องมากกว่า 0 และไม่เกิน 1,000 บาท');
    expect(problemText('tiers.2')).toBe('ค่าไฟขั้นนี้รวมค่า Ft แล้วต้องมากกว่า 0');
    expect(problemText('tiers.2', 'the last tier has no upper bound')).toBe(
      'ใส่จำนวนหน่วยให้ครบทุกขั้น ยกเว้นขั้นสุดท้าย',
    );
    expect(problemText('tiers.1', 'only the last tier is open-ended')).toBe(
      'ใส่จำนวนหน่วยให้ครบทุกขั้น ยกเว้นขั้นสุดท้าย',
    );
    expect(problemText('yieldVariationBp')).toBe('ใส่ 0–50 %');
    expect(problemText('panelWatt')).toBe('ใส่ 50–2,000 W');
    expect(problemText('daytimeShareBp.most')).toBe('ใส่ 0–100 %');
    expect(problemText('plannedLoadKwh.ev')).toBe('ใส่ 0–2,000 หน่วย');
    expect(problemText('exportCentisatangPerKwh')).toBe('ใส่ 0–1,000 บาท');
    expect(problemText('something.else')).toBe('ตัวเลขนี้ยังไม่ถูกต้อง');
  });

  it('point a row or group problem at its first box', () => {
    expect(focusField('offers')).toBe('offers.0.watt');
    expect(focusField('offers.4')).toBe('offers.4.priceMinSatang');
    expect(focusField('tariff.tiers')).toBe('tariff.tiers.0.centisatangPerKwh');
    expect(focusField('tariff.tiers.2')).toBe('tariff.tiers.2.centisatangPerKwh');
    expect(focusField('daytimeShareBp')).toBe('daytimeShareBp.most');
    expect(focusField('panelWatt')).toBe('panelWatt');
  });

  it('belong to the section they sit in', () => {
    expect(sectionOf('offers.1.watt')).toBe('แพ็กเกจที่ขาย');
    expect(sectionOf('tariff.vatBasisPoints')).toBe('ค่าไฟการไฟฟ้า');
    expect(sectionOf('yieldWhPerKwpDay')).toBe('การผลิตไฟ');
    expect(sectionOf('panelWatt')).toBe('การผลิตไฟ');
    expect(sectionOf('daytimeShareBp')).toBe('พฤติกรรมการใช้ไฟ');
    expect(sectionOf('plannedLoadKwh.ev')).toBe('พฤติกรรมการใช้ไฟ');
    expect(sectionOf('exportCentisatangPerKwh')).toBe('ราคารับซื้อไฟคืน');
  });
});

describe('rows', () => {
  it('get an id above any in use', () => {
    expect(nextRowId([])).toBe(0);
    expect(nextRowId([{ id: 4 }, { id: 1 }])).toBe(5);
  });

  it('show the units each tier covers', () => {
    const tiers = STARTING_FORM.tiers;
    expect(tiers.map((_, i) => tierRangeText(tiers, i))).toEqual([
      'หน่วยที่ 0–150',
      'หน่วยที่ 151–400',
      'หน่วยที่ 401 ขึ้นไป',
    ]);
    const unfinished = [
      { id: 0, upto: '', rate: '1' },
      { id: 1, upto: 'x', rate: '1' },
      { id: 2, upto: '', rate: '1' },
    ];
    expect(unfinished.map((_, i) => tierRangeText(unfinished, i))).toEqual([
      'หน่วยที่ 0–…',
      'หน่วยที่ …–…',
      'หน่วยที่ … ขึ้นไป',
    ]);
  });
});
