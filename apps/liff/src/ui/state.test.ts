import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../domain/draft.ts';
import { COMPLETE_DRAFT, CONFIG, ESTIMATE } from '../test/fixtures.ts';
import { INITIAL_STATE, wizardReducer, type WizardState } from './state.ts';

const at = (patch: Partial<WizardState>): WizardState => ({ ...INITIAL_STATE, ...patch });
const created = { referenceCode: 'JE-7K3QX', estimate: ESTIMATE };

describe('wizardReducer', () => {
  it('moves forward only when the step is valid', () => {
    const blocked = wizardReducer(INITIAL_STATE, { type: 'next', config: CONFIG });
    expect(blocked.step).toBe('consent');
    expect(blocked.errors).toEqual({ consent: MESSAGES.consent });
    const moved = wizardReducer(at({ draft: COMPLETE_DRAFT }), { type: 'next', config: CONFIG });
    expect(moved.step).toBe('location');
    expect(moved.errors).toEqual({});
  });

  it('stays on the last step when asked for more', () => {
    expect(
      wizardReducer(at({ step: 'confirm', draft: COMPLETE_DRAFT }), {
        type: 'next',
        config: CONFIG,
      }).step,
    ).toBe('confirm');
  });

  it('goes back, never before the first step', () => {
    expect(wizardReducer(at({ step: 'roof' }), { type: 'back' }).step).toBe('location');
    expect(wizardReducer(INITIAL_STATE, { type: 'back' }).step).toBe('consent');
  });

  it('clears the message of a field the customer changes', () => {
    const state = at({ errors: { roofType: 'x', phase: 'y' } });
    expect(wizardReducer(state, { type: 'update', patch: { roofType: 'tile' } }).errors).toEqual({
      phase: 'y',
    });
    const usage = at({ errors: { usage: 'u', billBaht: 'b', daytimeUse: 'd' } });
    expect(wizardReducer(usage, { type: 'update', patch: { usageKind: 'unsure' } }).errors).toEqual(
      { daytimeUse: 'd' },
    );
  });

  it('jumps back to an earlier step but never ahead', () => {
    expect(wizardReducer(at({ step: 'confirm' }), { type: 'goto', step: 'roof' }).step).toBe(
      'roof',
    );
    expect(wizardReducer(at({ step: 'roof' }), { type: 'goto', step: 'confirm' }).step).toBe(
      'roof',
    );
  });

  it('freezes the survey while sending and after it is sent', () => {
    for (const submission of [
      { status: 'pending' as const },
      { status: 'done' as const, created, chatText: 't', delivery: 'sent' as const },
    ]) {
      const state = at({ step: 'confirm', draft: COMPLETE_DRAFT, submission });
      expect(wizardReducer(state, { type: 'update', patch: { note: 'late' } })).toBe(state);
      expect(wizardReducer(state, { type: 'back' })).toBe(state);
      expect(wizardReducer(state, { type: 'goto', step: 'roof' })).toBe(state);
    }
  });

  it('sends a rejected field back to its step with its message', () => {
    const state = wizardReducer(at({ step: 'confirm', submission: { status: 'pending' } }), {
      type: 'reject',
      field: 'surveySlots',
      step: 'schedule',
      message: 'm',
    });
    expect(state).toMatchObject({
      step: 'schedule',
      errors: { surveySlots: 'm' },
      submission: { status: 'idle' },
    });
  });

  it('keeps only the answer for the latest estimate request', () => {
    const loading = wizardReducer(INITIAL_STATE, { type: 'estimate_loading', key: 'b' });
    expect(wizardReducer(loading, { type: 'estimate_ready', key: 'a', result: ESTIMATE })).toBe(
      loading,
    );
    expect(
      wizardReducer(loading, {
        type: 'estimate_failed',
        key: 'a',
        failure: { kind: 'unavailable' },
      }),
    ).toBe(loading);
    expect(
      wizardReducer(loading, { type: 'estimate_ready', key: 'b', result: ESTIMATE }).estimate,
    ).toEqual({
      status: 'ready',
      key: 'b',
      result: ESTIMATE,
    });
    expect(
      wizardReducer(loading, {
        type: 'estimate_failed',
        key: 'b',
        failure: { kind: 'unavailable' },
      }).estimate,
    ).toEqual({
      status: 'failed',
      key: 'b',
      failure: { kind: 'unavailable' },
    });
  });

  it('tracks the submission and the chat delivery', () => {
    const pending = wizardReducer(INITIAL_STATE, { type: 'submit_pending' });
    expect(pending.submission).toEqual({ status: 'pending' });
    expect(
      wizardReducer(pending, { type: 'submit_failed', failure: { kind: 'unavailable' } })
        .submission,
    ).toEqual({
      status: 'failed',
      failure: { kind: 'unavailable' },
    });
    const done = wizardReducer(pending, { type: 'submit_done', created, chatText: 't' });
    expect(done.submission).toMatchObject({ status: 'done', delivery: 'sending' });
    expect(wizardReducer(done, { type: 'delivery', delivery: 'sent' }).submission).toMatchObject({
      delivery: 'sent',
    });
    expect(wizardReducer(pending, { type: 'delivery', delivery: 'sent' })).toBe(pending);
  });
});
