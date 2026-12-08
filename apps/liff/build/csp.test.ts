// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from './csp.ts';

const nginx = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8');
const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');

describe('content security policy', () => {
  it('allows no inline or eval’d script and no framing', () => {
    const csp = contentSecurityPolicy('https://api.example');
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self' https://api.example https://api.line.me");
  });

  it('needs no API origin for a same-origin preview', () => {
    expect(contentSecurityPolicy(null)).toContain("connect-src 'self' https://api.line.me");
  });

  it('matches nginx.conf, which takes the API origin from the build', () => {
    for (const [name, value] of Object.entries(securityHeaders('__API_ORIGIN__'))) {
      expect(nginx).toContain(`add_header ${name} "${value}" always;`);
    }
  });

  it('hard-codes no API hostname in the image', () => {
    expect(nginx).not.toMatch(/https:\/\/api\.(?!line\.me)/u);
    expect(dockerfile).toContain('s#__API_ORIGIN__#${VITE_API_BASE_URL}#g');
    expect(dockerfile).not.toMatch(/VITE_LIFF_MOCK=1/u);
  });

  it('keeps location blocks from dropping the server-level headers', () => {
    const locations = nginx.slice(nginx.indexOf('\n    location '));
    expect(locations).not.toContain('add_header');
  });
});
