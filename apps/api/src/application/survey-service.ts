import {
  CONSENT_VERSION,
  INTAKE_CONSENT_TH,
  MAX_BILL_SATANG,
  MAX_SURVEY_DAYS_AHEAD,
  MAX_SURVEY_SLOTS,
  REFERENCE_RANDOM_BYTES,
  estimate,
  formatReferenceCode,
  kwhForBill,
  parseIntakeSubmission,
  systemTypeFor,
  type BatteryInterest,
  type DaytimeUse,
  type IntakeSubmissionInput,
  type PlannedLoad,
  type UsageAnswer,
} from '@je-solar/domain';
import { AppError, err, ok, type Clock, type IdGenerator, type Result } from '@je-solar/kernel';
import { bangkokDay } from './bangkok-day.js';
import type {
  ActiveSettings,
  CustomerSealer,
  IntakeStore,
  RandomSource,
  SettingsReader,
  SurveyEstimate,
  VerifiedCustomer,
} from './ports.js';

export interface SurveyConfig {
  readonly consentVersion: string;
  readonly consentText: string[];
  readonly peaLookupEnabled: boolean;
  readonly estimatorAvailable: boolean;
  readonly today: string;
  readonly maxSurveySlots: number;
  readonly maxSurveyDaysAhead: number;
  readonly business: { readonly name: string; readonly phone: string };
}

export interface EstimateRequest {
  readonly usage: { readonly kind: string; readonly amountSatang?: number | undefined };
  readonly daytimeUse: DaytimeUse;
  readonly plannedLoads: readonly PlannedLoad[];
  readonly batteryInterest: BatteryInterest;
}

export interface SubmitRequest extends IntakeSubmissionInput {
  readonly source?: string | null;
}

export interface SubmitResult {
  readonly referenceCode: string;
  readonly estimate: SurveyEstimate;
}

export interface SurveyServiceDependencies {
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly random: RandomSource;
  readonly settings: SettingsReader;
  readonly intakes: IntakeStore;
  readonly sealer: CustomerSealer;
  readonly referencePrefix: string;
  readonly business: { readonly name: string; readonly phone: string };
  readonly dailyIntakeLimit: number;
}

/** A clash in 33.5 million codes is rare; five draws in a row means something else is wrong. */
const MAX_REFERENCE_ATTEMPTS = 5;
const SOURCE = /^[a-z0-9_-]{1,40}$/u;
const LINE_USER_CONTEXT = (intakeId: string) => `je-solar:intake:${intakeId}:line_user`;

function invalid(field: string, reason: string): AppError {
  return new AppError('VALIDATION_FAILED', `Invalid survey: ${reason}`, {
    details: { field, reason },
  });
}

/**
 * The customer's use cases (docs/api.md): the start screen's configuration, the estimate preview
 * and the survey submit. Pure orchestration over ports; every rule lives in the domain.
 */
export class SurveyService {
  readonly #deps: SurveyServiceDependencies;

  constructor(deps: SurveyServiceDependencies) {
    this.#deps = deps;
  }

  async config(): Promise<SurveyConfig> {
    const settings = await this.#deps.settings.active();
    return {
      consentVersion: CONSENT_VERSION,
      consentText: [...INTAKE_CONSENT_TH],
      // v1 ships without the PEA lookup worker (ADR 0001 §5), whatever the settings say.
      peaLookupEnabled: false,
      estimatorAvailable: settings !== null,
      today: bangkokDay(this.#deps.clock.now()).iso,
      maxSurveySlots: MAX_SURVEY_SLOTS,
      maxSurveyDaysAhead: MAX_SURVEY_DAYS_AHEAD,
      business: this.#deps.business,
    };
  }

  async previewEstimate(request: EstimateRequest): Promise<Result<SurveyEstimate, AppError>> {
    const usage = parseUsage(request.usage);
    if (!usage.ok) return usage;
    const settings = await this.#deps.settings.active();
    return ok(estimateFor(settings, { ...request, usage: usage.value }));
  }

  async submit(
    customer: VerifiedCustomer,
    request: SubmitRequest,
  ): Promise<Result<SubmitResult, AppError>> {
    const now = this.#deps.clock.now();
    const day = bangkokDay(now);
    if (request.usage.kind === 'pea_lookup') {
      return err(invalid('usage.kind', 'the PEA lookup is not available'));
    }
    const submission = parseIntakeSubmission(request, day.iso);
    if (!submission.ok) return submission;
    const source = request.source ?? null;
    if (source !== null && !SOURCE.test(source)) return err(invalid('source', 'not a source code'));

    const settings = await this.#deps.settings.active();
    const shown = estimateFor(settings, submission.value);
    const hmac = this.#deps.sealer.hmac(customer.lineUserId);

    for (let attempt = 0; attempt < MAX_REFERENCE_ATTEMPTS; attempt += 1) {
      const id = this.#deps.ids.next<'IntakeId'>();
      const referenceCode = formatReferenceCode(
        this.#deps.referencePrefix,
        this.#deps.random.bytes(REFERENCE_RANDOM_BYTES),
      );
      const outcome = await this.#deps.intakes.insert(
        {
          id,
          referenceCode,
          customer: {
            sealed: this.#deps.sealer.seal(customer.lineUserId, LINE_USER_CONTEXT(id)),
            hmac,
          },
          submission: submission.value,
          source,
          estimate: shown,
          settingsId: settings?.id ?? null,
          now,
        },
        { dayStart: day.start, dailyLimit: this.#deps.dailyIntakeLimit },
      );
      switch (outcome.kind) {
        case 'inserted':
          return ok({ referenceCode, estimate: shown });
        case 'daily_limit_reached':
          return err(
            new AppError('RATE_LIMITED', 'Daily survey limit reached', {
              details: {
                reason: 'daily_limit',
                retryAfterSeconds: Math.ceil((day.end.getTime() - now.getTime()) / 1000),
              },
            }),
          );
        case 'reference_taken':
          continue;
      }
    }
    throw new Error(`No free reference code after ${String(MAX_REFERENCE_ATTEMPTS)} attempts`);
  }
}

function parseUsage(input: EstimateRequest['usage']): Result<UsageAnswer, AppError> {
  switch (input.kind) {
    case 'unsure':
      return ok({ kind: 'unsure' });
    case 'bill_photo':
      return ok({ kind: 'bill_photo' });
    case 'bill_amount': {
      const amount = input.amountSatang;
      if (
        amount === undefined ||
        !Number.isSafeInteger(amount) ||
        amount < 100 ||
        amount > MAX_BILL_SATANG
      ) {
        return err(invalid('usage.amountSatang', 'must be 100 to 100,000,000 satang'));
      }
      return ok({ kind: 'bill_amount', amountSatang: amount });
    }
    default:
      return err(invalid('usage.kind', 'must be bill_amount, bill_photo or unsure'));
  }
}

function estimateFor(
  settings: ActiveSettings | null,
  answers: {
    readonly usage: UsageAnswer;
    readonly daytimeUse: DaytimeUse;
    readonly plannedLoads: readonly PlannedLoad[];
    readonly batteryInterest: BatteryInterest;
  },
): SurveyEstimate {
  if (settings === null) return { kind: 'unavailable', reason: 'not_configured' };
  if (answers.usage.kind !== 'bill_amount') return { kind: 'unavailable', reason: 'no_usage' };
  return estimate(
    {
      monthlyKwh: kwhForBill(settings.estimator.tariff, answers.usage.amountSatang),
      daytimeUse: answers.daytimeUse,
      plannedLoads: answers.plannedLoads,
      systemType: systemTypeFor(answers.batteryInterest),
    },
    settings.estimator,
  );
}
