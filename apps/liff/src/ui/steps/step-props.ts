import type { FieldErrors, SurveyDraft } from '../../domain/draft.ts';
import type { SurveyConfig } from '../../domain/survey.ts';
import type { ProgressProps } from '../components/Layout.tsx';

/** What every question step receives from the wizard. */
export interface StepProps {
  readonly config: SurveyConfig;
  readonly draft: SurveyDraft;
  readonly errors: FieldErrors;
  readonly progress: ProgressProps | undefined;
  readonly update: (patch: Partial<SurveyDraft>) => void;
  readonly next: () => void;
  readonly back: () => void;
}
