/**
 * The map backgrounds the customer can switch between (ADR 0002 §2, amended). Satellite comes
 * first when it is enabled, so customers see roofs and can pick their own house; OpenStreetMap's
 * street map is always there.
 *
 * Imagery is Esri World Imagery through an ArcGIS Location Platform key. The page asks its own
 * server for `/tiles/imagery/{z}/{y}/{x}`; nginx adds the key and fetches the tile from Esri
 * (apps/liff/nginx.conf), so the key never reaches the browser. The account has no payment
 * method, so usage past the free tier stops the tiles rather than billing anyone.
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

/** Same-origin path the page's server proxies to Esri; z/y/x order matches Esri's tile URLs. */
export const IMAGERY_TILE_PATH = '/tiles/imagery/{z}/{y}/{x}';
export const STREETS_ORIGIN = 'https://tile.openstreetmap.org';

export const STREETS: Basemap = {
  id: 'streets',
  label: 'แผนที่ถนน',
  url: `${STREETS_ORIGIN}/{z}/{x}/{y}.png`,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxNativeZoom: 19,
};

export const SATELLITE: Basemap = {
  id: 'satellite',
  label: 'ภาพดาวเทียม',
  url: IMAGERY_TILE_PATH,
  attribution:
    'Powered by <a href="https://www.esri.com/">Esri</a> | Esri, Vantor, Earthstar Geographics',
  maxNativeZoom: 19,
};

/** The first entry is the map the customer sees first. */
export function basemapsFor(satellite: boolean): readonly Basemap[] {
  return satellite ? [SATELLITE, STREETS] : [STREETS];
}
