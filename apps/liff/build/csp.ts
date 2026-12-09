/**
 * The page's Content-Security-Policy, in one place. nginx.conf carries the production copy with
 * `__API_ORIGIN__`, which the Dockerfile replaces with the origin of the VITE_API_BASE_URL build
 * arg (no hostname is hard-coded: v1 may launch on an interim domain); a test checks the two
 * agree. `vite preview` sends the same policy, so violations show before the image is built.
 *
 * What each source is for (checked against @line/liff 2.32.0 and Leaflet 1.9.4):
 * - script-src static.line-scdn.net/lui/edge/versions/: the LIFF SDK loads its alert component
 *   from there for the Android external-browser login workaround. No inline or eval'd script.
 * - style-src 'self': Leaflet and React set styles through the CSSOM, which CSP allows; no
 *   `<style>` element or style attribute is injected, so no 'unsafe-inline'.
 * - img-src ibasemaps-api.arcgis.com (satellite tiles, Esri World Imagery) and
 *   tile.openstreetmap.org (street map tiles). data: for small images Vite inlines.
 * - connect-src api.line.me (LIFF token and verify calls), liffsdk.line-scdn.net (the SDK's
 *   language manifest) and the survey API.
 * - frame-ancestors 'none': LIFF opens the page top-level in LINE's in-app browser, never framed.
 */
export function contentSecurityPolicy(apiOrigin: string | null): string {
  return [
    "default-src 'self'",
    "script-src 'self' https://static.line-scdn.net/lui/edge/versions/",
    "style-src 'self'",
    "img-src 'self' data: https://ibasemaps-api.arcgis.com https://tile.openstreetmap.org",
    "font-src 'self'",
    `connect-src 'self'${apiOrigin === null ? '' : ` ${apiOrigin}`} https://api.line.me https://liffsdk.line-scdn.net`,
    "manifest-src 'self'",
    "worker-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Security headers sent with every response (nginx.conf mirrors them). */
export function securityHeaders(apiOrigin: string | null): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(apiOrigin),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()',
    'X-Frame-Options': 'DENY',
  };
}
