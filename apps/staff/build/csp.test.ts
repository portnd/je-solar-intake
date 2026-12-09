// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from './csp.ts';

const nginx = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8');
const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');

describe('content security policy', () => {
  it('allows no inline or eval’d script, no framing and no outside images', () => {
    const csp = contentSecurityPolicy('https://api.example');
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("img-src 'self' data:;");
    expect(csp).toContain(
      "connect-src 'self' https://api.example https://api.line.me https://liffsdk.line-scdn.net;",
    );
  });

  it('needs no API origin for a same-origin preview', () => {
    expect(contentSecurityPolicy(null)).toContain("connect-src 'self' https://api.line.me");
  });

  it('asks for no location access', () => {
    expect(securityHeaders(null)['Permissions-Policy']).toContain('geolocation=()');
  });

  it('matches nginx.conf, which takes the API origin from the build', () => {
    for (const [name, value] of Object.entries(securityHeaders('__API_ORIGIN__'))) {
      expect(nginx).toContain(`add_header ${name} "${value}" always;`);
    }
    // No other add_header lines: every header nginx sends is one the test knows.
    expect(nginx.match(/add_header /gu)).toHaveLength(Object.keys(securityHeaders(null)).length);
  });

  it('hard-codes no API hostname in the image and never builds the mock', () => {
    expect(nginx).not.toMatch(/https:\/\/api\.(?!line\.me)/u);
    expect(dockerfile).toContain('s#__API_ORIGIN__#${VITE_API_BASE_URL}#g');
    expect(dockerfile).toContain('env -u VITE_LIFF_MOCK');
    expect(dockerfile).not.toMatch(/VITE_LIFF_MOCK=1/u);
  });

  it('keeps location blocks from dropping the server-level headers', () => {
    const locations = nginx.slice(nginx.indexOf('\n    location '));
    expect(locations).not.toContain('add_header');
  });

  it('proxies nothing: the page is static files only', () => {
    expect(nginx).not.toContain('proxy_pass');
  });
});
