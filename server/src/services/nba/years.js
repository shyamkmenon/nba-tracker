// CAY arithmetic. NBA counts years back from the CAY (current academic year):
//   CAY = the selected year, CAYm1 = one year before, CAYm2 = two years before, CAYm3 = three years before.
// Any year can be the CAY: the 2026-27 QAR uses CAY 2026-27; the 2027-28 SAR uses CAY 2027-28.

export const REL = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];

/** "2026-27" → 2026; null when the label is not a year. */
export function startOf(label) {
  const m = /^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/.exec(String(label || '').trim());
  return m ? Number(m[1]) : null;
}

/** 2026 → "2026-27". */
export const labelOf = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;

/** Move a year label by k years: shift("2026-27", -1) = "2025-26". */
export function shift(label, k) {
  const s = startOf(label);
  return s === null ? null : labelOf(s + k);
}

/** [{ rel: 'CAY', label: '2026-27' }, { rel: 'CAYm1', label: '2025-26' }, …] for the first n relative years. */
export function yearsBack(cay, n = 3) {
  return REL.slice(0, n).map((rel, k) => ({ rel, label: shift(cay, -k) }));
}

/** The academic year a date falls in (Indian year: June to May). */
export function yearOfDate(d = new Date()) {
  const y = d.getFullYear();
  return labelOf(d.getMonth() >= 5 ? y : y - 1);
}

/** A valid CAY label: the one asked for, else the current academic year record, else from today's date. */
export function pickCay(asked, years = []) {
  if (startOf(asked) !== null) return labelOf(startOf(asked));
  const cur = years.find((y) => y.isCurrent) || null;
  return cur && startOf(cur.label) !== null ? labelOf(startOf(cur.label)) : yearOfDate();
}
