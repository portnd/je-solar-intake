import { CONSENT_VERSION, INTAKE_CONSENT_TH, type Estimate } from '@je-solar/domain/contract';
import type { SurveyDraft } from '../domain/draft.ts';
import type { IntakeBody, SurveyConfig } from '../domain/survey.ts';

export const CONFIG: SurveyConfig = {
  consentVersion: CONSENT_VERSION,
  consentText: [...INTAKE_CONSENT_TH],
  peaLookupEnabled: false,
  estimatorAvailable: true,
  today: '2026-12-09',
  maxSurveySlots: 3,
  maxSurveyDaysAhead: 60,
  business: { name: 'JE Solar', phone: '0935982979' },
};

export const ESTIMATE: Estimate = {
  kind: 'estimate',
  systemType: 'on_grid',
  watt: 5000,
  panelCount: 9,
  demandKwh: 600,
  daytimeDemandKwh: 300,
  monthlyProductionKwh: { low: 573, high: 701 },
  monthlySavingSatang: { low: 162228, high: 179168 },
  priceSatang: { low: 12000000, high: 14000000 },
  paybackMonths: { low: 67, high: 87 },
};

/** A draft that passes every step. */
export const COMPLETE_DRAFT: SurveyDraft = {
  consent: true,
  location: { lat: 18.338188, lng: 99.542938 },
  addressNote: '  บ้านหลังที่ 2 ซอยวัด  ',
  roofType: 'metal_sheet',
  phase: 'single',
  usageKind: 'bill_amount',
  billBaht: '2,500',
  daytimeUse: 'some',
  plannedLoads: ['ev'],
  batteryInterest: 'unsure',
  wantsVisit: true,
  surveySlots: [
    { date: '2026-12-12', window: 'morning' },
    { date: '2026-12-14', window: 'afternoon' },
  ],
  note: '',
};

export const BODY: IntakeBody = {
  consentVersion: CONSENT_VERSION,
  location: { lat: 18.338188, lng: 99.542938 },
  addressNote: 'บ้านหลังที่ 2 ซอยวัด',
  roofType: 'metal_sheet',
  daytimeUse: 'some',
  plannedLoads: ['ev'],
  batteryInterest: 'unsure',
  phase: 'single',
  usage: { kind: 'bill_amount', amountSatang: 250000 },
  surveySlots: [
    { date: '2026-12-12', window: 'morning' },
    { date: '2026-12-14', window: 'afternoon' },
  ],
  note: null,
  source: 'richmenu',
};
