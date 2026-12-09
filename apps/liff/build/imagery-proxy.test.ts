// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { IMAGERY_UPSTREAM, imageryProxy, imageryUpstreamPath } from './imagery-proxy.ts';

/** Built at run time and low-entropy, so secret scanners do not mistake it for a real key. */
const FAKE_KEY = `fake-imagery-${'x'.repeat(24)}`;

describe('imageryProxy', () => {
  it('adds no proxy without a key', () => {
    expect(imageryProxy(undefined)).toEqual({});
    expect(imageryProxy('')).toEqual({});
  });

  it('refuses a malformed key', () => {
    expect(() => imageryProxy('has spaces in it but is long enough')).toThrow(/IMAGERY_KEY/u);
    expect(() => imageryProxy('short')).toThrow(/IMAGERY_KEY/u);
  });

  it('proxies the tile route to Esri with the key added upstream', () => {
    const route = imageryProxy(FAKE_KEY)['/tiles/imagery/'];
    expect(route?.target).toBe(IMAGERY_UPSTREAM);
    expect(route?.changeOrigin).toBe(true);
    expect(route?.rewrite?.('/tiles/imagery/17/61234/102345')).toBe(
      `/arcgis/rest/services/World_Imagery/MapServer/tile/17/61234/102345?token=${FAKE_KEY}`,
    );
  });
});

describe('imageryUpstreamPath', () => {
  it('sends anything but a tile path nowhere', () => {
    for (const path of [
      '/tiles/imagery/17/1/2/3',
      '/tiles/imagery/17/a/2',
      '/tiles/imagery/17/1/2?token=x',
      '/tiles/imagery/../../secret',
    ]) {
      expect(imageryUpstreamPath(path, FAKE_KEY)).toBe('/invalid-tile-path');
    }
  });
});
