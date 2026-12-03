// Differential check: the JavaScript OBE engine against the ORIGINAL PHP engine (php-reference/).
// Generates thousands of random inputs, runs them through both, and reports any difference.
//   node scripts/obe-differential.mjs [casesPerFunction=300] [seed=1]
// Needs PHP 8 on the computer (php -v). Not part of `npm test`, because PHP may not be installed.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as A from '../src/services/obe/attainment.js';
import * as T from '../src/services/obe/toolTree.js';
import * as L from '../src/services/obe/lmsReader.js';
import * as M from '../src/services/obe/mapping.js';
import * as R from '../src/services/obe/results.js';
import * as RUN from '../src/services/obe/attainmentRun.js';
import { readSheetRows } from '../src/services/obe/sheetFiles.js';
import { xround, num } from '../src/services/obe/php.js';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test', 'obe');
const N = Number(process.argv[2] || 300);
let seed = Number(process.argv[3] || 1);
const tmp = mkdtempSync(path.join(tmpdir(), 'obe-diff-'));

// ---------- random helpers (seeded, so a failure can be repeated) ----------
function rnd() { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const sample = (arr, k) => { const c = [...arr]; const out = []; while (out.length < k && c.length) out.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return out; };

const randRules = () => (chance(0.5) ? null : {
  target_pct: pick([50, 60, 65, 70, 75]), levels: pick([[70, 60, 50], [80, 70, 60], [60, 50, 40], [75, 65, 55]]),
  survey_min: pick([3, 4]), map_levels: pick([[10, 33, 67], [5, 40, 70], [10, 30, 60]]), ignore_low_mapping: chance(0.5)
});
const rulesJs = (r) => (r === null ? A.DEFAULT_RULES : A.rulesWith(r));
const coVal = () => (chance(0.25) ? null : pick([0, 1, 2, 3, xround(rnd() * 3, 2), xround(rnd() * 3, 4), 1.5, 2.25, 0.6]));
const coVals = (n) => Object.fromEntries(range(n).map((i) => [i + 1, coVal()]));
const words = ['analyse', 'design', 'the system', 'apply', 'algorithms', 'data', 'models', 'networks', 'secure', 'evaluate', 'and', 'of', 'to', 'build', 'software'];
const sentence = (k) => { const w = range(k).map(() => pick(words)).join(' '); return w[0].toUpperCase() + w.slice(1) + pick(['.', '', '..', ' .']); };

// ---------- generators: each returns { fn, args, js: () => result } ----------
const gens = {
  xround: () => { const v = pick([rnd() * 10, int(0, 400) / 8, int(0, 2000) / 200, (int(0, 40) / int(1, 40)) * 100, 1.005, 2.675, 0.285, 1.0049999, int(0, 1000) / 1000 + 0.0005]); const d = int(0, 4); return { args: [v, d], js: () => xround(v, d) }; },
  num: () => { const v = pick([null, '', 0.4, 1, 0.1 + 0.2, int(0, 1000) / 64, rnd(), 2.005]); return { args: [v], js: () => num(v) }; },
  item: () => {
    const max = pick([1, 2, 2.5, 3, 4, 5, 6, 8, 10, 12.5, 15, 20]);
    const marks = range(int(0, 40)).map(() => (chance(0.1) ? null : chance(0.05) ? '' : chance(0.1) ? 0 : int(0, Math.ceil(max * 4) + 2) / 4));
    const r = randRules(); const den = chance(0.3) ? int(0, 50) : null;
    return { args: [marks, max, r, den], js: () => A.item(marks, max, rulesJs(r), den) };
  },
  assessmentCO: () => {
    const co = int(1, 6);
    const items = range(int(0, 15)).map(() => ({ cos: sample(range(co + 1).map((x) => x + 1), int(0, 2)), level: chance(0.15) ? null : int(0, 3) }));
    return { args: [items, co], js: () => A.assessmentCO(items, co) };
  },
  weighted: () => {
    const co = int(1, 6); const d = pick([2, 2, 3, 4]);
    const rows = range(int(1, 6)).map(() => ({ weight: pick([0, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1, xround(rnd(), 3)]), values: coVals(co) }));
    return { args: [rows, co, d], js: () => A.weighted(rows, co, d) };
  },
  applyChoice: () => {
    const qs = []; const row = {}; const groups = { G1: { answer: int(1, 2) } };
    if (chance(0.5)) groups.G2 = { answer: 1 };
    for (const o of range(int(2, 8))) {
      const parts = chance(0.5) ? [''] : ['a', 'b', 'c'].slice(0, int(1, 3));
      const g = chance(0.6) ? pick(Object.keys(groups)) : null;
      for (const p of parts) {
        const qid = `${o + 1}${p}`;
        qs.push([qid, { option: String(o + 1), group: g }]);
        row[qid] = chance(0.25) ? null : chance(0.25) ? 0 : int(0, 20) / 2;
      }
    }
    return { args: [row, qs, groups], js: () => A.applyChoice(row, new Map(qs), groups) };
  },
  gradeMark: () => { const g = pick(['O', 'A+', 'a+', ' A ', 'B+', 'B', 'C', 'P', 'F', 'FE', 'Ab', 'ab', 'X', '']); const r = randRules(); return { args: [g, r], js: () => A.gradeMark(g, rulesJs(r)) }; },
  survey: () => { const rs = range(int(0, 30)).map(() => (chance(0.1) ? null : chance(0.05) ? '' : int(1, 5))); const r = randRules(); return { args: [rs, r], js: () => A.survey(rs, rulesJs(r)) }; },
  evaluate: () => {
    const co = int(1, 5); const sources = {}; let k = 0;
    const node = (depth) => {
      if (depth > 2 || chance(0.45)) { const key = `s${k++}`; if (chance(0.85)) sources[key] = coVals(co); const leaf = { label: key, weight: pick([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 1]) }; leaf[chance(0.5) ? 'source' : 'key'] = key; if (chance(0.1)) delete leaf.weight; return leaf; }
      return { label: `g${k++}`, weight: pick([0.2, 0.4, 0.6, 0.8, 1]), children: range(int(1, 4)).map(() => node(depth + 1)) };
    };
    const tree = { label: 'root', children: range(int(1, 3)).map(() => node(1)) };
    return { args: [tree, sources, co], js: () => A.evaluate(tree, sources, co) };
  },
  outcomeAttainment: () => {
    const co = int(1, 6); const codes = sample(['PO1', 'PO2', 'PO3', 'PO4', 'PO5', 'PO6', 'PO7', 'PSO1', 'PSO2', 'PSO3'], int(1, 8));
    const coAtt = Object.fromEntries(range(co).map((i) => [i + 1, chance(0.1) ? null : xround(rnd() * 3, 2)]));
    const map = Object.fromEntries(range(co).map((i) => [i + 1, Object.fromEntries(codes.filter(() => chance(0.7)).map((c) => [c, pick([null, 0, 1, 2, 3])]))]));
    return { args: [coAtt, map, codes], js: () => A.outcomeAttainment(coAtt, map, codes) };
  },
  assignmentWeights: () => { const n = int(1, 6); const p = pick([0.2, 0.1, 0.3, 1]); return { args: [n, p], js: () => A.assignmentWeights(n, p) }; }
};

// templates from the PHP seed, for tree tests
const TEMPLATES = JSON.parse(readFileSync(path.join(here, 'fixtures/templates.json'), 'utf8'));
const pathsOf = (tree) => { const ps = []; T.treeWalk(tree, (n, p) => ps.push([p, n])); return ps; };

Object.assign(gens, {
  normalizeTemplate: () => { const code = pick(Object.keys(TEMPLATES)); const t = TEMPLATES[code]; const c = chance(0.8) ? code : pick(['THEORY', 'LAB', 'X']); return { args: [t, c], js: () => T.normalizeTemplate(t, c) }; },
  applyToolEdits: () => {
    const code = pick(Object.keys(TEMPLATES));
    const tree = T.normalizeTemplate(TEMPLATES[code], code);
    const ps = pathsOf(tree); const post = { w: {}, l: {}, min: {}, del: {}, new: {} };
    for (const [p, n] of ps) {
      if (chance(0.3)) post.w[p] = pick(['0.5', '0.25', '1', '0', '-1', 'abc', '0.3333', 0.6]);
      if (chance(0.1)) post.l[p] = pick(['  New name ', '', 'X'.repeat(90), 'Quiz']);
      if (chance(0.2) && !n.children) post.min[p] = pick(['0', '1', '2', '5', '12', '-3']);
      if (chance(0.15) && !n.children) post.del[p] = pick([1, '1', '0', '']);
      if (chance(0.15) && n.children) post.new[p] = { label: pick(['Quiz', 'Case study', 'Alumni survey', ' ', 'Quiz']), weight: pick(['0.1', '0.2', '']), input: pick(['items', 'survey', 'university_mark', 'bad']), multiple: pick([0, 1, '1', '']), min: pick(['1', '3', '0']) };
    }
    const base = chance(0.5) ? T.normalizeTemplate(TEMPLATES[code], code) : null;
    const used = chance(0.3) ? sample(T.treeKeys(tree), 2) : [];
    const opts = base ? { base, used } : { used };
    return { args: [tree, post, opts], js: () => T.applyToolEdits(tree, post, opts) };
  },
  parseHeader: () => {
    const q = pick(['Q', 'Q.', 'Q ', 'Question ', 'q', 'Qn', '', '', 'R', 'Exp ']);
    const n = int(1, 12); const part = pick(['', '', 'a', 'b', '(a)', '(ii)', ' b', '.1']);
    const co = pick(['CO1', 'co 2', 'CO-3', 'CO1,CO2', 'CO1&2', '(CO4)', 'C O 5', '', 'CO1, CO3']);
    const mk = pick(['[5]', '(5)', '5M', '5 marks', '/5', '- 5', 'Max 10', '(3.00)', '', '[2.5 m]', '10']);
    const sep = () => pick([' ', '-', '_', '/', ' / ', '. ', '']);
    const parts = chance(0.15) ? [pick(['Admission No', 'Name', 'Total', 'Email address', 'Grade/10.00', 'Started on', 'Roll No'])]
      : chance(0.5) ? [`${q}${n}${part}`, co, mk] : [`${n}.`, mk, co];
    const h = parts.filter(Boolean).join(sep());
    return { args: [chance(0.05) ? `﻿${h}` : h], js: () => L.parseHeader(chance(0) ? '' : (h)) };
  }
});
// keep the BOM case consistent between the two sides
gens.parseHeader = ((g) => () => { const c = g(); const h = c.args[0]; return { args: [h], js: () => L.parseHeader(h) }; })(gens.parseHeader);

// ---- LMS files: random CSVs written to disk and read by both readers ----
let fileNo = 0;
function randomLmsCsv() {
  const qCount = int(1, 10); const heads = [];
  for (let i = 0; i < qCount; i += 1) heads.push(gens.parseHeader().args[0] || `Q${i + 1} CO1 [5]`);
  const idHead = pick(['Admission No', 'Register Number', 'Roll No', 'Username', 'Student ID', 'Sl']);
  const lead = chance(0.7) ? [idHead, 'Student Name'] : ['Name'];
  const extra = chance(0.5) ? ['Total', 'Email'] : [];
  const header = [...lead, ...heads, ...extra];
  const lines = [];
  for (let t = 0; t < int(0, 3); t += 1) lines.push(pick(['Sahrdaya College', 'Marks report', '', 'Course: CST 304']));
  lines.push(header.map((h) => (/[",;]/.test(h) ? `"${h.replaceAll('"', '""')}"` : h)).join(','));
  for (let s = 0; s < int(0, 25); s += 1) {
    const cells = [...lead.map((_, i) => (i === 0 ? `SCT${int(10, 99)}CS${String(s).padStart(3, '0')}` : `Student ${s}`)),
      ...heads.map(() => pick(['', '-', 'AB', 'NA', 'x', '0', String(int(0, 12)), String(int(0, 40) / 4), ' 3 ', '1e1'])),
      ...extra.map(() => String(int(0, 50)))];
    lines.push(cells.join(','));
  }
  if (chance(0.3)) lines.push('');
  const file = path.join(tmp, `lms${fileNo++}.csv`);
  writeFileSync(file, (chance(0.1) ? '﻿' : '') + lines.join(pick(['\n', '\r\n'])) + (chance(0.5) ? '\n' : ''));
  return file;
}
Object.assign(gens, {
  readLmsFile: () => { const f = randomLmsCsv(); return { args: [f, 'x.csv'], js: () => L.readLmsFile(readFileSync(f), 'x.csv') }; },
  readSheetRows: () => { const f = randomLmsCsv(); return { args: [f, 'x.csv'], js: () => readSheetRows(readFileSync(f), 'x.csv') }; }
});

// ---- mapping ----
function randomOutcomes() {
  let pid = 1;
  return range(int(1, 6)).map((i) => ({
    id: i + 1, code: i < 4 ? `PO${i + 1}` : `PSO${i - 3}`, title: chance(0.5) ? 'Engineering Knowledge' : '', type: i < 4 ? 'PO' : 'PSO', statement: sentence(8),
    competencies: range(int(1, 3)).map((c) => ({ code: `${i + 1}.${c + 1}`, statement: sentence(5), pis: range(int(0, 4)).map((p) => ({ id: pid++, code: `${i + 1}.${c + 1}.${p + 1}`, statement: sentence(int(3, 9)) })) }))
  }));
}
Object.assign(gens, {
  mapValue: () => { const s = pick([0, 5, 9.99, 10, 20, 33, 33.33, 33.34, 50, 66.67, 67, 67.01, 100, rnd() * 100]); const r = randRules(); return { args: [s, r], js: () => M.mapValue(s, rulesJs(r)) }; },
  computeMapping: () => {
    const outs = randomOutcomes(); const cos = range(int(1, 6)).map((i) => ({ id: 100 + i, co_no: i + 1, statement: sentence(6) }));
    const ticks = {}; for (const o of outs) for (const c of o.competencies) for (const p of c.pis) if (chance(0.6)) ticks[p.id] = sample(cos.map((x) => x.id), int(0, cos.length));
    const r = randRules();
    return { args: [cos, outs, ticks, r], js: () => M.computeMapping(cos, outs, ticks, rulesJs(r)) };
  },
  wordCount: () => { const s = pick(['', '   ', sentence(int(1, 40)), ` ${sentence(5)}\n\t${sentence(4)} `]); return { args: [s], js: () => M.wordCount(s) }; },
  wkShort: () => { const s = pick([`${sentence(int(2, 12))} (natural sciences)`, `${sentence(4)}: details`, `${sentence(9)}, that is ${sentence(3)}`, `${sentence(3)}; more`, sentence(10)]); return { args: [s], js: () => M.wkShort(s) }; },
  draftJustification: () => {
    const o = randomOutcomes()[0]; const pis = o.competencies.flatMap((c) => c.pis).slice(0, int(0, 5));
    const co = { co_no: int(1, 6), statement: sentence(int(4, 10)) };
    const wk = Object.fromEntries(sample(['WK1', 'WK2', 'WK3', 'WK4', 'WK5'], int(0, 3)).map((k) => [k, sentence(3).toLowerCase()]));
    const v = int(1, 3); const tot = int(1, 10);
    return { args: [co, o, pis, v, tot, wk], js: () => M.draftJustification(co, o, pis, v, tot, wk) };
  },
  wkAllowedPair: () => {
    const cos = range(int(1, 5)).map((i) => ({ id: i + 1 }));
    const coWk = Object.fromEntries(cos.map((c) => [c.id, sample([1, 2, 3, 4, 5, 6], int(0, 3))]));
    const poWk = Object.fromEntries(range(int(1, 6)).map((p) => [p + 10, sample([1, 2, 3, 4, 5, 6], int(0, 2))]).filter(([, w]) => w.length));
    const coId = pick(cos).id; const outId = int(10, 16);
    return { args: [cos, coWk, poWk, coId, outId], js: () => { const allowed = M.wkAllowed(cos, coWk, poWk); return { allowed: Object.fromEntries(Object.entries(allowed).map(([k, v]) => [k, v.map(Number)])), pair: M.pairAllowed(allowed, poWk, coId, outId), suggests: M.wkSuggests(coWk, poWk, coId, outId) }; } };
  }
});

// ---- results ----
function randomResultSheet(kind) {
  const rows = [];
  let ri = 0;
  for (let t = 0; t < int(0, 2); t += 1) rows.push([ri++, [pick(['University results', 'Semester 5', ''])]]);
  const idH = pick(['Register No', 'Reg. No', 'Admission Number', 'Roll', 'Student ID', 'Sl No', 'Name']);
  const valH = kind === 'grade' ? pick(['Grade', 'Result', 'CST304', 'CST 304', 'Remarks']) : pick(['ESE (50)', 'Total/100', 'Marks', 'External', 'CSL 333', 'Score']);
  const header = sample([idH, 'Student Name', valH, pick(['CST302', 'Dept', 'Total'])], 4);
  rows.push([ri++, header]);
  for (let s = 0; s < int(0, 15); s += 1) {
    const cell = (h) => {
      if (h === idH) return `sct23cs${String(s).padStart(3, '0')}`;
      if (h === 'Student Name') return ` Student  ${s} `;
      return kind === 'grade' ? pick(['O', 'A+', 'a +', 'B', 'F', 'Absent', 'AB', 'xyz', '']) : pick([String(int(0, 50)), '', 'AB', '12.5']);
    };
    rows.push([ri++, header.map(cell)]);
    if (chance(0.1)) ri += 1;
  }
  return rows;
}
Object.assign(gens, {
  normGrade: () => { const g = pick(['A +', 'a+', ' O ', 'Absent', 'abs', 'AB', 'b+', 'FE', 'x']); return { args: [g], js: () => R.normGrade(g) }; },
  parseRating: () => { const v = pick(['', ' ', '4', '4 - Agree', 'Strongly agree (5)', 'Strongly Disagree', 'neutral', 'Very good', 'poor', 'excellent', '10', 'abc', '3.5', '2/5']); return { args: [v], js: () => R.parseRating(v) }; },
  inspectResultSheet: () => { const kind = pick(['grade', 'mark']); const rows = randomResultSheet(kind); const code = pick(['CST304', 'CST 304', 'CSL333', '']); return { args: [rows, kind, code], js: () => R.inspectResultSheet(rows, kind, code) }; },
  resultRows: () => { const rows = randomResultSheet('grade'); const h = int(0, 2); const nc = pick([null, 1, 3]); return { args: [rows, h, 0, 2, nc], js: () => R.resultRows(rows, h, 0, 2, nc) }; },
  inspectSurveySheet: () => {
    const co = int(1, 6); const rows = [[0, ['Timestamp', 'Name']], [1, ['Timestamp', pick(['Reg', 'Name']), ...range(int(1, 7)).map((i) => pick([`CO${i + 1}`, `co ${i + 1}`, `Rate CO-${i + 1} here`, `CO${i + 1}0`, 'Comments']))]]];
    return { args: [rows, co], js: () => R.inspectSurveySheet(rows, co) };
  },
  universitySummary: () => {
    const kind = pick(['grade', 'mark']); const r = randRules();
    const rows = range(int(0, 20)).map(() => ({ grade: pick([null, '', 'O', 'A+', 'B', 'F', 'AB']), mark: chance(0.3) ? null : int(0, 50), max_mark: pick([null, 0, 50, 100]) }));
    return { args: [rows, kind, r], js: () => R.universitySummary(rows, kind, rulesJs(r)) };
  }
});

// ---- attainment run ----
Object.assign(gens, {
  expandTemplate: () => {
    const code = pick(Object.keys(TEMPLATES)); const tree = T.normalizeTemplate(TEMPLATES[code], code);
    const byKey = {}; let id = 1;
    for (const key of T.treeKeys(tree)) if (chance(0.7)) byKey[key] = range(int(1, 4)).map((i) => ({ id: id++, name: `${key} ${i + 1}`, weight: chance(0.2) ? pick([0.1, '0.05']) : null }));
    return { args: [tree, byKey], js: () => { const notes = []; const t = RUN.expandTemplate(tree, byKey, notes)[0]; return { tree: t, notes }; } };
  },
  evaluateByCo: () => {
    const coNo = sample([1, 2, 3, 4, 5, 6], int(1, 6)).sort();
    const g = gens.evaluate(); const [tree, sources] = g.args;
    const src = Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, Object.fromEntries(coNo.map((c) => [c, v[c] ?? coVal()]))]));
    return { args: [tree, src, coNo], js: () => RUN.evaluateByCo(tree, src, coNo) };
  },
  combineStatus: () => { const ss = range(int(0, 4)).map(() => pick(['not_started', 'in_progress', 'submitted', 'approved', 'returned'])); return { args: [ss], js: () => RUN.combineStatus(ss) }; },
  assessmentMaxTotal: () => {
    const items = range(int(0, 10)).map((i) => ({ max: pick([2, 3, 5, 6, 10, 2.5]), group: chance(0.5) ? pick(['A', 'B']) : null, option: String(int(1, 4)) }));
    const ans = { A: int(1, 2), B: pick([1, '2', 0]) };
    return { args: [items, ans], js: () => RUN.assessmentMaxTotal(items, ans) };
  },
  assessmentSummary: () => {
    const co = int(1, 5); let id = int(1, 50);
    const items = range(int(1, 10)).map((i) => ({ id: id++, option_no: String(Math.floor(i / 2) + 1), choice_group_id: chance(0.4) ? pick([7, 9]) : null, answer_count: int(1, 2), max_marks: pick([2, 3, 5, '5.00', 10]), cos: sample(range(co).map((x) => x + 1), int(0, 2)) }));
    const marks = range(int(0, 20)).map(() => Object.fromEntries(items.filter(() => chance(0.85)).map((it) => [it.id, chance(0.15) ? null : int(0, 20) / 2])));
    const r = randRules();
    return { args: [items, marks, co, r], js: () => RUN.assessmentSummary(items, marks, co, rulesJs(r)) };
  }
});

// ---------- run both and compare ----------
/** Compare ignoring object key order, and treating PHP lists and objects with 0..n-1 keys alike. */
function canon(x) {
  if (Array.isArray(x)) return canon(Object.fromEntries(x.map((v, i) => [String(i), v])));
  if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])]));
  return x;
}
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

const cases = [];
for (const [fn, g] of Object.entries(gens)) for (let i = 0; i < N; i += 1) { const c = g(); cases.push({ fn, args: c.args, js: c.js }); }
const input = path.join(tmp, 'cases.json');
writeFileSync(input, JSON.stringify(cases.map(({ fn, args }) => ({ fn, args }))));
let phpOut;
try {
  phpOut = execFileSync(process.env.PHP_BIN || 'php', [path.join(here, 'oracle.php')], { input: readFileSync(input), maxBuffer: 1 << 30 });
} catch (e) {
  if (e.code === 'ENOENT') {
    console.log('PHP was not found. With XAMPP, first run (PowerShell):  $env:Path += ";C:\\xampp\\php"');
    console.log('or (Command Prompt):  set PATH=%PATH%;C:\\xampp\\php      then run this check again.');
    process.exit(2);
  }
  throw e;
}
const php = JSON.parse(phpOut.toString());

const stats = {}; const fails = [];
cases.forEach((c, i) => {
  let js; let jsErr = null;
  try { js = JSON.parse(JSON.stringify(c.js())); } catch (e) { jsErr = e.message; }
  const p = php[i];
  const ok = (p.error && jsErr) || (!p.error && !jsErr && same(js, p.ok));
  stats[c.fn] = stats[c.fn] || [0, 0];
  stats[c.fn][ok ? 0 : 1] += 1;
  if (!ok && fails.length < 15) fails.push({ fn: c.fn, args: c.args, php: p.error ?? p.ok, js: jsErr ?? js });
});
for (const [fn, [ok, bad]] of Object.entries(stats)) console.log(`${bad ? 'FAIL' : 'PASS'} ${fn.padEnd(20)} ${ok}/${ok + bad}`);
for (const f of fails) console.log('\n--- difference in', f.fn, '\nargs:', JSON.stringify(f.args).slice(0, 600), '\nphp :', JSON.stringify(f.php).slice(0, 600), '\njs  :', JSON.stringify(f.js).slice(0, 600));
const total = cases.length; const bad = Object.values(stats).reduce((a, [, b]) => a + b, 0);
console.log(`\n${total - bad} of ${total} cases identical${bad ? `, ${bad} different` : ''}.`);
process.exit(bad ? 1 : 0);
