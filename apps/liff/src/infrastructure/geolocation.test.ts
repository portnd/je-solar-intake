import { describe, expect, it } from 'vitest';
import { createLocator } from './geolocation.ts';

function geolocation(outcome: { lat: number; lng: number } | { code: number }): Geolocation {
  return {
    getCurrentPosition: (success, failure) => {
      if ('code' in outcome) {
        failure?.({
          code: outcome.code,
          message: '',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      } else {
        success({
          coords: { latitude: outcome.lat, longitude: outcome.lng },
        } as GeolocationPosition);
      }
    },
    watchPosition: () => 0,
    clearWatch: () => undefined,
  };
}

describe('createLocator', () => {
  it('returns the position', async () => {
    await expect(createLocator(geolocation({ lat: 18.3, lng: 99.5 }))()).resolves.toEqual({
      ok: true,
      lat: 18.3,
      lng: 99.5,
    });
  });

  it('tells a refusal from other failures', async () => {
    await expect(createLocator(geolocation({ code: 1 }))()).resolves.toEqual({
      ok: false,
      reason: 'denied',
    });
    await expect(createLocator(geolocation({ code: 3 }))()).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('handles a browser without geolocation', async () => {
    await expect(createLocator(undefined)()).resolves.toEqual({ ok: false, reason: 'unsupported' });
  });
});
