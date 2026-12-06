// Pure rules of R1 (no database): which CO version / PSO-PEO version is in force for a year, and the checks before
// a year's statements are verified. Kept apart so the tests can run them without a database.
import { fourNumbers } from './offerings.js';

/** The version in force for an academic year label: the latest one with fromYear <= year. */
export function versionFor(versions, year) {
  return [...(versions || [])].filter((v) => String(v.fromYear) <= String(year)).sort((a, b) => String(b.fromYear).localeCompare(String(a.fromYear)))[0] || null;
}

/** Are the COs of this year locked by a frozen version? */
export function coLockOf(versions, year) {
  const v = versionFor(versions, year);
  if (!v || v.status !== 'frozen') return { locked: false, version: v };
  return { locked: true, version: v, message: `The COs of this course are frozen from ${v.fromYear} (approved${v.approvedAt ? ` on ${new Date(v.approvedAt).toLocaleDateString('en-GB')}` : ''}). Only the PC can open a new version, with a reason.` };
}

/** Same COs? (count, statements, Bloom and K level) */
export function sameCos(a = [], b = []) {
  const key = (c) => `${c.coNo}|${String(c.statement || '').trim()}|${c.bloom || ''}|${c.kLevel || ''}`;
  return a.length === b.length && [...a].sort((x, y) => x.coNo - y.coNo).map(key).join('\n') === [...b].sort((x, y) => x.coNo - y.coNo).map(key).join('\n');
}

/** Pure: the version of a year among docs. */
export function pickVersion(docs, year) {
  const y = String(year || '9999-99');
  return [...(docs || [])].filter((d) => String(d.fromYear || '') <= y).sort((a, b) => String(b.fromYear || '').localeCompare(String(a.fromYear || '')))[0] || null;
}

/** Pure: problems that stop verifying. */
export function statementProblems(x) {
  const p = [];
  if (!String(x.instVision || '').trim()) p.push('Institute vision is empty.');
  if (!String(x.instMission || '').trim()) p.push('Institute mission is empty.');
  if (!String(x.deptVision || '').trim()) p.push('Department vision is empty.');
  if (!String(x.deptMission || '').trim()) p.push('Department mission is empty.');
  if (!(x.peos || []).length) p.push('Add the PEOs.');
  if (!(x.psos || []).length) p.push('Add the PSOs.');
  for (const [k, list] of [['PEO', x.peos || []], ['PSO', x.psos || []]]) {
    const seen = new Set();
    list.forEach((o, i) => {
      const code = String(o.code || '').trim();
      if (!code) p.push(`${k} ${i + 1}: write its code (e.g. ${k}${i + 1}).`);
      else if (seen.has(code.toUpperCase())) p.push(`${code} appears twice.`);
      seen.add(code.toUpperCase());
      if (!String(o.statement || '').trim()) p.push(`${code || `${k} ${i + 1}`}: the statement is empty.`);
    });
  }
  return p;
}


/** Pure: the new fields of an old course that only has "ltpc" (L-T-P-C). null = nothing to do. */
export function fieldsFromOldLtpc(course) {
  if (course.L !== null && course.L !== undefined) return null;
  const x = fourNumbers(course.ltpc);
  if (!x) return null;
  const [L, T, P, C] = x;
  return { L, T, P, R: 0, credits: C, hoursPerWeek: L + T + P, ltpc: `${L}-${T}-${P}-0` };
}

