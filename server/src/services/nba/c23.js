// Criteria 2 (Outcome-Based Teaching Learning) and 3 (Outcome-Based Assessment), the parts that do not come from the
// OBE course files. The NBA Tier-I manual (2026) gives no formulas here: every rubric part is judged by the evaluators
// from the documents. So these forms are REGISTERS — the lists the evaluators ask to see (pedagogical initiatives,
// capstone projects, internships, MOOCs, SDG work, industry involvement, rubrics …) — with the counts worked out,
// and the marks self-assessed. In the QAR each register is added below its evaluation table (CAY rows).
// 3.7.1, 3.7.2 and 3.8.1 come from the OBE course files (see OBE_LINKS).
import { C5, students } from './c5.js';

const Y3 = ['CAY', 'CAYm1', 'CAYm2'];
const r2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const f1 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '' : (Math.round(x * 10) / 10).toString());
const n = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const col = (key, label, extra = {}) => ({ key, label, ...extra });
const POS = col('pos', 'POs / PSOs addressed', { help: 'e.g. PO1, PO3, PSO2' });
const SDG = col('sdg', 'SDGs targeted', { help: 'e.g. SDG 6, SDG 11' });
const rowsOf = (v, sec, rel) => v[sec]?.[rel]?.rows || [];
const yr = (ctx, sec, rel) => ctx.years[sec]?.find((y) => y.rel === rel)?.label || rel;
const perYear = (fn) => Object.fromEntries(Y3.map((rel) => [rel, fn(rel)]));

/** POs / PSOs named in a text, in order: "PO1, po 3, PSO2" → ['PO1', 'PO3', 'PSO2']. */
export function outcomesIn(text) {
  const out = new Set();
  for (const m of String(text || '').toUpperCase().matchAll(/\b(PSO|PO)\s*-?\s*(\d{1,2})\b/g)) out.add(`${m[1]}${Number(m[2])}`);
  return [...out].sort((a, b) => (a.startsWith('PSO') - b.startsWith('PSO')) || (Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, ''))));
}
/** SDG numbers named in a text: "SDG 6, sdg-11, 13" → [6, 11, 13]. */
export function sdgsIn(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/(?:SDG\s*-?\s*)?\b(\d{1,2})\b/gi)) { const k = Number(m[1]); if (k >= 1 && k <= 17) out.add(k); }
  return [...out].sort((a, b) => a - b);
}

const list = (key, title, columns, extra = {}) => ({ key, title, store: extra.store, years: Y3, list: { key: 'rows', columns } });
/** A spec made of registers. table = the QAR table to put them under, or 'end' (with the answer, at the end of the QAR).
 * more.institute: kept once for the whole institute (store "I:…"), shared by every department. */
export function registers(code, table, regs, more = {}) {
  const base = `${more.institute ? 'I:' : ''}${code}`;
  const sections = regs.map((r) => ({ ...list(r.key, r.title, r.columns), store: `${base}${regs.length > 1 ? `.${r.key}` : ''}` }));
  if (more.sections) sections.push(...more.sections);
  return {
    sections,
    compute(v, ctx) {
      const rows = []; const steps = [];
      for (const r of regs) {
        rows.push({ section: r.key, label: r.countLabel || 'Entries', values: perYear((rel) => rowsOf(v, r.key, rel).length) });
        for (const c of r.counts || []) rows.push({ section: r.key, label: c.label, values: perYear((rel) => c.fn(rowsOf(v, r.key, rel), v, rel)), unit: c.unit });
        if (r.columns.some((c) => c.key === 'pos')) rows.push({ section: r.key, label: 'POs / PSOs addressed', values: perYear((rel) => outcomesIn(rowsOf(v, r.key, rel).map((x) => x.pos).join(' ')).join(', ') || '–') });
        if (r.columns.some((c) => c.key === 'sdg')) rows.push({ section: r.key, label: 'SDGs targeted', values: perYear((rel) => sdgsIn(rowsOf(v, r.key, rel).map((x) => x.sdg).join(' ')).map((k) => `SDG ${k}`).join(', ') || '–') });
      }
      if (more.compute) more.compute(v, ctx, rows, steps);
      steps.push(more.hint || 'The manual gives no formula for this sub-criterion: the evaluators judge each part from the documents. Keep the registers complete, attach the evidence, and give your expected marks for each part with the reason.');
      return { rows, steps };
    },
    qar(v, r, ctx) {
      if (more.qarTable) return more.qarTable(v, ctx);   // the register fills the template's own table instead
      const after = [];
      for (const g of regs) {
        const list = rowsOf(v, g.key, 'CAY');
        if (!list.length) continue;
        const cols = g.columns.filter((c) => !c.hidden && !c.noQar);
        after.push({ title: `${g.title} — CAY ${yr(ctx, g.key, 'CAY')}`, head: ['S.N.', ...cols.map((c) => c.label)], rows: list.map((x, i) => [String(i + 1), ...cols.map((c) => String(x[c.key] ?? ''))]) });
      }
      if (more.qarExtra) after.unshift(...more.qarExtra(v, ctx));
      return after.length ? { [table]: { after } } : {};
    }
  };
}

const percent = (a, b) => (b ? r2((a / b) * 100) : null);
const sum = (rows, key) => rows.reduce((a, x) => a + (n(x[key]) || 0), 0);
const distinct = (rows, key) => new Set(rows.map((x) => String(x[key] || '').trim().toLowerCase()).filter(Boolean)).size;

// ---------------------------------------------------------------- 2.1 Quality of teaching and learning (20)

const s21 = {
  ...registers('2.1', 17, [
    { key: 'ped', title: 'B. Pedagogical initiatives', countLabel: 'Initiatives', columns: [col('course', 'Course'), col('faculty', 'Faculty'), col('kind', 'Kind', { options: ['Real-life examples', 'Collaborative learning', 'ICT-supported learning', 'Interactive / flipped classroom', 'Project / problem-based learning', 'Other'] }), col('what', 'What was done'), col('impact', 'Impact / result')],
      counts: [{ label: 'Courses covered', fn: (rows) => distinct(rows, 'course') }] },
    { key: 'abl', title: 'C. Support to slow and advanced learners', countLabel: 'Measures', columns: [col('cls', 'Class / semester'), col('group', 'Learners', { options: ['Slow learners', 'Advanced learners'] }), col('how', 'How identified'), col('support', 'Support given'), col('students', 'No. of students', { type: 'int' }), col('outcome', 'Outcome')],
      counts: [{ label: 'Students supported', fn: (rows) => sum(rows, 'students') }] },
    { key: 'lab', title: 'E. Conduct of experiments', countLabel: 'Lab courses', columns: [col('course', 'Lab course'), col('planned', 'Experiments planned', { type: 'int' }), col('done', 'Conducted', { type: 'int' }), col('open', 'Open-ended / beyond syllabus', { type: 'int' })],
      counts: [{ label: 'Experiments conducted (% of planned)', fn: (rows) => percent(sum(rows, 'done'), sum(rows, 'planned')), unit: '%' }, { label: 'Open-ended experiments', fn: (rows) => sum(rows, 'open') }] }
  ], {
    sections: [{ key: 'cal', title: 'A. Adherence to the academic calendar', store: '2.1', years: Y3, fields: [
      { key: 'daysPlanned', label: 'Instruction days planned in the calendar (both semesters)', type: 'int', min: 0 },
      { key: 'daysActual', label: 'Instruction days actually held', type: 'int', min: 0 },
      { key: 'hoursPlanned', label: 'Lecture hours planned (course plans, all courses)', type: 'int', min: 0, optional: true },
      { key: 'hoursEngaged', label: 'Lecture hours engaged', type: 'int', min: 0, optional: true }] }],
    compute(v, ctx, rows) {
      rows.unshift({ section: 'cal', label: 'Days held (% of planned)', values: perYear((rel) => percent(n(v.cal[rel]?.daysActual), n(v.cal[rel]?.daysPlanned))), unit: '%' },
        { section: 'cal', label: 'Hours engaged (% of planned)', values: perYear((rel) => percent(n(v.cal[rel]?.hoursEngaged), n(v.cal[rel]?.hoursPlanned))), unit: '%' });
    },
    qarExtra(v, ctx) {
      const x = v.cal.CAY || {};
      if (n(x.daysPlanned) === null) return [];
      return [{ title: `A. Adherence to the academic calendar — CAY ${yr(ctx, 'cal', 'CAY')}`, head: ['Item', 'Planned', 'Actual', '%'],
        rows: [['Instruction days', String(x.daysPlanned ?? ''), String(x.daysActual ?? ''), f1(percent(n(x.daysActual), n(x.daysPlanned)))],
          ['Lecture hours', String(x.hoursPlanned ?? ''), String(x.hoursEngaged ?? ''), f1(percent(n(x.hoursEngaged), n(x.hoursPlanned)))]] }];
    },
    hint: 'No formula in the manual: part A follows the calendar adherence, B the initiatives and their impact, C the support to learners, D classroom teaching (checked with students), E the laboratory experience. Give your expected marks for each part.'
  })
};

// ---------------------------------------------------------------- 2.2 Capstone projects (25)

const PTYPES = ['Application', 'Product', 'Research', 'Review', 'Other'];
const s22 = registers('2.2', 18, [{
  key: 'cap', title: 'Capstone / major projects', countLabel: 'Projects',
  columns: [col('title', 'Project title'), col('students', 'Students (names / reg. nos.)'), col('guide', 'Guide'), col('type', 'Type', { options: PTYPES }), col('domain', 'Area / domain'), POS, SDG,
    col('factors', 'Considers (environment, safety, ethics, cost, standards)'), col('meetings', 'Guide meetings held', { type: 'int' }), col('outcome', 'Outcome', { options: ['Working model / prototype', 'Paper published', 'Patent', 'Award / prize', 'Funded / adopted by industry', 'Report only'] })],
  counts: [
    ...PTYPES.slice(0, 4).map((t) => ({ label: `Type: ${t}`, fn: (rows) => rows.filter((x) => x.type === t).length })),
    { label: 'With a working model / prototype', fn: (rows) => rows.filter((x) => x.outcome === 'Working model / prototype').length },
    { label: 'Average guide meetings per project', fn: (rows) => (rows.length ? r2(sum(rows, 'meetings') / rows.length) : null) }
  ]
}], { hint: 'No formula in the manual: A — how projects are identified and guides allotted; B — types and PO/PSO contribution; C — continuous monitoring (guide meeting records); D — quality of the projects (environment, sustainability, safety, ethics, cost). Give your expected marks for each part.' });

// ---------------------------------------------------------------- 2.3 Internship / industrial training (10)

const s23 = registers('2.3', 19, [{
  key: 'int', title: 'Internships / industrial training', countLabel: 'Students',
  columns: [col('student', 'Student'), col('company', 'Company / organisation'), col('area', 'Training area'), col('from', 'From', { type: 'date' }), col('to', 'To', { type: 'date' }), col('days', 'Days', { type: 'int' }), POS, col('feedback', 'Student feedback (1–5)', { type: 'int' })],
  counts: [
    { label: 'At least 2 weeks (14 days)', fn: (rows) => rows.filter((x) => n(x.days) >= 14).length },
    { label: 'Average feedback (out of 5)', fn: (rows) => { const f = rows.map((x) => n(x.feedback)).filter((x) => x !== null); return f.length ? r2(f.reduce((a, b) => a + b, 0) / f.length) : null; } }
  ]
}], { hint: 'No formula in the manual: A — the internship process (at least 2 weeks, students, areas, visit reports); B — mapping with POs / PSOs; C — student feedback, its analysis and actions. Give your expected marks for each part.' });

// ---------------------------------------------------------------- 2.4 Seminars and mini projects (10)

const s24 = registers('2.4', 20, [
  { key: 'sem', title: 'A. Seminars presented by students', countLabel: 'Seminars', columns: [col('student', 'Student'), col('topic', 'Topic'), col('course', 'Course / semester'), POS] },
  { key: 'mini', title: 'B. Mini / micro projects', countLabel: 'Projects', columns: [col('team', 'Team (students)'), col('title', 'Title'), col('course', 'Course / semester'), POS] }
]);

// ---------------------------------------------------------------- 2.5 Case studies (10)

const s25 = registers('2.5', 21, [{
  key: 'case', title: 'Case studies and real-life examples used in teaching', countLabel: 'Case studies / examples',
  columns: [col('course', 'Course'), col('faculty', 'Faculty'), col('kind', 'Kind', { options: ['Case study', 'Real-life example', 'Industry case'] }), col('title', 'Case study / example'), POS],
  counts: [{ label: 'Courses covered', fn: (rows) => distinct(rows, 'course') }]
}]);

// ---------------------------------------------------------------- 2.6 MOOCs and self-learning (10)

const sfrFields = C5['5.1'].sections[0].fields;
const s26 = registers('2.6', 22, [
  { key: 'mooc', title: 'A. Students with MOOC certificates (SWAYAM / NPTEL …)', countLabel: 'Certificates',
    columns: [col('student', 'Student'), col('course', 'Course'), col('platform', 'Platform', { options: ['SWAYAM / NPTEL', 'Coursera', 'edX', 'Other'] }), col('weeks', 'Weeks', { type: 'int' }), col('date', 'Date of certificate', { type: 'date' }), POS],
    counts: [{ label: 'Different students', fn: (rows) => distinct(rows, 'student') },
      { label: '% of the students (DS)', fn: (rows, v, rel) => { const ds = students(v.c5?.[rel] || {})?.DS; return ds ? percent(distinct(rows, 'student'), ds) : null; }, unit: '%' }] },
  { key: 'self', title: 'B. Scope and facilities for self-learning', countLabel: 'Facilities', columns: [col('facility', 'Facility (e-library, NPTEL local chapter, lab access …)'), col('what', 'What it offers'), col('use', 'Use (students / hours)')] }
], { sections: [{ key: 'c5', title: 'Students of the department (DS) — shared with 5.1', store: 'C5', years: Y3, fields: sfrFields.filter((f) => ['B', 'C', 'D', 'otherUG', 'PG'].includes(f.key)) }] });

// ---------------------------------------------------------------- 2.7 Complex engineering problems and SDGs (20)

const s27 = registers('2.7', 23, [{
  key: 'cep', title: 'Complex engineering problems solved, with targeted SDGs', countLabel: 'Problems',
  columns: [col('where', 'Course / activity (PBL, mini project, hackathon …)'), col('problem', 'Problem'), col('wp', 'Complex-problem features (WP1–WP7)'), col('students', 'Students / teams'), SDG]
}]);

// ---------------------------------------------------------------- 2.8 Industry–institute partnership (15)

const s28 = registers('2.8', 24, [
  { key: 'deliv', title: 'A. Industry involvement in partial delivery of courses', countLabel: 'Sessions', columns: [col('course', 'Course'), col('expert', 'Expert, designation & company'), col('topics', 'Topics handled'), col('hours', 'Hours', { type: 'int' })], counts: [{ label: 'Hours', fn: (rows) => sum(rows, 'hours') }] },
  { key: 'train', title: 'B. Industry-offered courses / training', countLabel: 'Courses / trainings', columns: [col('title', 'Course / training'), col('company', 'Company'), col('from', 'From', { type: 'date' }), col('days', 'Days', { type: 'int' }), col('students', 'Students', { type: 'int' })], counts: [{ label: 'Students trained', fn: (rows) => sum(rows, 'students') }] },
  { key: 'labs', title: 'C. Industry-supported laboratories', countLabel: 'Labs', columns: [col('lab', 'Laboratory'), col('company', 'Industry'), col('objective', 'Objective'), col('use', 'Utilisation')] },
  { key: 'impact', title: 'D. Impact analysis and actions taken', countLabel: 'Items', columns: [col('initiative', 'Initiative'), col('analysis', 'Impact found'), col('action', 'Action taken')] }
]);

// ---------------------------------------------------------------- 3.1 / 3.2 Question papers (10 each)

const qpSpec = (code, table, title, fields, ratios, hint) => ({
  sections: [{ key: 'qp', title, store: code, years: Y3, fields: fields.map(([key, label]) => ({ key, label, type: 'int', min: 0 })) }],
  compute(v, ctx) {
    const rows = ratios.map(([label, a, b]) => ({ section: 'qp', label, values: perYear((rel) => percent(n(v.qp[rel]?.[a]), n(v.qp[rel]?.[b]))), unit: '%' }));
    return { rows, steps: [hint] };
  },
  qar(v, r, ctx) {
    const x = v.qp.CAY || {};
    if (!fields.some(([k]) => n(x[k]) !== null)) return {};
    return { [table]: { after: [{ title: `${title} — CAY ${yr(ctx, 'qp', 'CAY')}`, head: ['Item', 'Number', '%'], rows: fields.map(([k, label], i) => {
      const rt = ratios.find(([, a]) => a === k);
      return [label, String(x[k] ?? ''), rt ? f1(percent(n(x[rt[1]]), n(x[rt[2]]))) : (i === 0 ? '' : '')];
    }) }] } };
  }
});
const s31 = qpSpec('3.1', 25, 'Internal (continuous) assessment question papers', [
  ['courses', 'Courses with internal tests / assignments this year'], ['scrutinised', 'Courses whose internal question papers were scrutinised (by a committee / course coordinator)'],
  ['coMapped', 'Courses whose questions are mapped to COs (and Bloom levels)'], ['allCos', 'Courses where the internal assessments cover every CO'], ['feedback', 'Courses where answer scripts were shown and feedback given']
], [['Scrutinised', 'scrutinised', 'courses'], ['Questions mapped to COs', 'coMapped', 'courses'], ['All COs covered', 'allCos', 'courses'], ['Feedback to students', 'feedback', 'courses']],
'No formula in the manual: A — process for setting and evaluating internal papers; B — quality of questions and CO mapping; C — CO coverage; D — feedback to students. The OBE course files hold the papers and their CO mapping.');
const s32 = qpSpec('3.2', 26, 'Semester-end examination (SEE) question papers', [
  ['courses', 'Courses with a semester-end examination this year'], ['scrutinised', 'SEE papers scrutinised / moderated by the board'],
  ['coMapped', 'SEE papers with questions mapped to COs'], ['reval', 'Students who applied for revaluation / scrutiny'], ['changed', 'Of them, results changed']
], [['Scrutinised / moderated', 'scrutinised', 'courses'], ['Mapped to COs', 'coMapped', 'courses'], ['Revaluation: results changed', 'changed', 'reval']],
'No formula in the manual: A — process for setting and evaluating the SEE paper; B — quality of SEE questions and CO mapping; C — transparency of the post-evaluation process (revaluation, viewing answer scripts).');

// ---------------------------------------------------------------- 3.3 – 3.6 Rubrics and SDG evidence

const RUBRIC = [col('criterion', 'Rubric criterion'), col('levels', 'Levels / scale (e.g. 4 = excellent … 1 = poor)'), col('weight', 'Weight (%)', { type: 'int' }), col('cos', 'COs'), POS];
const s33 = registers('3.3', 27, [
  { key: 'labs', title: 'A. Laboratory courses and how experiments are evaluated', countLabel: 'Lab courses', columns: [col('course', 'Lab course'), col('how', 'Evaluation (record, viva, performance …)'), col('rubric', 'Rubric used?', { options: ['Yes', 'No'] })], counts: [{ label: 'With rubrics', fn: (rows) => rows.filter((x) => x.rubric === 'Yes').length }] },
  { key: 'rub', title: 'B. Rubrics for laboratory performance', countLabel: 'Rubric criteria', columns: RUBRIC }
]);
const s34 = registers('3.4', 28, [
  { key: 'rel', title: 'A. Internships and the POs they address', countLabel: 'Internship areas', columns: [col('area', 'Internship / training area'), col('students', 'Students', { type: 'int' }), POS] },
  { key: 'rub', title: 'B. Rubrics for internship assessment', countLabel: 'Rubric criteria', columns: RUBRIC }
]);
const s35 = registers('3.5', 29, [
  { key: 'tech', title: 'A. Project rubrics: complexity, cost, environment, sustainability', countLabel: 'Rubric criteria', columns: RUBRIC },
  { key: 'soft', title: 'B. Project rubrics: teamwork, communication, project management', countLabel: 'Rubric criteria', columns: RUBRIC }
]);
const s36 = registers('3.6', 30, [{
  key: 'sdg', title: 'Student work addressing the SDGs', countLabel: 'Works',
  columns: [col('who', 'Students / team'), col('work', 'Work'), col('kind', 'Kind', { options: ['Project', 'Research / paper', 'Student activity', 'Course work', 'Other'] }), SDG, col('outcome', 'Outcome / evidence')]
}]);

export const C23 = { '2.1': s21, '2.2': s22, '2.3': s23, '2.4': s24, '2.5': s25, '2.6': s26, '2.7': s27, '2.8': s28, '3.1': s31, '3.2': s32, '3.3': s33, '3.4': s34, '3.5': s35, '3.6': s36 };
