import { AppError } from '@je-solar/kernel';
import { describe, expect, it } from 'vitest';
import { mapError } from './problem.js';

const RID = 'req-12345678';

describe('mapError', () => {
  it('passes a validation field and reason from the domain', () => {
    const error = new AppError('VALIDATION_FAILED', 'Invalid intake: must be in Thailand', {
      details: { field: 'location' },
    });
    expect(mapError(error, RID)).toEqual({
      problem: {
        type: 'about:blank',
        title: 'The request is invalid.',
        status: 400,
        code: 'VALIDATION_FAILED',
        requestId: RID,
        details: { field: 'location', reason: 'must be in Thailand' },
      },
      logAsError: false,
    });
  });

  it('prefers an explicit reason and drops an unsafe field name', () => {
    const error = new AppError('VALIDATION_FAILED', 'x', {
      details: { field: 'a b<script>', reason: 'r'.repeat(300) },
    });
    const { problem } = mapError(error, RID);
    expect(problem.details).toEqual({ reason: 'r'.repeat(160) });
  });

  it('adds Retry-After seconds for a rate limit', () => {
    const error = new AppError('RATE_LIMITED', 'limit', {
      details: { reason: 'daily_limit', retryAfterSeconds: 120 },
    });
    expect(mapError(error, RID)).toMatchObject({
      problem: { status: 429, code: 'RATE_LIMITED', details: { reason: 'daily_limit' } },
      retryAfterSeconds: 120,
    });
    const bad = new AppError('RATE_LIMITED', 'limit', { details: { retryAfterSeconds: -1 } });
    expect(mapError(bad, RID).retryAfterSeconds).toBeUndefined();
  });

  it('hides everything about a server-side AppError', () => {
    const error = new AppError('DEPENDENCY_UNAVAILABLE', 'LINE down at 10.0.0.1', {
      details: { field: 'x' },
    });
    expect(mapError(error, RID)).toEqual({
      problem: {
        type: 'about:blank',
        title: 'A required dependency is unavailable.',
        status: 503,
        code: 'DEPENDENCY_UNAVAILABLE',
        requestId: RID,
      },
      logAsError: true,
    });
  });

  it('gives a client error without details when there are none', () => {
    expect(
      mapError(new AppError('UNAUTHENTICATED', 'no token'), RID).problem.details,
    ).toBeUndefined();
  });

  it.each([
    [400, 'VALIDATION_FAILED'],
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [413, 'VALIDATION_FAILED'],
    [429, 'RATE_LIMITED'],
  ])('maps a framework %i to %s', (status, code) => {
    const error = Object.assign(new Error('framework'), { statusCode: status });
    expect(mapError(error, RID)).toMatchObject({ problem: { status, code }, logAsError: false });
  });

  it.each([
    ['a string', 'boom'],
    ['null', null],
    ['an Error', new Error('secret detail')],
  ])('is a bare 500 for %s', (_name, thrown) => {
    expect(mapError(thrown, RID)).toEqual({
      problem: {
        type: 'about:blank',
        title: 'An unexpected error occurred.',
        status: 500,
        code: 'INTERNAL',
        requestId: RID,
      },
      logAsError: true,
    });
  });
});
