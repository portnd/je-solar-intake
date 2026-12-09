import type { Estimate, EstimatorSettings } from '@je-solar/domain/contract';
import type { IntakeDetail, IntakeSummary, SignedInStaff, StaffMember } from '../domain/staff.ts';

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

/** Made of a repeated character, so secret scanners do not mistake it for a real code. */
export const ENROLMENT_CODE = 'Q'.repeat(43);

export const MANAGER: SignedInStaff = {
  kind: 'staff',
  id: '01936b2e-0000-7000-8000-000000000001',
  label: 'คุณเอ',
  role: 'manager',
};

export const VIEWER: SignedInStaff = {
  kind: 'staff',
  id: '01936b2e-0000-7000-8000-000000000002',
  label: 'ช่างบี',
  role: 'viewer',
};

export const SUMMARY: IntakeSummary = {
  referenceCode: 'JE-7K3QX',
  createdAt: '2026-12-09T07:05:00.000Z',
  status: 'new',
  usageKind: 'bill_amount',
  billAmountSatang: 250_000,
  roofType: 'metal_sheet',
  estimate: ESTIMATE,
  source: 'richmenu',
  quoteSatang: null,
};

export const DETAIL: IntakeDetail = {
  ...SUMMARY,
  location: { lat: 18.338188, lng: 99.542938 },
  addressNote: 'บ้านสีขาว ข้างร้านกาแฟ',
  daytimeUse: 'most',
  plannedLoads: ['ev'],
  batteryInterest: 'unsure',
  phase: 'single',
  customerNote: 'สะดวกช่วงเย็น',
  staffNote: null,
  consentVersion: '2026-12-01',
  statusChangedAt: null,
  statusChangedBy: null,
  history: [
    { at: '2026-12-09T07:05:00.000Z', action: 'intake.submitted', by: null, from: null, to: 'new' },
  ],
};

export const MANAGER_MEMBER: StaffMember = {
  id: MANAGER.id,
  label: MANAGER.label,
  role: 'manager',
  active: true,
  createdAt: '2026-12-01T03:00:00.000Z',
};

export const VIEWER_MEMBER: StaffMember = {
  id: VIEWER.id,
  label: VIEWER.label,
  role: 'viewer',
  active: true,
  createdAt: '2026-12-02T03:00:00.000Z',
};

export const MEMBERS: readonly StaffMember[] = [MANAGER_MEMBER, VIEWER_MEMBER];

/** JE's figures as a manager would save them: PEA type 1.2 with an Ft and four offers. */
export const ESTIMATOR: EstimatorSettings = {
  yieldWhPerKwpDay: 4_000,
  yieldVariationBp: 1_000,
  panelWatt: 580,
  offers: [
    { systemType: 'on_grid', watt: 3_000, priceMinSatang: 9_900_000, priceMaxSatang: 11_900_000 },
    { systemType: 'on_grid', watt: 5_000, priceMinSatang: 13_900_000, priceMaxSatang: 15_900_000 },
    { systemType: 'on_grid', watt: 10_000, priceMinSatang: 23_900_000, priceMaxSatang: 27_900_000 },
    { systemType: 'hybrid', watt: 5_000, priceMinSatang: 22_900_000, priceMaxSatang: 25_900_000 },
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
};
