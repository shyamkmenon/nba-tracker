// Data forms and formulas of the sub-criteria (one SPEC per sub-criterion code).
//
// The forms are added criterion by criterion from the NBA manual and the department's requirements (N3 onward).
// A sub-criterion without a form takes self-assessed marks for each rubric part.
//
// A form has one or more SECTIONS. Each section is a small table with one column per year:
//   { key: 'adm', title: 'Admissions (Table 4A)', store: '4A', years: ['CAY', 'CAYm1', 'CAYm2'],
//     fields: [{ key: 'N', label: 'Sanctioned intake', type: 'int', min: 0, optional: false, help: '…' }] }
// or a list of rows for each year (events, publications …):
//   { key: 'events', title: '…', store: '4.7.1', years: ['CAY', 'CAYm1'],
//     list: { key: 'events', columns: [{ key: 'name', label: 'Event' }, { key: 'level', label: 'Level', options: ['State', 'National'] }] } }
// Years are named from the CAY: CAY, CAYm1 … CAYm6; LYG = CAYm4, LYGm1 = CAYm5, LYGm2 = CAYm6 (the batches admitted
// in those years: the last three graduated batches of a four-year programme).
// The STORE names the record the numbers are kept in, per actual academic year; sections of different sub-criteria
// with the same store share the numbers (e.g. the admission numbers of Table 4A feed 4.1, 4.2 and 4.6).
//
//   compute(v, ctx) → { rows: [{ section, label, values: { CAY: 0.98, … }, unit }], parts: { '-': 20 }, steps: ['…'] }
//       v.adm.CAY.N — the value typed (null when empty); list sections give arrays of rows.
//       parts: marks of the rubric parts the formula decides (null = data not complete yet).
//       bands: { A: [6, 8] } — for parts where the data fixes a range and the evaluator gives the marks inside it.
//   qar(v, result, ctx) → { [QAR table number]: { cells: { [row]: { [col]: 'text' } } } | { table: { head, rows } } | { after: [{ title, head, rows }] } }
//       (after = extra tables placed below the template's table, e.g. the registers of C2 / C3 under their evaluation tables)
import { shift } from './years.js';
import { C4 } from './c4.js';
import { C5 } from './c5.js';
import { C6 } from './c6.js';
import { C23 } from './c23.js';
import { C9 } from './c9.js';
import { C1 } from './c1.js';
import { C78 } from './c78.js';

export const SPECS = { ...C1, ...C23, ...C4, ...C5, ...C6, ...C78, ...C9 };

/** Stores kept once for the whole institute (not per department) start with "I:". */
export const isInstituteStore = (store) => String(store).startsWith('I:');

/** Sub-criteria whose tables come from the OBE course files (keys of the OBE → NBA tables). */
export const OBE_LINKS = {
  '1.3.2': ['t132'], '1.4.1': ['t141'], '1.4.2': ['t142'],
  '3.7.1': ['t371'], '3.7.2': ['t372'], '3.8.1': ['t38', 't38sum'],
  '8.1.1': ['t811'], '8.1.2': ['t812']
};

export const REL_BACK = { CAY: 0, CAYm1: 1, CAYm2: 2, CAYm3: 3, CAYm4: 4, CAYm5: 5, CAYm6: 6, LYG: 4, LYGm1: 5, LYGm2: 6 };

export const specFor = (code, specs = SPECS) => specs[code] || null;
/** Stores a spec reads: its own sections, plus `uses` (stores of other sub-criteria it only reads, e.g. 8.4 reads 4.3–4.5). */
export const storesOf = (spec) => [...new Set([...(spec?.sections || []).map((s) => s.store), ...(spec?.uses || [])])];

/** The year columns of a section: [{ rel: 'LYG', label: '2022-23', note: 'batch admitted 2022-23' }]. */
export function yearCols(cay, rels) {
  return rels.map((rel) => {
    const label = shift(cay, -REL_BACK[rel]);
    return { rel, label, note: rel.startsWith('LYG') ? `batch admitted ${label}` : '' };
  });
}

const blankOf = (sec) => (sec.list ? { [sec.list.key]: [] } : Object.fromEntries(sec.fields.map((f) => [f.key, null])));

/** Check one year's input of a section. Returns { values (only the keys sent), errors }. */
export function cleanSection(sec, raw = {}) {
  const values = {}; const errors = [];
  if (sec.list) {
    const rows = Array.isArray(raw[sec.list.key]) ? raw[sec.list.key] : [];
    const out = [];
    rows.slice(0, 500).forEach((r, i) => {
      const row = {};
      for (const c of sec.list.columns) {
        let x = r?.[c.key];
        x = x === undefined || x === null ? '' : String(x).trim().slice(0, 500);
        if (x && c.options && !c.options.includes(x)) { errors.push(`Row ${i + 1}: "${x}" is not one of ${c.options.join(', ')}.`); x = ''; }
        if (x && c.type === 'int' && !/^\d+$/.test(x)) { errors.push(`Row ${i + 1}, ${c.label}: use a whole number.`); x = ''; }
        if (x && c.type === 'number' && !(Number.isFinite(Number(x)) && Number(x) >= 0)) { errors.push(`Row ${i + 1}, ${c.label}: use a number.`); x = ''; }
        row[c.key] = x;
      }
      if (Object.values(row).some((x) => x !== '')) out.push(row);
    });
    if (raw[sec.list.key] !== undefined) values[sec.list.key] = out;
    return { values, errors };
  }
  for (const f of sec.fields) {
    if (!Object.prototype.hasOwnProperty.call(raw, f.key)) continue;
    const x = raw[f.key];
    if (x === undefined || x === null || String(x).trim() === '') { values[f.key] = null; continue; }
    if (f.type === 'text') { values[f.key] = String(x).slice(0, 2000); continue; }
    const n = Number(x);
    if (!Number.isFinite(n)) { errors.push(`${f.label}: "${x}" is not a number.`); continue; }
    if (f.type === 'int' && !Number.isInteger(n)) { errors.push(`${f.label}: use a whole number.`); continue; }
    if (f.min !== undefined && n < f.min) { errors.push(`${f.label}: cannot be less than ${f.min}.`); continue; }
    if (f.max !== undefined && n > f.max) { errors.push(`${f.label}: cannot be more than ${f.max}.`); continue; }
    values[f.key] = n;
  }
  return { values, errors };
}

/**
 * Run a form on the stored data. data: { [store]: { '2026-27': {…}, … } }; extra: see loadExtra. Never throws.
 * Returns { sections (with their year columns and stored values), rows, parts, steps, qar, error }.
 */
export function runSpec(spec, cay, data = {}, extra = {}) {
  const sections = spec.sections.map((s) => {
    const years = yearCols(cay, s.years);
    const values = Object.fromEntries(years.map((y) => [y.label, { ...blankOf(s), ...((data[s.store] || {})[y.label] || {}) }]));
    return { ...s, years, values };
  });
  const v = Object.fromEntries(sections.map((s) => [s.key, Object.fromEntries(s.years.map((y) => [y.rel, s.values[y.label]]))]));
  // ctx.read(store, 'CAYm1') — the stored values of another store for a year; ctx.extra — data from outside the forms
  // (vision, mission, PEOs, PSOs and courses of the OBE module), given by the route.
  const ctx = { cay, years: Object.fromEntries(sections.map((s) => [s.key, s.years])), read: (store, rel) => (data[store] || {})[shift(cay, -REL_BACK[rel])] || {}, extra };
  let r = {}; let qar = {}; let error = null;
  try { r = spec.compute ? spec.compute(v, ctx) || {} : {}; } catch (e) { error = `The formula could not be worked out: ${e.message}`; r = {}; }
  try { qar = spec.qar ? spec.qar(v, r, ctx) || {} : {}; } catch { qar = {}; }
  return { sections, rows: r.rows || [], parts: r.parts || {}, bands: r.bands || {}, steps: r.steps || [], fill: r.fill || null, qar, error };
}

/**
 * The expected marks of a sub-criterion: for each rubric part, the formula's marks when the form decides that part
 * (null while its data is incomplete), otherwise the self-assessed marks (capped at the part's maximum).
 */
export function expectedMarks(parts, partMarks = [], computed = {}, bands = {}) {
  const self = Object.fromEntries(partMarks.map((p) => [p.part, p.marks]));
  let total = 0; let given = 0;
  const list = parts.map((p) => {
    const fromFormula = Object.prototype.hasOwnProperty.call(computed, p.part);
    let m = fromFormula ? computed[p.part] : self[p.part];
    m = m === null || m === undefined || m === '' || !Number.isFinite(Number(m)) ? null : Math.max(0, Math.min(Number(p.marks), Number(m)));
    if (m !== null && !fromFormula && bands[p.part]) m = Math.max(bands[p.part][0], Math.min(bands[p.part][1], m));
    if (m !== null) { total += m; given += 1; }
    return { part: p.part, max: p.marks, marks: m, source: fromFormula ? 'formula' : (m === null ? null : 'self') };
  });
  return { total: Math.round(total * 100) / 100, complete: given === parts.length, parts: list };
}
