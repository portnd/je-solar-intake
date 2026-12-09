/**
 * Exact decimal ↔ integer conversion for the settings page. Staff type normal units (baht, kW,
 * per cent); the API takes integers in small units (satang, watts, basis points). The conversion
 * is done on the digits as text, never through a float, so "4.2218" baht is always 42,218
 * centisatang (ENGINEERING_STANDARDS §3).
 */

/** How many decimal places each typed unit has, i.e. the power of ten to the stored unit. */
export const DECIMALS = {
  /** Baht → satang. */
  baht: 2,
  /** Baht per kWh → centisatang per kWh (PEA publishes four decimals). */
  bahtPerKwh: 4,
  /** kW → W; kWh per kWp per day → Wh per kWp per day. */
  kilo: 3,
  /** Per cent → basis points. */
  percent: 2,
  /** Already whole: watts, kWh. */
  whole: 0,
} as const;

/** More digits than this and the number is no longer exact as a JavaScript number. */
const MAX_DIGITS = 15;

export type ScaledParse =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly reason: 'empty' | 'malformed' | 'too_precise' | 'too_large' };

/**
 * A number as staff type it (thousands separators and spaces allowed) times 10^`decimals`, as a
 * safe integer. More decimal places than `decimals` is refused rather than rounded. A minus sign
 * only when `signed`.
 */
export function parseScaled(
  raw: string,
  decimals: number,
  options: { readonly signed?: boolean } = {},
): ScaledParse {
  const compact = raw.replaceAll(',', '').replaceAll(' ', '').trim();
  if (compact === '') return { ok: false, reason: 'empty' };
  // Read by hand, not by a regex on user input (Semgrep regex_dos): [-]digits[.digits].
  const negative = compact.startsWith('-');
  if (negative && options.signed !== true) return { ok: false, reason: 'malformed' };
  const parts = (negative ? compact.slice(1) : compact).split('.');
  const whole = parts[0] ?? '';
  const fraction = parts[1] ?? '';
  if (parts.length > 2 || !isDigits(whole) || (parts.length === 2 && !isDigits(fraction))) {
    return { ok: false, reason: 'malformed' };
  }
  if (fraction.length > decimals) return { ok: false, reason: 'too_precise' };
  const digits = withoutLeadingZeros(`${whole}${fraction.padEnd(decimals, '0')}`);
  if (digits.length > MAX_DIGITS) return { ok: false, reason: 'too_large' };
  const magnitude = digits === '' ? 0 : Number(digits);
  // No "-0": a typed "-0.00" is plain zero.
  return { ok: true, value: negative && magnitude !== 0 ? -magnitude : magnitude };
}

/** One or more ASCII digits. */
function isDigits(text: string): boolean {
  if (text === '') return false;
  for (const char of text) if (char < '0' || char > '9') return false;
  return true;
}

function withoutLeadingZeros(digits: string): string {
  let start = 0;
  while (start < digits.length && digits[start] === '0') start += 1;
  return digits.slice(start);
}

/**
 * An integer in the stored unit as the box shows it: the typed unit, no separators, no trailing
 * zeros (42,218 centisatang at 4 decimals → "4.2218"; 700 bp at 2 → "7").
 */
export function formatScaled(value: number, decimals: number): string {
  const sign = value < 0 ? '-' : '';
  const digits = String(Math.abs(value)).padStart(decimals + 1, '0');
  if (decimals === 0) return `${sign}${digits}`;
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/u, '');
  return fraction === '' ? `${sign}${whole}` : `${sign}${whole}.${fraction}`;
}
