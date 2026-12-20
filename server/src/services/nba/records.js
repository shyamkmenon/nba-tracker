// R3: the records (documents) to be kept for each sub-criterion — the "Document tracker" of the QAR.
// The list comes from data/nba_records.json (built from the NBA Document Tracker design): each QAR section has rows
// (evaluation criteria, item, related P files) and each row has records (name, what it must contain, columns of its
// fill-in table, and for 1.1.x a ready Word template in data/record-templates).
// A record's key is "<QAR section>:<row>.<record>", e.g. "1.1.1:1.2". Each QAR section belongs to one sub-criterion
// workspace ("ws"); where the QAR numbering differs from the NBA master sheet (C9, 3.8, 4.0, 5.0, 7.6, 4.7.5) the
// section is shown in the closest workspace.
// Pure functions here; the database work is in routes/nbaRecords.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(here, '..', '..', '..', '..', 'data');
export const TEMPLATE_DIR = path.join(DATA_DIR, 'record-templates');

let cache = null;
/** The catalogue: { pfiles, critTitles, sections: [{ no, ws, crit, title, entries, rows: [{ criterion, item, p, records: [{ key, name, must, cols, docx }] }] }] } */
export function catalog() {
  if (!cache) {
    const file = path.join(DATA_DIR, 'nba_records.json');
    cache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { pfiles: {}, critTitles: {}, sections: [] };
    cache.byKey = new Map();
    for (const s of cache.sections) for (const r of s.rows) for (const x of r.records) cache.byKey.set(x.key, { ...x, section: s, row: r });
  }
  return cache;
}

/** Use a given catalogue (tests). */
export function setCatalog(c) {
  cache = c;
  cache.byKey = new Map();
  for (const s of cache.sections) for (const r of s.rows) for (const x of r.records) cache.byKey.set(x.key, { ...x, section: s, row: r });
}

/** The QAR sections (with their records) held by a sub-criterion workspace. */
export const sectionsOf = (wsCode) => catalog().sections.filter((s) => s.ws === wsCode);

/** One record by key, with its section and row; null when unknown. */
export const recordOf = (key) => catalog().byKey.get(key) || null;

/** Every record key of a workspace. */
export const keysOf = (wsCode) => sectionsOf(wsCode).flatMap((s) => s.rows.flatMap((r) => r.records.map((x) => x.key)));

export const STATUSES = ['', 'available', 'not_available'];
export const STATUS_LABEL = { '': 'Status not set', available: 'Available', not_available: 'Not available' };

/** The switches of a record: department default ('*') overridden by the record's own setting. */
export function switchesOf(key, settings) {
  const base = { upload: true, template: true, link: true };
  const all = settings?.get ? settings.get('*') : null;
  const own = settings?.get ? settings.get(key) : null;
  const pick = (k) => (own && typeof own[k] === 'boolean' ? own[k] : all && typeof all[k] === 'boolean' ? all[k] : base[k]);
  return { upload: pick('upload'), template: pick('template'), link: pick('link'), customTemplate: own?.customTemplate?.storageId ? own.customTemplate.filename : '' };
}

/** Check a status change. Returns { error } or { value }. */
export function cleanStatus({ status, reason, link }) {
  const s = status === 'not-available' ? 'not_available' : (status || '');
  if (!STATUSES.includes(s)) return { error: 'Choose Available or Not available.' };
  const why = String(reason || '').trim();
  if (s === 'not_available' && why.split(/\s+/).filter(Boolean).length < 3) return { error: 'Write the reason the record is not available (a few words, e.g. "Minutes not yet signed; expected by Jan 2027").' };
  return { value: { status: s, reason: s === 'not_available' ? why.slice(0, 1000) : '', link: String(link || '').trim().slice(0, 500) } };
}

/** Counts of a list of record states: { total, available, notAvailable, notSet, pct }. */
export function countStates(keys, stateOf) {
  let a = 0; let n = 0;
  for (const k of keys) { const s = stateOf(k)?.status || ''; if (s === 'available') a++; else if (s === 'not_available') n++; }
  return { total: keys.length, available: a, notAvailable: n, notSet: keys.length - a - n, pct: keys.length ? Math.round((a / keys.length) * 100) : 0 };
}

/** What a submission still needs from the records ([] = nothing). */
export function recordProblems(keys, stateOf) {
  const c = countStates(keys, stateOf);
  return c.notSet ? [`Set the status of every record in "Documents and records" (${c.notSet} not set yet): Available, or Not available with the reason.`] : [];
}

/** The lines a record adds to the QAR / SAR "Document / Link / Location" list. */
export function evidenceLine(rec, state, fileNames = []) {
  const p = rec.row?.p?.[0] || '';
  if (state?.status === 'available') {
    const where = [fileNames.length ? fileNames.join(', ') : '', state.link || ''].filter(Boolean).join(' · ');
    return { fileNo: p, title: `${rec.name}${where ? ` — ${where}` : ''}`, status: 'available' };
  }
  if (state?.status === 'not_available') return { fileNo: p, title: `${rec.name} — not available: ${state.reason}`, status: 'not available' };
  return null;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * A Word template for a record that has no ready .docx (the design's generated template), as a Word-readable HTML
 * document (.doc). ctx = { institute, department, program, cay }.
 */
export function templateDoc(rec, ctx = {}) {
  const { section: sec, row } = rec;
  const pf = row.p.map((c) => `${c}: ${esc(catalog().pfiles[c] || '')}`).join('<br>');
  const cols = rec.cols?.length ? rec.cols : ['Sl.', 'Details', 'Date', 'Responsible', 'Remarks'];
  const blank = Array.from({ length: 6 }, () => `<tr>${cols.map(() => '<td>&nbsp;</td>').join('')}</tr>`).join('');
  const kv = [['Program', ctx.program || '[UG Program name]'], ['Academic Year', ctx.cay || '20__ - 20__'], ['NBA Criterion', `${sec.no} ${sec.title}`],
    ['Evaluation criteria', row.criterion], ['Related file', null], ['Document Ref. No.', `[${ctx.deptCode || 'Dept'}/NBA/C${sec.no}/___]`], ['Date', '__ / __ / ____']];
  const css = 'body{font-family:Calibri,Arial,sans-serif;font-size:11pt}h1{font-size:16pt;color:#243b53;text-align:center}h2{font-size:13pt;color:#243b53;margin-top:14pt}table{border-collapse:collapse;width:100%;margin-bottom:8pt}td,th{border:1px solid #555;padding:4pt;vertical-align:top;font-size:10pt}th{background:#e8eef6}';
  const body = `${ctx.logoTag || ''}<p style="text-align:center">${ctx.logoTag ? '' : `<b>${esc(ctx.institute || '[Name of the Institute]')}</b><br>`}Department of ${esc(ctx.department || '[Name of the Department]')}</p>
<h1>${esc(rec.name)}</h1>
<table>${kv.map(([k, v]) => `<tr><td style="width:30%;background:#eef2f7"><b>${k}</b></td><td>${v === null ? pf : esc(v)}</td></tr>`).join('')}</table>
<h2>1. Purpose</h2><p>To keep evidence for NBA ${esc(sec.no)} (${esc(sec.title)}): ${esc(row.item)}.</p>
<h2>2. What this record must contain (as per ${esc(row.p.join(', '))} / NBA guidance)</h2>
<ul>${(rec.must || []).map((m) => `<li>${esc(m)}</li>`).join('')}<li>Records of the last three years, wherever applicable.</li></ul>
<h2>3. Details</h2><table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${blank}</table><p><i>Add rows as needed.</i></p>
<h2>4. Supporting evidence attached</h2>
<table><tr><th>Sl.</th><th>Evidence</th><th>Attached (Yes/No)</th><th>File name / Location</th></tr><tr><td>1</td><td>&nbsp;</td><td></td><td></td></tr><tr><td>2</td><td>&nbsp;</td><td></td><td></td></tr><tr><td>3</td><td>&nbsp;</td><td></td><td></td></tr></table>
<h2>5. Sign-off</h2>
<table><tr><th>Role</th><th>Name</th><th>Signature</th><th>Date</th></tr><tr><td>Prepared by (Faculty / NBA Coordinator)</td><td></td><td></td><td></td></tr><tr><td>Verified by (HoD)</td><td></td><td></td><td></td></tr><tr><td>Approved by (Principal)</td><td></td><td></td><td></td></tr></table>`;
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(rec.name)}</title><style>${css}</style></head><body>${body}</body></html>`;
}

/** A file name for a record's template: the ready .docx name, else "<section>-<record name>.doc". */
export function templateName(rec) {
  if (rec.docx) return rec.docx;
  return `${rec.section.no}-${String(rec.name).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}.doc`;
}
