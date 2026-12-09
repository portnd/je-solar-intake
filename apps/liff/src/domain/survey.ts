import type { Estimate } from '@je-solar/domain/contract';

/** What GET /v1/survey/config returns (docs/api.md). */
export interface SurveyConfig {
  readonly consentVersion: string;
  readonly consentText: readonly string[];
  readonly peaLookupEnabled: boolean;
  readonly estimatorAvailable: boolean;
  /** Today's Bangkok calendar date, `YYYY-MM-DD`. */
  readonly today: string;
  readonly maxSurveySlots: number;
  readonly maxSurveyDaysAhead: number;
  readonly business: { readonly name: string; readonly phone: string };
}

/**
 * Why there is no number. `not_configured` comes from the API (JE has not set its figures) and
 * is not a domain reason; unknown future reasons are kept as text and treated the same way.
 */
export interface EstimateUnavailableResult {
  readonly kind: 'unavailable';
  readonly reason: string;
}

export type EstimateResult = Estimate | EstimateUnavailableResult;

/** What POST /v1/survey/intakes returns on 201. */
export interface IntakeCreated {
  readonly referenceCode: string;
  readonly estimate: EstimateResult;
}

/** Body of POST /v1/survey/estimate. */
export interface EstimateRequest {
  readonly usage: UsageBody;
  readonly daytimeUse: string;
  readonly plannedLoads: readonly string[];
  readonly batteryInterest: string;
}

export type UsageBody =
  | { readonly kind: 'bill_amount'; readonly amountSatang: number }
  | { readonly kind: 'bill_photo' }
  | { readonly kind: 'unsure' };

/** Body of POST /v1/survey/intakes. */
export interface IntakeBody {
  readonly consentVersion: string;
  readonly location: { readonly lat: number; readonly lng: number };
  readonly addressNote: string | null;
  readonly roofType: string;
  readonly daytimeUse: string;
  readonly plannedLoads: readonly string[];
  readonly batteryInterest: string;
  readonly phase: string;
  readonly usage: UsageBody;
  readonly surveySlots: readonly { readonly date: string; readonly window: string }[];
  readonly note: string | null;
  readonly source?: string;
}
