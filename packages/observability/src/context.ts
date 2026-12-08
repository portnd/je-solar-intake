import { AsyncLocalStorage } from 'node:async_hooks';

/** Correlation data that follows a unit of work across async boundaries. */
export interface RequestContext {
  readonly requestId: string;
  /** Pseudonymous actor identifier (a staff member's id or a LINE user HMAC) — never an email or name. */
  readonly actorId?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}
