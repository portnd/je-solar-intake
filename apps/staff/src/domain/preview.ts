import {
  estimate,
  kwhForBill,
  type Estimate,
  type EstimateUnavailable,
  type EstimatorSettings,
} from '@je-solar/domain/contract';

/**
 * The settings page's preview: what a customer would see for a few sample homes with the figures
 * on screen, from the same domain functions the API uses (the bill becomes kWh with `kwhForBill`,
 * as the survey service does). Nothing is sent anywhere.
 */

/** Sample monthly bills: 1,500, 3,000 and 6,000 baht. */
export const PREVIEW_BILLS_SATANG = [150_000, 300_000, 600_000] as const;

export interface PreviewHome {
  readonly billSatang: number;
  readonly monthlyKwh: number;
  readonly result: Estimate | EstimateUnavailable;
}

/** Each sample home on the on-grid system, using about half its power in daylight. */
export function previewHomes(settings: EstimatorSettings): readonly PreviewHome[] {
  return PREVIEW_BILLS_SATANG.map((billSatang) => {
    const monthlyKwh = kwhForBill(settings.tariff, billSatang);
    return {
      billSatang,
      monthlyKwh,
      result: estimate(
        { monthlyKwh, daytimeUse: 'some', plannedLoads: [], systemType: 'on_grid' },
        settings,
      ),
    };
  });
}

/** Why a sample home has no number, for staff. */
export function previewUnavailableText(reason: EstimateUnavailable['reason']): string {
  switch (reason) {
    case 'no_offer':
      return 'ยังไม่มีแพ็กเกจ On-grid';
    case 'no_usage':
      return 'ค่าไฟนี้ไม่ถึงค่าบริการรายเดือน';
  }
}
