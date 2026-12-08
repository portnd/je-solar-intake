import {
  EMPTY_DRAFT,
  FIELD_KEYS,
  STEPS,
  validateStep,
  type FieldErrors,
  type FieldKey,
  type Step,
  type SurveyDraft,
} from '../domain/draft.ts';
import type { EstimateResult, IntakeCreated, SurveyConfig } from '../domain/survey.ts';
import type { ApiFailure } from '../infrastructure/api-client.ts';

/** The wizard's state: which screen, the answers, and the two calls it makes. */

export type EstimateState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly key: string }
  | { readonly status: 'ready'; readonly key: string; readonly result: EstimateResult }
  | { readonly status: 'failed'; readonly key: string; readonly failure: ApiFailure };

export type Delivery = 'sending' | 'sent' | 'not_sent';

export type SubmissionState =
  | { readonly status: 'idle' }
  | { readonly status: 'pending' }
  | { readonly status: 'failed'; readonly failure: ApiFailure }
  | {
      readonly status: 'done';
      readonly created: IntakeCreated;
      readonly chatText: string;
      readonly delivery: Delivery;
    };

export interface WizardState {
  readonly step: Step;
  readonly draft: SurveyDraft;
  readonly errors: FieldErrors;
  readonly estimate: EstimateState;
  readonly submission: SubmissionState;
}

export type WizardAction =
  | { readonly type: 'update'; readonly patch: Partial<SurveyDraft> }
  | { readonly type: 'next'; readonly config: SurveyConfig }
  | { readonly type: 'back' }
  /** Jump back to an earlier step to change an answer (from the confirm screen). */
  | { readonly type: 'goto'; readonly step: Step }
  | {
      readonly type: 'reject';
      readonly field: FieldKey;
      readonly step: Step;
      readonly message: string;
    }
  | { readonly type: 'estimate_loading'; readonly key: string }
  | { readonly type: 'estimate_ready'; readonly key: string; readonly result: EstimateResult }
  | { readonly type: 'estimate_failed'; readonly key: string; readonly failure: ApiFailure }
  | { readonly type: 'submit_pending' }
  | { readonly type: 'submit_failed'; readonly failure: ApiFailure }
  | { readonly type: 'submit_done'; readonly created: IntakeCreated; readonly chatText: string }
  | { readonly type: 'delivery'; readonly delivery: Delivery };

export const INITIAL_STATE: WizardState = {
  step: 'consent',
  draft: EMPTY_DRAFT,
  errors: {},
  estimate: { status: 'idle' },
  submission: { status: 'idle' },
};

function isCurrentEstimate(state: WizardState, key: string): boolean {
  return state.estimate.status === 'loading' && state.estimate.key === key;
}

/** The errors minus those for fields the customer just changed. */
function withoutKeys(errors: FieldErrors, keys: readonly string[]): FieldErrors {
  const rest: FieldErrors = {};
  for (const field of FIELD_KEYS) {
    const message = errors[field];
    if (message !== undefined && !keys.includes(field)) rest[field] = message;
  }
  return rest;
}

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case 'update': {
      // A submitted survey is final: nothing may change it afterwards.
      if (state.submission.status === 'done' || state.submission.status === 'pending') {
        return state;
      }
      const keys = Object.keys(action.patch);
      const errors = withoutKeys(
        state.errors,
        keys.includes('usageKind') ? [...keys, 'usage', 'billBaht'] : keys,
      );
      return { ...state, draft: { ...state.draft, ...action.patch }, errors };
    }
    case 'next': {
      const errors = validateStep(state.step, state.draft, action.config);
      if (Object.keys(errors).length > 0) return { ...state, errors };
      const index = STEPS.indexOf(state.step);
      const step = STEPS[index + 1] ?? state.step;
      return { ...state, step, errors: {} };
    }
    case 'back': {
      if (state.submission.status === 'pending' || state.submission.status === 'done') return state;
      const index = STEPS.indexOf(state.step);
      return { ...state, step: STEPS[Math.max(0, index - 1)] ?? 'consent', errors: {} };
    }
    case 'goto':
      if (state.submission.status === 'pending' || state.submission.status === 'done') return state;
      return STEPS.indexOf(action.step) <= STEPS.indexOf(state.step)
        ? { ...state, step: action.step, errors: {} }
        : state;
    case 'reject':
      return {
        ...state,
        step: action.step,
        errors: { [action.field]: action.message },
        submission: { status: 'idle' },
      };
    case 'estimate_loading':
      return { ...state, estimate: { status: 'loading', key: action.key } };
    // A late answer for answers the customer has since changed is dropped.
    case 'estimate_ready':
      return isCurrentEstimate(state, action.key)
        ? { ...state, estimate: { status: 'ready', key: action.key, result: action.result } }
        : state;
    case 'estimate_failed':
      return isCurrentEstimate(state, action.key)
        ? { ...state, estimate: { status: 'failed', key: action.key, failure: action.failure } }
        : state;
    case 'submit_pending':
      return { ...state, submission: { status: 'pending' } };
    case 'submit_failed':
      return { ...state, submission: { status: 'failed', failure: action.failure } };
    case 'submit_done':
      return {
        ...state,
        submission: {
          status: 'done',
          created: action.created,
          chatText: action.chatText,
          delivery: 'sending',
        },
      };
    case 'delivery':
      return state.submission.status === 'done'
        ? { ...state, submission: { ...state.submission, delivery: action.delivery } }
        : state;
  }
}
