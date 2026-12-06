// Date helpers that work on whole days only (no time of day).
// All dates are kept at 00:00 UTC so that "days left" never shifts by time zone.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Turn any date (or ISO string) into the same calendar day at 00:00 UTC. */
export function toDateOnly(value) {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Add (or subtract, if negative) a number of days. */
export function addDays(date, days) {
  const d = toDateOnly(date);
  return new Date(d.getTime() + days * DAY_MS);
}

/** Add whole calendar months, keeping the day of month where possible. */
export function addMonths(date, months) {
  const d = toDateOnly(date);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target;
}

/** Number of whole days from `from` to `to` (positive if `to` is later). */
export function diffDays(to, from) {
  return Math.round((toDateOnly(to).getTime() - toDateOnly(from).getTime()) / DAY_MS);
}

/** "Today" as a date-only value in the given IANA time zone (e.g. Asia/Kolkata). */
export function todayInZone(timeZone = 'Asia/Kolkata', now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(now); // "2026-11-18"
  return toDateOnly(`${parts}T00:00:00Z`);
}

/** "2026-11-18" (empty text when there is no date). */
export function isoDay(date) {
  const d = toDateOnly(date);
  return d ? d.toISOString().slice(0, 10) : '';
}
