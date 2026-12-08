import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

const status = z.object({ status: z.enum(['ok', 'unavailable']) });

export interface ReadinessProbe {
  isReady(): Promise<boolean>;
}

/** Container probes: public and not rate limited. */
export const healthRoutes: FastifyPluginCallbackZod<{ readiness: ReadinessProbe }> = (
  app,
  { readiness },
  done,
) => {
  app.get(
    '/health/live',
    { config: { auth: 'public', rateLimit: false }, schema: { response: { 200: status } } },
    () => ({ status: 'ok' as const }),
  );

  app.get(
    '/health/ready',
    {
      config: { auth: 'public', rateLimit: false },
      schema: { response: { 200: status, 503: status } },
    },
    async (_request, reply) =>
      (await readiness.isReady())
        ? { status: 'ok' as const }
        : reply.code(503).send({ status: 'unavailable' as const }),
  );
  done();
};
