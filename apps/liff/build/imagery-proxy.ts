import type { ProxyOptions } from 'vite';

/** Esri World Imagery tiles, the upstream nginx.conf proxies in production. */
export const IMAGERY_UPSTREAM = 'https://ibasemaps-api.arcgis.com';

const TILE_PATH = /^\/tiles\/imagery\/(?<z>\d{1,2})\/(?<y>\d{1,6})\/(?<x>\d{1,6})$/u;

/** ArcGIS keys are URL-safe tokens; the Dockerfile applies the same rule. */
const IMAGERY_KEY = /^[A-Za-z0-9._-]{20,1000}$/u;

/**
 * The `vite dev` / `vite preview` stand-in for nginx's satellite route, so a local preview with
 * VITE_SATELLITE=1 shows imagery too. `key` is the IMAGERY_KEY env var (never a VITE_ name, so it
 * stays in the dev server and out of the page). No key: no proxy, and the tiles 404 as in an
 * image built without one.
 */
export function imageryProxy(key: string | undefined): Record<string, ProxyOptions> {
  if (key === undefined || key === '') return {};
  if (!IMAGERY_KEY.test(key)) throw new Error('IMAGERY_KEY is malformed (expected an ArcGIS key).');
  return {
    '/tiles/imagery/': {
      target: IMAGERY_UPSTREAM,
      changeOrigin: true,
      rewrite: (path) => imageryUpstreamPath(path, key),
    },
  };
}

/** The Esri tile path for a `/tiles/imagery/{z}/{y}/{x}` request; anything else goes nowhere. */
export function imageryUpstreamPath(path: string, key: string): string {
  const tile = TILE_PATH.exec(path)?.groups;
  const z = tile?.['z'];
  const y = tile?.['y'];
  const x = tile?.['x'];
  if (z === undefined || y === undefined || x === undefined) return '/invalid-tile-path';
  return `/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}?token=${encodeURIComponent(key)}`;
}
