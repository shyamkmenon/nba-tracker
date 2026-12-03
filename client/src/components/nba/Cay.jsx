// The CAY (current academic year) used by the NBA pages — one choice for the whole app.
// Any year can be the CAY: CAYm1, CAYm2 and CAYm3 are the 1, 2 and 3 years before it.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../../api.js';

const KEY = 'nba_cay';
const Ctx = createContext({ cay: '', setCay: () => {}, years: [] });

const startOf = (label) => { const m = /^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/.exec(String(label || '').trim()); return m ? Number(m[1]) : null; };
const labelOf = (s) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
/** shift('2026-27', -1) = '2025-26' */
export const shift = (label, k) => (startOf(label) === null ? '' : labelOf(startOf(label) + k));
/** The academic year of today (June to May). */
export const thisYear = () => { const d = new Date(); return labelOf(d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1); };
export const REL = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];
export const relYears = (cay, n = 3) => REL.slice(0, n).map((rel, k) => ({ rel, label: shift(cay, -k) }));

export function CayProvider({ children }) {
  const loc = useLocation();
  const [cay, setCayState] = useState(() => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } });
  const [years, setYears] = useState([]);
  const setCay = (v) => { setCayState(v); try { localStorage.setItem(KEY, v); } catch { /* ignore */ } };
  useEffect(() => {
    api('/academic-years').then((list) => {
      const labels = list.map((y) => (startOf(y.label) === null ? null : labelOf(startOf(y.label)))).filter(Boolean);
      setYears(labels);
      if (!cay) { const cur = list.find((y) => y.isCurrent); setCay(cur && startOf(cur.label) !== null ? labelOf(startOf(cur.label)) : thisYear()); }
    }).catch(() => { if (!cay) setCay(thisYear()); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a link such as /nba/4.1?cay=2026-27 (from a notification) sets the CAY
  useEffect(() => {
    const q = new URLSearchParams(loc.search).get('cay');
    if (q && startOf(q) !== null && labelOf(startOf(q)) !== cay) setCay(labelOf(startOf(q)));
  }, [loc.search]); // eslint-disable-line react-hooks/exhaustive-deps
  const choices = useMemo(() => {
    const set = new Set([...years, thisYear(), cay, shift(thisYear(), 1)].filter(Boolean));
    return [...set].sort().reverse();
  }, [years, cay]);
  return <Ctx.Provider value={{ cay: cay || thisYear(), setCay, years: choices }}>{children}</Ctx.Provider>;
}

export const useCay = () => useContext(Ctx);

/** The CAY box in the top bar. */
export function CaySelect() {
  const { cay, setCay, years } = useCay();
  const tip = relYears(cay, 4).map((y) => `${y.rel} = ${y.label}`).join(' · ');
  return (
    <label className="cay-select" title={`NBA years: ${tip}`}>
      <span>CAY</span>
      <select value={cay} onChange={(e) => setCay(e.target.value)} aria-label="Current academic year (CAY) for the NBA pages">
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
}
