// Small helpers that copy PHP's behaviour exactly, so the JavaScript engine gives the same
// numbers and text as the PHP OBE module (round(), trim(), is_numeric(), number formatting).

/**
 * PHP round($v, $d) with PHP_ROUND_HALF_UP ("Excel ROUND": halves go away from zero).
 * PHP first rounds to 15 significant digits ("pre-rounding"), so 1.005 becomes 1.01, as in Excel.
 */
export function xround(v, d = 0) {
  if (v === null || v === undefined) return v;
  const n = Number(v);
  if (!Number.isFinite(n)) return n;
  if (n === 0) return 0;
  const sign = n < 0 ? -1 : 1;
  const pre = Number(Math.abs(n).toPrecision(15));
  const [mant, exp] = pre.toExponential().split('e');
  const shifted = Number(`${mant}e${Number(exp) + d}`);
  const r = Math.round(shifted); // shifted >= 0, so .5 goes up = away from zero
  const out = Number(`${r}e-${d}`) * sign;
  return out === 0 ? 0 : out;
}

const PHP_WS = ' \t\n\r\0\x0B';

/** PHP trim(): only spaces, tabs, new lines, NUL and vertical tab (not other Unicode spaces). */
export function ptrim(s, chars = PHP_WS) {
  let str = String(s ?? '');
  let a = 0; let b = str.length;
  while (a < b && chars.includes(str[a])) a += 1;
  while (b > a && chars.includes(str[b - 1])) b -= 1;
  return str.slice(a, b);
}

export function prtrim(s, chars = PHP_WS) {
  let str = String(s ?? '');
  let b = str.length;
  while (b > 0 && chars.includes(str[b - 1])) b -= 1;
  return str.slice(0, b);
}

/** PHP 8 is_numeric() for strings and numbers. */
export function isNumeric(v) {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v !== 'string') return false;
  return /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?[ \t\n\r\v\f]*$/.test(v);
}

/** PHP (float) cast of a string or number: leading number only, else 0. */
export function toFloat(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const m = String(v).match(/^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/);
  return m ? Number(m[0]) : 0;
}

/** number_format($v, $d, '.', '') */
export function numberFormat(v, d = 2) {
  return xround(toFloat(v), d).toFixed(d);
}

/** The OBE module's num(): 2 decimals, trailing zeros removed ("0.40" -> "0.4", "1.00" -> "1"). */
export function num(v) {
  if (v === null || v === undefined || v === '') return '';
  return prtrim(prtrim(numberFormat(v, 2), '0'), '.');
}

/** Lower-case the first letter (PHP lcfirst). */
export const lcfirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
