import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import type { SurveyService } from '../../../application/survey-service.js';
import { problemSchema } from '../problem.js';
import {
  configResponse,
  estimateBody,
  estimateResponse,
  intakeBody,
  intakeResponse,
} from '../schemas.js';

export interface SurveyRouteLimits {
  /** Per IP per minute for the token-checked routes (each costs a LINE verify call). */
  readonly estimatePerMinute: number;
  readonly intakePerMinute: number;
}

export const DEFAULT_SURVEY_LIMITS: SurveyRouteLimits = {
  estimatePerMinute: 30,
  intakePerMinute: 10,
};

const errors = { 400: problemSchema, 401: problemSchema, 429: problemSchema, 503: problemSchema };

/** The customer routes of docs/api.md. */
export const surveyRoutes: FastifyPluginCallbackZod<{
  survey: SurveyService;
  limits: SurveyRouteLimits;
}> = (app, { survey, limits }, done) => {
  app.get(
    '/v1/survey/config',
    { config: { auth: 'public' }, schema: { response: { 200: configResponse } } },
    async () => survey.config(),
  );

  app.post(
    '/v1/survey/estimate',
    {
      config: {
        auth: 'customer',
        rateLimit: { max: limits.estimatePerMinute, timeWindow: 60_000 },
      },
      schema: { body: estimateBody, response: { 200: estimateResponse, ...errors } },
    },
    async (request) => {
      const result = await survey.previewEstimate(request.body);
      if (!result.ok) throw result.error;
      return { estimate: result.value };
    },
  );

  app.post(
    '/v1/survey/intakes',
    {
      config: {
        auth: 'customer',
        rateLimit: { max: limits.intakePerMinute, timeWindow: 60_000 },
      },
      schema: { body: intakeBody, response: { 201: intakeResponse, ...errors } },
    },
    async (request, reply) => {
      const customer = request.customer;
      /* c8 ignore next -- the auth hook guarantees a customer on customer routes */
      if (customer === undefined) throw new Error('Customer route without a customer');
      const { addressNote, note, source, usage, ...rest } = request.body;
      const result = await survey.submit(customer, {
        ...rest,
        usage:
          usage.amountSatang === undefined
            ? { kind: usage.kind }
            : { kind: usage.kind, amountSatang: usage.amountSatang },
        addressNote: addressNote ?? null,
        note: note ?? null,
        source: source ?? null,
      });
      if (!result.ok) throw result.error;
      return reply.code(201).send(result.value);
    },
  );
  done();
};
