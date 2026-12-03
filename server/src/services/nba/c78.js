// Criterion 7 (Facilities and Technical Support, 100) and the non-OBE parts of Criterion 8 (Continuous Improvement):
// 8.2 academic audit, 8.3 faculty qualification and publications, 8.4 academic performance. 8.1.1 and 8.1.2 come from
// the OBE course files (gaps and actions).
// The manual gives no formula for C7, 8.2, 8.3 B–C and 8.4: the forms keep the records and show the numbers; the marks
// are self-assessed. 8.3 A has slabs. 8.3 and 8.4 READ numbers already entered elsewhere (5.1/5.2, 6.2.1, 4.3–4.5),
// so nothing is typed twice. Improvement is measured against CAYm3, the base year.
import { registers } from './c23.js';
import { required, students } from './c5.js';

const r2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const f2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '' : r2(x).toFixed(2));
const n = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const col = (key, label, extra = {}) => ({ key, label, ...extra });
const POS = col('pos', 'Relevance to POs / PSOs', { help: 'e.g. PO1, PO5, PSO2' });
const NOTE = 'The manual gives no formula: the evaluators judge each part from the documents and a visit to the labs. Give your expected marks for each part with the reason.';
const Y4 = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];
const AY = ['CAYm1', 'CAYm2', 'CAYm3'];

// ---------------------------------------------------------------- 7.1 Laboratories and technical staff (40)

const s71 = registers('7.1', 70, [{ key: 'labs', title: 'Laboratories and technical manpower (Table 7.1.1)', countLabel: 'Laboratories',
  columns: [col('lab', 'Name of the laboratory'), col('batch', 'Students per set-up (batch size)', { type: 'int' }), col('equipment', 'Major equipment'), col('hours', 'Weekly use (hours)', { type: 'int' }), col('courses', 'Courses using the lab'),
    col('staff', 'Technical staff'), col('designation', 'Designation'), col('qualification', 'Qualification')],
  counts: [{ label: 'Average weekly use (hours)', fn: (rows) => { const h = rows.map((x) => n(x.hours)).filter((x) => x !== null); return h.length ? r2(h.reduce((a, b) => a + b, 0) / h.length) : null; } },
    { label: 'Labs with technical staff', fn: (rows) => rows.filter((x) => String(x.staff || '').trim()).length }] }],
{ hint: `A: adequate, well-equipped labs (15); B: quality of instruments (5); C: utilisation (10); D: adequate, qualified technical staff (10). ${NOTE} Use "Copy from the previous year" and change only what changed.`,
  qarTable: (v) => {
    const rows = (v.labs.CAY?.rows || []).map((x, i) => [`${i + 1}.`, x.lab || '', x.batch || '', x.equipment || '', [x.hours ? `${x.hours} h / week` : '', x.courses || ''].filter(Boolean).join(': '), x.staff || '', x.designation || '', x.qualification || '']);
    return rows.length ? { 70: { table: { head: ['S.N.', 'Name of the Laboratory', 'No. of students per setup (Batch Size)', 'Name of the major equipment', 'Weekly utilization status (courses)', 'Name of the technical staff', 'Designation', 'Qualification'], rows } } } : {};
  } });

// ---------------------------------------------------------------- 7.2 Additional facilities (20)

const s72 = registers('7.2', 71, [{ key: 'fac', title: 'Additional facilities for a better learning experience in the labs (Table 7.2.1)', countLabel: 'Facilities',
  columns: [col('name', 'Name of the facility'), col('details', 'Details'), col('purpose', 'Purpose'), col('use', 'Utilisation'), POS] }],
{ hint: `A: availability and relevance (10); B: utilisation and effectiveness (5); C: relevance to POs / PSOs (5). ${NOTE}`,
  qarTable: (v) => {
    const rows = (v.fac.CAY?.rows || []).map((x, i) => [`${i + 1}.`, x.name || '', x.details || '', x.purpose || '', x.use || '', x.pos || '']);
    return rows.length ? { 71: { table: { head: ['S. N.', 'Name of the Facility', 'Details', 'Purpose for creating facility', 'Utilization', 'Relevance to POs/PSOs'], rows } } } : {};
  } });

// ---------------------------------------------------------------- 7.3 Maintenance (10)

const s73 = registers('7.3', 72, [
  { key: 'plan', title: 'Preventive maintenance schedule', countLabel: 'Labs with a schedule', columns: [col('lab', 'Laboratory'), col('what', 'What is maintained'), col('how', 'How often'), col('by', 'By (staff / AMC vendor)')] },
  { key: 'log', title: 'Corrective maintenance (breakdowns)', countLabel: 'Breakdowns', columns: [col('date', 'Reported on', { type: 'date' }), col('lab', 'Laboratory'), col('issue', 'Problem'), col('fixed', 'Fixed on', { type: 'date' })],
    counts: [{ label: 'Average days to fix', fn: (rows) => { const d = rows.filter((x) => x.date && x.fixed).map((x) => (new Date(x.fixed) - new Date(x.date)) / 864e5).filter((x) => x >= 0); return d.length ? r2(d.reduce((a, b) => a + b, 0) / d.length) : null; } },
      { label: 'Still open', fn: (rows) => rows.filter((x) => x.date && !x.fixed).length }] }
], { hint: `A: maintenance policy (2); B: corrective and preventive maintenance (3); C: overall ambience (5). ${NOTE}` });

// ---------------------------------------------------------------- 7.4 Safety (10)

const s74 = registers('7.4', 73, [{ key: 'safe', title: 'Safety measures in the laboratories (Table 7.4.1)', countLabel: 'Laboratories',
  columns: [col('lab', 'Laboratory'), col('basic', 'Basic measures (dos and don\'ts, dress code, emergency exits, first aid …)'), col('specific', 'Lab-specific measures (gloves, mats, MCB / ELCB, fire extinguisher …)')],
  counts: [{ label: 'With lab-specific measures', fn: (rows) => rows.filter((x) => String(x.specific || '').trim()).length }] }],
{ hint: `A: basic safety measures (4); B: lab-specific safety measures (6). ${NOTE}`,
  qarTable: (v) => {
    const rows = (v.safe.CAY?.rows || []).map((x, i) => [`${i + 1}.`, x.lab || '', [x.basic, x.specific].filter(Boolean).join('; ')]);
    return rows.length ? { 74: { table: { head: ['S.N.', 'Name of the Laboratory', 'Safety measures'], rows } } } : {};
  } });

// ---------------------------------------------------------------- 7.5 Project / research labs, CoE (20)

const s75 = registers('7.5', 75, [{ key: 'labs', title: 'Project laboratories, research laboratories and centres of excellence (Table 7.5.1)', countLabel: 'Laboratories',
  columns: [col('name', 'Name of the laboratory'), col('kind', 'Kind', { options: ['Project lab', 'Research lab', 'Centre of excellence', 'Innovation / start-up lab'] }), col('facilities', 'Facilities'), col('use', 'Utilisation (projects, papers, users)'), POS],
  counts: [{ label: 'Centres of excellence', fn: (rows) => rows.filter((x) => x.kind === 'Centre of excellence').length }] }],
{ hint: `A: project / research labs (5); B: centre of excellence (5); C: utilisation (5); D: relevance to POs / PSOs (5). ${NOTE}`,
  qarTable: (v) => {
    const rows = (v.labs.CAY?.rows || []).map((x, i) => [`${i + 1}.`, x.name || '', x.kind || '', x.facilities || '', x.use || '', x.pos || '']);
    return rows.length ? { 75: { table: { head: ['S.N.', 'Name of the Laboratory', 'Kind', 'Facilities', 'Utilization', 'Relevance to POs/PSOs'], rows } } } : {};
  } });

// ---------------------------------------------------------------- 8.2 Academic audit (15)

const s82 = registers('8.2', 79, [{ key: 'audit', title: 'Academic audits and actions taken', countLabel: 'Recommendations',
  columns: [col('date', 'Audit date', { type: 'date' }), col('by', 'Auditor (external / internal)', { options: ['External', 'Internal'] }), col('finding', 'Recommendation / finding'), col('plan', 'Plan of action'), col('done', 'Action taken'), col('status', 'Status', { options: ['Done', 'In progress', 'Not started'] })],
  counts: [{ label: 'Actions done', fn: (rows) => rows.filter((x) => x.status === 'Done').length }, { label: 'From external audits', fn: (rows) => rows.filter((x) => x.by === 'External').length }] }],
{ hint: `A: an external academic audit process (2); B: plan of action on the recommendations (3); C: record of actions taken (10). ${NOTE}` });

// ---------------------------------------------------------------- 8.3 Faculty qualification and publications (15)

/** Part A: average Ph.D. faculty as % of the required: more than 60 → 6, more than 40 → 4, more than 20 → 2, else 0. */
export const phdMarks = (p) => (p > 60 ? 6 : p > 40 ? 4 : p > 20 ? 2 : 0);
const change = (now, base) => (now === null || base === null || !base ? null : r2(((now - base) / base) * 100));

const s83 = {
  sections: [], uses: ['C5', '6.2.1'],
  compute(v, ctx) {
    const X = {}; const RF = {}; const J = {}; const Cf = {};
    for (const rel of Y4) {
      const c5 = ctx.read('C5', rel); const s = students(c5);
      if (n(c5.X) !== null) X[rel] = n(c5.X);
      if (s) RF[rel] = required(s.S);
      const pubs = ctx.read('6.2.1', rel).rows || [];
      J[rel] = pubs.filter((x) => x.type === 'Journal').length; Cf[rel] = pubs.filter((x) => x.type === 'Conference').length;
    }
    const P = Object.fromEntries(Y4.filter((rel) => X[rel] !== undefined && RF[rel]).map((rel) => [rel, (X[rel] / RF[rel]) * 100]));
    const rows = [
      { label: 'Faculty with Ph.D. (X, from 5.2)', values: X }, { label: 'Required faculty RF = S ÷ 20 (from 5.1)', values: RF },
      { label: 'Ph.D. faculty as % of required', values: Object.fromEntries(Object.entries(P).map(([k, x]) => [k, r2(x)])), unit: '%' },
      { label: 'Journal papers (from 6.2.1)', values: J }, { label: 'Conference papers (from 6.2.1)', values: Cf },
      { label: 'Journal papers: change from CAYm3', values: Object.fromEntries(['CAYm1', 'CAYm2'].map((rel) => [rel, change(J[rel], J.CAYm3)])), unit: '%' },
      { label: 'Conference papers: change from CAYm3', values: Object.fromEntries(['CAYm1', 'CAYm2'].map((rel) => [rel, change(Cf[rel], Cf.CAYm3)])), unit: '%' }
    ];
    const need = AY.filter((rel) => P[rel] === undefined);
    const steps = ['The numbers come from 5.1 / 5.2 (students and Ph.D. faculty) and from the publication list of 6.2.1 — enter them there.'];
    if (need.length) return { rows, parts: { A: null }, steps: [...steps, `Part A waits for the Ph.D. faculty and students of ${need.join(', ')} (5.1 and 5.2).`, 'Parts B and C: improvement in journal and conference publications over CAYm3 — self-assessed.'], X, J, Cf };
    const a = AY.reduce((s, rel) => s + P[rel], 0) / 3; const m = phdMarks(r2(a));
    steps.push(`Part A: average of CAYm1–CAYm3 = (${AY.map((rel) => f2(P[rel])).join(' + ')}) ÷ 3 = ${f2(a)}% → ${m} of 6 (more than 60% → 6, more than 40% → 4, more than 20% → 2).`);
    steps.push('Parts B (6) and C (3): improvement in journal and conference publications with CAYm3 as the base year — the manual gives no slabs, so give the marks with the reason.');
    return { rows, parts: { A: m }, steps, X, J, Cf };
  },
  qar(v, r) {
    const c = { 1: { 1: r.X?.CAY ?? '', 2: r.X?.CAYm1 ?? '' }, 2: { 1: r.J?.CAY ?? '', 2: r.J?.CAYm1 ?? '' }, 3: { 1: r.Cf?.CAY ?? '', 2: r.Cf?.CAYm1 ?? '' } };
    return { 80: { cells: c } };
  }
};

// ---------------------------------------------------------------- 8.4 Academic performance (10)

const s84 = {
  sections: [], uses: ['4.3', '4.4', '4.5'],
  compute(v, ctx) {
    const api = {}; const rows = [];
    for (const [k, store, label] of [['A', '4.3', 'First-year API (from 4.3)'], ['B', '4.4', 'Second-year API (from 4.4)'], ['C', '4.5', 'Third-year API (from 4.5)']]) {
      api[k] = {};
      for (const rel of Y4) { const x = ctx.read(store, rel); if (n(x.X) !== null && n(x.Y) !== null && n(x.Z)) api[k][rel] = r2(n(x.X) * (n(x.Y) / n(x.Z))); }
      rows.push({ label, values: api[k] });
      rows.push({ label: `${label.split(' (')[0]}: change from CAYm3`, values: Object.fromEntries(['CAYm1', 'CAYm2'].map((rel) => [rel, change(api[k][rel] ?? null, api[k].CAYm3 ?? null)])), unit: '%' });
    }
    return { rows, api, steps: ['API = X × (Y ÷ Z), from the numbers of 4.3, 4.4 and 4.5 — enter them there.', 'A (3), B (3), C (4): improvement of the first-, second- and third-year API with CAYm3 as the base year. The manual gives no slabs: give the marks with the reason.'] };
  },
  qar(v, r) {
    const c = {}; ['A', 'B', 'C'].forEach((k, i) => { c[i + 1] = { 1: r.api?.[k]?.CAY ?? '', 2: r.api?.[k]?.CAYm1 ?? '' }; });
    return { 81: { cells: c } };
  }
};

export const C78 = { '7.1': s71, '7.2': s72, '7.3': s73, '7.4': s74, '7.5': s75, '8.2': s82, '8.3': s83, '8.4': s84 };
