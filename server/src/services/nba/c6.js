// Criterion 6: Faculty Contributions (120) — data forms and formulas, as in the NBA Tier-I manual (2026),
// Tables 6.1.1.1 … 6.2.6.1, and the department's QAR tables 55–69.
//
// Most of C6 is lists (memberships, FDPs, MOOCs, publications, projects …). Each list is kept per academic year
// (CAY … CAYm3) and can be filled in three ways: typed in the workspace, or brought in from the faculty semester reports
// (IMPORTS below: one row per reported activity, never twice), or both.
// The marks use the assessment years of the manual (CAYm1, CAYm2, CAYm3). The QAR tables show CAY, CAYm1 and CAYm2,
// as in the department's QAR template.
import { C5, required, students } from './c5.js';

const r2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const f2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '' : r2(x).toFixed(2));
const z = (x) => (x === null || x === undefined || x === '' ? 0 : Number(x) || 0);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const Y4 = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];
const AY = ['CAYm1', 'CAYm2', 'CAYm3'];          // assessment years of the manual
const QY = ['CAY', 'CAYm1', 'CAYm2'];            // years of the QAR tables
const yr = (ctx, sec, rel) => ctx.years[sec].find((y) => y.rel === rel)?.label || rel;
const col = (key, label, extra = {}) => ({ key, label, ...extra });
const REF = col('ref', 'From the semester report', { hidden: true });
const FAC = col('faculty', 'Name of the faculty');
const listOf = (v, sec, rel) => v[sec]?.[rel]?.rows || [];
const nameKey = (s) => String(s || '').trim().toLowerCase().replace(/^(dr|prof|mr|mrs|ms)\.?\s+/g, '').replace(/\s+/g, ' ');
const distinct = (rows, key = 'faculty') => new Set(rows.map((r) => nameKey(r[key])).filter(Boolean)).size;
const dmy = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s).split('-').reverse().join('/') : String(s || ''));

/** A list section kept per year. */
const listSection = (key, title, store, columns) => ({ key, title, store, years: Y4, list: { key: 'rows', columns: [...columns, REF] } });

/** The C5 numbers that C6 also needs (shared with 5.1, so they are typed once). */
const sfrFields = C5['5.1'].sections[0].fields;
const c5Section = (keys, title) => ({ key: 'c5', title, store: 'C5', years: Y4, fields: sfrFields.filter((f) => keys.includes(f.key)) });
const dsOf = (v, rel) => students(v.c5?.[rel] || {})?.DS ?? null;
const dfOf = (v, rel) => { const x = v.c5?.[rel]?.DF; return x === null || x === undefined || x === '' ? null : Number(x); };

/** QAR list with a heading row for each year. */
function yearTable(head, v, sec, ctx, toRow, foot) {
  const rows = [];
  for (const rel of QY) {
    rows.push({ span: `${rel} (${yr(ctx, sec, rel)})` });
    const list = listOf(v, sec, rel);
    list.forEach((x, i) => rows.push([String(i + 1), ...toRow(x)]));
    if (!list.length) rows.push(['–', ...head.slice(1).map(() => '')]);
    if (foot) rows.push(foot(list, rel));
  }
  return { head, rows };
}
/** QAR list of the three QAR years together. */
function allRows(v, sec, toRow, keep = () => true) {
  const out = [];
  for (const rel of QY) for (const x of listOf(v, sec, rel)) if (keep(x)) out.push(toRow(x, rel));
  return out.length ? out.map((r, i) => [String(i + 1), ...r]) : [['–', ...Array(Math.max(0, (out[0] || []).length)).fill('')]];
}
const pad = (rows, n) => rows.map((r) => (Array.isArray(r) && r.length < n ? [...r, ...Array(n - r.length).fill('')] : r));

/** Percentage bands of 6.1.4, 6.1.6 and 6.1.7: the band decides the range, the evaluator the marks inside it. */
function percentPart(v, sec, ctx, { top, mid, low, what }) {
  const pct = {}; const steps = []; const rows = [];
  for (const rel of Y4) {
    const n = distinct(listOf(v, sec, rel)); const F = dfOf(v, rel);
    pct[rel] = F ? (n / F) * 100 : null;
  }
  rows.push({ section: sec, label: 'Faculty (different names)', values: Object.fromEntries(Y4.map((rel) => [rel, distinct(listOf(v, sec, rel))])) });
  rows.push({ section: sec, label: '% of the faculty', values: Object.fromEntries(Y4.map((rel) => [rel, r2(pct[rel])])), unit: '%' });
  const need = AY.filter((rel) => pct[rel] === null);
  if (need.length) return { rows, parts: { '-': null }, steps: [`Enter the faculty available in the department (DF) for ${need.map((rel) => yr(ctx, sec, rel)).join(', ')}.`], pct };
  for (const rel of AY) steps.push(`${yr(ctx, sec, rel)}: ${distinct(listOf(v, sec, rel))} of ${dfOf(v, rel)} faculty ${what} = ${f2(pct[rel])}%`);
  const a = avg(AY.map((rel) => pct[rel]));
  const band = a > 30 ? top : a >= 20 ? mid : low;
  steps.push(`Average over CAYm1–CAYm3 = ${f2(a)}%, so the marks are between ${band[0]} and ${band[1]} (more than 30% → ${top.join('–')}; 20–30% → ${mid.join('–')}; below 20% → ${low.join('–')}). Give the marks in this range below, with the reason.`);
  rows.push({ section: sec, label: 'Average % (CAYm1–CAYm3)', values: { CAY: r2(a) }, unit: '%' });
  return { rows, parts: {}, bands: { '-': band }, steps, pct, avg: a };
}

// ---------------------------------------------------------------- 6.1.1 Memberships (5)

const s611 = {
  sections: [listSection('mem', 'Memberships in professional societies (Table 6.1.1.1)', '6.1.1', [FAC, col('society', 'Professional society / body'), col('level', 'Level', { options: ['National', 'International'] }), col('grade', 'Grade / position')])],
  compute(v) {
    return { rows: [{ section: 'mem', label: 'Faculty with memberships', values: Object.fromEntries(Y4.map((rel) => [rel, distinct(listOf(v, 'mem', rel))])) }], steps: ['The manual gives no formula: give the marks (out of 5) for active memberships, positions and contributions.'] };
  },
  qar(v) {
    const seen = new Set();
    const rows = allRows(v, 'mem', (x) => [x.faculty || '', `${x.society || ''}${x.level ? ` (${x.level})` : ''}`, x.grade || ''], (x) => { const k = `${nameKey(x.faculty)}|${String(x.society).toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; });
    return { 55: { table: { head: ['S.N.', 'Name of the Faculty', 'Name of the Professional Society / Body at National and International Level', 'Grade / Level / Position'], rows: pad(rows, 4) } } };
  }
};

// ---------------------------------------------------------------- 6.1.2.1 Resource persons (5)

const s6121 = {
  sections: [listSection('res', 'Faculty as resource persons in STTPs / FDPs (Table 6.1.2.1.1)', '6.1.2.1', [FAC, col('program', 'Name of the STTP / FDP'), col('date', 'Date', { type: 'date' }), col('location', 'Location'), col('organiser', 'Organised by')])],
  compute(v, ctx) {
    const n = Object.fromEntries(Y4.map((rel) => [rel, distinct(listOf(v, 'res', rel))]));
    const rows = [{ section: 'res', label: 'Faculty as resource persons (different names)', values: n }];
    const a = avg(AY.map((rel) => n[rel]));
    const m = a > 3 ? 5 : a > 2 ? 2 : 0;
    return {
      rows, parts: { '-': m },
      steps: [`Faculty who served as resource persons: ${AY.map((rel) => `${yr(ctx, 'res', rel)} ${n[rel]}`).join(', ')}.`,
        `Average over CAYm1–CAYm3 = ${f2(a)}. More than 3 → 5 marks; more than 2 (up to 3) → 2 marks; otherwise 0. Marks: ${m} of 5.`]
    };
  },
  qar(v, r, ctx) {
    return { 56: { table: yearTable(['S.N.', 'Name of the Faculty as Resource Person', 'Name of the STTP / FDP', 'Date', 'Location', 'Organized by'], v, 'res', ctx, (x) => [x.faculty || '', x.program || '', dmy(x.date), x.location || '', x.organiser || '']) } };
  }
};

// ---------------------------------------------------------------- 6.1.2.2 Participation in STTPs / FDPs (5)

/** Points of one participation: 2 to 5 days → 3, more than 5 days → 5, less than 2 days or at the own institute → 0. */
export const fdpPoints = (x) => {
  if (x.own === 'Yes') return 0;
  const d = Number(x.days);
  return !Number.isFinite(d) || d < 2 ? 0 : d > 5 ? 5 : 3;
};
/** Score of each faculty in one year (at most 5 each), and their sum. */
export function fdpScores(list) {
  const by = new Map();
  for (const x of list) {
    const k = nameKey(x.faculty); if (!k) continue;
    const cur = by.get(k) || { name: String(x.faculty).trim(), pts: 0 };
    cur.pts = Math.min(5, cur.pts + fdpPoints(x)); by.set(k, cur);
  }
  return { by, sum: [...by.values()].reduce((a, b) => a + b.pts, 0) };
}

const s6122 = {
  sections: [
    listSection('fdp', 'Faculty participation in STTPs / FDPs (Table 6.1.2.2.1)', '6.1.2.2', [FAC, col('program', 'Name of the STTP / FDP'), col('days', 'No. of days', { type: 'int' }), col('organiser', 'Organised by'), col('own', 'At our own institute?', { options: ['No', 'Yes'] })]),
    c5Section(['B', 'C', 'D', 'otherUG', 'PG'], 'Students of the department alone (DS), for RDF = DS ÷ 20 — shared with 5.1')
  ],
  compute(v, ctx) {
    const sc = Object.fromEntries(Y4.map((rel) => [rel, fdpScores(listOf(v, 'fdp', rel))]));
    const sum = Object.fromEntries(Y4.map((rel) => [rel, sc[rel].sum]));
    const rdf = {}; const ap = {};
    for (const rel of Y4) {
      const ds = dsOf(v, rel);
      if (ds === null) continue;
      rdf[rel] = required(ds);
      ap[rel] = rdf[rel] ? Math.min(5, sum[rel] / (0.5 * rdf[rel])) : null;
    }
    const rows = [
      { section: 'fdp', label: 'Sum of faculty points (max. 5 each)', values: sum },
      { section: 'fdp', label: 'RDF = DS ÷ 20', values: rdf },
      { section: 'fdp', label: 'Assessment points AP (max. 5)', values: Object.fromEntries(Object.entries(ap).map(([k, x]) => [k, r2(x)])) }
    ];
    const need = AY.filter((rel) => ap[rel] === undefined || ap[rel] === null);
    const steps = ['Points: 2 to 5 days → 3, more than 5 days → 5, less than 2 days → 0. Programmes at our own institute do not count. At most 5 points per faculty in a year.'];
    if (need.length) return { rows, parts: { '-': null }, steps: [...steps, `Enter the students of the department (2nd, 3rd, 4th year …) for ${need.map((rel) => yr(ctx, 'fdp', rel)).join(', ')}.`], sc, rdf, ap };
    for (const rel of AY) steps.push(`${yr(ctx, 'fdp', rel)}: AP = ${sum[rel]} ÷ (0.5 × ${rdf[rel]}) = ${f2(ap[rel])}${sum[rel] / (0.5 * rdf[rel]) > 5 ? ' (limited to 5)' : ''}`);
    const a = Math.min(5, avg(AY.map((rel) => ap[rel])));
    steps.push(`Average of CAYm1–CAYm3 = ${f2(a)} → ${r2(a)} of 5.`);
    rows.push({ section: 'fdp', label: 'Average AP (CAYm1–CAYm3)', values: { CAY: r2(a) } });
    return { rows, parts: { '-': r2(a) }, steps, sc, rdf, ap };
  },
  qar(v, r, ctx) {
    const sc = r.sc || {}; const names = new Map();
    for (const rel of QY) for (const [k, x] of (sc[rel]?.by || new Map())) if (!names.has(k)) names.set(k, x.name);
    const rows = [...names.entries()].map(([k, n], i) => [String(i + 1), n, ...QY.map((rel) => String(sc[rel]?.by.get(k)?.pts ?? 0))]);
    if (!rows.length) rows.push(['–', '', '', '', '']);
    rows.push(['', 'Sum', ...QY.map((rel) => String(sc[rel]?.sum ?? ''))]);
    rows.push(['', 'RDF = number of faculty required for 20 : 1 in the department alone (DS ÷ 20)', ...QY.map((rel) => String(r.rdf?.[rel] ?? ''))]);
    rows.push(['', 'Assessment points AP = Sum ÷ (0.5 × RDF), at most 5', ...QY.map((rel) => f2(r.ap?.[rel]))]);
    const shown = QY.map((rel) => r.ap?.[rel]).filter((x) => Number.isFinite(x));
    rows.push(['', 'Average assessment points over 3 years (at most 5)', shown.length === 3 ? f2(Math.min(5, avg(shown))) : '', '', '']);
    return { 57: { table: { head: ['S.N.', 'Name of the Faculty (participant)', ...QY.map((rel) => `${rel} (${yr(ctx, 'fdp', rel)})`)], rows } } };
  }
};

// ---------------------------------------------------------------- 6.1.3 MOOCs and e-content developed (7)

const s613 = {
  sections: [listSection('dev', 'SWAYAM MOOCs and e-content developed (Table 6.1.3.1)', '6.1.3', [FAC, col('course', 'Name of the course / e-content'), col('kind', 'Kind', { options: ['SWAYAM / NPTEL MOOC', 'Other e-content'] }), col('platform', 'Platform / link')])],
  compute(v) {
    const cnt = (k) => Object.fromEntries(Y4.map((rel) => [rel, listOf(v, 'dev', rel).filter((x) => (k === 'm' ? x.kind === 'SWAYAM / NPTEL MOOC' : x.kind !== 'SWAYAM / NPTEL MOOC')).length]));
    return { rows: [{ section: 'dev', label: 'SWAYAM / NPTEL MOOCs (part A)', values: cnt('m') }, { section: 'dev', label: 'Other e-content (part B)', values: cnt('e') }], steps: ['The manual gives no formula: give part A (out of 4) for SWAYAM MOOCs and part B (out of 3) for e-content.'] };
  },
  qar(v) {
    return { 58: { table: { head: ['S.N.', 'Name of the Faculty', 'Name of the Course Developed and available online (SWAYAM / NPTEL / e-content)'], rows: pad(allRows(v, 'dev', (x) => [x.faculty || '', `${x.course || ''}${x.kind ? ` — ${x.kind}` : ''}${x.platform ? `, ${x.platform}` : ''}`]), 3) } } };
  }
};

// ---------------------------------------------------------------- 6.1.4 MOOC certification (8)

const s614 = {
  sections: [
    listSection('cert', 'MOOC certifications of the faculty (Table 6.1.4.1)', '6.1.4', [FAC, col('course', 'Name of the course passed'), col('offeredBy', 'Offered by (agency)'), col('grade', 'Grade obtained')]),
    c5Section(['DF'], 'Faculty available in the department (DF) — shared with 5.1')
  ],
  compute(v, ctx) { return percentPart(v, 'cert', ctx, { top: [6, 8], mid: [3, 5], low: [0, 2], what: 'obtained a MOOC certificate' }); },
  qar(v) {
    return { 59: { table: { head: ['S.N.', 'Name of the Faculty', 'Name of Course Passed', 'Course offered by Agency', 'Grade obtained if any'], rows: pad(allRows(v, 'cert', (x) => [x.faculty || '', x.course || '', x.offeredBy || '', x.grade || '']), 5) } } };
  }
};

// ---------------------------------------------------------------- 6.1.5 FDP / STTP organised by the department (10)

const s615 = {
  sections: [listSection('org', 'FDPs / STTPs organised by the department (Table 6.1.5.1)', '6.1.5', [col('program', 'Name of the programme'), col('date', 'Date', { type: 'date' }), col('days', 'Duration (days)', { type: 'int' }), col('speaker', 'Speakers, designation & organisation'), col('attended', 'No. of people attended', { type: 'int' })])],
  compute(v, ctx) {
    const ok = Object.fromEntries(Y4.map((rel) => [rel, listOf(v, 'org', rel).filter((x) => Number(x.days) >= 5).length]));
    const pts = Object.fromEntries(Y4.map((rel) => [rel, Math.min(4, ok[rel] * 2)]));
    const total = Math.min(10, AY.reduce((a, rel) => a + pts[rel], 0));
    return {
      rows: [{ section: 'org', label: 'Programmes of 5 days or more', values: ok }, { section: 'org', label: 'Points (2 each, max. 4 a year)', values: pts }],
      parts: { '-': total },
      steps: ['Only programmes of at least 5 days count; 2 points each, at most 4 in a year, at most 10 in all.', `${AY.map((rel) => `${yr(ctx, 'org', rel)}: ${ok[rel]} → ${pts[rel]}`).join('; ')}. Total = ${total} of 10.`]
    };
  },
  qar(v, r, ctx) {
    return { 60: { table: yearTable(['S.N.', 'Name of the Program', 'Date of the Program', 'Duration of the Program', 'Name of the Speaker & Designation and Organization', 'No. of People Attended'], v, 'org', ctx, (x) => [x.program || '', dmy(x.date), x.days ? `${x.days} days` : '', x.speaker || '', x.attended || '']) } };
  }
};

// ---------------------------------------------------------------- 6.1.6 Support in student innovative projects (10)

const s616 = {
  sections: [
    listSection('inn', 'Faculty supporting student innovative projects (Table 6.1.6.1)', '6.1.6', [FAC, col('event', 'Name of the event'), col('date', 'Date', { type: 'date' }), col('place', 'Place'), col('link', 'Website link')]),
    c5Section(['DF'], 'Faculty available in the department (DF) — shared with 5.1')
  ],
  compute(v, ctx) { return percentPart(v, 'inn', ctx, { top: [7, 10], mid: [4, 6], low: [0, 3], what: 'supported student innovation' }); },
  qar(v) {
    return { 61: { table: { head: ['SL No.', 'Name of the Faculty', 'Name of the Event', 'Date of Event', 'Place of Event', 'Website Link if any'], rows: pad(allRows(v, 'inn', (x) => [x.faculty || '', x.event || '', dmy(x.date), x.place || '', x.link || '']), 6) } } };
  }
};

// ---------------------------------------------------------------- 6.1.7 Internship / training / collaboration (10)

const s617 = {
  sections: [
    listSection('ind', 'Faculty internship / training / collaboration with industry (Table 6.1.7.1)', '6.1.7', [FAC, col('title', 'Internship / training / collaboration'), col('company', 'Company & place'), col('duration', 'Duration'), col('outcome', 'Outcomes')]),
    c5Section(['DF'], 'Faculty available in the department (DF) — shared with 5.1')
  ],
  compute(v, ctx) { return percentPart(v, 'ind', ctx, { top: [7, 10], mid: [4, 6], low: [0, 3], what: 'had an internship / training / collaboration' }); },
  qar(v) {
    return { 62: { table: { head: ['S.N.', 'Name of the Faculty', 'Name of the Internship / Training / Collaboration', 'Name of the Company & Place', 'Duration', 'Outcomes'], rows: pad(allRows(v, 'ind', (x) => [x.faculty || '', x.title || '', x.company || '', x.duration || '', x.outcome || '']), 6) } } };
  }
};

// ---------------------------------------------------------------- 6.2.1 Academic research (10)

const PUB_TYPES = ['Journal', 'Conference', 'Book', 'Book chapter'];
const pubCount = (list, kind) => list.filter((x) => (kind === 'book' ? ['Book', 'Book chapter'].includes(x.type) : x.type === kind)).length;
const s621 = {
  sections: [listSection('pub', 'Publications with this institution\'s affiliation (Table 6.2.1.1)', '6.2.1', [FAC, col('title', 'Title'), col('type', 'Type', { options: PUB_TYPES }), col('venue', 'Journal / conference / publisher'), col('indexing', 'Indexing', { options: ['SCI / SCIE', 'Scopus', 'Web of Science', 'UGC CARE', 'Other'] }), col('date', 'Month / year', { type: 'date' }), col('doi', 'DOI / link')])],
  compute(v) {
    const by = (k) => Object.fromEntries(Y4.map((rel) => [rel, pubCount(listOf(v, 'pub', rel), k)]));
    const idx = Object.fromEntries(Y4.map((rel) => [rel, listOf(v, 'pub', rel).filter((x) => ['SCI / SCIE', 'Scopus', 'Web of Science'].includes(x.indexing)).length]));
    return {
      rows: [{ section: 'pub', label: 'Journal papers', values: by('Journal') }, { section: 'pub', label: 'Conference papers', values: by('Conference') }, { section: 'pub', label: 'Books / chapters', values: by('book') }, { section: 'pub', label: 'In SCI / Scopus / WoS', values: idx }],
      steps: ['The manual gives no slabs: give part A (number of publications, out of 4) and part B (quality, out of 6). Only papers with this institution\'s affiliation count; Scopus / WoS listed papers are expected.']
    };
  },
  qar(v) {
    const c = {};
    const put = (row, kind) => { c[row] = Object.fromEntries(QY.map((rel, j) => [j + 2, String(pubCount(listOf(v, 'pub', rel), kind))])); };
    put(1, 'Journal'); put(2, 'Conference'); put(3, 'book');
    return { 63: { cells: c } };
  }
};

// ---------------------------------------------------------------- 6.2.2 Ph.D. students (5)

const s622 = {
  sections: [{
    key: 'phd', title: 'Ph.D. students of the department (Table 6.2.2.1)', store: '6.2.2', years: Y4,
    fields: [
      { key: 'enrolled', label: 'Students enrolled for Ph.D. in the department', type: 'int', min: 0 },
      { key: 'graduated', label: 'Ph.D. students graduated in the department', type: 'int', min: 0 }
    ]
  }],
  compute(v) {
    return { rows: [], steps: ['The manual gives no slabs: give part A (enrolled, out of 2) and part B (graduated, out of 3). The guidance reported by the faculty is listed below the form.'] };
  },
  qar(v) {
    const c = {};
    c[1] = Object.fromEntries(QY.map((rel, j) => [j + 2, v.phd[rel]?.enrolled ?? '']));
    c[2] = Object.fromEntries(QY.map((rel, j) => [j + 2, v.phd[rel]?.graduated ?? '']));
    return { 64: { cells: c } };
  }
};

// ---------------------------------------------------------------- 6.2.3 Development activities (10)

const DEV_STATUS = ['Filed', 'Published', 'Granted', 'Working model / prototype', 'Other'];
const s623 = {
  sections: [listSection('pat', 'Patents, working models and prototypes', '6.2.3', [
    col('title', 'Title'), col('status', 'Status / kind', { options: DEV_STATUS }), col('appNo', 'Patent application no.'), col('inventors', 'Inventors'),
    col('applicants', 'Applicants'), col('filed', 'Filed on', { type: 'date' }), col('date', 'Published / granted on', { type: 'date' }),
    col('number', 'Publication / grant no.'), col('assignee', 'Assignee (institute)'), col('proof', 'Proof (link)')])],
  compute(v) {
    const cnt = (s) => Object.fromEntries(Y4.map((rel) => [rel, listOf(v, 'pat', rel).filter((x) => x.status === s).length]));
    return {
      rows: [{ section: 'pat', label: 'Patents granted (A)', values: cnt('Granted') }, { section: 'pat', label: 'Patents published (B)', values: cnt('Published') }, { section: 'pat', label: 'Working models / prototypes (C)', values: cnt('Working model / prototype') }],
      steps: ['The manual gives no slabs: give part A (granted, out of 4), B (published, out of 3) and C (working models and prototypes, out of 3). Enter each patent in the year it was published or granted.']
    };
  },
  qar(v) {
    const rows = allRows(v, 'pat', (x) => [x.appNo || '', x.status || '', x.inventors || '', x.title || '', x.applicants || '', dmy(x.filed), dmy(x.date), x.number || '', x.assignee || '', x.proof || ''], (x) => ['Published', 'Granted'].includes(x.status));
    return { 66: { table: { head: ['Sl. No.', 'Patent Application No.', 'Status of Patent (Published / Granted)', 'Inventor/s Name', 'Title of the Patent', 'Applicant/s Name', 'Patent Filed Date', 'Patent Published / Granted Date', 'Publication / Grant Number', 'Assignee/s Name', 'Source proof (link)'], rows: pad(rows, 11) } } };
  }
};

// ---------------------------------------------------------------- 6.2.4 / 6.2.5 Sponsored research and consultancy (15 each)

export const AMOUNT_SLABS = [[20, 15], [16, 12], [12, 9], [8, 6], [4, 3], [1, 1]];
/** Marks for the cumulative amount in lakhs: more than 20 → 15 … more than 1 → 1, else 0. */
export const amountMarks = (lakhs) => (AMOUNT_SLABS.find(([min]) => lakhs > min) || [0, 0])[1];
const lakhs = (list, key = 'amount') => list.reduce((a, x) => a + z(x[key]), 0);
const projectCols = [col('pi', 'PI name'), col('copi', 'Co-PI names'), col('dept', 'Department where sanctioned'), col('title', 'Project title'), col('agency', 'Funding agency / client'), col('duration', 'Duration'), col('amount', 'Amount (lakhs)', { type: 'number' })];

const amountSpec = (key, code, title, table, what) => ({
  sections: [listSection(key, title, code, projectCols)],
  compute(v, ctx) {
    const amt = Object.fromEntries(Y4.map((rel) => [rel, r2(lakhs(listOf(v, key, rel)))]));
    const total = AY.reduce((a, rel) => a + amt[rel], 0); const m = amountMarks(total);
    return {
      rows: [{ section: key, label: 'Amount (lakhs)', values: amt }], parts: { '-': m }, total,
      steps: [`${what} received: ${AY.map((rel) => `${yr(ctx, key, rel)} ${f2(amt[rel])} L`).join(' + ')} = ${f2(total)} lakhs (CAYm1–CAYm3).`,
        `More than 20 L → 15, more than 16 → 12, more than 12 → 9, more than 8 → 6, more than 4 → 3, more than 1 → 1, otherwise 0. Marks: ${m} of 15.`]
    };
  },
  qar(v, r, ctx) {
    const t = yearTable(['S.N.', 'PI name', 'Co-PI names if any', 'Name of the Dept., where project is sanctioned', 'Project title', 'Name of the Funding agency', 'Duration of the project', 'Amount (Lacs)'], v, key, ctx,
      (x) => [x.pi || '', x.copi || '', x.dept || '', x.title || '', x.agency || '', x.duration || '', x.amount || ''],
      (list) => ['', 'Amount received (lakhs)', '', '', '', '', '', f2(lakhs(list)) || '0.00']);
    t.rows.push(['', 'Total amount (lakhs) received for the past 3 years', '', '', '', '', '', f2(QY.reduce((a, rel) => a + lakhs(listOf(v, key, rel)), 0))]);
    return { [table]: { table: t } };
  }
});
const s624 = amountSpec('spon', '6.2.4', 'Sponsored research projects from external agencies (Table 6.2.4.1)', 67, 'Sponsored research funding');
const s625 = amountSpec('cons', '6.2.5', 'Consultancy projects from external agencies (Table 6.2.5.1)', 68, 'Consultancy amount');

// ---------------------------------------------------------------- 6.2.6 Seed money (5)

/** Part A: more than 6 lakhs → 3, more than 4 → 2, more than 2 → 1, otherwise 0. */
export const seedMarks = (l) => (l > 6 ? 3 : l > 4 ? 2 : l > 2 ? 1 : 0);
const s626 = {
  sections: [listSection('seed', 'Seed money / internal research grants (Table 6.2.6.1)', '6.2.6', [FAC, col('title', 'Project title / support for'), col('duration', 'Duration'), col('amount', 'Amount (lakhs)', { type: 'number' }), col('utilized', 'Amount utilised (lakhs)', { type: 'number' }), col('outcome', 'Outcomes')])],
  compute(v, ctx) {
    const got = Object.fromEntries(Y4.map((rel) => [rel, r2(lakhs(listOf(v, 'seed', rel)))]));
    const used = Object.fromEntries(Y4.map((rel) => [rel, r2(lakhs(listOf(v, 'seed', rel), 'utilized'))]));
    const total = AY.reduce((a, rel) => a + got[rel], 0); const spent = AY.reduce((a, rel) => a + used[rel], 0);
    const m = seedMarks(total);
    return {
      rows: [{ section: 'seed', label: 'Received (lakhs)', values: got }, { section: 'seed', label: 'Utilised (lakhs)', values: used }],
      parts: { A: m },
      steps: [`Received in CAYm1–CAYm3: ${f2(total)} lakhs → part A ${m} of 3 (more than 6 L → 3, more than 4 → 2, more than 2 → 1, otherwise 0).`,
        `Utilised: ${f2(spent)} lakhs${total ? ` (${f2((spent / total) * 100)}% of the amount received)` : ''}. Give part B (out of 2) for the utilisation.`]
    };
  },
  qar(v, r, ctx) {
    return { 69: { table: yearTable(['S.N.', 'Faculty name', 'Project title / Support for Activity', 'Duration', 'Amount (Lacs)', 'Amount Utilized (Lacs)', 'Outcomes of the project'], v, 'seed', ctx,
      (x) => [x.faculty || '', x.title || '', x.duration || '', x.amount || '', x.utilized || '', x.outcome || ''],
      (list) => ['', 'Amount received (lakhs)', '', '', f2(lakhs(list)) || '0.00', f2(lakhs(list, 'utilized')) || '0.00', '']) } };
  }
};

export const C6 = {
  '6.1.1': s611, '6.1.2.1': s6121, '6.1.2.2': s6122, '6.1.3': s613, '6.1.4': s614, '6.1.5': s615, '6.1.6': s616, '6.1.7': s617,
  '6.2.1': s621, '6.2.2': s622, '6.2.3': s623, '6.2.4': s624, '6.2.5': s625, '6.2.6': s626
};

// ---------------------------------------------------------------- rows from the faculty semester reports

const toL = (rs) => (rs === '' || rs === null || rs === undefined || !Number.isFinite(Number(rs)) ? '' : String(r2(Number(rs) / 1e5)));
const span = (a, b) => [dmy(a), dmy(b)].filter(Boolean).join(' to ');
const DEV_KIND = { 'Patent filed': 'Filed', 'Patent published': 'Published', 'Patent granted': 'Granted', 'Product / prototype': 'Working model / prototype', 'Working model': 'Working model / prototype', 'Software / copyright': 'Other' };

/**
 * For each sub-criterion: the list section, the activity categories, and how one reported activity becomes a row.
 * row(data, facultyName, deptCode) — amounts reported in rupees are turned into lakhs.
 */
export const IMPORTS = {
  '6.1.1': { section: 'mem', categories: ['membership'], row: (d, f) => ({ faculty: f, society: d.society, level: d.level, grade: d.grade }) },
  '6.1.2.1': { section: 'res', categories: ['resource'], row: (d, f) => ({ faculty: f, program: d.topic ? `${d.program} (${d.topic})` : d.program, date: d.date, location: d.location, organiser: d.organiser }) },
  '6.1.2.2': { section: 'fdp', categories: ['fdp'], row: (d, f) => ({ faculty: f, program: d.program, days: d.days === '' || d.days === undefined ? '' : String(Math.round(Number(d.days))), organiser: d.organiser, own: d.own || 'No' }) },
  '6.1.3': { section: 'dev', categories: ['moocDev'], row: (d, f) => ({ faculty: f, course: d.course, kind: d.kind || (/swayam|nptel/i.test(d.platform || '') ? 'SWAYAM / NPTEL MOOC' : 'Other e-content'), platform: d.platform }) },
  '6.1.4': { section: 'cert', categories: ['mooc'], row: (d, f) => ({ faculty: f, course: d.course, offeredBy: d.offeredBy, grade: d.grade }) },
  '6.1.6': { section: 'inn', categories: ['innovation'], row: (d, f) => ({ faculty: f, event: d.event, date: d.date, place: d.place, link: d.link }) },
  '6.1.7': { section: 'ind', categories: ['internship'], row: (d, f) => ({ faculty: f, title: d.title, company: d.company, duration: span(d.from, d.to), outcome: d.outcome }) },
  '6.2.1': { section: 'pub', categories: ['publication'], row: (d, f) => ({ faculty: d.authors ? `${f} (${d.authors})`.slice(0, 500) : f, title: d.title, type: d.type, venue: d.venue, indexing: d.indexing, date: d.date, doi: d.doi }) },
  '6.2.3': { section: 'pat', categories: ['development'], row: (d) => ({ title: d.title, status: DEV_KIND[d.kind] || 'Other', appNo: d.number, inventors: d.inventors, date: d.date }) },
  '6.2.4': { section: 'spon', categories: ['project'], row: (d, f, dept) => ({ pi: d.role === 'Co-PI' ? '' : f, copi: d.role === 'Co-PI' ? f : '', dept, title: d.title, agency: d.agency, duration: d.duration, amount: toL(d.amount) }) },
  '6.2.5': { section: 'cons', categories: ['consultancy'], row: (d, f, dept) => ({ pi: d.role === 'Co-PI' ? '' : f, copi: d.role === 'Co-PI' ? f : '', dept, title: d.title, agency: d.client, duration: '', amount: toL(d.amount) }) },
  '6.2.6': { section: 'seed', categories: ['seed'], row: (d, f) => ({ faculty: f, title: d.title, duration: d.duration, amount: toL(d.amount), utilized: toL(d.utilized), outcome: d.outcome }) }
};
