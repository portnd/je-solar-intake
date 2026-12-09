import { useCallback, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import { buildChatSummary } from '../domain/chat-summary.ts';
import {
  FIELD_STEP,
  STEPS,
  buildEstimateRequest,
  buildIntake,
  estimateRequestKey,
  fieldKeyFor,
  rejectedFieldMessage,
  type Step,
  type SurveyDraft,
} from '../domain/draft.ts';
import type { EstimateRequest, SurveyConfig } from '../domain/survey.ts';
import type { SurveyApi } from '../infrastructure/api-client.ts';
import type { LocatePosition } from '../infrastructure/geolocation.ts';
import type { LiffPort } from '../infrastructure/liff-port.ts';
import { Spinner } from './components/controls.tsx';
import { Screen, type ProgressProps } from './components/Layout.tsx';
import { INITIAL_STATE, wizardReducer } from './state.ts';
import { ConfirmStep } from './steps/ConfirmStep.tsx';
import { ConsentStep } from './steps/ConsentStep.tsx';
import { DoneStep } from './steps/DoneStep.tsx';
import { EstimateStep } from './steps/EstimateStep.tsx';
import { HouseholdStep } from './steps/HouseholdStep.tsx';
import type { Basemap } from './map/basemaps.ts';
import { LocationStep } from './steps/LocationStep.tsx';
import { RoofStep } from './steps/RoofStep.tsx';
import { ScheduleStep } from './steps/ScheduleStep.tsx';
import { UsageStep } from './steps/UsageStep.tsx';
import type { StepProps } from './steps/step-props.ts';

export const STEP_LABELS: Readonly<Record<Step, string>> = {
  consent: 'เริ่มต้น',
  location: 'ตำแหน่งบ้าน',
  roof: 'หลังคาและระบบไฟ',
  usage: 'การใช้ไฟ',
  household: 'แผนในบ้าน',
  estimate: 'ราคาเบื้องต้น',
  schedule: 'วันนัดสำรวจ',
  confirm: 'ตรวจสอบและส่ง',
};

/** Steps after the consent screen are counted in the progress bar. */
export function progressFor(step: Step): ProgressProps | undefined {
  const index = STEPS.indexOf(step);
  if (index <= 0) return undefined;
  return { current: index, total: STEPS.length - 1, label: STEP_LABELS[step] };
}

/** After a refused "next", brings the first message into view (it may be below the fold). */
function revealFirstError(): void {
  requestAnimationFrame(() => {
    document.querySelector('.field-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}

export interface WizardDeps {
  readonly config: SurveyConfig;
  readonly api: SurveyApi;
  readonly liff: LiffPort;
  readonly locate: LocatePosition;
  readonly basemaps: readonly Basemap[];
  /** The validated `?src=` of the LIFF URL, read when submitting. */
  readonly source: () => string | null;
  /** Sends the customer to LINE Login after a 401; the page reloads. */
  readonly relogin: () => void;
  readonly copy: ((text: string) => Promise<void>) | undefined;
}

export function Wizard({
  config,
  api,
  liff,
  locate,
  basemaps,
  source,
  relogin,
  copy,
}: WizardDeps): ReactNode {
  const [state, dispatch] = useReducer(wizardReducer, INITIAL_STATE);
  // Set synchronously on the first tap, so a double tap cannot send two surveys.
  const submitting = useRef(false);

  const request = useMemo(() => buildEstimateRequest(state.draft), [state.draft]);
  const requestKey = request === null ? null : estimateRequestKey(request);

  const loadEstimate = useCallback(
    async (body: EstimateRequest, key: string): Promise<void> => {
      dispatch({ type: 'estimate_loading', key });
      const result = await api.estimate(body);
      if (result.ok) {
        dispatch({ type: 'estimate_ready', key, result: result.value });
      } else if (result.error.kind === 'unauthenticated') {
        relogin();
      } else {
        dispatch({ type: 'estimate_failed', key, failure: result.error });
      }
    },
    [api, relogin],
  );

  const { step, estimate } = state;
  useEffect(() => {
    if (
      step !== 'estimate' ||
      !config.estimatorAvailable ||
      request === null ||
      requestKey === null
    ) {
      return;
    }
    if (estimate.status !== 'idle' && estimate.key === requestKey) return;
    void loadEstimate(request, requestKey);
  }, [step, config.estimatorAvailable, request, requestKey, estimate, loadEstimate]);

  // The estimate the customer saw for their current answers; it goes into the chat summary.
  const shownEstimate =
    config.estimatorAvailable && estimate.status === 'ready' && estimate.key === requestKey
      ? estimate.result
      : null;

  const built = useMemo(
    () => (step === 'confirm' ? buildIntake(state.draft, config, source()) : null),
    [step, state.draft, config, source],
  );

  useEffect(() => {
    if (built !== null && !built.ok) {
      dispatch({
        type: 'reject',
        field: built.field,
        step: FIELD_STEP[built.field],
        message: built.message,
      });
    }
  }, [built]);

  const submit = useCallback(async (): Promise<void> => {
    if (submitting.current || built?.ok !== true) return;
    submitting.current = true;
    dispatch({ type: 'submit_pending' });
    const result = await api.submitIntake(built.body);
    if (!result.ok) {
      submitting.current = false;
      const failure = result.error;
      if (failure.kind === 'unauthenticated') {
        relogin();
        return;
      }
      const field =
        failure.kind === 'validation' && failure.field !== null ? fieldKeyFor(failure.field) : null;
      if (field === null) {
        dispatch({ type: 'submit_failed', failure });
      } else {
        dispatch({
          type: 'reject',
          field,
          step: FIELD_STEP[field],
          message: rejectedFieldMessage(field),
        });
      }
      return;
    }
    const chatText = buildChatSummary({
      referenceCode: result.value.referenceCode,
      body: built.body,
      estimate: shownEstimate,
    });
    dispatch({ type: 'submit_done', created: result.value, chatText });
    if (!liff.isInClient()) {
      dispatch({ type: 'delivery', delivery: 'not_sent' });
      return;
    }
    try {
      await liff.sendText(chatText);
      dispatch({ type: 'delivery', delivery: 'sent' });
    } catch {
      dispatch({ type: 'delivery', delivery: 'not_sent' });
    }
  }, [api, built, liff, relogin, shownEstimate]);

  if (state.submission.status === 'done') {
    return (
      <DoneStep
        config={config}
        referenceCode={state.submission.created.referenceCode}
        chatText={state.submission.chatText}
        delivery={state.submission.delivery}
        inClient={liff.isInClient()}
        billPhoto={state.draft.usageKind === 'bill_photo'}
        wantsVisit={state.draft.wantsVisit}
        close={() => {
          liff.closeWindow();
        }}
        copy={copy}
      />
    );
  }

  const common: StepProps = {
    config,
    draft: state.draft,
    errors: state.errors,
    progress: progressFor(step),
    update: (patch: Partial<SurveyDraft>) => {
      dispatch({ type: 'update', patch });
    },
    next: () => {
      dispatch({ type: 'next', config });
      revealFirstError();
    },
    back: () => {
      dispatch({ type: 'back' });
    },
  };

  switch (step) {
    case 'consent':
      return <ConsentStep {...common} />;
    case 'location':
      return <LocationStep {...common} locate={locate} basemaps={basemaps} />;
    case 'roof':
      return <RoofStep {...common} />;
    case 'usage':
      return <UsageStep {...common} />;
    case 'household':
      return <HouseholdStep {...common} />;
    case 'estimate':
      return (
        <EstimateStep
          config={config}
          progress={common.progress}
          estimate={estimate}
          back={common.back}
          choose={(wantsVisit) => {
            dispatch({ type: 'update', patch: { wantsVisit } });
            dispatch({ type: 'next', config });
          }}
          retry={() => {
            if (request !== null && requestKey !== null) void loadEstimate(request, requestKey);
          }}
        />
      );
    case 'schedule':
      return <ScheduleStep {...common} />;
    case 'confirm':
      if (built?.ok !== true) {
        return (
          <Screen brandName={config.business.name} title={STEP_LABELS.confirm}>
            <Spinner label="กำลังตรวจสอบข้อมูล…" />
          </Screen>
        );
      }
      return (
        <ConfirmStep
          config={config}
          progress={common.progress}
          chatPreview={buildChatSummary({
            referenceCode: null,
            body: built.body,
            estimate: shownEstimate,
          })}
          submission={state.submission}
          submit={() => {
            void submit();
          }}
          back={common.back}
          goto={(target) => {
            dispatch({ type: 'goto', step: target });
          }}
        />
      );
  }
}
