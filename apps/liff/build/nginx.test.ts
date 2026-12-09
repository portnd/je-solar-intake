// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const nginx = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8');
const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
const compose = readFileSync(new URL('../../../deploy/compose.yaml', import.meta.url), 'utf8');

/** A location block, from its opening line to its closing brace. */
function block(opening: string): string {
  const start = nginx.indexOf(opening);
  expect(start).toBeGreaterThan(0);
  return nginx.slice(start, nginx.indexOf('\n    }\n', start));
}

/** The public satellite route: checks and rate limit, then hands over to the proxy. */
const imageryLocation = (): string => block('location ~ "^/tiles/imagery/');

/** The proxy itself, reachable only by the internal rewrite. */
const upstreamLocation = (): string => block('location = /_imagery_upstream {');

describe('satellite tile proxy (nginx.conf)', () => {
  it('takes the key from the build, never hard-coded, and turns off without one', () => {
    expect(nginx).toContain('set $imagery_key "__IMAGERY_KEY__";');
    // Once only, so the built config holds a single copy of the key.
    expect(nginx.split('__IMAGERY_KEY__')).toHaveLength(2);
    expect(nginx).not.toMatch(/AAPT[A-Za-z0-9._-]{20,}/u);
    expect(imageryLocation()).toMatch(/if \(\$imagery_key = ""\) \{\s+return 404;/u);
  });

  it('accepts only the zoom levels and tile numbers the map asks for', () => {
    const pattern = /location ~ "(?<re>[^"]+)"/u.exec(imageryLocation())?.groups?.['re'];
    expect(pattern).toBeDefined();
    const re = new RegExp((pattern ?? '').replaceAll('?<tile_', '?<'), 'u');
    expect(re.test('/tiles/imagery/5/12/34')).toBe(true);
    expect(re.test('/tiles/imagery/19/261234/412345')).toBe(true);
    for (const path of [
      '/tiles/imagery/4/1/1',
      '/tiles/imagery/20/1/1',
      '/tiles/imagery/17/1/1/1',
      '/tiles/imagery/17/1/1?token=x',
      '/tiles/imagery/17/1234567/1',
      '/tiles/imagery/17/a/1',
    ]) {
      expect({ path, matches: re.test(path) }).toEqual({ path, matches: false });
    }
  });

  it('answers any other /tiles/ path with a 404, not the page', () => {
    expect(nginx).toMatch(/location \/tiles\/ \{\s+return 404;\s+\}/u);
  });

  it('proxies only from an internal location, after the checks', () => {
    expect(imageryLocation()).toContain('set $imagery_tile "$tile_z/$tile_y/$tile_x";');
    expect(imageryLocation()).toContain('rewrite ^ /_imagery_upstream last;');
    expect(imageryLocation()).not.toContain('proxy_pass');
    expect(upstreamLocation()).toContain('internal;');
  });

  it('sends Esri no customer header and verifies its certificate', () => {
    const block = upstreamLocation();
    expect(block).toContain('proxy_pass_request_headers off;');
    expect(block).toContain('proxy_pass_request_body off;');
    expect(block).toContain('proxy_set_header Referer "https://$host/";');
    expect(block).toContain('proxy_ssl_verify on;');
    expect(block).toContain('proxy_ssl_server_name on;');
    expect(block).toContain(
      'proxy_pass https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/$imagery_tile?token=$imagery_key;',
    );
    expect(block).toContain('proxy_hide_header Set-Cookie;');
  });

  it('refuses other sites and rate-limits each customer', () => {
    expect(imageryLocation()).toMatch(
      /if \(\$http_sec_fetch_site = "cross-site"\) \{\s+return 403;/u,
    );
    expect(nginx).toContain('limit_req_zone $binary_remote_addr zone=imagery:1m rate=15r/s;');
    // The rewrite runs before the rate-limit phase, so the limit sits where the request lands.
    expect(upstreamLocation()).toContain('limit_req zone=imagery burst=120 nodelay;');
    expect(imageryLocation()).not.toContain('limit_req');
    expect(nginx).toContain('real_ip_header X-Forwarded-For;');
    expect(nginx).toContain('set_real_ip_from 172.16.0.0/12;');
  });
});

describe('imagery key in the image build', () => {
  it('reaches nginx only, under a name Vite never reads', () => {
    expect(dockerfile).toContain('ARG IMAGERY_KEY=');
    expect(dockerfile).not.toMatch(/ARG VITE_IMAGERY_KEY/u);
    expect(dockerfile).toContain('-u VITE_IMAGERY_KEY -u IMAGERY_KEY VITE_SATELLITE=');
    expect(dockerfile).toContain('s#__IMAGERY_KEY__#${IMAGERY_KEY}#g');
    expect(dockerfile).toContain('grep -rqF "${IMAGERY_KEY}" apps/liff/dist');
    expect(dockerfile).toContain('*[!A-Za-z0-9._-]*) echo "IMAGERY_KEY is malformed"');
    expect(compose).toContain('IMAGERY_KEY: ${IMAGERY_API_KEY:-}');
    expect(compose).not.toContain('VITE_IMAGERY_KEY');
  });
});
