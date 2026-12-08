/** The phone's position, if the customer allows it (ADR 0001 §7: optional). */
export type PositionResult =
  | { readonly ok: true; readonly lat: number; readonly lng: number }
  | { readonly ok: false; readonly reason: 'denied' | 'unavailable' | 'unsupported' };

export type LocatePosition = () => Promise<PositionResult>;

const PERMISSION_DENIED = 1;

export function createLocator(geolocation: Geolocation | undefined): LocatePosition {
  return () =>
    new Promise((resolve) => {
      if (geolocation === undefined) {
        resolve({ ok: false, reason: 'unsupported' });
        return;
      }
      geolocation.getCurrentPosition(
        (position) => {
          resolve({ ok: true, lat: position.coords.latitude, lng: position.coords.longitude });
        },
        (error) => {
          resolve({
            ok: false,
            reason: error.code === PERMISSION_DENIED ? 'denied' : 'unavailable',
          });
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
      );
    });
}
