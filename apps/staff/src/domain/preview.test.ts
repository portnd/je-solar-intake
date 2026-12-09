import { estimate, kwhForBill } from '@je-solar/domain/contract';
import { describe, expect, it } from 'vitest';
import { ESTIMATOR } from '../test/fixtures.ts';
import { PREVIEW_BILLS_SATANG, previewHomes, previewUnavailableText } from './preview.ts';

describe('previewHomes', () => {
  it('turns each sample bill into kWh and an on-grid estimate, as the API does', () => {
    const homes = previewHomes(ESTIMATOR);
    expect(homes.map((home) => home.billSatang)).toEqual([...PREVIEW_BILLS_SATANG]);
    for (const home of homes) {
      const monthlyKwh = kwhForBill(ESTIMATOR.tariff, home.billSatang);
      expect(home.monthlyKwh).toBe(monthlyKwh);
      expect(home.result).toEqual(
        estimate(
          { monthlyKwh, daytimeUse: 'some', plannedLoads: [], systemType: 'on_grid' },
          ESTIMATOR,
        ),
      );
    }
    // Pinned once, so a change in the domain's maths shows up here too.
    expect(homes[0]).toMatchObject({
      monthlyKwh: 344,
      result: { kind: 'estimate', watt: 3_000, paybackMonths: { low: 76, high: 103 } },
    });
    expect(homes[2]?.result).toMatchObject({ watt: 5_000, panelCount: 9 });
  });

  it('has no number without an on-grid offer, or for a bill under the service charge', () => {
    const hybridOnly = {
      ...ESTIMATOR,
      offers: ESTIMATOR.offers.filter((offer) => offer.systemType === 'hybrid'),
    };
    expect(previewHomes(hybridOnly).map((home) => home.result)).toEqual(
      PREVIEW_BILLS_SATANG.map(() => ({ kind: 'unavailable', reason: 'no_offer' })),
    );
    const costly = { ...ESTIMATOR, tariff: { ...ESTIMATOR.tariff, serviceChargeSatang: 150_000 } };
    expect(previewHomes(costly)[0]).toEqual({
      billSatang: 150_000,
      monthlyKwh: 0,
      result: { kind: 'unavailable', reason: 'no_usage' },
    });
  });
});

describe('previewUnavailableText', () => {
  it('says why in Thai', () => {
    expect(previewUnavailableText('no_offer')).toBe('ยังไม่มีแพ็กเกจ On-grid');
    expect(previewUnavailableText('no_usage')).toBe('ค่าไฟนี้ไม่ถึงค่าบริการรายเดือน');
  });
});
