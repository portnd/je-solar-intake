import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { AppError, type IdGenerator } from '@je-solar/kernel';
import { runWithContext, type Logger } from '@je-solar/observability';
import Fastify, {
  LogController,
  type FastifyInstance,
  type RawReplyDefaultExpression,
  type RawRequestDefaultExpression,
  type RawServerDefault,
} from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { hasRole, type StaffRole } from '@je-solar/domain';
import type { IdTokenVerifier, VerifiedCustomer } from '../../application/ports.js';
import type { StaffActor } from '../../application/staff-ports.js';
import type { StaffService } from '../../application/staff-service.js';
import type { SurveyService } from '../../application/survey-service.js';
import { mapError } from './problem.js';
import { requestIdGenerator } from './request-id.js';
import { healthRoutes, type ReadinessProbe } from './routes/health.js';
import { staffRoutes } from './routes/staff.js';
import { DEFAULT_SURVEY_LIMITS, surveyRoutes, type SurveyRouteLimits } from './routes/survey.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Every route declares who may call it; the app refuses to start otherwise. */
    auth?: 'public' | 'customer' | 'staff';
    /** Staff routes: the role needed (default `viewer`). */
    role?: StaffRole;
    /** The one staff route a signed-in person who is not staff may call (ADR 0003 §2). */
    staffEntry?: true;
  }
  interface FastifyRequest {
    customer?: VerifiedCustomer;
    staff?: StaffActor;
    /** On the staff entry route: the verified LINE user, staff or not. */
    lineUser?: VerifiedCustomer;
  }
}

export interface ApiDependencies {
  readonly logger: Logger;
  readonly ids: IdGenerator;
  readonly verifier: IdTokenVerifier;
  readonly survey: SurveyService;
  readonly staff: StaffService;
  readonly readiness: ReadinessProbe;
  readonly corsOrigins: readonly string[];
  readonly trustProxyHops: number;
  readonly rateLimitPerMinute: number;
  readonly surveyLimits?: SurveyRouteLimits;
}

export type ApiServer = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  Logger,
  ZodTypeProvider
>;

/** A JWT's three base64url parts; anything else is refused before LINE is asked. */
const BEARER = /^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/u;
const BODY_LIMIT_BYTES = 16 * 1024;

export async function buildApp(deps: ApiDependencies): Promise<ApiServer> {
  const app = Fastify({
    loggerInstance: deps.logger,
    genReqId: requestIdGenerator(deps.ids),
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    // Trust exactly the proxies in front of us (Caddy), so X-Forwarded-For cannot be forged.
    trustProxy: (_address: string, hop: number) => hop < deps.trustProxyHops,
    bodyLimit: BODY_LIMIT_BYTES,
    connectionTimeout: 10_000,
    keepAliveTimeout: 65_000,
    requestTimeout: 15_000,
    return503OnClosing: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest('customer', undefined);
  app.decorateRequest('staff', undefined);
  app.decorateRequest('lineUser', undefined);

  app.addHook('onRequest', (request, reply, done) => {
    void reply.header('x-request-id', request.id);
    runWithContext({ requestId: request.id }, done);
  });

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
    hsts: { maxAge: 63_072_000, includeSubDomains: false },
    referrerPolicy: { policy: 'no-referrer' },
  });

  await app.register(cors, {
    origin: [...deps.corsOrigins],
    methods: ['GET', 'POST'],
    allowedHeaders: ['authorization', 'content-type', 'x-request-id'],
    exposedHeaders: ['retry-after', 'x-request-id'],
    maxAge: 600,
  });

  await app.register(rateLimit, {
    max: deps.rateLimitPerMinute,
    timeWindow: 60_000,
    errorResponseBuilder: (_request, context) =>
      new AppError('RATE_LIMITED', 'Rate limit exceeded', {
        details: { retryAfterSeconds: Math.max(1, Math.ceil(context.ttl / 1000)) },
      }),
  });

  // Deny by default: a route that forgets to say who may call it stops the app from starting.
  // Added after the plugins, so CORS's own preflight route is not held to it.
  app.addHook('onRoute', (route) => {
    if (route.config?.auth === undefined) {
      throw new Error(`Route ${String(route.method)} ${route.url} must declare config.auth`);
    }
  });

  // Customer and staff routes: the LIFF ID token is checked before the body is even parsed.
  app.addHook('onRequest', async (request) => {
    const { auth, role, staffEntry } = request.routeOptions.config;
    if (auth !== 'customer' && auth !== 'staff') return;
    const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
    // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack -- checks presence, not a secret; LINE verifies the token
    if (token === undefined) {
      throw new AppError('UNAUTHENTICATED', 'Missing or malformed bearer token');
    }
    const verified = await deps.verifier.verify(token);
    if (!verified.ok) throw verified.error;
    if (auth === 'customer') {
      request.customer = verified.value;
      return;
    }
    // The staff entry route answers anyone LINE vouches for (with their enrolment code).
    if (staffEntry === true) {
      request.lineUser = verified.value;
      return;
    }
    // Staff: the allowlist decides, and the route's role is checked here, before any handler.
    const signedIn = await deps.staff.signIn(verified.value);
    if (signedIn.kind !== 'staff') {
      throw new AppError('FORBIDDEN', 'Not on the staff list', {
        details: { reason: 'not_staff' },
      });
    }
    if (!hasRole(signedIn.actor.role, role ?? 'viewer')) {
      throw new AppError('FORBIDDEN', 'Role too low', {
        details: { reason: `needs_${role ?? 'viewer'}` },
      });
    }
    request.staff = signedIn.actor;
  });

  app.addHook('onSend', (_request, reply, payload, done) => {
    if (!reply.hasHeader('cache-control')) void reply.header('cache-control', 'no-store');
    done(null, payload);
  });

  app.setErrorHandler((error, request, reply) => {
    const { problem, logAsError, retryAfterSeconds } = mapError(error, request.id);
    if (logAsError) {
      request.log.error({ err: error }, 'request failed');
    } else {
      request.log.info({ code: problem.code, status: problem.status }, 'request rejected');
    }
    if (retryAfterSeconds !== undefined)
      void reply.header('retry-after', String(retryAfterSeconds));
    return reply.code(problem.status).type('application/problem+json').send(problem);
  });

  app.setNotFoundHandler((request, reply) => {
    const { problem } = mapError(new AppError('NOT_FOUND', 'No such route'), request.id);
    return reply.code(404).type('application/problem+json').send(problem);
  });

  await app.register(healthRoutes, { readiness: deps.readiness });
  await app.register(surveyRoutes, {
    survey: deps.survey,
    limits: deps.surveyLimits ?? DEFAULT_SURVEY_LIMITS,
  });
  await app.register(staffRoutes, { staff: deps.staff });
  return app;
}
