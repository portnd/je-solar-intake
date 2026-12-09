// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string =>
  readFileSync(new URL(`../../../deploy/${path}`, import.meta.url), 'utf8');

const compose = read('compose.yaml');
const deploy = read('deploy.sh');
const caddy = read('caddy.snippet');
const envExample = read('env.example');

/** The staff service block of compose.yaml, up to the next top-level key. */
function staffService(): string {
  const start = compose.indexOf('\n  staff:\n');
  expect(start).toBeGreaterThan(0);
  const end = compose.indexOf('\nvolumes:', start);
  return compose.slice(start, end);
}

describe('staff pages deploy wiring', () => {
  it('builds the image with its own LIFF id and the API origin, hardened like the LIFF page', () => {
    const service = staffService();
    expect(service).toContain('dockerfile: apps/staff/Dockerfile');
    expect(service).toContain('VITE_LIFF_ID: ${STAFF_LIFF_ID:?set in .env}');
    expect(service).toContain('VITE_API_BASE_URL: ${API_ORIGIN:-https://api.survey.je.co.th}');
    expect(service).toContain('<<: *hardening');
    expect(service).toContain('edge: { aliases: [je-solar-staff] }');
    expect(service).not.toContain('VITE_LIFF_MOCK');
    expect(service).not.toContain('ports:');
  });

  it('lets the staff origin call the API by default', () => {
    expect(compose).toContain(
      'CORS_ORIGINS: ${SURVEY_ORIGINS:-https://survey.je.co.th,https://staff.survey.je.co.th}',
    );
    expect(envExample).toContain('STAFF_LIFF_ID=');
    expect(envExample).toMatch(/SURVEY_ORIGINS=.*https:\/\/staff\.survey\.je\.co\.th/u);
  });

  it('is built and started on every deploy', () => {
    expect(deploy).toContain('docker compose build --pull migrate api liff staff');
    expect(deploy).toContain('docker compose up -d --wait api liff staff');
  });

  it('is served by Caddy on its own host with HSTS and no Server header', () => {
    const start = caddy.indexOf('staff.survey.je.co.th {');
    expect(start).toBeGreaterThan(0);
    const block = caddy.slice(start, caddy.indexOf('\n}\n', start));
    expect(block).toContain('reverse_proxy je-solar-staff:8080');
    expect(block).toContain('Strict-Transport-Security "max-age=63072000"');
    expect(block).toContain('-Server');
  });
});
