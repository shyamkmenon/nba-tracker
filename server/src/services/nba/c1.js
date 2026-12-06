// Criterion 1: Outcome-Based Curriculum (120) — the parts that are not OBE course-file tables (1.3.2, 1.4.x and 1.5
// come from the course files). Vision, mission, PEOs and PSOs are taken from the OBE module (Department set-up →
// My department), so they are typed once. The NBA manual gives no formula for C1: the marks are self-assessed; the
// forms keep the records the evaluators ask for and fill the QAR tables 5 (PEO–mission matrix), 8 (courses, hours,
// credits) and 9 (curriculum components).
import { registers } from './c23.js';

const r2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const n = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const col = (key, label, extra = {}) => ({ key, label, ...extra });
const lines = (t) => String(t || '').split(/\r?\n/).map((x) => x.replace(/^\s*(?:M\d+[.:)]|\d+[.)]|[-•*])\s*/i, '').trim()).filter(Boolean);
const NOTE = 'The manual gives no formula: the evaluators judge each part from the documents. Give your expected marks for each part with the reason.';
const SET_UP = 'Department set-up → My department';

// ---------------------------------------------------------------- 1.1.1 Vision and mission (5)

const s111 = {
  ...registers('1.1.1', 1, [{ key: 'where', title: 'Where the vision and mission are kept and how they were approved', countLabel: 'Records', columns: [col('what', 'Record (approval, revision, board / committee)'), col('date', 'Date', { type: 'date' }), col('by', 'Approved / reviewed by')] }], {
    compute(v, ctx, rows, steps) {
      const x = ctx.extra || {};
      const miss = [!x.department?.vision && 'department vision', !lines(x.department?.mission).length && 'department mission', !x.institute?.vision && 'institute vision', !lines(x.institute?.mission).length && 'institute mission'].filter(Boolean);
      steps.push(miss.length ? `Missing in the OBE module: ${miss.join(', ')} (${SET_UP}, and Institution set-up for the institute's).` : `The vision and mission of the department (${lines(x.department.mission).length} mission points) and of the institute are taken from the OBE module.`);
    },
    qarExtra(v, ctx) {
      const x = ctx.extra || {};
      if (!x.department?.vision && !x.institute?.vision) return [];
      return [{ title: 'Vision and mission (from the OBE module)', head: ['', 'Institute', 'Department'], rows: [
        ['Vision', x.institute?.vision || '', x.department?.vision || ''],
        ['Mission', lines(x.institute?.mission).map((m, i) => `M${i + 1}. ${m}`).join('\n'), lines(x.department?.mission).map((m, i) => `M${i + 1}. ${m}`).join('\n')]] }];
    },
    hint: `A: statements available (1); B: appropriate and relevant (2); C: consistent with the institute's vision and mission (2). ${NOTE}`
  })
};

// ---------------------------------------------------------------- 1.1.2 PEOs (5) and 1.3.1 PSOs (5)

const outcomesSpec = (code, table, kind, min, max, marks) => ({
  sections: [],
  compute(v, ctx) {
    const list = (kind === 'PEO' ? ctx.extra?.peos : ctx.extra?.psos) || [];
    const ok = list.length >= min && list.length <= max;
    return {
      rows: [],
      steps: [list.length ? `${list.length} ${kind}s in the OBE module (${SET_UP}): ${list.map((x) => x.code).join(', ')}. ${ok ? `Within the ${min === 1 ? 'limit of' : 'range'} ${min === 1 ? '' : `${min} to `}${max}.` : `NBA expects ${min === 1 ? 'up to' : `${min} to`} ${max}.`}` : `No ${kind}s yet — add them in ${SET_UP}.`,
        `${marks} ${NOTE}`]
    };
  },
  qar(v, r, ctx) {
    const list = (kind === 'PEO' ? ctx.extra?.peos : ctx.extra?.psos) || [];
    return list.length ? { [table]: { after: [{ title: `${kind}s of the programme (from the OBE module)`, head: [kind, 'Statement'], rows: list.map((x) => [x.code, x.statement]) }] } } : {};
  }
});
const s112 = outcomesSpec('1.1.2', 2, 'PEO', 3, 5, 'Three to five PEOs, appropriate to the programme (5).');
const s131 = outcomesSpec('1.3.1', 11, 'PSO', 1, 3, 'Up to three PSOs, appropriate to the programme (5).');

// ---------------------------------------------------------------- 1.1.3 Process, 1.1.4 dissemination

const STAKE = ['Students', 'Alumni', 'Parents', 'Employers / industry', 'Faculty', 'Academic experts', 'Management'];
const s113 = registers('1.1.3', 3, [{ key: 'steps', title: 'Steps in defining the vision, mission and PEOs', countLabel: 'Steps',
  columns: [col('date', 'Date', { type: 'date' }), col('for', 'For', { options: ['Vision and mission', 'PEOs', 'Both'] }), col('what', 'Step (survey, workshop, DAB / BoS meeting …)'), col('who', 'Stakeholders taking part', { help: STAKE.join(', ') }), col('result', 'Result')],
  counts: [{ label: 'Stakeholder groups involved', fn: (rows) => STAKE.filter((s) => rows.some((x) => String(x.who || '').toLowerCase().includes(s.split(' ')[0].toLowerCase()))).length }] }],
{ hint: `A: process for the department's vision and mission, with stakeholders (6); B: process for the PEOs (4). ${NOTE}` });
const s114 = registers('1.1.4', 4, [{ key: 'where', title: 'Where the vision, mission and PEOs are published and how they are spread', countLabel: 'Places / activities',
  columns: [col('where', 'Place or activity', { options: ['Website', 'Notice boards', 'HoD chamber', 'Laboratories / classrooms', 'Course files / documents', 'Induction / orientation', 'Meeting with parents / alumni / industry', 'Other'] }), col('details', 'Details / link'), col('audience', 'Stakeholders reached')] }],
{ hint: `A: published on the website, notice boards, HoD chamber and documents (3); B: dissemination among stakeholders (2). ${NOTE}` });

// ---------------------------------------------------------------- 1.1.5 PEO–mission matrix (10)

const s115 = {
  sections: [{ key: 'mx', title: 'PEO – mission matrix: correlation level (1 low, 2 medium, 3 high) and justification', store: '1.1.5', years: ['CAY'],
    list: { key: 'rows', columns: [col('peo', 'PEO (e.g. PEO1)'), col('mission', 'Mission point (e.g. M2)'), col('level', 'Level', { options: ['1', '2', '3'] }), col('why', 'Justification')] } }],
  compute(v, ctx) {
    const rows = v.mx.CAY.rows || []; const peos = ctx.extra?.peos || []; const ms = lines(ctx.extra?.department?.mission);
    const noWhy = rows.filter((x) => x.level && !String(x.why || '').trim()).length;
    return {
      rows: [{ section: 'mx', label: 'Cells filled', values: { CAY: rows.filter((x) => x.level).length } }, { section: 'mx', label: 'Without justification', values: { CAY: noWhy } }],
      steps: [`${peos.length} PEOs × ${ms.length} mission points (from the OBE module) = ${peos.length * ms.length} cells; leave a cell out when there is no correlation.`, `A: the matrix (5); B: justification of each level (5). ${NOTE}`]
    };
  },
  qar(v, r, ctx) {
    const peos = ctx.extra?.peos || []; const ms = lines(ctx.extra?.department?.mission);
    if (!peos.length || !ms.length) return {};
    const key = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');
    const cell = (p, m) => (v.mx.CAY.rows || []).find((x) => key(x.peo) === key(p) && key(x.mission) === key(m))?.level || '-';
    return { 5: { table: { widths: [6, ...ms.map(() => 1)], textCols: [0], head: ['PEO Statements', ...ms.map((_, i) => `M${i + 1}`)], rows: peos.map((p) => [`${p.code}: ${p.statement}`, ...ms.map((_, i) => cell(p.code, `M${i + 1}`))]) } } };
  }
};

// ---------------------------------------------------------------- 1.2.1 Curriculum review, 1.2.4 NEP

const s121 = registers('1.2.1', 7, [{ key: 'rev', title: 'Curriculum review: meetings and workshops', countLabel: 'Meetings / workshops',
  columns: [col('date', 'Date', { type: 'date' }), col('what', 'Meeting / workshop (BoS, DAB, industry workshop …)'), col('who', 'Participants (industry, alumni, experts …)'), col('changes', 'Changes made (courses, job roles, POs / PSOs considered)')] }],
{ hint: `Periodic review with workshops, job roles, industry involvement and the POs / PSOs considered (10). ${NOTE}` });
const s124 = registers('1.2.4', 10, [{ key: 'nep', title: 'NEP 2020 action plan and its implementation', countLabel: 'Actions',
  columns: [col('kind', 'Area', { options: ['Multidisciplinary courses', 'Academic bank of credits', 'APAAR ID', 'Skill courses', 'Multiple entry / exit', 'Minors / honours', 'Other'] }), col('what', 'Action'), col('since', 'Since'), col('status', 'Status / students covered')] }],
{ hint: `Action plan for NEP 2020: multidisciplinary courses, ABC, APAAR, skill courses, multiple entry and exit (5). ${NOTE}` });

// ---------------------------------------------------------------- 1.2.2 Courses, hours and credits (10)

/** "3-1-0-4" → { L: 3, T: 1, P: 0, C: 4 } (hours a week and credits), or null. */
export function ltpcOf(s) {
  const m = String(s || '').match(/^\s*(\d+(?:\.\d+)?)\s*[-/ ]\s*(\d+(?:\.\d+)?)\s*[-/ ]\s*(\d+(?:\.\d+)?)\s*[-/ ]\s*(\d+(?:\.\d+)?)\s*$/);
  return m ? { L: Number(m[1]), T: Number(m[2]), P: Number(m[3]), C: Number(m[4]) } : null;
}
/**
 * The hours of one course in a semester. With the course's own fields (L, T, P, R a week, credits): L, T and P hours =
 * per week × weeks (P includes the project hours R); total = credits × 30; SL (self-learning) = the rest. An old course
 * with only "L-T-P-C" text is read from that text.
 */
export function courseHours(course, weeks) {
  let x;
  if (course && typeof course === 'object' && course.L !== null && course.L !== undefined && course.credits !== null && course.credits !== undefined) {
    x = { L: course.L, T: course.T || 0, P: (course.P || 0) + (course.R || 0), C: course.credits };
  } else {
    x = ltpcOf(typeof course === 'object' ? course?.ltpc : course);
  }
  if (!x) return null;
  const L = x.L * weeks; const T = x.T * weeks; const P = x.P * weeks; const total = x.C * 30;
  return { L, T, P, SL: Math.max(0, total - L - T - P), total, C: x.C };
}

const s122 = {
  sections: [{ key: 'set', title: 'Teaching and learning scheme (Table 1.2.2): the courses come from the OBE module', store: '1.2.2', years: ['CAY'],
    fields: [{ key: 'weeks', label: 'Instruction weeks in a semester', type: 'int', min: 1, max: 20 }, { key: 'scheme', label: 'Curriculum scheme to show (blank = the one with most courses)', type: 'text' }] }],
  compute(v, ctx) {
    const { list, weeks, scheme, bad } = s122.pick(v, ctx);
    return {
      rows: [{ section: 'set', label: 'Courses in the table', values: { CAY: list.length } }, { section: 'set', label: 'Total credits', values: { CAY: list.reduce((a, c) => a + (c.h?.C || 0), 0) } }],
      steps: [`${list.length} courses of scheme "${scheme || '—'}" from the OBE module (Department set-up → Courses), ${weeks} weeks a semester; 1 credit = 30 learning hours, so self-learning (SL) = credits × 30 − (L + T + P + R) hours; the P column includes the project hours (R).${bad ? ` ${bad} course(s) have no L-T-P-R and credits yet and are left out (Department set-up → Courses).` : ''}`, `Courses, credits and learning hours matched to the POs / PSOs (10). ${NOTE}`]
    };
  },
  pick(v, ctx) {
    const weeks = n(v.set.CAY?.weeks) || 15;
    const all = ctx.extra?.courses || [];
    const count = new Map(); all.forEach((c) => count.set(c.scheme, (count.get(c.scheme) || 0) + 1));
    const asked = String(v.set.CAY?.scheme || '').trim().toLowerCase();
    const scheme = [...count.keys()].find((k) => k.toLowerCase() === asked) ?? [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    const mine = all.filter((c) => c.scheme === scheme).map((c) => ({ ...c, h: courseHours(c, weeks) }));
    return { list: mine.filter((c) => c.h), weeks, scheme, bad: mine.filter((c) => !c.h).length };
  },
  qar(v, r, ctx) {
    const { list } = s122.pick(v, ctx);
    if (!list.length) return {};
    const rows = list.map((c) => [c.code, c.name, String(c.h.L), String(c.h.T), String(c.h.P), String(c.h.SL), String(c.h.total), `${c.h.total}/30=${c.h.C}`]);
    rows.push(['', 'Total', '', '', '', '', String(list.reduce((a, c) => a + c.h.total, 0)), String(list.reduce((a, c) => a + c.h.C, 0))]);
    return { 8: { table: { widths: [1.7, 3.6, 1, 1, 1, 1, 1.4, 1.5], textCols: [1], head: ['Course Code', 'Course Title', 'L (hours)', 'T (hours)', 'P (hours)', 'SL (hours)', 'Total hours per semester', 'Credits (hours ÷ 30)'], rows } } };
  }
};

// ---------------------------------------------------------------- 1.2.3 Curriculum components (5)

/**
 * Credits and contact hours of each curriculum component, from the courses of the main scheme: each course counts
 * towards the component of its course type. Contact hours = hours a week × weeks.
 */
export function componentsFromCourses(courses, weeks, schemeAsked = '') {
  const count = new Map(); courses.forEach((c) => count.set(c.scheme, (count.get(c.scheme) || 0) + 1));
  const asked = String(schemeAsked || '').trim().toLowerCase();
  const scheme = [...count.keys()].find((k) => k.toLowerCase() === asked) ?? [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  const mine = courses.filter((c) => c.scheme === scheme);
  const values = {}; let used = 0;
  for (const c of mine) {
    if (!c.component || c.credits === null || c.credits === undefined) continue;
    const hw = c.hoursPerWeek ?? ((c.L || 0) + (c.T || 0) + (c.P || 0) + (c.R || 0));
    values[`c_${c.component}`] = r2((values[`c_${c.component}`] || 0) + c.credits);
    values[`h_${c.component}`] = (values[`h_${c.component}`] || 0) + Math.round(hw * weeks);
    used++;
  }
  return { values, count: used, untyped: mine.filter((c) => !c.component).length, scheme };
}

export const COMPONENTS = [['bs', 'Basic Sciences'], ['be', 'Basic Engineering'], ['hss', 'Humanities and Social Sciences'], ['pc', 'Program Core'], ['pe', 'Program Electives'], ['oe', 'Open Electives'], ['proj', 'Project(s)'], ['intern', 'Internships / Seminars'], ['other', 'Any other']];
const s123 = {
  uses: ['1.2.2'],
  sections: [{ key: 'cc', title: 'Curriculum components (Table 1.2.3)', store: '1.2.3', years: ['CAY'],
    fields: COMPONENTS.flatMap(([k, label]) => [{ key: `c_${k}`, label: `${label}: credits`, type: 'number', min: 0 }, { key: `h_${k}`, label: `${label}: contact hours`, type: 'int', min: 0 }]) }],
  compute(v, ctx) {
    const x = v.cc.CAY || {}; const total = COMPONENTS.reduce((a, [k]) => a + (n(x[`c_${k}`]) || 0), 0);
    const from = componentsFromCourses(ctx.extra?.courses || [], n(ctx.read?.('1.2.2', 'CAY')?.weeks) || 15, ctx.read?.('1.2.2', 'CAY')?.scheme);
    return {
      fill: from.count ? { section: 'cc', label: `Fill from the ${from.count} courses (by course type)`, values: from.values, note: from.untyped ? `${from.untyped} course(s) have no course type and are not counted.` : '' } : null,
      rows: [{ section: 'cc', label: 'Total credits', values: { CAY: total || null } }],
      steps: [total ? COMPONENTS.filter(([k]) => n(x[`c_${k}`])).map(([k, l]) => `${l} ${r2((n(x[`c_${k}`]) / total) * 100)}%`).join('; ') : 'Enter the credits of each component; the % of the total is worked out.', `Curricular components for the attainment of the POs / PSOs (5). ${NOTE}`],
      total
    };
  },
  qar(v, r) {
    const x = v.cc.CAY || {};
    if (!r.total) return {};
    const c = {};
    COMPONENTS.forEach(([k], i) => { if (n(x[`c_${k}`]) !== null) c[i + 1] = { 1: `${r2((n(x[`c_${k}`]) / r.total) * 100)}%`, 2: x[`h_${k}`] ?? '', 3: x[`c_${k}`] }; });
    c[COMPONENTS.length + 1] = { 1: String(r2(r.total)) };
    return { 9: { cells: c } };
  }
};

export const C1 = { '1.1.1': s111, '1.1.2': s112, '1.1.3': s113, '1.1.4': s114, '1.1.5': s115, '1.2.1': s121, '1.2.2': s122, '1.2.3': s123, '1.2.4': s124, '1.3.1': s131 };
