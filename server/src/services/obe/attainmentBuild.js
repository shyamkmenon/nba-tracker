// Attainment of one course offering (ported from app/lib/AttainmentRun.php build_attainment,
// attainment_tables and division_comparison). Pure: the route gathers the inputs from the database.
import { expandTemplate, evaluateByCo, weightedByCo, attainmentRows } from './attainmentRun.js';
import { outcomeAttainment } from './attainment.js';
import { numberFormat, num } from './php.js';

/**
 * Everything needed for the attainment report. Nothing is saved here.
 * in = {
 *   cos: [{ co_no, statement }], template, byKey: { toolKey: [{ id, name, weight }] },
 *   assessmentCo: { assessmentId: { coNo: value | null } },          // assessment_summary(...).co for the students in scope
 *   resultInputs: { university_grade?: leaf, university_mark?: leaf },
 *   university: { grade?: summary, mark?: summary },                 // universitySummary for the students in scope
 *   surveyTools: [{ key, label }], surveys: { toolKey: { coNo: summary } },
 *   shortfalls: [text], outcomes: [{ id, code }], mapValue: { coNo: { outcomeId: value | null } }, mappingEmpty,
 *   rules, at, division, divisions
 * }
 */
export function buildAttainment(input) {
  const { cos, rules } = input;
  const coNo = cos.map((c) => c.co_no);
  const warnings = []; const notes = [];
  const tree = expandTemplate(input.template, input.byKey, notes)[0];

  const empty = Object.fromEntries(coNo.map((k) => [k, null]));
  const sources = {};
  for (const list of Object.values(input.byKey)) for (const a of list) {
    const co = input.assessmentCo[a.id] || {};
    sources[`a${a.id}`] = { ...empty, ...Object.fromEntries(coNo.filter((k) => k in co).map((k) => [k, co[k]])) };
  }
  for (const [inp, kind] of [['university_grade', 'grade'], ['university_mark', 'mark']]) {
    if (!input.resultInputs[inp]) continue;
    const u = input.university[kind];
    sources[inp] = u.students ? Object.fromEntries(coNo.map((k) => [k, Number(u.level)])) : { ...empty };
    if (!u.students) warnings.push(`No university result yet: ${input.resultInputs[inp].label} is left out.`);
    notes.push(u.students ? `University: ${u.achieved} of ${u.students} students at or above the target → ${u.pct}% → level ${u.level} for every CO.` : '');
  }
  // attendance: % of the students whose attendance mark reaches the cut-off → one level for every CO (as in the sheets)
  if (input.resultInputs.attendance) {
    const a = input.attendance || { attempted: 0 };
    sources.attendance = a.attempted ? Object.fromEntries(coNo.map((k) => [k, Number(a.level)])) : { ...empty };
    if (!a.attempted) warnings.push(`No attendance marks yet: ${input.resultInputs.attendance.label} is left out (enter them on the internal marks sheet).`);
    else notes.push(`Attendance: ${a.achieved} of ${a.attempted} students at or above ${a.cutoff}% of ${a.max} → ${a.pct}% → level ${a.level} for every CO.`);
  }
  const many = input.surveyTools.length > 1;
  for (const t of input.surveyTools) {
    const s = input.surveys[t.key] || {};
    sources[`survey:${t.key}`] = { ...empty };
    for (const [co, r] of Object.entries(s)) sources[`survey:${t.key}`][co] = r.level === null ? null : Number(r.level);
    if (!Object.values(s).some((r) => r.responses)) {
      warnings.push(`${t.key === 'survey' ? 'No exit survey yet' : `No ${t.label} yet`}${many ? ': it is left out and the other indirect tools are scaled up.' : ': the indirect part is left out.'}`);
    }
  }
  for (const s of input.shortfalls) warnings.push(`Required tool missing. ${s}`);
  const walk = (n) => {
    if (n.missing) warnings.push(`No marks yet for "${n.label}": it is left out and the other tools' weights are scaled up.`);
    for (const c of n.children || []) walk(c);
  };
  walk(tree);

  const ev = coNo.length ? evaluateByCo(tree, sources, coNo) : { label: tree.label, weight: 1, values: {}, children: [] };

  // direct / indirect / final per CO, from the Direct and Indirect groups
  const roles = {};
  for (const c of ev.children) if (c.role !== undefined) roles[c.role] = c;
  let direct; let survey;
  if (roles.direct || roles.indirect) {
    direct = roles.direct?.values ?? {};
    survey = roles.indirect?.values ?? null;
  } else {                                     // older templates: survey leaf directly under the root
    survey = null;
    for (const c of ev.children) if (String(c.source ?? '').startsWith('survey')) survey = c.values;
    const directKids = ev.children.filter((c) => !String(c.source ?? '').startsWith('survey'));
    direct = directKids.length === 1 ? directKids[0].values : weightedByCo(directKids, coNo);
  }
  const co = {};
  for (const c of cos) {
    const k = c.co_no;
    co[k] = { co_no: k, direct: direct[k] ?? null, indirect: survey?.[k] ?? null, final: ev.values[k] ?? null };
    if (co[k].final === null) warnings.push(`CO${k} has no attainment: it is not tested in any assessment with marks.`);
  }
  for (const [k, r] of Object.entries(co)) if (r.final !== null && r.direct === null) warnings.push(`CO${k} is not tested in any direct assessment; its attainment comes from the survey only.`);

  // CO-PO / CO-PSO
  const codes = input.outcomes.map((o) => o.code);
  const outcomeIds = Object.fromEntries(input.outcomes.map((o) => [o.code, o.id]));
  const map = {}; const att = {};
  for (const c of cos) {
    const k = c.co_no;
    if (co[k].final === null) continue;
    att[k] = co[k].final;
    map[k] = {};
    for (const o of input.outcomes) map[k][o.code] = input.mapValue[k]?.[o.id] ?? null;
  }
  const po = outcomeAttainment(att, map, codes);
  const gaps = codes.filter((code) => po.target[code] !== null && po.attainment[code] !== null && po.attainment[code] < po.target[code]);
  if (input.mappingEmpty) warnings.push('The CO–PO/PSO mapping is empty, so there is no PO/PSO attainment. Complete the mapping steps first.');

  return {
    cos: cos.map((c) => ({ co_no: c.co_no, statement: c.statement })), tree: ev, co, po, codes, outcome_ids: outcomeIds, map, gaps,
    warnings: [...new Set(warnings.filter(Boolean))], notes: notes.filter(Boolean),
    template: tree, rules, at: input.at, division: input.division ?? null, divisions: input.divisions
  };
}

const cell = (t, c = '') => ({ t: String(t), c });
const v2 = (x) => (x === null || x === undefined ? '–' : numberFormat(Number(x), 2));

/** The report tables of a run (attainment_tables). */
export function attainmentTables(R) {
  const cos = R.cos.map((c) => c.co_no);
  const byTool = { head: ['Assessment tool', 'Weight', ...cos.map((k) => `CO${k}`)], rows: [] };
  for (const [depth, label, weight, vals, group, tool, missing] of attainmentRows(R.tree)) {
    const name = '    '.repeat(Math.max(0, depth - 1)) + (depth === 0 ? 'Final CO attainment' : label) + (tool && tool !== label ? ` (${tool})` : '') + (missing ? ' — no marks yet' : '');
    byTool.rows.push([cell(name, `txt${group ? ' grp' : ''}`), cell(weight === null ? '' : num(weight), 'c'), ...cos.map((k) => cell(v2(vals?.[k] ?? null), group ? 'val' : 'c'))]);
  }
  const coT = { head: ['CO', 'Direct', 'Indirect', 'Final attainment'], rows: Object.entries(R.co).map(([k, c]) => [cell(`CO${k}`, 'co'), cell(v2(c.direct), 'c'), cell(v2(c.indirect), 'c'), cell(v2(c.final), 'val')]) };
  const used = R.codes.filter((code) => R.po.target[code] !== null);
  const poT = { head: ['CO', ...used], rows: [] };
  for (const [k, c] of Object.entries(R.co)) {
    if (c.final === null) continue;
    poT.rows.push([cell(`CO${k}`, 'co'), ...used.map((code) => { const x = R.po.cells?.[k]?.[code] ?? null; return cell(x === null ? '-' : numberFormat(Number(x), 2), 'c'); })]);
  }
  const tRow = [cell('Target', 'co')]; const aRow = [cell('Attained', 'co')]; const sRow = [cell('Status', 'co')];
  for (const code of used) {
    const t = R.po.target[code]; const a = R.po.attainment[code];
    tRow.push(cell(numberFormat(Number(t), 2), 'c'));
    aRow.push(cell(a === null ? '-' : numberFormat(Number(a), 2), 'val'));
    const met = a !== null && a >= t;
    sRow.push(cell(met ? 'Met' : 'Not met', met ? 'c ok' : 'c bad'));
  }
  poT.rows.push(tRow, aRow, sRow);
  return { byTool, co: coT, po: poT, used };
}

/** Each division's final run beside a combined run (division_comparison); runs: { letter: R | null }. */
export function divisionComparison(runs, R) {
  if (!Object.values(runs).some(Boolean)) return null;
  const co = { head: ['CO', ...Object.keys(runs).map((d) => `Division ${d}`), 'Combined'], rows: [] };
  for (const [k, c] of Object.entries(R.co)) {
    co.rows.push([cell(`CO${k}`, 'co'), ...Object.values(runs).map((r) => cell(r ? v2(r.co?.[k]?.final ?? null) : 'not final', 'c')), cell(v2(c.final), 'val')]);
  }
  const used = R.codes.filter((code) => R.po.target[code] !== null);
  let po = null;
  if (used.length) {
    po = { head: ['PO / PSO attained', ...used], rows: [] };
    for (const [d, r] of Object.entries(runs)) po.rows.push([cell(`Division ${d}`, 'co'), ...used.map((code) => cell(r ? v2(r.po?.attainment?.[code] ?? null) : '–', 'c'))]);
    po.rows.push([cell('Combined', 'co'), ...used.map((code) => cell(v2(R.po.attainment[code]), 'val'))]);
    po.rows.push([cell('Target', 'co'), ...used.map((code) => cell(v2(R.po.target[code]), 'c'))]);
  }
  return { co, po };
}
