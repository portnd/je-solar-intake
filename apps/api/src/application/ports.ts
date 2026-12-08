import type {
  Estimate,
  EstimateUnavailableReason,
  EstimatorSettings,
  IntakeSubmission,
  SettingsId,
} from '@je-solar/domain';
import type { AppError, Result } from '@je-solar/kernel';

/** What the customer is shown: the estimate, or why there is none ("not_configured": JE has no figures yet). */
export type SurveyEstimate =
  | Estimate
  | { readonly kind: 'unavailable'; readonly reason: EstimateUnavailableReason | 'not_configured' };

/** A LINE user id (`U` + 32 hex), only ever held in memory and sealed before storage. */
export interface VerifiedCustomer {
  readonly lineUserId: string;
}

/** Verifies a LIFF ID token with LINE (ADR 0001 §3). */
export interface IdTokenVerifier {
  verify(idToken: string): Promise<Result<VerifiedCustomer, AppError>>;
}

export interface SealedValue {
  readonly keyId: string;
  /** IV ‖ ciphertext ‖ GCM tag. */
  readonly ciphertext: Buffer;
}

/** Seals personal identifiers and derives the keyed hash used for limits. */
export interface CustomerSealer {
  /** `context` is bound as additional authenticated data (e.g. the intake id). */
  seal(plaintext: string, context: string): SealedValue;
  open(sealed: SealedValue, context: string): Result<string, AppError>;
  hmac(value: string): Buffer;
}

/** The newest settings JE saved, already validated, or `null` when there are none. */
export interface ActiveSettings {
  readonly id: SettingsId;
  readonly estimator: EstimatorSettings;
}

export interface SettingsReader {
  active(): Promise<ActiveSettings | null>;
}

export interface NewIntake {
  readonly id: string;
  readonly referenceCode: string;
  readonly customer: { readonly sealed: SealedValue; readonly hmac: Buffer };
  readonly submission: IntakeSubmission;
  readonly source: string | null;
  readonly estimate: SurveyEstimate;
  readonly settingsId: SettingsId | null;
  readonly now: Date;
}

export type InsertIntakeOutcome =
  | { readonly kind: 'inserted' }
  | { readonly kind: 'reference_taken' }
  | { readonly kind: 'daily_limit_reached' };

export interface IntakeStore {
  /**
   * Stores the intake and its audit event in one transaction, unless the customer already sent
   * `dailyLimit` surveys since `dayStart`. Serialised per customer, so the limit holds under
   * concurrent submits.
   */
  insert(
    intake: NewIntake,
    limit: { dayStart: Date; dailyLimit: number },
  ): Promise<InsertIntakeOutcome>;
}

/** Randomness for reference codes (injected so tests are deterministic). */
export interface RandomSource {
  bytes(count: number): Uint8Array;
}
