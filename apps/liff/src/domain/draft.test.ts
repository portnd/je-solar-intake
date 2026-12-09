import { describe, expect, it } from 'vitest';
import { BODY, COMPLETE_DRAFT, CONFIG } from '../test/fixtures.ts';
import {
  EMPTY_DRAFT,
  FIELD_KEYS,
  FIELD_STEP,
  MESSAGES,
  STEPS,
  buildEstimateRequest,
  buildIntake,
  estimateRequestKey,
  fieldKeyFor,
  firstError,
  firstIncompleteStep,
  maxSlots,
  rejectedFieldMessage,
  roundCoordinate,
  stepAfter,
  stepBefore,
  stepsFor,
  textLength,
  validateStep,
  type SurveyDraft,
} from './draft.ts';

const draft = (patch: Partial<SurveyDraft>): SurveyDraft => ({ ...COMPLETE_DRAFT, ...patch });

describe('validateStep', () => {
  it('lets a complete draft through every step', () => {
    for (const step of STEPS) expect(validateStep(step, COMPLETE_DRAFT, CONFIG)).toEqual({});
  });

  it('requires consent', () => {
    expect(validateStep('consent', EMPTY_DRAFT, CONFIG)).toEqual({ consent: MESSAGES.consent });
  });

  it('requires a pin inside Thailand and a short address note', () => {
    expect(validateStep('location', EMPTY_DRAFT, CONFIG)).toEqual({
      location: MESSAGES.locationMissing,
    });
    expect(
      validateStep('location', draft({ location: { lat: 35.68, lng: 139.69 } }), CONFIG),
    ).toEqual({
      location: MESSAGES.locationOutside,
    });
    expect(validateStep('location', draft({ addressNote: 'ก'.repeat(201) }), CONFIG)).toEqual({
      addressNote: MESSAGES.addressNote,
    });
    // Length counts code points after trimming, as the API does.
    expect(
      validateStep('location', draft({ addressNote: ` ${'ก'.repeat(200)} ` }), CONFIG),
    ).toEqual({});
  });

  it('requires roof type and phase', () => {
    expect(validateStep('roof', EMPTY_DRAFT, CONFIG)).toEqual({
      roofType: MESSAGES.roofType,
      phase: MESSAGES.phase,
    });
  });

  it('requires a usage answer, a valid bill when chosen, and daytime use', () => {
    expect(validateStep('usage', EMPTY_DRAFT, CONFIG)).toEqual({
      usage: MESSAGES.usage,
      daytimeUse: MESSAGES.daytimeUse,
    });
    expect(validateStep('usage', draft({ billBaht: '' }), CONFIG)).toEqual({
      billBaht: MESSAGES.billEmpty,
    });
    expect(validateStep('usage', draft({ billBaht: '12.5' }), CONFIG)).toEqual({
      billBaht: MESSAGES.billNotWhole,
    });
    expect(validateStep('usage', draft({ billBaht: '0' }), CONFIG)).toEqual({
      billBaht: MESSAGES.billRange,
    });
    expect(validateStep('usage', draft({ usageKind: 'unsure', billBaht: 'junk' }), CONFIG)).toEqual(
      {},
    );
  });

  it('requires battery interest; planned loads are optional', () => {
    expect(validateStep('household', EMPTY_DRAFT, CONFIG)).toEqual({
      batteryInterest: MESSAGES.batteryInterest,
    });
    expect(validateStep('household', draft({ plannedLoads: [] }), CONFIG)).toEqual({});
  });

  it('requires one to the maximum number of slots and a short note', () => {
    expect(validateStep('schedule', draft({ surveySlots: [] }), CONFIG)).toEqual({
      surveySlots: MESSAGES.surveySlots,
    });
    const four = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map((date) => ({
      date,
      window: 'morning' as const,
    }));
    expect(validateStep('schedule', draft({ surveySlots: four }), CONFIG)).toEqual({
      surveySlots: MESSAGES.surveySlots,
    });
    expect(validateStep('schedule', draft({ note: 'x'.repeat(501) }), CONFIG)).toEqual({
      note: MESSAGES.note,
    });
  });
});

describe('helpers', () => {
  it('caps slots at the contract even if the API offers more', () => {
    expect(maxSlots(CONFIG)).toBe(3);
    expect(maxSlots({ ...CONFIG, maxSurveySlots: 9 })).toBe(3);
    expect(maxSlots({ ...CONFIG, maxSurveySlots: 1 })).toBe(1);
  });

  it('rounds coordinates to six decimals', () => {
    expect(roundCoordinate(18.33818849)).toBe(18.338188);
    expect(roundCoordinate(99.5429385)).toBe(99.542939);
  });

  it('counts code points after trimming', () => {
    expect(textLength('  ab  ')).toBe(2);
    expect(textLength('👍🏽')).toBe(2);
  });

  it('finds the first error in screen order', () => {
    expect(firstError({})).toBeNull();
    expect(firstError({ note: 'n', roofType: 'r' })).toEqual({ field: 'roofType', message: 'r' });
  });

  it('finds the first incomplete step', () => {
    expect(firstIncompleteStep(COMPLETE_DRAFT, CONFIG)).toBeNull();
    expect(firstIncompleteStep(draft({ phase: null }), CONFIG)).toBe('roof');
    expect(firstIncompleteStep(EMPTY_DRAFT, CONFIG)).toBe('consent');
  });

  it('maps every field to a step', () => {
    for (const field of FIELD_KEYS) expect(STEPS).toContain(FIELD_STEP[field]);
  });

  it('maps API and domain field paths to fields on screen', () => {
    expect(fieldKeyFor('consentVersion')).toBe('consent');
    expect(fieldKeyFor('location.lat')).toBe('location');
    expect(fieldKeyFor('addressNote')).toBe('addressNote');
    expect(fieldKeyFor('roofType')).toBe('roofType');
    expect(fieldKeyFor('phase')).toBe('phase');
    expect(fieldKeyFor('usage.amountSatang')).toBe('billBaht');
    expect(fieldKeyFor('usage.kind')).toBe('usage');
    expect(fieldKeyFor('daytimeUse')).toBe('daytimeUse');
    expect(fieldKeyFor('plannedLoads.1')).toBe('plannedLoads');
    expect(fieldKeyFor('batteryInterest')).toBe('batteryInterest');
    expect(fieldKeyFor('surveySlots.0.date')).toBe('surveySlots');
    expect(fieldKeyFor('note')).toBe('note');
    expect(fieldKeyFor('source')).toBeNull();
    expect(fieldKeyFor('')).toBeNull();
  });

  it('has a message for every rejected field', () => {
    for (const field of FIELD_KEYS) expect(rejectedFieldMessage(field).length).toBeGreaterThan(0);
    expect(rejectedFieldMessage('consent')).toBe(MESSAGES.consentOutdated);
    expect(rejectedFieldMessage('surveySlots')).toBe(MESSAGES.surveySlotsInvalid);
  });
});

describe('buildEstimateRequest', () => {
  it('builds the preview body from the answers', () => {
    expect(buildEstimateRequest(COMPLETE_DRAFT)).toEqual({
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
      daytimeUse: 'some',
      plannedLoads: ['ev'],
      batteryInterest: 'unsure',
    });
    expect(buildEstimateRequest(draft({ usageKind: 'unsure' }))?.usage).toEqual({ kind: 'unsure' });
    // A bill photo needs no amount, and a stale typed amount is not sent with it.
    expect(
      buildEstimateRequest(draft({ usageKind: 'bill_photo', billBaht: 'junk' }))?.usage,
    ).toEqual({ kind: 'bill_photo' });
    expect(
      validateStep('usage', draft({ usageKind: 'bill_photo', billBaht: 'junk' }), CONFIG),
    ).toEqual({});
  });

  it('is null while an answer it needs is missing or invalid', () => {
    expect(buildEstimateRequest(EMPTY_DRAFT)).toBeNull();
    expect(buildEstimateRequest(draft({ billBaht: 'abc' }))).toBeNull();
    expect(buildEstimateRequest(draft({ daytimeUse: null }))).toBeNull();
    expect(buildEstimateRequest(draft({ batteryInterest: null }))).toBeNull();
  });

  it('keys requests by content, not load order', () => {
    const a = buildEstimateRequest(draft({ plannedLoads: ['ev', 'air_conditioner'] }));
    const b = buildEstimateRequest(draft({ plannedLoads: ['air_conditioner', 'ev'] }));
    const c = buildEstimateRequest(draft({ billBaht: '2600' }));
    if (a === null || b === null || c === null) throw new Error('expected requests');
    expect(estimateRequestKey(a)).toBe(estimateRequestKey(b));
    expect(estimateRequestKey(a)).not.toBe(estimateRequestKey(c));
  });
});

describe('buildIntake', () => {
  it('builds the body the API expects, trimmed and with the source', () => {
    expect(buildIntake(COMPLETE_DRAFT, CONFIG, 'richmenu')).toEqual({ ok: true, body: BODY });
  });

  it('omits the source when there is none and sends empty notes as null', () => {
    const result = buildIntake(draft({ addressNote: '   ', note: '\n' }), CONFIG, null);
    if (!result.ok) throw new Error('expected ok');
    expect(result.body).not.toHaveProperty('source');
    expect(result.body.addressNote).toBeNull();
    expect(result.body.note).toBeNull();
  });

  it('sends slots in calendar order, morning first', () => {
    const result = buildIntake(
      draft({
        surveySlots: [
          { date: '2026-12-14', window: 'afternoon' },
          { date: '2026-12-12', window: 'afternoon' },
          { date: '2026-12-12', window: 'morning' },
        ],
      }),
      CONFIG,
      null,
    );
    if (!result.ok) throw new Error('expected ok');
    expect(result.body.surveySlots).toEqual([
      { date: '2026-12-12', window: 'morning' },
      { date: '2026-12-12', window: 'afternoon' },
      { date: '2026-12-14', window: 'afternoon' },
    ]);
  });

  it('points at the first incomplete step', () => {
    expect(buildIntake(draft({ roofType: null }), CONFIG, null)).toEqual({
      ok: false,
      field: 'roofType',
      message: MESSAGES.roofType,
    });
  });

  it('catches what only the domain parser knows: a date outside the window', () => {
    expect(
      buildIntake(
        draft({ surveySlots: [{ date: '2026-12-09', window: 'morning' }] }),
        CONFIG,
        null,
      ),
    ).toEqual({ ok: false, field: 'surveySlots', message: MESSAGES.surveySlotsInvalid });
  });

  it('asks to reopen when the API serves a newer consent than this build', () => {
    expect(buildIntake(COMPLETE_DRAFT, { ...CONFIG, consentVersion: '2099-01-01' }, null)).toEqual({
      ok: false,
      field: 'consent',
      message: MESSAGES.consentOutdated,
    });
  });
});

describe('the customer path', () => {
  it('skips the schedule unless the customer asked for a visit', () => {
    const estimateOnly = draft({ wantsVisit: false });
    expect(stepsFor(estimateOnly)).not.toContain('schedule');
    expect(stepAfter('estimate', estimateOnly)).toBe('confirm');
    expect(stepBefore('confirm', estimateOnly)).toBe('estimate');
    const visit = draft({ wantsVisit: true });
    expect(stepsFor(visit)).toEqual(STEPS);
    expect(stepAfter('estimate', visit)).toBe('schedule');
    expect(stepBefore('confirm', visit)).toBe('schedule');
    expect(stepAfter('confirm', visit)).toBe('confirm');
    expect(stepBefore('consent', visit)).toBe('consent');
  });

  it('needs dates only for a visit, and never sends dates without one', () => {
    const estimateOnly = draft({ wantsVisit: false, surveySlots: [] });
    expect(validateStep('schedule', estimateOnly, CONFIG)).toEqual({});
    expect(validateStep('schedule', draft({ wantsVisit: true, surveySlots: [] }), CONFIG)).toEqual({
      surveySlots: MESSAGES.surveySlots,
    });
    const built = buildIntake(draft({ wantsVisit: false }), CONFIG, null);
    expect(built.ok && built.body.surveySlots).toEqual([]);
  });
});
