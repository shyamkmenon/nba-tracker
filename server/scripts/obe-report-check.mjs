// Compares the JavaScript mapping report (services/obe/courseFile.js) with the PHP module's MappingReport.php
// on random course files. Needs PHP 8:  node scripts/obe-report-check.mjs 200
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mappingReport, tableWord } from '../src/services/obe/courseFile.js';

const N = Number(process.argv[2] || 100);
const php = process.env.PHP_BIN || 'php';
const oracle = fileURLToPath(new URL('../test/obe/report-oracle.php', import.meta.url));
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const words = ['apply', 'design', 'analyse', 'models', 'data', 'learning', 'graphs', '& <tags>', "it's", 'networks', 'Ünïcode', 'line\nbreak'];
const text = (n) => Array.from({ length: n }, () => pick(words)).join(' ');

let same = 0;
for (let t = 0; t < N; t++) {
  const wks = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, code: `WK${i + 1}`, statement: `${text(4)} (detail ${i})` }));
  let pid = 100; let oid = 10;
  const tree = [];
  const nPo = 2 + Math.floor(rnd() * 5); const nPso = Math.floor(rnd() * 3);
  for (let i = 0; i < nPo + nPso; i++) {
    const type = i < nPo ? 'PO' : 'PSO';
    const competencies = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({ code: '1.1', statement: text(3), pis: Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => ({ id: pid++, code: `1.1.${pid}`, statement: text(5) })) }));
    tree.push({ id: oid++, type, code: `${type}${i + 1}`, title: rnd() < 0.5 ? text(2) : '', statement: text(6), wks: type === 'PO' && rnd() < 0.7 ? wks.filter(() => rnd() < 0.3).map((w) => w.id) : [], competencies });
  }
  const cos = Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, i) => ({ id: 500 + i, co_no: i + 1, statement: text(6), wks: wks.filter(() => rnd() < 0.25).map((w) => w.id) }));
  const vals = [null, 1, 2, 3];
  const cells = [];
  for (const c of cos) for (const o of tree) if (rnd() < 0.9) {
    cells.push({ co_id: c.id, outcome_id: o.id, strength_pct: Math.round(rnd() * 10000) / 100, map_value: pick(vals), justification: rnd() < 0.6 ? text(8) : null });
  }
  const out = spawnSync(php, [oracle], { input: JSON.stringify({ wks, tree, cos, cells }), encoding: 'utf8' });
  if (out.error) { console.error(`Could not run PHP (${out.error.code}). Set PHP_BIN or add PHP to PATH.`); process.exit(2); }
  const P = JSON.parse(out.stdout);
  // the same course file in the JavaScript shapes (WK codes, string ids)
  const code = (id) => `WK${id}`;
  const jTree = tree.map((o) => ({ ...o, id: String(o.id), wks: o.wks.map(code), competencies: o.competencies.map((c) => ({ ...c, pis: c.pis.map((p) => ({ ...p, id: String(p.id) })) })) }));
  const jCos = cos.map((c) => ({ id: String(c.id), co_no: c.co_no, statement: c.statement, wks: wks.filter((w) => c.wks.includes(w.id)).map((w) => w.code) }));
  const jCells = cells.map((c) => ({ coId: String(c.co_id), outcomeId: String(c.outcome_id), strength: c.strength_pct, value: c.map_value, justification: c.justification }));
  const R = mappingReport(jCos, jTree, jCells, wks.map((w) => ({ code: w.code, statement: w.statement })));
  const J = { final: R.final, wkT: R.wkT, wkPo: R.wkPo, str: R.str, just: R.just, flags: R.flags, word: [tableWord(R.final, true), tableWord(R.wkT), tableWord(R.str), tableWord(R.just)] };
  // PHP flags list the WK ids' codes in outcome_wk order; ours too. Compare everything as JSON.
  if (JSON.stringify(J) === JSON.stringify(P)) same++;
  else {
    for (const k of Object.keys(J)) if (JSON.stringify(J[k]) !== JSON.stringify(P[k])) { console.log('DIFF in', k, '\nJS :', JSON.stringify(J[k]).slice(0, 600), '\nPHP:', JSON.stringify(P[k]).slice(0, 600)); break; }
    process.exit(1);
  }
}
console.log(`${same} of ${N} random course files: identical tables and Word output.`);
