// Reads the question-wise mark file exported from the LMS (JavaScript copy of app/lib/LmsCsv.php).
//
// Each question column heading carries the question number, CO and maximum mark. Examples it understands:
//   "Q1 (CO1) [5]", "Q6a-CO3-5", "1a_CO2_5M", "Q 7b CO1,CO2 (6 marks)", "Q3 / CO4 / 10", "1. (3.00) CO1"
// Identity columns (reg no / name / email / total) are found by their heading words.
// The faculty member always sees the result and can correct it before saving.

import { ptrim, isNumeric, toFloat } from './php.js';
import { readSheetRows } from './sheetFiles.js';

// PCRE's \s without the /u flag = these ASCII characters only (JavaScript's \s also matches Unicode spaces).
const S = '[ \\t\\n\\x0B\\f\\r]';
const rx = (src, flags = '') => new RegExp(src.replaceAll('\\s', S), flags);

const CO_RE = '(?<![A-Za-z])C\\s*O\\s*[-_ ]?\\s*(\\d)((?:\\s*[,&]\\s*(?:C\\s*O\\s*[-_ ]?)?\\d)*)';
const CO_STRIP = '(?<![A-Za-z])C\\s*O\\s*[-_ ]?\\s*\\d(?:\\s*[,&]\\s*(?:C\\s*O\\s*[-_ ]?)?\\d)*';
const MARK_PATTERNS = [
  '\\[\\s*(\\d+(?:\\.\\d+)?)\\s*(?:m|marks?)?\\s*\\]',
  '\\(\\s*(\\d+(?:\\.\\d+)?)\\s*(?:m|marks?)?\\s*\\)',
  'max(?:imum)?\\s*(?:mark)?s?\\s*[:=]?\\s*(\\d+(?:\\.\\d+)?)',
  '(\\d+(?:\\.\\d+)?)\\s*(?:m|marks?)\\b',
  '\\/\\s*(\\d+(?:\\.\\d+)?)\\s*$',
  '[-_\\/|]\\s*(\\d+(?:\\.\\d+)?)\\s*$'
];
const Q_RE_1 = '\\b(?:q(?:uestion)?|qn)\\s*[.\\-_ ]?\\s*(\\d+)\\s*[(\\[]?\\s*([a-z]|i{1,3}|iv|v)?\\s*[)\\]]?';
// (the \s inside the [...] class is spelled out, because rx() only replaces \s outside classes)
const Q_RE_2 = '(?:^|\\s)(\\d+)\\s*[.(]?\\s*([a-z])?\\s*\\)?(?=[ \\t\\n\\x0B\\f\\r\\-_\\/|]|$)';
const LABEL_JUNK = /[ \t\n\x0B\f\r\-_/|():[\]]+/g;

const NAME_WORDS = ['name', 'student'];
const SKIP_WORDS = ['total', 'email', 'e-mail', 'grade', 'percentage', 'status', 'started', 'completed', 'time taken', 'department', 'institution'];
/** Words that mark the student's ID column, best first (Admission No beats a running Roll No). */
const ID_RANK = ['register', 'reg no', 'reg. no', 'regno', 'admission', 'university no', 'student id', 'id number', 'enrol', 'username', 'user name', 'roll'];

const has = (s, words) => words.some((w) => s.includes(w));
const byteLen = (s) => Buffer.byteLength(s, 'utf8');

/** Main question number used for choices: "7b" -> "7"; other labels ("r1") are their own option. */
export function option(qno) {
  const m = String(qno).match(/^\d+/);
  return m ? m[0] : String(qno);
}

/** Read one heading. Returns null if it is not a question column. */
export function parseHeader(h) {
  const raw = ptrim(String(h).replace(/^﻿/, ''));
  const s = ` ${raw} `;
  const cos = [];
  for (const m of s.matchAll(rx(CO_RE, 'gi'))) {
    cos.push(Number(m[1]));
    if (m[2]) for (const d of m[2].match(/\d/g) || []) cos.push(Number(d));
  }
  const uniq = [...new Set(cos)];
  const noCo = s.replace(rx(CO_STRIP, 'gi'), ' ');

  let max = null;
  let rest = noCo;
  for (const p of MARK_PATTERNS) {
    const re = rx(p, 'i');
    const mm = ptrim(rest).match(re);
    if (mm) { max = Number(mm[1]); rest = ptrim(rest).replace(re, ' '); break; }
  }
  let q = null;
  const qm = rest.match(rx(Q_RE_1, 'i')) || ptrim(rest).match(rx(Q_RE_2, 'i'));
  if (qm) q = qm[1] + String(qm[2] ?? '').toLowerCase();
  if (q === null) {
    const lab = ptrim(rest.replace(LABEL_JUNK, ' '));
    if (lab !== '' && byteLen(lab) <= 15 && /\d/.test(lab)) q = lab.replaceAll(' ', '').toLowerCase();
  }
  if (q === null || (!uniq.length && max === null)) return null;
  return { label: raw, qno: q, option: option(q), cos: uniq, max };
}

/**
 * Suggest choice pairs: two neighbouring questions (options) with the same maximum mark,
 * where nobody answered both and most students answered one of them (e.g. "answer Q5 or Q6").
 * Returns { suggest: { col: letter }, notes: [...] }.
 */
export function suggestChoices(questions, students) {
  const opt = new Map(); // option -> [cols], in file order
  for (const [col, q] of Object.entries(questions)) {
    if (!opt.has(q.option)) opt.set(q.option, []);
    opt.get(q.option).push(col);
  }
  const keys = [...opt.keys()];
  const present = students.filter((s) => Object.values(s.marks).some((m) => m !== null)).length;
  const answered = (cols, s) => cols.some((c) => (s.marks[c] ?? null) !== null);
  const maxOf = (cols) => cols.reduce((a, c) => a + toFloat(questions[c].max), 0);
  const suggest = {}; const notes = []; const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  let g = 0;
  for (let i = 0; i + 1 < keys.length && g < letters.length; i += 1) {
    const a = opt.get(keys[i]); const b = opt.get(keys[i + 1]);
    if (!present || Math.abs(maxOf(a) - maxOf(b)) > 1e-9 || !maxOf(a)) continue;
    let both = 0; let either = 0;
    for (const s of students) { const x = answered(a, s); const y = answered(b, s); if (x && y) both += 1; if (x || y) either += 1; }
    const nA = students.filter((s) => answered(a, s)).length;
    const nB = students.filter((s) => answered(b, s)).length;
    if (both === 0 && nA > 0 && nB > 0 && either >= 0.5 * present) {
      for (const c of [...a, ...b]) suggest[c] = letters[g];
      notes.push(`Group ${letters[g]}: Q${keys[i]} or Q${keys[i + 1]} — no student answered both (${nA} answered Q${keys[i]}, ${nB} answered Q${keys[i + 1]}).`);
      g += 1; i += 1; // do not reuse the second question in another pair
    }
  }
  return { suggest, notes };
}

const phpFloatStr = (f) => String(f);

/**
 * Read rows (from readSheetRows) as an LMS mark report.
 * Title rows above the headings (college name, report date ...) are skipped automatically.
 */
export function readLmsRows(rows) {
  let hi = null;
  for (const [i, r] of rows.slice(0, 20)) {
    if (r.some((h) => parseHeader(String(h ?? '')))) { hi = i; break; }
  }
  const rowMap = new Map(rows);
  const header = rowMap.get(hi ?? rows[0][0]) || [];
  const questions = {}; const other = {}; const ignored = [];
  header.forEach((h, i) => {
    const q = parseHeader(String(h ?? ''));
    if (q) questions[i] = q; else other[i] = ptrim(String(h ?? '')).toLowerCase();
  });
  const otherEntries = Object.entries(other).map(([i, low]) => [Number(i), low]);
  let idCol = null;
  outer: for (const w of ID_RANK) for (const [i, low] of otherEntries) if (low.includes(w)) { idCol = i; break outer; }
  let nameCol = null;
  for (const [i, low] of otherEntries) if (i !== idCol && has(low, NAME_WORDS) && !has(low, SKIP_WORDS)) { nameCol = i; break; }
  for (const [i] of otherEntries) if (i !== idCol && i !== nameCol && ptrim(String(header[i] ?? '')) !== '') ignored.push(ptrim(String(header[i])));

  const students = []; const warnings = [];
  for (const [ri, r] of rows) {
    if (hi === null || ri <= hi) continue;
    const line = ri + 1;
    if (!r.some((x) => ptrim(String(x ?? '')) !== '')) continue;
    const reg = idCol !== null ? ptrim(String(r[idCol] ?? '')) : '';
    const name = nameCol !== null ? ptrim(String(r[nameCol] ?? '').replace(/[ \t\n\x0B\f\r]+/g, ' ')) : '';
    if (reg === '' && name === '') continue; // footer lines
    const marks = {};
    for (const [i, q] of Object.entries(questions)) {
      const v = ptrim(String(r[i] ?? ''));
      if (v === '' || v === '-' || v.toLowerCase() === 'na' || v.toLowerCase() === 'ab') { marks[i] = null; continue; }
      if (!isNumeric(v)) { warnings.push(`Row ${line}, ${q.label}: "${v}" is not a number, treated as blank.`); marks[i] = null; continue; }
      const f = toFloat(v);
      if (q.max !== null && f > q.max + 1e-9) warnings.push(`Row ${line}, ${q.label}: ${phpFloatStr(f)} is more than the maximum ${phpFloatStr(q.max)}.`);
      marks[i] = f;
    }
    students.push({ reg_no: reg, name, marks });
  }
  for (const q of Object.values(questions)) {
    if (!q.cos.length) warnings.push(`Column "${q.label}": no CO found, please choose the CO.`);
    if (q.max === null) warnings.push(`Column "${q.label}": no maximum mark found, please enter it.`);
  }
  if (idCol === null) warnings.push('No register / admission number column found; students will be matched by name.');
  const { suggest, notes } = suggestChoices(questions, students);
  return {
    questions, students, ignored, warnings,
    id_column: idCol !== null ? ptrim(String(header[idCol])) : null,
    header_row: (hi ?? 0) + 1,
    suggest, suggest_notes: notes
  };
}

/** Read an uploaded LMS file (.csv or .xlsx). */
export function readLmsFile(buffer, originalName) {
  return readLmsRows(readSheetRows(buffer, originalName));
}
