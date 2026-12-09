/**
 * The staff page's Content-Security-Policy, in one place. nginx.conf carries the production copy
 * with `__API_ORIGIN__`, which the Dockerfile replaces with the origin of the VITE_API_BASE_URL
 * build arg; a test checks the two agree. `vite preview` sends the same policy, so violations show
 * before the image is built.
 *
 * Tighter than the customer page (apps/liff/build/csp.ts): there is no map, so no tile server and
 * no geolocation. The survey's pin opens Google Maps in a new tab through a plain link.
 * - script-src static.line-scdn.net/lui/edge/versions/: the LIFF SDK loads its alert component
 *   from there for the Android external-browser login workaround. No inline or eval'd script.
 * - style-src 'self': React sets no `<style>` element or style attribute, so no 'unsafe-inline'.
 * - img-src 'self' data:: the favicon and small images Vite may inline.
 * - connect-src api.line.me (LIFF token and verify calls), liffsdk.line-scdn.net (the SDK's
 *   language manifest) and the survey API.
 * - frame-ancestors 'none': the page is never framed.
 */
export function contentSecurityPolicy(apiOrigin: string | null): string {
  return [
    "default-src 'self'",
    "script-src 'self' https://static.line-scdn.net/lui/edge/versions/",
    "style-src 'self'",
    "img-src 'self' data:",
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
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=(), payment=(), usb=()',
    'X-Frame-Options': 'DENY',
  };
}
