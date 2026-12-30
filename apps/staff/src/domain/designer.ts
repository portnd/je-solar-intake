import type { IntakeDetail } from './staff.ts';

/**
 * Opens a survey in the solar design program (ADR 0003 §7), which runs on JE's own computer at
 * this address. The answers go after the `#`: a browser keeps that part to itself, so it reaches
 * no server and no access log. Notes and the address text stay out; staff read those here.
 */
export const DESIGNER_URL = 'http://localhost:8765/';

export function designerUrl(
  detail: Pick<
    IntakeDetail,
    'referenceCode' | 'location' | 'billAmountSatang' | 'roofType' | 'daytimeUse'
  >,
): string {
  const answers = new URLSearchParams({
    survey: detail.referenceCode,
    lat: String(detail.location.lat),
    lon: String(detail.location.lng),
    roof: detail.roofType,
    day: detail.daytimeUse,
  });
  // The program works in whole baht; a customer's bill is an approximate monthly figure.
  if (detail.billAmountSatang !== null) {
    answers.set('bill', String(Math.round(detail.billAmountSatang / 100)));
  }
  return `${DESIGNER_URL}#${answers.toString()}`;
}
