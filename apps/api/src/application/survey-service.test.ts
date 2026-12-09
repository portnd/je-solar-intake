import { CONSENT_VERSION, INTAKE_CONSENT_TH } from '@je-solar/domain';
import { AppError, err, ok, uuidV7Generator } from '@je-solar/kernel';
import { describe, expect, it, vi } from 'vitest';
import { SETTINGS, fixedClock, settingsReader } from '../../test/support.js';
import type {
  ActiveSettings,
  CustomerSealer,
  InsertIntakeOutcome,
  IntakeStore,
  NewIntake,
} from './ports.js';

/** A stand-in sealer: reversible and context-bound, so the service's use of it can be checked. */
const sealer: CustomerSealer = {
  seal: (plaintext, context) => ({
    keyId: 'fake',
    ciphertext: Buffer.from(`${context}|${Buffer.from(plaintext).toString('base64')}`),
  }),
  open: (sealed, context) => {
    const [boundTo, body] = sealed.ciphertext.toString().split('|');
    return boundTo === context && body !== undefined
      ? ok(Buffer.from(body, 'base64').toString())
      : err(new AppError('INTERNAL', 'wrong context'));
  },
  hmac: (value) => Buffer.from(value.padEnd(32, '#').slice(0, 32)),
};
import { SurveyService, type SubmitRequest } from './survey-service.js';

const ACTIVE: ActiveSettings = { id: uuidV7Generator.next<'SettingsId'>(), estimator: SETTINGS };
const CUSTOMER = { lineUserId: `U${'c'.repeat(32)}` };

const SUBMISSION: SubmitRequest = {
  consentVersion: CONSENT_VERSION,
  location: { lat: 18.338188, lng: 99.542938 },
  addressNote: null,
  roofType: 'metal_sheet',
  daytimeUse: 'some',
  plannedLoads: [],
  batteryInterest: 'no',
  phase: 'single',
  usage: { kind: 'bill_amount', amountSatang: 250_000 },
  surveySlots: [{ date: '2026-12-12', window: 'morning' }],
  note: null,
  source: 'richmenu',
};

function service(
  options: {
    outcomes?: InsertIntakeOutcome[];
    settings?: ActiveSettings | null;
    random?: number[];
  } = {},
) {
  const outcomes = [...(options.outcomes ?? [{ kind: 'inserted' }])];
  const inserted: NewIntake[] = [];
  const insert = vi.fn<IntakeStore['insert']>((intake) => {
    inserted.push(intake);
    return Promise.resolve(outcomes.shift() ?? { kind: 'inserted' });
  });
  let draw = 0;
  const svc = new SurveyService({
    clock: fixedClock('2026-12-09T03:00:00Z'),
    ids: uuidV7Generator,
    random: {
      bytes: (count) => new Uint8Array(count).fill(options.random?.[draw++] ?? 0),
    },
    settings: settingsReader(options.settings === undefined ? ACTIVE : options.settings),
    intakes: { insert },
    sealer,
    referencePrefix: 'JE',
    business: { name: 'JE Solar', phone: '0935982979' },
    dailyIntakeLimit: 5,
  });
  return { svc, insert, inserted };
}

describe('SurveyService.config', () => {
  it('describes the start screen with the Bangkok date', async () => {
    const config = await service().svc.config();
    expect(config).toEqual({
      consentVersion: CONSENT_VERSION,
      consentText: [...INTAKE_CONSENT_TH],
      peaLookupEnabled: false,
      estimatorAvailable: true,
      today: '2026-12-09',
      maxSurveySlots: 3,
      maxSurveyDaysAhead: 60,
      business: { name: 'JE Solar', phone: '0935982979' },
    });
  });

  it('says the estimator is unavailable until JE saves figures', async () => {
    expect((await service({ settings: null }).svc.config()).estimatorAvailable).toBe(false);
  });
});

describe('SurveyService.previewEstimate', () => {
  const answers = { daytimeUse: 'some', plannedLoads: [], batteryInterest: 'no' } as const;

  it('estimates from the bill with JE figures', async () => {
    const result = await service().svc.previewEstimate({
      ...answers,
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
    });
    expect(result.ok && result.value.kind).toBe('estimate');
  });

  it('is not_configured without figures and no_usage without a bill', async () => {
    const none = await service({ settings: null }).svc.previewEstimate({
      ...answers,
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
    });
    expect(none).toEqual({ ok: true, value: { kind: 'unavailable', reason: 'not_configured' } });
    const unsure = await service().svc.previewEstimate({ ...answers, usage: { kind: 'unsure' } });
    expect(unsure).toEqual({ ok: true, value: { kind: 'unavailable', reason: 'no_usage' } });
    const photo = await service().svc.previewEstimate({
      ...answers,
      usage: { kind: 'bill_photo' },
    });
    expect(photo).toEqual({ ok: true, value: { kind: 'unavailable', reason: 'no_usage' } });
  });

  it('is no_offer when JE sells no system of that type', async () => {
    const result = await service().svc.previewEstimate({
      ...answers,
      batteryInterest: 'yes',
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
    });
    expect(result).toEqual({ ok: true, value: { kind: 'unavailable', reason: 'no_offer' } });
  });

  it.each([
    [{ kind: 'bill_amount' }, 'usage.amountSatang'],
    [{ kind: 'bill_amount', amountSatang: 99 }, 'usage.amountSatang'],
    [{ kind: 'bill_amount', amountSatang: 100_000_001 }, 'usage.amountSatang'],
    [{ kind: 'bill_amount', amountSatang: 1.5 }, 'usage.amountSatang'],
    [{ kind: 'pea_lookup' }, 'usage.kind'],
  ])('refuses usage %j', async (usage, field) => {
    const result = await service().svc.previewEstimate({ ...answers, usage });
    expect(!result.ok && result.error.details).toMatchObject({ field });
  });
});

describe('SurveyService.submit', () => {
  it('stores a sealed customer, the shown estimate and returns the reference code', async () => {
    const { svc, inserted } = service({ random: [1] });
    const result = await svc.submit(CUSTOMER, SUBMISSION);
    expect(result).toMatchObject({ ok: true, value: { referenceCode: 'JE-11111' } });
    const [intake] = inserted;
    expect(intake?.settingsId).toBe(ACTIVE.id);
    expect(intake?.source).toBe('richmenu');
    expect(intake?.estimate.kind).toBe('estimate');
    expect(intake?.customer.sealed.ciphertext.includes(Buffer.from(CUSTOMER.lineUserId))).toBe(
      false,
    );
    expect(
      intake && sealer.open(intake.customer.sealed, `je-solar:intake:${intake.id}:line_user`),
    ).toEqual({ ok: true, value: CUSTOMER.lineUserId });
    expect(intake?.customer.hmac.equals(sealer.hmac(CUSTOMER.lineUserId))).toBe(true);
  });

  it('draws a new code and id when the code is taken', async () => {
    const { svc, inserted } = service({
      outcomes: [{ kind: 'reference_taken' }, { kind: 'inserted' }],
      random: [1, 2],
    });
    const result = await svc.submit(CUSTOMER, SUBMISSION);
    expect(result).toMatchObject({ ok: true, value: { referenceCode: 'JE-22222' } });
    expect(inserted.map((i) => i.referenceCode)).toEqual(['JE-11111', 'JE-22222']);
    expect(inserted[0]?.id).not.toBe(inserted[1]?.id);
  });

  it('gives up after five clashes', async () => {
    const { svc } = service({
      outcomes: Array.from({ length: 5 }, () => ({ kind: 'reference_taken' }) as const),
    });
    await expect(svc.submit(CUSTOMER, SUBMISSION)).rejects.toThrow(/No free reference code/);
  });

  it('is 429 with the seconds until Bangkok midnight at the daily limit', async () => {
    const { svc } = service({ outcomes: [{ kind: 'daily_limit_reached' }] });
    const result = await svc.submit(CUSTOMER, SUBMISSION);
    expect(!result.ok && result.error.code).toBe('RATE_LIMITED');
    // 03:00Z is 10:00 in Bangkok: 14 hours to midnight.
    expect(!result.ok && result.error.details).toEqual({
      reason: 'daily_limit',
      retryAfterSeconds: 14 * 3600,
    });
  });

  it('keeps no settings id when JE has no figures', async () => {
    const { svc, inserted } = service({ settings: null });
    await svc.submit(CUSTOMER, { ...SUBMISSION, source: null });
    expect(inserted[0]?.settingsId).toBeNull();
    expect(inserted[0]?.source).toBeNull();
    expect(inserted[0]?.estimate).toEqual({ kind: 'unavailable', reason: 'not_configured' });
  });

  it.each([
    ['the PEA lookup (not in v1)', { usage: { kind: 'pea_lookup' } }, 'usage.kind'],
    ['a bad source code', { source: 'Rich Menu!' }, 'source'],
    ['an old consent', { consentVersion: '2020-01-01' }, 'consentVersion'],
    [
      'a date today',
      { surveySlots: [{ date: '2026-12-09', window: 'morning' }] },
      'surveySlots[0].date',
    ],
    ['a point outside Thailand', { location: { lat: 35.68, lng: 139.69 } }, 'location'],
  ])('refuses %s without storing anything', async (_name, override, field) => {
    const { svc, insert } = service();
    const result = await svc.submit(CUSTOMER, { ...SUBMISSION, ...override });
    expect(!result.ok && result.error.code).toBe('VALIDATION_FAILED');
    expect(!result.ok && String(result.error.details?.['field'])).toContain(field.split('[')[0]);
    expect(insert).not.toHaveBeenCalled();
  });
});
