import { describe, expect, it } from 'vitest';
import { basemapsFor, IMAGERY_ORIGIN, STREETS, STREETS_ORIGIN } from './basemaps.ts';

describe('basemapsFor', () => {
  it('offers only the street map without an imagery key', () => {
    expect(basemapsFor(null)).toEqual([STREETS]);
    expect(STREETS.url).toBe(`${STREETS_ORIGIN}/{z}/{x}/{y}.png`);
    expect(STREETS.attribution).toContain('OpenStreetMap');
  });

  it('shows satellite first, with the key URL-encoded, and keeps the street map', () => {
    const [first, second] = basemapsFor('AAPT.key+with/odd=chars');
    expect(first?.id).toBe('satellite');
    expect(first?.url).toBe(
      `${IMAGERY_ORIGIN}/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` +
        '?token=AAPT.key%2Bwith%2Fodd%3Dchars',
    );
    expect(first?.attribution).toContain('Powered by');
    expect(first?.attribution).toContain('Esri');
    expect(second).toBe(STREETS);
  });
});
