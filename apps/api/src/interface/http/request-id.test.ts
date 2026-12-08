import type { IncomingMessage } from 'node:http';
import type { Id, IdGenerator } from '@je-solar/kernel';
import { describe, expect, it } from 'vitest';
import { requestIdGenerator } from './request-id.js';

const request = (headers: Record<string, string | string[]>) =>
  ({ headers }) as unknown as IncomingMessage;
const ids: IdGenerator = { next: <B extends string>() => 'generated-id' as Id<B> };

describe('requestIdGenerator', () => {
  const generate = requestIdGenerator(ids);

  it.each(['abcdefgh', 'Root-1-67a.b_c-d', 'x'.repeat(128)])('keeps safe upstream id %j', (id) => {
    expect(generate(request({ 'x-request-id': id }))).toBe(id);
  });

  it.each(['short', 'x'.repeat(129), 'has space', 'new\nline', '{"json":1}', 'ไทยไทยไทยไทย'])(
    'replaces unsafe upstream id %j',
    (id) => {
      expect(generate(request({ 'x-request-id': id }))).toBe('generated-id');
    },
  );

  it('generates an id when none or several are supplied', () => {
    expect(generate(request({}))).toBe('generated-id');
    expect(generate(request({ 'x-request-id': ['a1b2c3d4e5', 'f6g7h8i9j0'] }))).toBe(
      'generated-id',
    );
  });
});
