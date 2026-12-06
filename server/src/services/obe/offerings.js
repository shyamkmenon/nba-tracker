// Department set-up rules, ported from the PHP admin pages:
//   admin/streams.php, admin/courses.php (incl. CSV import), admin/offerings.php,
//   admin/users.php (CSV import, temporary passwords) and lib/Divisions.php (divisions, checklist).
// Everything here is pure (no database), so it can be tested on its own.
import crypto from 'node:crypto';
import { combineStatus, DIVISION_KEYS } from './attainmentRun.js';
import { ptrim } from './php.js';

const DESIGNATIONS = ['Professor', 'Associate Professor', 'Assistant Professor', 'Professor of Practice', 'Other'];

/** PHP (int) cast of a string: leading digits, else 0. */
export function phpInt(v) {
  const m = /^\s*([+-]?\d+)/.exec(String(v ?? ''));
  return m ? parseInt(m[1], 10) : 0;
}

/** Stream code: letters, digits, _ and -, in capitals (streams.php). */
export const streamCode = (s) => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();

/** Course code: runs of spaces become one, in capitals (courses.php). */
export const courseCode = (s) => ptrim(String(s ?? '')).replace(/\s+/g, ' ').toUpperCase();

/** Division letter: letters and digits only, in capitals (offerings.php). */
export const divisionLetter = (s) => String(s ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

export const termOf = (sem) => (sem % 2 ? 'odd' : 'even');

/** "3-1-0-4" → [3, 1, 0, 4] (four numbers), else null. */
export function fourNumbers(s) {
  const m = String(s ?? '').match(/^\s*(\d+(?:\.\d+)?)\s*[-/ ]\s*(\d+(?:\.\d+)?)\s*[-/ ]\s*(\d+(?:\.\d+)?)\s*[-/ ]\s*(\d+(?:\.\d+)?)\s*$/);
  return m ? m.slice(1, 5).map(Number) : null;
}

export const NUMBER_FIELDS = [['L', 'L (lecture)'], ['T', 'T (tutorial)'], ['P', 'P (practical)'], ['R', 'R (project)'], ['credits', 'Credits'], ['hoursPerWeek', 'Hours per week'], ['ciaMarks', 'CIA marks'], ['eseMarks', 'ESE marks']];

/**
 * The numbers of a course: L, T, P, R (hours a week), credits, hours per week, CIA and ESE marks. Blank = not given.
 * Hours per week defaults to L + T + P + R. An old "ltpc" text (L-T-P-C) fills L, T, P and credits when the
 * separate fields are blank. Returns { value, errors }.
 */
export function courseNumbers(input) {
  const out = {}; const errors = [];
  for (const [k, label] of NUMBER_FIELDS) {
    const raw = String(input[k] ?? '').trim();
    if (raw === '') { out[k] = null; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) { errors.push(`${label}: use a number (0 or more).`); out[k] = null; continue; }
    out[k] = n;
  }
  const old = fourNumbers(input.ltpc);
  if (old && ['L', 'T', 'P', 'credits'].every((k) => out[k] === null)) { [out.L, out.T, out.P, out.credits] = old; if (out.R === null) out.R = 0; }
  const parts = ['L', 'T', 'P', 'R'];
  if (parts.some((k) => out[k] !== null)) for (const k of parts) if (out[k] === null) out[k] = 0;
  if (out.hoursPerWeek === null && parts.some((k) => out[k] !== null)) out.hoursPerWeek = parts.reduce((a, k) => a + (out[k] || 0), 0);
  out.ltpc = parts.every((k) => out[k] !== null) ? parts.map((k) => out[k]).join('-') : '';
  return { value: out, errors };
}

/** Checks one course form (courses.php "save"). Returns { value } or { error }. */
export function checkCourse(input) {
  const code = courseCode(input.code);
  const name = ptrim(String(input.name ?? ''));
  const sem = phpInt(input.semesterNo);
  if (code === '' || name === '' || !input.category || sem < 1 || sem > 8) {
    return { error: 'Code, name, category and a semester from 1 to 8 are needed.' };
  }
  const nums = courseNumbers(input);
  if (nums.errors.length) return { error: nums.errors.join(' ') };
  return { value: { code, name, category: input.category, semesterNo: sem, courseType: input.courseType || null, ...nums.value, stream: input.stream || null, scheme: input.scheme || null } };
}

/** Checks one course type form. component: the SAR 1.2.3 component the type counts towards. */
export function checkCourseType(input, components) {
  const code = ptrim(String(input.code ?? '')).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const name = ptrim(String(input.name ?? ''));
  if (code === '' || name === '') return { error: 'A short code (e.g. PCC-PBL) and a name are needed.' };
  const component = components.includes(input.component) ? input.component : 'other';
  return { value: { code, name, component, description: ptrim(String(input.description ?? '')) } };
}

/** Checks one stream form (streams.php "save"). */
export function checkStream(input) {
  const code = streamCode(ptrim(String(input.code ?? '')));
  const name = ptrim(String(input.name ?? ''));
  if (code === '' || name === '') return { error: 'A short code and a name are needed.' };
  return { value: { code, name, description: ptrim(String(input.description ?? '')) } };
}

/** CSV cells of one line, trimmed and padded (PHP: array_map trim + array_pad). */
function cells(r, n) {
  const out = (r || []).map((x) => ptrim(String(x ?? '')));
  while (out.length < n) out.push('');
  return out;
}
const stripBom = (s) => s.replace(/^﻿/, '');

/**
 * Course CSV (courses.php "import"): code, name, category_code, semester, ltpc, scheme, stream_code.
 * catByCode / streamByCode: { CODE: id }. Returns { rows: [{line, ...course, schemeName}], skipped: [] }.
 * Duplicates against the database are checked by the caller, in file order.
 */
export function parseCourseCsv(rows, { catByCode, streamByCode, typeByCode = {} }) {
  const out = []; const skipped = [];
  // the new layout (15 columns): code, name, category_code, semester, type_code, L, T, P, R, credits, hours_per_week,
  // cia, ese, scheme, stream_code. The old one (7): code, name, category_code, semester, ltpc, scheme, stream_code.
  const head = (rows[0] || []).map((x) => String(x ?? '').trim().toLowerCase());
  const wide = head.includes('type_code') || head.includes('credits') || (rows.find((r) => (r || []).length >= 13) && !head.includes('ltpc'));
  rows.forEach((raw, i) => {
    const line = i + 1;
    if (wide) {
      const w = cells(raw, 15);
      w[0] = stripBom(w[0]);
      if (line === 1 && w[0].toLowerCase() === 'code') return;
      const [code0, name, cc, sem, tc, L, T, P, R, credits, hoursPerWeek, ciaMarks, eseMarks, sch, stc] = w;
      const stid = stc !== '' ? (streamByCode[stc.toUpperCase()] ?? null) : null;
      if (stc !== '' && !stid) { skipped.push(`line ${line} (no stream ${stc})`); return; }
      const tid = tc !== '' ? (typeByCode[tc.toUpperCase()] ?? null) : null;
      if (tc !== '' && !tid) { skipped.push(`line ${line} (no course type ${tc})`); return; }
      const code = code0.toUpperCase();
      const cid = catByCode[cc.toUpperCase()] ?? null;
      const s = phpInt(sem);
      if (code === '' || name === '' || !cid || s < 1 || s > 8) { skipped.push(`line ${line}`); return; }
      const nums = courseNumbers({ L, T, P, R, credits, hoursPerWeek, ciaMarks, eseMarks });
      if (nums.errors.length) { skipped.push(`line ${line} (${nums.errors[0]})`); return; }
      out.push({ line, code, name, category: cid, semesterNo: s, courseType: tid, ...nums.value, schemeName: sch, stream: stid });
      return;
    }
    const r = cells(raw, 7);
    r[0] = stripBom(r[0]);
    if (line === 1 && r[0].toLowerCase() === 'code') return;
    const [code0, name, cc, sem, ltpc, sch, stc] = r;
    const stid = stc !== '' ? (streamByCode[stc.toUpperCase()] ?? null) : null;
    if (stc !== '' && !stid) { skipped.push(`line ${line} (no stream ${stc})`); return; }
    const code = code0.toUpperCase();
    const cid = catByCode[cc.toUpperCase()] ?? null;
    const s = phpInt(sem);
    if (code === '' || name === '' || !cid || s < 1 || s > 8) { skipped.push(`line ${line}`); return; }
    out.push({ line, code, name, category: cid, semesterNo: s, courseType: null, ...courseNumbers({ ltpc }).value, schemeName: sch, stream: stid });
  });
  return { rows: out, skipped };
}

/** Designation text → one of the app's designations ("Asst. Prof." and unknown text → closest / Other). */
export function designationOf(text) {
  const t = String(text ?? '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return 'Assistant Professor';
  const exact = DESIGNATIONS.find((d) => d.toLowerCase() === t);
  if (exact) return exact;
  if (/practice/.test(t)) return 'Professor of Practice';
  if (/^(asst|assistant)/.test(t)) return 'Assistant Professor';
  if (/^(assoc|associate)/.test(t)) return 'Associate Professor';
  if (/^(prof|professor)\b/.test(t)) return 'Professor';
  return 'Other';
}

/**
 * Faculty CSV (users.php "import", with email in place of a username): name, email, designation.
 * Returns { rows: [{line, name, email, designation, designationText}], skipped: [] }.
 */
export function parseFacultyCsv(rows) {
  const out = []; const skipped = [];
  const seen = new Set();
  rows.forEach((raw, i) => {
    const line = i + 1;
    const r = cells(raw, 3);
    r[0] = stripBom(r[0]);
    if (line === 1 && ['name', 'full_name', 'full name'].includes(r[0].toLowerCase())) return;
    const [name, email0, desig] = r;
    const email = email0.toLowerCase();
    if (name === '' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { skipped.push(`line ${line} (no name or a wrong email)`); return; }
    if (seen.has(email)) { skipped.push(`${email} (twice in the file)`); return; }
    seen.add(email);
    out.push({ line, name, email, designation: designationOf(desig), designationText: desig });
  });
  return { rows: out, skipped };
}

/** A random temporary password that is easy to read out (no 0/O, 1/l), as in the PHP module. */
export function tempPassword() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let p = '';
  for (let i = 0; i < 10; i++) p += chars[crypto.randomInt(0, chars.length)];
  return p;
}

// ------------------------------------------------------------------ divisions

/**
 * Divisions from the form (offerings.php posted_divisions): rows of { letter, faculty }.
 * Rows without a letter or a faculty member are left out; a letter given twice keeps the last.
 * Returns [{ letter, faculty }] sorted by letter.
 */
export function postedDivisions(rows) {
  const map = new Map();
  for (const r of rows || []) {
    const l = divisionLetter(r?.letter);
    const f = r?.faculty ? String(r.faculty) : '';
    if (l === '' || !f) continue;
    map.set(l, f);
  }
  return [...map.keys()].sort(letterSort).map((letter) => ({ letter, faculty: map.get(letter) }));
}

/** A, B, … Z, then AA …; numbers in number order. */
export function letterSort(a, b) {
  const na = /^\d+$/.test(a); const nb = /^\d+$/.test(b);
  if (na && nb) return Number(a) - Number(b);
  if (na !== nb) return na ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The coordinator: the one chosen, else the faculty member of the first division. */
export const coordinatorFor = (divs, chosen) => (chosen ? String(chosen) : (divs[0]?.faculty ?? null));

/** The next free division letter (A, B, C …). */
export function nextLetter(used) {
  const u = new Set(used.map((x) => String(x).toUpperCase()));
  let c = 'A';
  while (u.has(c)) c = String.fromCharCode(c.charCodeAt(0) + 1);
  return c;
}

/** Everyone who works on the offering: [{ user, role: 'coordinator' | 'member' }] (offering_faculty). */
export function offeringFaculty(divisions, coordinator) {
  const ids = [];
  for (const d of divisions) if (d.faculty && !ids.includes(String(d.faculty))) ids.push(String(d.faculty));
  const c = coordinator ? String(coordinator) : null;
  if (c && !ids.includes(c)) ids.push(c);
  return ids.map((user) => ({ user, role: user === c ? 'coordinator' : 'member' }));
}

/** Letters of divisions that are being removed (they must have no work). */
export const removedDivisions = (oldDivs, newDivs) => {
  const keep = new Set(newDivs.map((d) => d.letter));
  return oldDivs.map((d) => d.letter).filter((l) => !keep.has(l));
};

/**
 * Checklist of an offering after its divisions change (bootstrap.php create_checklist +
 * Divisions.php save_divisions / create_division_checklist / sync_division_status).
 *  checklist:         [{ akey, status, remarks, updatedBy, updatedAt }]   one per activity
 *  divisionChecklist: [{ division, akey, status, remarks, updatedBy, updatedAt }]
 * Rows of removed divisions go; missing rows are added as not_started; the course-level row of each
 * division item is set to the combined status of all divisions.
 */
export function syncChecklists({ checklist = [], divisionChecklist = [] }, activityKeys, letters, userId = null, now = new Date()) {
  const cl = checklist.map((r) => ({ ...r }));
  for (const k of activityKeys) {
    if (!cl.some((r) => r.akey === k)) cl.push({ akey: k, status: 'not_started', remarks: null, updatedBy: null, updatedAt: now });
  }
  const keep = new Set(letters);
  const dl = divisionChecklist.filter((r) => keep.has(r.division)).map((r) => ({ ...r }));
  for (const d of letters) {
    for (const k of DIVISION_KEYS) {
      if (!dl.some((r) => r.division === d && r.akey === k)) dl.push({ division: d, akey: k, status: 'not_started', remarks: null, updatedBy: null, updatedAt: now });
    }
  }
  for (const k of DIVISION_KEYS) {
    const ss = letters.map((d) => dl.find((r) => r.division === d && r.akey === k)?.status || 'not_started');
    const status = combineStatus(ss);
    const row = cl.find((r) => r.akey === k);
    const fresh = { akey: k, status, remarks: null, updatedBy: userId, updatedAt: now };
    if (row) Object.assign(row, fresh); else cl.push(fresh);
  }
  dl.sort((a, b) => letterSort(a.division, b.division) || DIVISION_KEYS.indexOf(a.akey) - DIVISION_KEYS.indexOf(b.akey));
  return { checklist: cl, divisionChecklist: dl };
}

/** Divisions for a copied offering (offerings.php "copy"): same letters; faculty kept only if asked and still active. */
export function copiedDivisions(divisions, withFaculty, isActive) {
  const out = divisions.map((d) => ({ letter: d.letter, faculty: withFaculty && d.faculty && isActive(String(d.faculty)) ? String(d.faculty) : null }));
  return out.length ? out : [{ letter: 'A', faculty: null }];
}
