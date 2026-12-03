// University results and course exit survey (pure parts of app/lib/Results.php).
// Rows come from readSheetRows(): an array of [rowIndex, cells[]] pairs.

import { ptrim, isNumeric, toFloat } from './php.js';
import { item, gradeMark, survey } from './attainment.js';

export const RESULT_ID_WORDS = ['register', 'reg no', 'reg. no', 'regno', 'admission', 'university no', 'student id', 'roll', 'id'];
export const VALID_GRADES = ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F', 'FE', 'AB', 'I', 'W'];

const ws = /[ \t\n\x0B\f\r]+/g;
const low = (h) => ptrim(String(h ?? '')).toLowerCase();

/** Normalise a grade as written in result sheets ("A +", "a+", "Absent" ...). */
export function normGrade(g) {
  const s = String(g).replace(ws, '').toUpperCase();
  return ['ABSENT', 'ABS', 'AB'].includes(s) ? 'AB' : s;
}

/**
 * Look at a results sheet: find the heading row, the student-ID column and the best value column.
 * kind: 'grade' or 'mark'. courseCode: picks this course's column in a wide sheet (one column per course).
 */
export function inspectResultSheet(rows, kind, courseCode) {
  const codeKey = String(courseCode).replace(ws, '').toUpperCase();
  let best = null;
  for (const [ri, r] of rows.slice(0, 25)) {
    const lows = r.map(low);
    let id = null;
    outer: for (const w of RESULT_ID_WORDS) for (let i = 0; i < lows.length; i += 1) {
      const h = lows[i];
      if (h !== '' && (h === w || h.includes(w))) { id = i; break outer; }
    }
    if (id === null) continue;
    let val = null; let why = '';
    for (let i = 0; i < r.length; i += 1) {
      if (i !== id && codeKey !== '' && String(r[i] ?? '').replace(ws, '').toUpperCase().includes(codeKey)) { val = i; why = 'course code'; break; }
    }
    if (val === null) {
      const words = kind === 'grade' ? ['grade', 'result'] : ['mark', 'total', 'score', 'ese', 'external'];
      outer2: for (let i = 0; i < lows.length; i += 1) {
        if (i === id) continue;
        for (const w of words) if (lows[i].includes(w)) { val = i; why = `heading "${w}"`; break outer2; }
      }
    }
    best = { header_row: ri, id_col: id, val_col: val, why, headers: r };
    break;
  }
  if (!best) best = { header_row: rows[0][0], id_col: 0, val_col: 1, why: '', headers: rows[0][1] };
  if (best.val_col === null) { // pick the column whose values look most like grades / marks
    const score = [];
    best.headers.forEach((_, i) => {
      if (i === best.id_col) return;
      let n = 0;
      for (const [ri, r] of rows.slice(0, 80)) {
        if (ri <= best.header_row) continue;
        const v = ptrim(String(r[i] ?? ''));
        if (kind === 'grade' ? VALID_GRADES.includes(normGrade(v)) : isNumeric(v)) n += 1;
      }
      score.push([i, n]);
    });
    score.sort((a, b) => b[1] - a[1]); // stable, like PHP 8 arsort
    best.val_col = score.length ? score[0][0] : 0;
    best.why = `values look like ${kind === 'grade' ? 'grades' : 'marks'}`;
  }
  best.max = null;
  if (kind === 'mark') {
    const m = String(best.headers[best.val_col] ?? '').match(/[([/][ \t\n\x0B\f\r]*(\d+(?:\.\d+)?)[ \t\n\x0B\f\r]*[)\]]?/);
    if (m) best.max = Number(m[1]);
  }
  return best;
}

/** Student rows of a results sheet with the chosen columns: [{ id, name, value }] */
export function resultRows(rows, headerRow, idCol, valCol, nameCol) {
  const out = [];
  for (const [ri, r] of rows) {
    if (ri <= headerRow) continue;
    const id = ptrim(String(r[idCol] ?? '')).toUpperCase();
    if (id === '') continue;
    out.push({
      id,
      name: nameCol !== null && nameCol !== undefined ? ptrim(String(r[nameCol] ?? '').replace(ws, ' ')) : '',
      value: ptrim(String(r[valCol] ?? ''))
    });
  }
  return out;
}

/** University result summary from stored rows [{ grade, mark, max_mark }]: one level for the whole course. */
export function universitySummary(results, kind, rules) {
  const vals = [];
  for (const r of results) {
    if (kind === 'grade') { if (r.grade !== null && r.grade !== undefined && r.grade !== '') vals.push(gradeMark(String(r.grade), rules)); }
    else if (r.mark !== null && r.mark !== undefined && toFloat(r.max_mark) > 0) vals.push((toFloat(r.mark) * 100) / toFloat(r.max_mark));
    else if (r.grade === 'AB') vals.push(0); // absent for the lab exam
  }
  // as in the Univ Analysis sheet: students at or above the target, out of ALL students with a result
  const res = item(vals, 100, rules, vals.length);
  const distribution = {};
  if (kind === 'grade') for (const r of results) { const k = r.grade || '—'; distribution[k] = (distribution[k] ?? 0) + 1; }
  return { ...res, students: vals.length, distribution };
}

/** Exit survey summary for one CO's ratings: responses, ratings >= cut-off, %, level, histogram. */
export function surveySummary(ratings, rules) {
  const hist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of ratings) hist[Math.trunc(toFloat(r))] = (hist[Math.trunc(toFloat(r))] ?? 0) + 1;
  return { ...survey(ratings, rules), hist };
}

/** A rating from a survey cell: "4", "4 - Agree", "Strongly agree (5)" -> 1..5, or null. */
export function parseRating(v) {
  const s = ptrim(v);
  if (s === '') return null;
  const m = s.match(/\b([1-5])\b/);
  if (m) return Number(m[1]);
  const words = [['strongly disagree', 1], ['disagree', 2], ['neutral', 3], ['strongly agree', 5], ['agree', 4],
    ['very poor', 1], ['poor', 2], ['average', 3], ['excellent', 5], ['very good', 4], ['good', 4]];
  const l = s.toLowerCase();
  for (const [w, n] of words) if (l.includes(w)) return n;
  return null;
}

/** Find the heading row of a survey sheet and which column is which CO. Returns [headerRow, { col: coNo }]. */
export function inspectSurveySheet(rows, coCount) {
  for (const [ri, r] of rows.slice(0, 20)) {
    const map = {};
    r.forEach((h, i) => {
      const m = String(h ?? '').match(/(?<![A-Za-z])C[ \t\n\x0B\f\r]*O[ \t\n\x0B\f\r]*[-_ ]?[ \t\n\x0B\f\r]*([1-6])(?!\d)/i);
      if (m && Number(m[1]) <= coCount && !Object.values(map).includes(Number(m[1]))) map[i] = Number(m[1]);
    });
    if (Object.keys(map).length) return [ri, map];
  }
  return [rows[0][0], {}];
}
