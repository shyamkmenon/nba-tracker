// Compares the JavaScript attainment builder (services/obe/attainmentBuild.js) with the PHP module's
// build_attainment() and attainment_tables() on random course files using the real category templates.
// Needs PHP 8:  node scripts/obe-attain-check.mjs 300
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildAttainment, attainmentTables } from '../src/services/obe/attainmentBuild.js';
import { DEFAULT_RULES } from '../src/services/obe/attainment.js';
import { itemLeaves, resultInputs } from '../src/services/obe/checklist.js';

const N = Number(process.argv[2] || 200);
const php = process.env.PHP_BIN || 'php';
const oracle = fileURLToPath(new URL('../test/obe/attain-oracle.php', import.meta.url));
const seed = JSON.parse(readFileSync(new URL('../src/seed/obe-seed.json', import.meta.url), 'utf8'));
let s0 = 23; const rnd = () => ((s0 = (s0 * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const lv = () => pick([null, 0, 1, 2, 3, 1.5, 2.33, 2.67, 0.5]);

const cases = [];
for (let t = 0; t < N; t++) {
  const cat = pick(seed.categories);
  const template = cat.template;
  const nCo = 1 + Math.floor(rnd() * 6);
  const cos = Array.from({ length: nCo }, (_, i) => ({ id: 100 + i, co_no: i + 1, statement: `CO ${i + 1} text` }));
  const divisions = rnd() < 0.5 ? ['A'] : ['A', 'B'];
  const div = divisions.length > 1 && rnd() < 0.5 ? 'A' : null;
  const assessments = []; let aid = 1;
  for (const l of itemLeaves(template)) {
    if (rnd() < 0.15) continue;
    const k = l.multiple ? 1 + Math.floor(rnd() * 4) : 1;
    for (let i = 0; i < k; i++) assessments.push({ id: aid++, name: `${l.label} ${i + 1}`, component_key: l.key, weight: rnd() < 0.1 ? pick([0.05, 0.1]) : null, uploads: divisions.filter(() => rnd() < 0.8) });
  }
  const shown = assessments.filter((a) => div === null || a.uploads.includes(div));
  const assessmentCo = Object.fromEntries(assessments.map((a) => [a.id, Object.fromEntries(cos.map((c) => [c.co_no, lv()]))]));
  const inputs = resultInputs(template);
  const uniOf = () => (rnd() < 0.2 ? { students: 0, achieved: 0, pct: 0, level: 0 } : { students: 60, achieved: 42, pct: pick([70, 66.67, 85.5]), level: pick([1, 2, 3]) });
  const uni = { grade: uniOf(), mark: uniOf() };
  const surveyTools = Object.fromEntries(itemLeaves.length ? [] : []);
  const st = {};
  const walk = (n) => { if (!n.children?.length) { if (n.input === 'survey') st[n.key] = n; } else n.children.forEach(walk); };
  walk(template);
  const surveys = Object.fromEntries(Object.keys(st).map((k) => [k, rnd() < 0.2 ? Object.fromEntries(cos.map((c) => [c.co_no, { responses: 0, level: null }])) : Object.fromEntries(cos.map((c) => [c.co_no, { responses: 30, level: pick([null, 1, 2, 3]) }]))]));
  const shortfalls = rnd() < 0.3 ? ['Assignments: at least 2 needed with marks of every division, found 1.'] : [];
  const tree = Array.from({ length: 3 + Math.floor(rnd() * 5) }, (_, i) => ({ id: 500 + i, code: i < 11 ? `PO${i + 1}` : `PSO${i - 10}` }));
  const empty = rnd() < 0.1;
  const matrix = empty ? {} : Object.fromEntries(cos.map((c) => [c.id, Object.fromEntries(tree.map((o) => [o.id, { map_value: pick([null, null, 1, 2, 3]) }]))]));
  cases.push({ cos, template, divisions, div, assessments: shown.map(({ uploads, ...a }) => ({ ...a, uploads })), assessmentCo, inputs, uni, surveyTools: st, surveys, shortfalls, tree, matrix, rules: DEFAULT_RULES, _all: assessments });
}
const out = spawnSync(php, [oracle], { input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1 << 28 });
if (out.error) { console.error(`Could not run PHP (${out.error.code}). Set PHP_BIN or add PHP to PATH.`); process.exit(2); }
let P;
try { P = JSON.parse(out.stdout); } catch { console.error(out.stdout.slice(0, 2000), out.stderr.slice(0, 2000)); process.exit(1); }
let same = 0;
cases.forEach((c, i) => {
  const multi = c.divisions.length > 1;
  const sDiv = multi ? c.div : null;
  const byKey = {};
  for (const a of c.assessments) { if (sDiv !== null && !a.uploads.includes(sDiv)) continue; (byKey[a.component_key] = byKey[a.component_key] || []).push({ id: a.id, name: a.name, weight: a.weight }); }
  const R = buildAttainment({
    cos: c.cos, template: c.template, byKey, assessmentCo: c.assessmentCo, resultInputs: c.inputs, university: c.uni,
    surveyTools: Object.values(c.surveyTools).map((l) => ({ key: l.key, label: l.label })), surveys: c.surveys, shortfalls: c.shortfalls,
    outcomes: c.tree.map((o) => ({ id: String(o.id), code: o.code })),
    mapValue: Object.fromEntries(c.cos.map((co) => [co.co_no, Object.fromEntries(c.tree.map((o) => [String(o.id), c.matrix[co.id]?.[o.id]?.map_value ?? null]))])),
    mappingEmpty: !Object.keys(c.matrix).length, rules: c.rules, at: 'x', division: c.div, divisions: c.divisions
  });
  const { at, rules, divisions, ...J } = R;
  // PHP keeps co_id in each CO row and integer outcome ids; ours keeps co_no and string ids
  const Pp = P[i].R;
  Pp.co = Object.fromEntries(Object.entries(Pp.co).map(([k, r]) => [k, { co_no: Number(k), direct: r.direct, indirect: r.indirect, final: r.final }]));
  Pp.outcome_ids = Object.fromEntries(Object.entries(Pp.outcome_ids).map(([k, v]) => [k, String(v)]));
  Pp.cos = Pp.cos.map((x) => ({ co_no: x.co_no, statement: x.statement }));
  // compare values, not key order: empty PHP arrays become {}, object keys are sorted
  const norm = (x) => JSON.parse(JSON.stringify(x, (k, v) => {
    if (Array.isArray(v)) return v.length === 0 ? {} : v;
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]]));
    return v;
  }));
  const a = norm({ R: J, T: attainmentTables(R) }); const b = norm({ R: Pp, T: P[i].T });
  if (JSON.stringify(a) === JSON.stringify(b)) same++;
  else {
    for (const k of Object.keys(a.R)) if (JSON.stringify(a.R[k]) !== JSON.stringify(b.R[k])) { console.log('case', i, 'DIFF in R.', k, '\nJS :', JSON.stringify(a.R[k]).slice(0, 900), '\nPHP:', JSON.stringify(b.R[k]).slice(0, 900)); process.exit(1); }
    for (const k of Object.keys(a.T)) if (JSON.stringify(a.T[k]) !== JSON.stringify(b.T[k])) { console.log('case', i, 'DIFF in T.', k, '\nJS :', JSON.stringify(a.T[k]).slice(0, 900), '\nPHP:', JSON.stringify(b.T[k]).slice(0, 900)); process.exit(1); }
    console.log('case', i, 'differs (key order)'); process.exit(1);
  }
});
console.log(`${same} of ${N} random course files: identical attainment (CO, PO/PSO, warnings, notes) and report tables.`);
