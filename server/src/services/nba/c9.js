// Criterion 9: Student Support System and Governance (120) — NBA Tier-I manual (2026), Tables 9.1.1, 9.7.1–9.8.2,
// and the department's QAR tables 82–86 (mentoring, feedback on teaching, programme budget, outreach).
//
// Only 9.1 (first-year student–faculty ratio) has a formula. The rest are judged from documents, so their forms are
// registers and numbers with the counts and percentages worked out; the marks are self-assessed.
// Institute-level items (first-year faculty, governance, institute budget, e-governance, SDG initiatives, NEP
// initiatives, appraisal system, E-cell) are kept ONCE for the whole institute (stores "I:…"): every department sees
// the same numbers. Budgets are per financial year (CFY = the financial year with the same label as the CAY).
import { registers } from './c23.js';
import { required } from './c5.js';

const Y3 = ['CAY', 'CAYm1', 'CAYm2'];
const Y4 = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];
const r2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const f2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '' : r2(x).toFixed(2));
const n = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const col = (key, label, extra = {}) => ({ key, label, ...extra });
const int = (key, label, extra = {}) => ({ key, label, type: 'int', min: 0, ...extra });
const num = (key, label, extra = {}) => ({ key, label, type: 'number', min: 0, ...extra });
const perYear = (ys, fn) => Object.fromEntries(ys.map((rel) => [rel, fn(rel)]));
const pct = (a, b) => (a === null || b === null || !b ? null : r2((a / b) * 100));
const yr = (ctx, sec, rel) => ctx.years[sec]?.find((y) => y.rel === rel)?.label || rel;
const NOTE = 'No formula in the manual: the evaluators judge each part from the documents. Keep the records complete, attach the evidence and give your expected marks for each part with the reason.';

// ---------------------------------------------------------------- 9.1 First-year student–faculty ratio (5)

/** Marks of the average percentage: more than 90 → 5; 80–90 → 4; 70–80 → 3; 60–70 → 2; 50–60 → 1; else 0. */
export const fysfrMarks = (p) => (p > 90 ? 5 : p >= 80 ? 4 : p >= 70 ? 3 : p >= 60 ? 2 : p >= 50 ? 1 : 0);

const s91 = {
  sections: [{
    key: 'fy', title: 'First-year faculty (Table 9.1.1) — the whole institute', store: 'I:9.1', years: Y3,
    fields: [
      int('S4', 'S4 = Sanctioned intake of all UG programmes'),
      int('NS1', 'NS1 = Faculty in basic science, humanities, social sciences and management courses'),
      int('NS2', 'NS2 = Faculty in engineering science courses (first year)')
    ]
  }],
  compute(v, ctx) {
    const RF = {}; const P = {}; const steps = [];
    for (const rel of Y3) {
      const x = v.fy[rel];
      if (n(x.S4) === null || n(x.NS1) === null || n(x.NS2) === null) continue;
      RF[rel] = required(n(x.S4));
      P[rel] = RF[rel] ? ((n(x.NS1) * 0.8 + n(x.NS2) * 0.2) / RF[rel]) * 100 : null;
    }
    const rows = [{ section: 'fy', label: 'RF4 = S4 ÷ 20', values: RF }, { section: 'fy', label: 'Percentage = (NS1 × 0.8 + NS2 × 0.2) ÷ RF4', values: perYear(Y3, (rel) => r2(P[rel])), unit: '%' }];
    const need = Y3.filter((rel) => P[rel] === undefined || P[rel] === null);
    if (need.length) return { rows, parts: { '-': null }, steps: [`Enter S4, NS1 and NS2 for ${need.map((rel) => yr(ctx, 'fy', rel)).join(', ')}.`], P, RF };
    for (const rel of Y3) { const x = v.fy[rel]; steps.push(`${yr(ctx, 'fy', rel)}: (${x.NS1} × 0.8 + ${x.NS2} × 0.2) ÷ ${RF[rel]} = ${f2(P[rel])}%`); }
    const a = (P.CAY + P.CAYm1 + P.CAYm2) / 3; const m = fysfrMarks(r2(a));
    steps.push(`Average = ${f2(a)}% → ${m} of 5 (more than 90% → 5; 80–90% → 4; 70–80% → 3; 60–70% → 2; 50–60% → 1; below 50% → 0).`);
    rows.push({ section: 'fy', label: 'Average percentage', values: { CAY: r2(a) }, unit: '%' });
    return { rows, parts: { '-': m }, steps, P, RF, avg: a };
  },
  qar(v, r, ctx) {
    const rows = Y3.map((rel) => [`${rel} (${yr(ctx, 'fy', rel)})`, String(v.fy[rel].S4 ?? ''), String(r.RF?.[rel] ?? ''), String(v.fy[rel].NS1 ?? ''), String(v.fy[rel].NS2 ?? ''), r.P?.[rel] !== undefined ? `${f2(r.P[rel])}%` : '']);
    if (r.avg !== undefined) rows.push(['Average percentage', '', '', '', '', `${f2(r.avg)}%`]);
    return { end: { after: [{ title: 'Table 9.1.1: First-year student–faculty ratio', head: ['Year', 'Sanctioned intake of all UG programmes (S4)', 'Required faculty RF4 = S4 ÷ 20', 'Faculty in BS, HSS & management (NS1)', 'Faculty in engineering science (NS2)', '(NS1 × 0.8 + NS2 × 0.2) ÷ RF4'], rows }] } };
  }
};

// ---------------------------------------------------------------- 9.2 Mentoring (5)

const s92 = {
  ...registers('9.2', 82, [{ key: 'act', title: 'Mentoring activities and impact', countLabel: 'Activities', columns: [col('what', 'Activity / meeting'), col('date', 'Date', { type: 'date' }), col('kind', 'Kind', { options: ['Professional guidance', 'Career advancement', 'Course-work specific', 'Laboratory specific', 'All-round development', 'Senior-to-junior mentoring'] }), col('students', 'Students', { type: 'int' }), col('impact', 'Impact / outcome')] }], {
    sections: [{ key: 'sys', title: 'Mentoring system', store: '9.2.sys', years: Y3, fields: [
      { key: 'types', label: 'Types of mentoring', type: 'text' }, int('mentors', 'Number of faculty mentors'), int('students', 'Number of students mentored'),
      { key: 'frequency', label: 'Frequency of meeting (e.g. twice a month)', type: 'text' }, { key: 'senior', label: 'Seniors (final year) mentoring juniors? How', type: 'text' }] }],
    compute(v, ctx, rows) { rows.unshift({ section: 'sys', label: 'Students per mentor', values: perYear(Y3, (rel) => (n(v.sys[rel]?.mentors) ? r2(n(v.sys[rel].students) / n(v.sys[rel].mentors)) : null)) }); },
    qarExtra(v, ctx) {
      const x = v.sys.CAY || {};
      if (!x.mentors && !x.types) return [];
      return [{ title: `Mentoring system — CAY ${yr(ctx, 'sys', 'CAY')}`, head: ['Item', 'Details'], rows: [
        ['Types of mentoring', x.types || ''], ['Number of faculty mentors', String(x.mentors ?? '')],
        ['Number of students per mentor', n(x.mentors) ? f2(n(x.students) / n(x.mentors)) : ''], ['Frequency of meeting', x.frequency || ''],
        ['Mentoring of seniors (final year) to juniors (freshmen)', x.senior || '']] }];
    },
    hint: `Part A: implementation (2); part B: effectiveness through impact studies (3). ${NOTE}`
  })
};

// ---------------------------------------------------------------- 9.3 Feedback (5 + 5)

const s931 = {
  ...registers('9.3.1', 83, [{ key: 'act', title: 'Corrective measures taken on the teaching–learning feedback', countLabel: 'Corrective measures', columns: [col('course', 'Course / faculty'), col('issue', 'What the feedback showed'), col('action', 'Corrective measure / reward'), col('impact', 'Impact')] }], {
    sections: [{ key: 'fb', title: 'Feedback on teaching and learning', store: '9.3.1.fb', years: Y3, fields: [
      { key: 'how', label: 'How collected (online form, ERP …) and when', type: 'text' }, int('rounds', 'Feedback rounds in the year'),
      int('enrolled', 'Students who should give feedback'), int('responded', 'Students who gave feedback'), { key: 'analysis', label: 'How it is analysed (scale, threshold, who reviews)', type: 'text' }] }],
    compute(v, ctx, rows) { rows.unshift({ section: 'fb', label: 'Students who took part', values: perYear(Y3, (rel) => pct(n(v.fb[rel]?.responded), n(v.fb[rel]?.enrolled))), unit: '%' }); },
    qarExtra(v, ctx) {
      const x = v.fb.CAY || {};
      if (!x.how && !x.enrolled) return [];
      return [{ title: `Feedback on teaching and learning — CAY ${yr(ctx, 'fb', 'CAY')}`, head: ['Item', 'Details'], rows: [
        ['Collection process', x.how || ''], ['Rounds in the year', String(x.rounds ?? '')], ['Students who took part', pct(n(x.responded), n(x.enrolled)) !== null ? `${x.responded} of ${x.enrolled} (${f2(pct(n(x.responded), n(x.enrolled)))}%)` : ''],
        ['Analysis', x.analysis || ''], ['Corrective measures taken', String((v.act.CAY?.rows || []).length)]] }];
    },
    hint: `A: questionnaire (1); B: analysis and its effectiveness (2); C: corrective measures and impact (2). ${NOTE}`
  })
};
const s932 = registers('9.3.2', 'end', [{ key: 'fb', title: 'Feedback on academic facilities', countLabel: 'Feedback rounds', columns: [col('date', 'Date', { type: 'date' }), col('facility', 'Facilities covered (library, labs, Wi-Fi, canteen …)'), col('responses', 'Responses', { type: 'int' }), col('findings', 'Main findings'), col('action', 'Corrective measures taken')] }],
  { hint: `A: questionnaire (1); B: how often collected and analysed (2); C: corrective measures (2). ${NOTE}` });

// ---------------------------------------------------------------- 9.4 Training and placement (10)

const s94 = registers('9.4', 'end', [
  { key: 'train', title: 'Pre-placement training (calendar)', countLabel: 'Trainings', columns: [col('what', 'Training'), col('from', 'From', { type: 'date' }), col('days', 'Days', { type: 'int' }), col('by', 'Trainer / company'), col('students', 'Students', { type: 'int' })], counts: [{ label: 'Student-days of training', fn: (rows) => rows.reduce((a, x) => a + (n(x.days) || 0) * (n(x.students) || 0), 0) }] },
  { key: 'higher', title: 'Support for higher studies and career guidance', countLabel: 'Activities', columns: [col('what', 'Activity (GATE / GRE coaching, counselling …)'), col('date', 'Date', { type: 'date' }), col('students', 'Students', { type: 'int' }), col('result', 'Result')] }
], { sections: [{ key: 'cell', title: 'Training and placement cell', store: '9.4.cell', years: Y3, fields: [{ key: 'facilities', label: 'Facilities of the cell (rooms, interview halls, online test lab …)', type: 'text' }, int('staff', 'Staff in the cell (officer, assistants)'), int('deptCoordinators', 'Department placement coordinators')] }],
  hint: `A: facilities (2); B: adequate staff (2); C: pre-placement training (3); D: support for higher studies (3). ${NOTE}` });

// ---------------------------------------------------------------- 9.5 Start-up and entrepreneurship (5)

const s95 = registers('9.5', 'end', [
  { key: 'events', title: 'Awareness programmes / incubation activities', countLabel: 'Programmes', columns: [col('what', 'Programme'), col('date', 'Date', { type: 'date' }), col('by', 'Organised by (E-cell, IEDC, KSUM …)'), col('students', 'Participants', { type: 'int' })] },
  { key: 'startups', title: 'Students who took up entrepreneurship', countLabel: 'Students', columns: [col('student', 'Student(s)'), col('venture', 'Start-up / venture'), col('stage', 'Stage', { options: ['Idea / pre-incubation', 'Incubated', 'Registered company', 'Funded', 'Revenue'] }), col('support', 'Support received')] }
], { sections: [{ key: 'cell', title: 'Entrepreneurship / incubation cell — the whole institute', store: 'I:9.5.cell', years: Y3, fields: [{ key: 'name', label: 'Name of the E-cell / incubation centre (blank if none)', type: 'text' }, { key: 'facilities', label: 'Facilities and their use', type: 'text' }] }],
  hint: `A: E-cell / incubation cell available (1); B: awareness / incubation activities (2); C: students taking up entrepreneurship (2). ${NOTE}` });

// ---------------------------------------------------------------- 9.6 Governance and transparency (10 + 10 + 5)

const s961 = registers('9.6.1', 'end', [{ key: 'goals', title: 'Strategic plan / IDP: goals and progress', countLabel: 'Goals', columns: [col('goal', 'Goal / target'), col('due', 'Target year'), col('status', 'Status', { options: ['Achieved', 'On track', 'Delayed', 'Not started'] }), col('evidence', 'Evidence / report')] }],
  { institute: true, sections: [{ key: 'plan', title: 'Strategic plan / IDP — the whole institute', store: 'I:9.6.1.plan', years: Y3, fields: [{ key: 'title', label: 'Title and period of the plan (e.g. IDP 2024–2029)', type: 'text' }, { key: 'approved', label: 'Approved by (governing body) and date', type: 'text' }, { key: 'review', label: 'How it is monitored and reported (who, how often)', type: 'text' }] }],
    hint: `A: plan available (3); B: approved by the competent authority (2); C: implementation, monitoring and reporting (5). ${NOTE}` });
const s962 = registers('9.6.2', 'end', [
  { key: 'bodies', title: 'Governing and administrative bodies', countLabel: 'Bodies', columns: [col('body', 'Body / committee'), col('chair', 'Chairperson'), col('members', 'Members', { type: 'int' }), col('external', 'External members', { type: 'int' }), col('meetings', 'Meetings in the year', { type: 'int' }), col('atr', 'Minutes and action-taken report?', { options: ['Yes', 'No'] })], counts: [{ label: 'Meetings held', fn: (rows) => rows.reduce((a, x) => a + (n(x.meetings) || 0), 0) }, { label: 'With action-taken reports', fn: (rows) => rows.filter((x) => x.atr === 'Yes').length }] },
  { key: 'rules', title: 'Published service rules, policies and procedures', countLabel: 'Documents', columns: [col('doc', 'Rule / policy / procedure'), col('approved', 'Approved by'), col('year', 'Year of approval'), col('link', 'Published at (link)')] }
], { institute: true, hint: `A: composition, functions, meetings, external members (4); B: agenda, minutes, action-taken reports (4); C: published service rules and policies (2). ${NOTE}` });
const s963 = registers('9.6.3', 'end', [{ key: 'web', title: 'Information on the institute website', countLabel: 'Items', columns: [col('item', 'Item (mandatory disclosure, AISHE, ONOD, policies, GB minutes …)'), col('kind', 'Kind', { options: ['Mandatory disclosure', 'Policy / rule / process', 'Agenda / minutes', 'Other'] }), col('link', 'Link'), col('updated', 'Last updated', { type: 'date' })] }],
  { institute: true, hint: `A: mandatory disclosure (AICTE / AISHE / ONOD) on the website (3); B: policies, rules and processes on the website (2). ${NOTE}` });

// ---------------------------------------------------------------- 9.7 / 9.8 Budgets (12 + 8)

const INST_ITEMS = [['infra', 'Infrastructure built-up'], ['library', 'Library'], ['lab', 'Laboratory equipment'], ['salary', 'Teaching and non-teaching staff salary'], ['outreach', 'Outreach programmes'], ['rnd', 'R & D'], ['tpl', 'Training, placement and industry linkage'], ['sdg', 'SDGs'], ['ent', 'Entrepreneurship'], ['others', 'Others']];
const PROG_ITEMS = [['lab', 'Laboratory equipment'], ['software', 'Software'], ['sdg', 'SDGs'], ['fdp', 'Support for faculty development'], ['rnd', 'R & D'], ['industry', 'Industrial training, industry expert, internship'], ['misc', 'Miscellaneous expenses']];
const itemFields = (items) => items.flatMap(([k, label]) => [num(`b_${k}`, `${label}: budgeted (lakhs)`), num(`a_${k}`, `${label}: actual expenses (lakhs)`)]);
const total = (x, items, p) => { const vals = items.map(([k]) => n(x?.[`${p}_${k}`])); return vals.every((y) => y === null) ? null : r2(vals.reduce((a, y) => a + (y || 0), 0)); };

const s97 = {
  sections: [
    { key: 'inc', title: 'Income and expenditure per financial year (Table 9.7.1) — the whole institute', store: 'I:9.7', years: Y4, fy: true, fields: [num('fee', 'Income: fee (lakhs)'), num('govt', 'Income: government (lakhs)'), num('grants', 'Income: grants (lakhs)'), num('other', 'Income: other sources (lakhs)'), int('students', 'Total students in the institute')] },
    { key: 'items', title: 'Budget and actual expenses by item (Table 9.7.2) — the whole institute', store: 'I:9.7', years: Y4, fy: true, fields: itemFields(INST_ITEMS) }
  ],
  compute(v) {
    const B = perYear(Y4, (rel) => total(v.items[rel], INST_ITEMS, 'b')); const A = perYear(Y4, (rel) => total(v.items[rel], INST_ITEMS, 'a'));
    const income = perYear(Y4, (rel) => { const x = v.inc[rel]; const t = ['fee', 'govt', 'grants', 'other'].map((k) => n(x?.[k])); return t.every((y) => y === null) ? null : r2(t.reduce((a, y) => a + (y || 0), 0)); });
    return {
      rows: [{ section: 'inc', label: 'Total income (lakhs)', values: income },
        { section: 'inc', label: 'Expenditure per student (Rs.)', values: perYear(Y4, (rel) => (A[rel] !== null && n(v.inc[rel]?.students) ? Math.round((A[rel] * 1e5) / n(v.inc[rel].students)) : null)) },
        { section: 'items', label: 'Total budget (lakhs)', values: B }, { section: 'items', label: 'Total actual expenses (lakhs)', values: A },
        { section: 'items', label: 'Budget utilised', values: perYear(Y4, (rel) => pct(A[rel], B[rel])), unit: '%' }],
      steps: [`A: quantum of budget for three years (4); B: utilisation for three years (6); C: audited statements on the website (2). The financial years are CFYm1, CFYm2, CFYm3. ${NOTE}`]
    };
  }
};

const s98 = {
  sections: [
    { key: 'sum', title: 'Programme budget per financial year (Table 9.8.1)', store: '9.8', years: Y4, fy: true, fields: [num('demanded', 'Budget demanded (lakhs)'), num('allocated', 'Budget allocated (lakhs)'), int('students', 'Total students in the programme')] },
    { key: 'items', title: 'Budget and actual expenses by item (Table 9.8.2)', store: '9.8', years: Y4, fy: true, fields: itemFields(PROG_ITEMS) }
  ],
  compute(v) {
    const B = perYear(Y4, (rel) => total(v.items[rel], PROG_ITEMS, 'b')); const A = perYear(Y4, (rel) => total(v.items[rel], PROG_ITEMS, 'a'));
    return {
      rows: [{ section: 'items', label: 'Total budgeted (lakhs)', values: B }, { section: 'items', label: 'Total actual expenses (lakhs)', values: A },
        { section: 'sum', label: '% spent (actual ÷ allocated)', values: perYear(Y4, (rel) => pct(A[rel], n(v.sum[rel]?.allocated))), unit: '%' },
        { section: 'sum', label: 'Expenditure per student (Rs.)', values: perYear(Y4, (rel) => (A[rel] !== null && n(v.sum[rel]?.students) ? Math.round((A[rel] * 1e5) / n(v.sum[rel].students)) : null)) }],
      steps: [`A: quantum of budget for three years (3); B: utilisation for three years (5) — the evaluators verify at least two of the three years. ${NOTE}`], A, B
    };
  },
  qar(v, r) {
    const s = v.sum.CAYm1 || {}; const a = r.A?.CAYm1;
    const c84 = { 2: { 0: s.demanded ?? '', 1: s.allocated ?? '', 2: a ?? '', 3: a !== null && n(s.allocated) ? f2(pct(a, n(s.allocated))) : '', 4: a !== null && n(s.students) ? String(Math.round((a * 1e5) / n(s.students))) : '' } };
    const c85 = {};
    PROG_ITEMS.forEach(([k], i) => { c85[i + 1] = { 1: v.items.CAY?.[`b_${k}`] ?? '', 2: v.items.CAY?.[`a_${k}`] ?? '', 3: v.items.CAYm1?.[`b_${k}`] ?? '', 4: v.items.CAYm1?.[`a_${k}`] ?? '' }; });
    c85[PROG_ITEMS.length + 1] = { 1: r.B?.CAY ?? '', 2: r.A?.CAY ?? '', 3: r.B?.CAYm1 ?? '', 4: r.A?.CAYm1 ?? '' };
    return { 84: { cells: c84 }, 85: { cells: c85 } };
  }
};

// ---------------------------------------------------------------- 9.9 – 9.14

const s99 = registers('9.9', 'end', [{ key: 'res', title: 'Learning resources for the programme (books, e-journals, databases, NPTEL …)', countLabel: 'Resources', columns: [col('resource', 'Resource'), col('kind', 'Kind', { options: ['Books', 'e-Books', 'Journals / e-journals', 'Database (IEEE, Springer, DELNET …)', 'Video lectures / NPTEL', 'Software', 'Other'] }), int('count', 'Titles / count'), col('access', 'Access (campus, remote, hours)'), col('use', 'Use (logins, issues …)')] }],
  { hint: `A: relevant e-learning resources (2); B: accessibility to students (3). ${NOTE}` });
const s910 = registers('9.10', 'end', [{ key: 'eg', title: 'E-governance (office automation)', countLabel: 'Areas automated', columns: [col('area', 'Area', { options: ['Administration', 'Finance and accounts', 'Student admission and support', 'Examination', 'Library', 'Academics / LMS', 'Other'] }), col('system', 'System / software'), col('since', 'In use since'), col('users', 'Used by')] }],
  { institute: true, hint: `E-governance initiatives — the extent of office automation (5). ${NOTE}` });
const s911 = registers('9.11', 'end', [{ key: 'sdg', title: 'SDG initiatives of the institute', countLabel: 'Initiatives', columns: [col('what', 'Initiative'), col('area', 'Area', { options: ['Green energy', 'Waste management', 'Water', 'Net zero', 'Quality education', 'Reuse / recycle', 'Other'] }), col('date', 'Date / period'), col('sdg', 'SDGs'), col('result', 'Implementation / result')] }],
  { institute: true, hint: `Policy and implementation of SDG activities during the assessment period (10). ${NOTE}` });
const s912 = registers('9.12', 'end', [{ key: 'nep', title: 'Innovative educational initiatives', countLabel: 'Initiatives', columns: [col('kind', 'Kind', { options: ['Universal human values', 'Indian knowledge system', 'Multidisciplinary / interdisciplinary', 'Flexible curriculum / minors / honours', 'Student mobility', 'Academic bank of credits', 'Teaching in Indian language', 'Inclusivity and equity', 'Slow learners action plan', 'Other'] }), col('what', 'Initiative'), col('since', 'Since / date'), col('reach', 'Students reached / result')] }],
  { institute: true, hint: `UHV, IKS, multidisciplinary programmes, flexible curriculum, mobility, ABC and holistic education (5). ${NOTE}` });
const s913 = {
  ...registers('9.13', 'end', [{ key: 'dev', title: 'Development actions from the appraisal', countLabel: 'Actions', columns: [col('what', 'Action (training, recognition, incentive …)'), col('who', 'Faculty covered'), col('result', 'Result')] }], {
    institute: true,
    sections: [{ key: 'sys', title: 'Faculty performance appraisal and development system — the whole institute', store: 'I:9.13.sys', years: Y3, fields: [
      { key: 'notified', label: 'System notified on (date / reference)', type: 'text' }, { key: 'parameters', label: 'Appraisal parameters (teaching, research, service …)', type: 'text' },
      int('faculty', 'Faculty in the institute'), int('appraised', 'Faculty appraised in the year')] }],
    compute(v, ctx, rows) { rows.unshift({ section: 'sys', label: 'Faculty appraised', values: perYear(Y3, (rel) => pct(n(v.sys[rel]?.appraised), n(v.sys[rel]?.faculty))), unit: '%' }); },
    hint: `A: a well-defined appraisal and development system for all the assessment years (4); B: its implementation and effectiveness (6). ${NOTE}`
  })
};
const s914 = registers('9.14', 86, [{ key: 'out', title: 'Outreach and society-connect activities by students', countLabel: 'Activities', columns: [col('what', 'Activity'), col('kind', 'Kind', { options: ['Community service', 'Unnat Bharat Abhiyan', 'Social internship', 'NSS / NCC', 'Society-connect project', 'Other'] }), col('date', 'Date', { type: 'date' }), col('students', 'Students', { type: 'int' }), col('result', 'Achievement / result')], counts: [{ label: 'Student participations', fn: (rows) => rows.reduce((a, x) => a + (n(x.students) || 0), 0) }] }],
  { hint: `A: outreach initiatives and social internships (2); B: society-connect activities by students with achievements (3). ${NOTE}` });

export const C9 = { '9.1': s91, '9.2': s92, '9.3.1': s931, '9.3.2': s932, '9.4': s94, '9.5': s95, '9.6.1': s961, '9.6.2': s962, '9.6.3': s963, '9.7': s97, '9.8': s98, '9.9': s99, '9.10': s910, '9.11': s911, '9.12': s912, '9.13': s913, '9.14': s914 };
