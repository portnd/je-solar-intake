/**
 * The map backgrounds the customer can switch between (ADR 0002 §2, amended). Satellite comes
 * first when an imagery key is configured, so customers see roofs and can pick their own house;
 * OpenStreetMap's street map is always there, and is the only one without a key.
 *
 * Imagery is Esri World Imagery through an ArcGIS Location Platform key. The key is public by
 * design (it ships in the page): it is limited to the basemap privilege and to the app's
 * referrers, and the account has no payment method, so usage past the free tier stops the
 * tiles rather than billing anyone.
 */

export type BasemapId = 'satellite' | 'streets';

export interface Basemap {
  readonly id: BasemapId;
  /** The button text that switches to this map. */
  readonly label: string;
  readonly url: string;
  readonly attribution: string;
  /** The deepest zoom the source has tiles for; Leaflet scales them up beyond it. */
  readonly maxNativeZoom: number;
}

export const IMAGERY_ORIGIN = 'https://ibasemaps-api.arcgis.com';
export const STREETS_ORIGIN = 'https://tile.openstreetmap.org';

export const STREETS: Basemap = {
  id: 'streets',
  label: 'แผนที่ถนน',
  url: `${STREETS_ORIGIN}/{z}/{x}/{y}.png`,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxNativeZoom: 19,
};

export function satellite(imageryKey: string): Basemap {
  return {
    id: 'satellite',
    label: 'ภาพดาวเทียม',
    url: `${IMAGERY_ORIGIN}/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(imageryKey)}`,
    attribution:
      'Powered by <a href="https://www.esri.com/">Esri</a> | Esri, Vantor, Earthstar Geographics',
    maxNativeZoom: 19,
  };
}

/** The first entry is the map the customer sees first. */
export function basemapsFor(imageryKey: string | null): readonly Basemap[] {
  return imageryKey === null ? [STREETS] : [satellite(imageryKey), STREETS];
}
