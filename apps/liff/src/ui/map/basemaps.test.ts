import { describe, expect, it } from 'vitest';
import { basemapsFor, IMAGERY_TILE_PATH, SATELLITE, STREETS, STREETS_ORIGIN } from './basemaps.ts';

describe('basemapsFor', () => {
  it('offers only the street map when satellite is off', () => {
    expect(basemapsFor(false)).toEqual([STREETS]);
    expect(STREETS.url).toBe(`${STREETS_ORIGIN}/{z}/{x}/{y}.png`);
    expect(STREETS.attribution).toContain('OpenStreetMap');
  });

  it('shows satellite first and keeps the street map', () => {
    expect(basemapsFor(true)).toEqual([SATELLITE, STREETS]);
    expect(SATELLITE.attribution).toContain('Powered by');
    expect(SATELLITE.attribution).toContain('Esri');
  });

  it('asks the page’s own server for satellite tiles, with no key in the page', () => {
    expect(SATELLITE.url).toBe(IMAGERY_TILE_PATH);
    expect(SATELLITE.url).toBe('/tiles/imagery/{z}/{y}/{x}');
    expect(SATELLITE.url).not.toMatch(/token|arcgis/iu);
  });
});
