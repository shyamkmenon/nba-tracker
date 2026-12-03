// Compares the JavaScript question-form rules (services/obe/assessments.js) with the PHP module's
// form_rows / form_answers / validate_rows, fputcsv and the blank-CSV headings, on random input.
// Needs PHP 8:  node scripts/obe-assess-check.mjs 2000
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { formRows, formAnswers, validateRows, csvLine, templateCsv } from '../src/services/obe/assessments.js';

const N = Number(process.argv[2] || 500);
const php = process.env.PHP_BIN || 'php';
const oracle = fileURLToPath(new URL('../test/obe/assess-oracle.php', import.meta.url));
let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const qnos = ['1', '2a', '2 b', 'Q3', '7a', '7b', '8a', '8b', '10', 'iv', '', ' 5 ', '6.a', 'Q 9'];
const vals = ['', '0', '2', '2.5', '5', '-1', 'x', '10abc', 3, 0.5];
const fields = ['', 'a b', 'x,y', 'he said "hi"', 'tab\there', 'line\nbreak', 'plain', 'back\\slash', '123', 'ü'];

const cases = [];
for (let t = 0; t < N; t++) {
  const n = 1 + Math.floor(rnd() * 8);
  const q = {};
  for (let i = 0; i < n; i++) {
    q[`k${i}`] = { id: rnd() < 0.3 ? String(1 + Math.floor(rnd() * 50)) : '', header: rnd() < 0.5 ? `H${i}` : '', qno: pick(qnos), option: rnd() < 0.3 ? pick(['', '7', ' 8 ']) : '',
      cos: Array.from({ length: Math.floor(rnd() * 3) }, () => pick(['1', '2', '3', '4', '7', '0', 'x'])), max: pick(vals), group: pick(['', '', 'A', 'B', 'Z']), include: rnd() < 0.85 ? '1' : '', remove: rnd() < 0.1 ? '1' : '' };
  }
  const g = Object.fromEntries(['A', 'B', 'C'].map((x) => [x, pick(['', '1', '2', '3', '0', 'x'])]));
  const items = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => ({ qno: pick(['1a', 'iv', '10', 'b2']), cos: [1 + Math.floor(rnd() * 3)], max_marks: pick([5, 2.5, 10, 1.25]) }));
  cases.push({ q, g, coCount: 1 + Math.floor(rnd() * 5), csv: Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => pick(fields)), items });
}
const out = spawnSync(php, [oracle], { input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1 << 28 });
if (out.error) { console.error(`Could not run PHP (${out.error.code}). Set PHP_BIN or add PHP to PATH.`); process.exit(2); }
const P = JSON.parse(out.stdout);
let same = 0;
cases.forEach((c, i) => {
  // the client sends the rows as a list; PHP gets them keyed. Booleans for include / remove.
  const list = Object.entries(c.q).map(([key, r]) => ({ key, ...r, include: r.include === '1', remove: r.remove === '1' }));
  const rows = formRows(list);
  const answers = formAnswers(c.g);
  const J = {
    rows: rows.map((r) => ({ id: Number(r.id) || 0, header: r.header, qno: r.qno, option: r.option, cos: r.cos, max: r.max, group: r.group, include: r.include, remove: r.remove })),
    answers, errors: validateRows(rows, c.coCount, answers), csv: csvLine(c.csv),
    hdr: templateCsv(c.items.map((x) => ({ qno: x.qno, cos: x.cos, maxMarks: x.max_marks })), []).replace(/^﻿/, '').trim().split(',').slice(2).join(',')
  };
  const Pp = { ...P[i], hdr: P[i].hdr.map((h) => (/[,"\\\n\r\t ]/.test(h) ? `"${h.replace(/"/g, '""')}"` : h)).join(',') };
  if (JSON.stringify(J) === JSON.stringify(Pp)) same++;
  else if (same + 1 === i + 1 || true) {
    for (const k of Object.keys(J)) if (JSON.stringify(J[k]) !== JSON.stringify(Pp[k])) { console.log('case', i, 'DIFF in', k, '\nJS :', JSON.stringify(J[k]), '\nPHP:', JSON.stringify(Pp[k]), '\ninput:', JSON.stringify(c).slice(0, 500)); break; }
    process.exit(1);
  }
});
console.log(`${same} of ${N} random forms: identical rows, answers, errors, CSV lines and headings.`);
