// Criterion 4: Students' Performance (120) — data forms and formulas, as in the NBA Tier-I manual (2026),
// Tables 4A, 4B, 4C, 4.1.1, 4.2.1, 4.3.1–4.5.1, 4.6.1 and 4.7.x, and the department's QAR tables 36–48.
//
// Years: CAY = the selected year; LYG = the batch admitted in CAYm4 (the last graduated batch of a 4-year programme),
// LYGm1 = admitted in CAYm5, LYGm2 = admitted in CAYm6.
// Admission numbers are kept once per batch (store "4A") and shared by 4.1, 4.2 and 4.6.

const r2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const f2 = (x) => (x === null || x === undefined ? '' : r2(x).toFixed(2));
const has = (...xs) => xs.every((x) => x !== null && x !== undefined && x !== '');
const z = (x) => (x === null || x === undefined || x === '' ? 0 : Number(x));
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

const int = (key, label, extra = {}) => ({ key, label, type: 'int', min: 0, ...extra });
const ADM_FIELDS = [
  int('N', 'N = Sanctioned intake of the program (as per AICTE / competent authority)'),
  int('N1', 'N1 = Students admitted in the 1st year, minus those who migrated out, plus those who migrated in'),
  int('N2', 'N2 = Students admitted in the 2nd year of the same batch by lateral entry (including leftover seats)'),
  int('N3', 'N3 = Separate division, if any', { optional: true, help: 'Leave blank if none.' }),
  int('N4', 'N4 = Students admitted in the 1st year through all supernumerary quotas', { optional: true, help: 'Leave blank if none.' })
];
const MEE_FIELDS = [
  int('N52', 'N52 = Admitted in 2nd year through multiple entry', { optional: true }),
  int('N53', 'N53 = Admitted in 3rd year through multiple entry', { optional: true }),
  int('N54', 'N54 = Admitted in 4th year through multiple entry', { optional: true }),
  int('N61', 'N61 = Exited after 1st year through multiple exit', { optional: true }),
  int('N62', 'N62 = Exited after 2nd year through multiple exit', { optional: true }),
  int('N63', 'N63 = Exited after 3rd year through multiple exit', { optional: true })
];
const LYG = ['LYG', 'LYGm1', 'LYGm2'];
const yr = (ctx, sec, rel) => ctx.years[sec].find((y) => y.rel === rel)?.label || rel;

// ---------------------------------------------------------------- 4.1 Enrolment ratio in the first year (20)

export const ER_SLABS = [[90, 20], [80, 17], [70, 14], [60, 11], [50, 8], [40, 5]];
export const erMarks = (pct) => (ER_SLABS.find(([min]) => pct >= min) || [0, 0])[1];

const s41 = {
  sections: [{ key: 'adm', title: 'Admission details (Table 4A)', store: '4A', years: ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'], fields: ADM_FIELDS }],
  compute(v, ctx) {
    const rows = []; const steps = [];
    const er = {}; const total = {};
    for (const rel of ['CAY', 'CAYm1', 'CAYm2', 'CAYm3']) {
      const a = v.adm[rel];
      if (has(a.N1, a.N2)) total[rel] = z(a.N1) + z(a.N2) + z(a.N3) + z(a.N4);
      if (rel !== 'CAYm3' && has(a.N, a.N1) && a.N > 0) er[rel] = (z(a.N1) + z(a.N4)) / a.N;
    }
    rows.push({ section: 'adm', label: 'Total admitted (N1 + N2 + N3 + N4)', values: total });
    rows.push({ section: 'adm', label: 'Enrolment ratio ER = (N1 + N4) ÷ N', values: Object.fromEntries(Object.entries(er).map(([k, x]) => [k, r2(x)])) });
    const need = ['CAY', 'CAYm1', 'CAYm2'].filter((rel) => er[rel] === undefined);
    if (need.length) {
      steps.push(`Enter N and N1 for ${need.map((rel) => `${rel} (${yr(ctx, 'adm', rel)})`).join(', ')} to work out the marks.`);
      return { rows, parts: { '-': null }, steps };
    }
    const a = avg(['CAY', 'CAYm1', 'CAYm2'].map((rel) => er[rel]));
    const pct = a * 100; const m = erMarks(pct);
    for (const rel of ['CAY', 'CAYm1', 'CAYm2']) { const x = v.adm[rel]; steps.push(`ER ${yr(ctx, 'adm', rel)} = (${x.N1} + ${z(x.N4)}) ÷ ${x.N} = ${f2(er[rel])}`); }
    steps.push(`Average ER = (${['CAY', 'CAYm1', 'CAYm2'].map((rel) => f2(er[rel])).join(' + ')}) ÷ 3 = ${f2(a)}, that is ${f2(pct)}% of the seats filled.`);
    steps.push(m ? `${f2(pct)}% is ${ER_SLABS.find(([min]) => pct >= min)[0]}% or more, so the marks are ${m} of 20.` : 'Below 40%, so the marks are 0.');
    rows.push({ section: 'adm', label: 'Average ER (CAY, CAYm1, CAYm2)', values: { CAY: r2(a) } });
    return { rows, parts: { '-': m }, steps, er, avg: a };
  },
  qar(v, r) {
    const cols = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];
    const c36 = {}; const c37 = {};
    ['N', 'N1', 'N2', 'N3', 'N4'].forEach((k, i) => { c36[i + 1] = Object.fromEntries(cols.map((rel, j) => [j + 1, v.adm[rel][k] ?? ''])); });
    c36[6] = Object.fromEntries(cols.map((rel, j) => { const a = v.adm[rel]; return [j + 1, has(a.N1, a.N2) ? z(a.N1) + z(a.N2) + z(a.N3) + z(a.N4) : '']; }));
    ['N', 'N1', 'N4'].forEach((k, i) => { c37[i + 1] = Object.fromEntries(['CAY', 'CAYm1', 'CAYm2'].map((rel, j) => [j + 1, v.adm[rel][k] ?? ''])); });
    c37[4] = Object.fromEntries(['CAY', 'CAYm1', 'CAYm2'].map((rel, j) => [j + 1, r.er?.[rel] !== undefined ? f2(r.er[rel]) : '']));
    if (r.avg !== undefined) c37[5] = { 1: f2(r.avg) };
    return { 36: { cells: c36 }, 37: { cells: c37 } };
  }
};

// ---------------------------------------------------------------- 4.2 Success rate in the stipulated period (15)

/** A of Table 4.2.1, with the manual's rule: never less than N + N2. */
export function admittedA(x) {
  const raw = z(x.N1) + z(x.N2) + z(x.N3) + z(x.N4) + (z(x.N52) + z(x.N53) + z(x.N54)) - (z(x.N61) + z(x.N62) + z(x.N63));
  const floor = z(x.N) + z(x.N2);
  return { raw, A: Math.max(raw, floor), raised: raw < floor };
}

const s42 = {
  sections: [{
    key: 'batch', title: 'The last three graduated batches (Tables 4A, 4B, 4C)', store: '4A', years: LYG,
    fields: [...ADM_FIELDS, ...MEE_FIELDS, int('B', 'B = Students of this batch who graduated within the stipulated period (with and without backlogs)')]
  }],
  compute(v, ctx) {
    const rows = []; const steps = []; const sr = {}; const A = {};
    for (const rel of LYG) {
      const x = v.batch[rel];
      if (!has(x.N, x.N1, x.N2, x.B)) continue;
      const a = admittedA(x); A[rel] = a.A;
      sr[rel] = a.A > 0 ? (x.B / a.A) * 100 : null;
      steps.push(`${rel} (admitted ${yr(ctx, 'batch', rel)}): A = ${a.raw}${a.raised ? `, less than N + N2, so A = ${a.A}` : ''}; SR = ${x.B} ÷ ${a.A} × 100 = ${f2(sr[rel])}%`);
    }
    rows.push({ section: 'batch', label: 'A = N1 + N2 + N3 + N4 + N5 − N6 (at least N + N2)', values: A });
    rows.push({ section: 'batch', label: 'Success rate SR = B ÷ A × 100', values: Object.fromEntries(Object.entries(sr).map(([k, x]) => [k, r2(x)])), unit: '%' });
    const need = LYG.filter((rel) => sr[rel] === undefined || sr[rel] === null);
    if (need.length) { steps.unshift(`Enter N, N1, N2 and B for ${need.join(', ')} to work out the marks.`); return { rows, parts: { '-': null }, steps, sr, A }; }
    const a = avg(LYG.map((rel) => sr[rel])); const m = Math.min(15, 1.5 * (a / 10));
    steps.push(`Average SR = (${LYG.map((rel) => f2(sr[rel])).join(' + ')}) ÷ 3 = ${f2(a)}%`);
    steps.push(`SR points = 1.5 × (${f2(a)} ÷ 10) = ${f2(m)} of 15.`);
    rows.push({ section: 'batch', label: 'Average SR of the three batches', values: { LYG: r2(a) }, unit: '%' });
    return { rows, parts: { '-': r2(m) }, steps, sr, A, avg: a };
  },
  qar(v, r) {
    const c = { 1: {}, 2: {}, 3: {} };
    LYG.forEach((rel, j) => { c[1][j + 1] = r.A?.[rel] ?? ''; c[2][j + 1] = v.batch[rel].B ?? ''; c[3][j + 1] = r.sr?.[rel] !== undefined && r.sr[rel] !== null ? f2(r.sr[rel]) : ''; });
    if (r.avg !== undefined) c[4] = { 1: f2(r.avg) };
    const c36 = {};
    ['N', 'N1', 'N2', 'N3', 'N4'].forEach((k, i) => { c36[i + 1] = Object.fromEntries(LYG.map((rel, j) => [j + 5, v.batch[rel][k] ?? ''])); });
    c36[6] = Object.fromEntries(LYG.map((rel, j) => { const a = v.batch[rel]; return [j + 5, has(a.N1, a.N2) ? z(a.N1) + z(a.N2) + z(a.N3) + z(a.N4) : '']; }));
    return { 38: { cells: c }, 36: { cells: c36 } };
  }
};

// ---------------------------------------------------------------- 4.3–4.5 Academic performance (10 each)

function apiSpec(yearNo, next, qarTable) {
  const ord = ['', 'first', 'second', 'third'][yearNo];
  return {
    sections: [{
      key: 'api', title: `Academic performance of the ${ord}-year students`, store: `4.${yearNo + 2}`, years: ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'],
      fields: [
        { key: 'X', label: `X = Mean ${ordinal(yearNo)}-year grade point average of all successful students (10-point scale), or mean percentage ÷ 10`, type: 'number', min: 0, max: 10 },
        int('Y', `Y = Number of successful students (those who went on to the ${ordinal(next)} year)`),
        int('Z', 'Z = Number of students who appeared in the examination')
      ]
    }],
    compute(v, ctx) {
      const rows = []; const steps = []; const api = {};
      for (const rel of ['CAY', 'CAYm1', 'CAYm2', 'CAYm3']) {
        const x = v.api[rel];
        if (has(x.X, x.Y, x.Z) && x.Z > 0) api[rel] = x.X * (x.Y / x.Z);
      }
      rows.push({ section: 'api', label: 'API = X × (Y ÷ Z)', values: Object.fromEntries(Object.entries(api).map(([k, x]) => [k, r2(x)])) });
      const use = ['CAYm1', 'CAYm2', 'CAYm3'];
      const need = use.filter((rel) => api[rel] === undefined);
      if (need.length) { steps.push(`Enter X, Y and Z for ${need.map((rel) => `${rel} (${yr(ctx, 'api', rel)})`).join(', ')} to work out the marks (NBA uses CAYm1, CAYm2 and CAYm3).`); return { rows, parts: { '-': null }, steps, api }; }
      for (const rel of use) { const x = v.api[rel]; steps.push(`API ${yr(ctx, 'api', rel)} = ${x.X} × (${x.Y} ÷ ${x.Z}) = ${f2(api[rel])}`); }
      const a = avg(use.map((rel) => api[rel])); const m = Math.min(10, a);
      steps.push(`Average API = (${use.map((rel) => f2(api[rel])).join(' + ')}) ÷ 3 = ${f2(a)}, so the marks are ${f2(m)} of 10.`);
      rows.push({ section: 'api', label: 'Average API (CAYm1, CAYm2, CAYm3)', values: { CAYm1: r2(a) } });
      return { rows, parts: { '-': r2(m) }, steps, api, avg: a };
    },
    qar(v, r) {
      const x = v.api.CAY;
      const cells = yearNo === 1 ? { 1: { 1: x.X ?? '' } } : { 1: { 1: x.X ?? '' }, 2: { 1: x.Y ?? '' }, 3: { 1: x.Z ?? '' }, 4: { 1: r.api?.CAY !== undefined ? f2(r.api.CAY) : '' } };
      return { [qarTable]: { cells } };
    }
  };
}
function ordinal(n) { return ['', '1st', '2nd', '3rd', '4th'][n]; }

// ---------------------------------------------------------------- 4.6 Placement, higher studies and entrepreneurship (30)

const s46 = {
  sections: [
    {
      key: 'pl', title: 'The last three graduated batches (Table 4.6.1)', store: '4A', years: LYG,
      fields: [
        int('N', 'N = Sanctioned intake (from Table 4A)'), int('N2', 'N2 = Lateral entry in this batch (from Table 4A)'),
        int('FS', 'FS = Total number of final-year students'), int('PX', 'X = Students placed'),
        int('PY', 'Y = Students admitted to higher studies'), int('PZ', 'Z = Students taking up entrepreneurship')
      ]
    },
    {
      key: 'gee', title: 'Metrics for entrance examinations (QAR)', store: 'GEE', years: ['CAY', 'CAYm1', 'CAYm2'],
      fields: [
        int('netAppeared', 'Students who appeared for UGC-NET / JRF / CSIR', { optional: true }), int('netPassed', 'Students who passed UGC-NET / JRF / CSIR', { optional: true }),
        int('gateAppeared', 'Students who appeared for GATE / GRE', { optional: true }), int('gatePassed', 'Students who passed GATE / GRE', { optional: true })
      ]
    }
  ],
  compute(v, ctx) {
    const rows = []; const steps = []; const P = {}; const FS = {}; const sum = {};
    for (const rel of LYG) {
      const x = v.pl[rel];
      if (!has(x.FS, x.PX, x.PY, x.PZ)) continue;
      const floor = z(x.N) + z(x.N2); const fs = Math.max(z(x.FS), floor);
      FS[rel] = fs; sum[rel] = z(x.PX) + z(x.PY) + z(x.PZ);
      P[rel] = fs > 0 ? (sum[rel] / fs) * 100 : null;
      steps.push(`${rel} (admitted ${yr(ctx, 'pl', rel)}): X + Y + Z = ${sum[rel]}; FS = ${x.FS}${fs > x.FS ? `, less than N + N2, so FS = ${fs}` : ''}; P = ${sum[rel]} ÷ ${fs} × 100 = ${f2(P[rel])}`);
    }
    rows.push({ section: 'pl', label: 'X + Y + Z', values: sum });
    rows.push({ section: 'pl', label: 'Placement index P = (X + Y + Z) ÷ FS × 100 (FS at least N + N2)', values: Object.fromEntries(Object.entries(P).map(([k, x]) => [k, r2(x)])) });
    const need = LYG.filter((rel) => P[rel] === undefined || P[rel] === null);
    if (need.length) { steps.unshift(`Enter FS, X, Y and Z (and N, N2) for ${need.join(', ')} to work out the marks.`); return { rows, parts: { '-': null }, steps, P, FS, sum }; }
    const a = avg(LYG.map((rel) => P[rel])); const m = Math.min(30, 0.3 * a);
    steps.push(`Average P = (${LYG.map((rel) => f2(P[rel])).join(' + ')}) ÷ 3 = ${f2(a)}`);
    steps.push(`Placement index points = 0.3 × ${f2(a)} = ${f2(m)} of 30.`);
    rows.push({ section: 'pl', label: 'Average placement index', values: { LYG: r2(a) } });
    return { rows, parts: { '-': r2(m) }, steps, P, FS, sum, avg: a };
  },
  qar(v, r) {
    const c = { 1: {}, 2: {}, 3: {}, 4: {}, 5: {}, 6: {} };
    LYG.forEach((rel, j) => {
      const x = v.pl[rel]; const k = j + 1;
      c[1][k] = r.FS?.[rel] ?? x.FS ?? ''; c[2][k] = x.PX ?? ''; c[3][k] = x.PY ?? ''; c[4][k] = x.PZ ?? '';
      c[5][k] = r.sum?.[rel] ?? ''; c[6][k] = r.P?.[rel] !== undefined && r.P[rel] !== null ? f2(r.P[rel]) : '';
    });
    if (r.avg !== undefined) c[7] = { 1: f2(r.avg) };
    const g = v.gee.CAY;
    return { 42: { cells: c }, 48: { cells: { 2: { 1: g.netAppeared ?? '' }, 3: { 1: g.netPassed ?? '' }, 5: { 1: g.gateAppeared ?? '' }, 6: { 1: g.gatePassed ?? '' } } } };
  }
};

// ---------------------------------------------------------------- 4.7 Professional activities (25): lists

const Y3 = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];
const LEVELS = ['Institute', 'State', 'National', 'International'];
const listTable = (head, keys, v, sec, rels, labels) => {
  const rows = [];
  for (const rel of rels) {
    const list = v[sec][rel][keys.list] || [];
    rows.push({ span: `${rel} (${labels[rel]})` });
    list.forEach((x, i) => rows.push([String(i + 1), ...keys.cols.map((k) => x[k] || '')]));
    if (!list.length) rows.push(['–', ...head.slice(1).map(() => '')]);
  }
  return { head, rows };
};
const labelsOf = (ctx, sec) => Object.fromEntries(ctx.years[sec].map((y) => [y.rel, y.label]));
const countRows = (v, sec, key, rels, tests) => tests.map(([label, fn]) => ({ section: sec, label, values: Object.fromEntries(rels.map((rel) => [rel, (v[sec][rel][key] || []).filter(fn).length])) }));

const s471 = {
  sections: [
    { key: 'soc', title: 'Active professional societies, bodies, chapters and clubs (Table 4.7.1.1)', store: '4.7.1', years: ['CAY'],
      list: { key: 'societies', columns: [{ key: 'name', label: 'Name of the professional society / body / chapter / club' }, { key: 'since', label: 'Active since (year)' }] } },
    { key: 'ev', title: 'Events organised (Table 4.7.1.2)', store: '4.7.1', years: Y3,
      list: { key: 'events', columns: [{ key: 'society', label: 'Society / chapter / club' }, { key: 'event', label: 'Name of the event' }, { key: 'level', label: 'Level', options: LEVELS }, { key: 'date', label: 'Date', type: 'date' }] } }
  ],
  compute(v) {
    return { rows: countRows(v, 'ev', 'events', Y3, [['Events organised', () => true], ['National / international events', (e) => e.level === 'National' || e.level === 'International']]),
      steps: [`${(v.soc.CAY.societies || []).length} active societies / chapters / clubs listed. NBA judges parts A and B on these lists and their evidence; give your expected marks below.`] };
  },
  qar(v, r, ctx) {
    const soc = (v.soc.CAY.societies || []);
    return {
      43: { table: { head: ['S.N.', 'Name of the Professional Societies/Bodies, Chapters, Clubs'], rows: soc.length ? soc.map((s, i) => [String(i + 1), s.name]) : [['–', '']] } },
      44: { table: listTable(['S.N.', 'Name of the Professional Societies/Bodies/Chapters/Clubs', 'Name of the Event', 'National/ International level', 'Date of Event'], { list: 'events', cols: ['society', 'event', 'level', 'date'] }, v, 'ev', ['CAY'], labelsOf(ctx, 'ev')) }
    };
  }
};

const s472 = {
  sections: [{ key: 'par', title: 'Students who took part in professional events at other institutions (Table 4.7.2.1)', store: '4.7.2', years: Y3,
    list: { key: 'participations', columns: [{ key: 'student', label: 'Name of the student' }, { key: 'event', label: 'Name of the event (hackathon, codeathon …)' }, { key: 'level', label: 'Level', options: ['State', 'National', 'International'] }, { key: 'date', label: 'Date', type: 'date' }, { key: 'award', label: 'Award, if any' }] } }],
  compute(v) {
    return { rows: countRows(v, 'par', 'participations', Y3, [['State-level participations (part A)', (p) => p.level === 'State'], ['National / international participations (part B)', (p) => p.level === 'National' || p.level === 'International'], ['Prizes / awards (part C)', (p) => Boolean(p.award)]]),
      steps: ['The counts above help you judge parts A, B and C; give your expected marks below.'] };
  },
  qar(v, r, ctx) {
    return { 45: { table: listTable(['S.N.', 'Name of the Student', 'Name of the Event', 'State/National/ International level', 'Date of Event', 'Name of the award if any'], { list: 'participations', cols: ['student', 'event', 'level', 'date', 'award'] }, v, 'par', ['CAY', 'CAYm1', 'CAYm2'], labelsOf(ctx, 'par')) } };
  }
};

const s473 = {
  sections: [{ key: 'pub', title: 'Journals, magazines and newsletters published by the department (Table 4.7.3.1)', store: '4.7.3', years: Y3,
    list: { key: 'publications', columns: [{ key: 'name', label: 'Name of the journal / magazine / newsletter' }, { key: 'editor', label: 'Name of the editor' }, { key: 'students', label: 'Students involved (name & semester)' }, { key: 'issues', label: 'No. of issues', type: 'int' }, { key: 'form', label: 'Hard / soft copy', options: ['Hard copy', 'Soft copy', 'Both'] }] } }],
  compute(v) { return { rows: countRows(v, 'pub', 'publications', Y3, [['Publications', () => true], ['With students involved', (p) => Boolean(p.students)]]), steps: ['Part A (quality of content) and part B (student involvement) are judged on the publications themselves; give your expected marks below.'] }; },
  qar(v, r, ctx) {
    return { 46: { table: listTable(['S.N.', 'Name of the Journal, Magazine, Newsletter', 'Name of the Editor', 'Name of the Student & Semester', 'No. of Issues', 'Hard copy/ Soft copy'], { list: 'publications', cols: ['name', 'editor', 'students', 'issues', 'form'] }, v, 'pub', ['CAY'], labelsOf(ctx, 'pub')) } };
  }
};

const s474 = {
  sections: [{ key: 'sp', title: 'Student publications (Table 4.7.4.1)', store: '4.7.4', years: Y3,
    list: { key: 'papers', columns: [{ key: 'student', label: 'Name of the student & semester' }, { key: 'type', label: 'Journal / conference', options: ['Journal', 'Conference'] }, { key: 'publisher', label: 'Publisher' }, { key: 'venue', label: 'Journal / conference name' }, { key: 'volume', label: 'Volume & issue no.' }, { key: 'award', label: 'Award, if any' }] } }],
  compute(v) { return { rows: countRows(v, 'sp', 'papers', Y3, [['Journal papers (part A)', (p) => p.type === 'Journal'], ['Conference papers (part B)', (p) => p.type === 'Conference'], ['With prizes / awards (part C)', (p) => Boolean(p.award)]]), steps: ['The counts above help you judge parts A, B and C; give your expected marks below.'] }; },
  qar(v, r, ctx) {
    return { 47: { table: listTable(['S.N.', 'Name of the Student & Semester', 'Name of the Publisher', 'Name of the Journal/ Conference, etc.', 'Volume No. & Issue No.', 'Name of the Award if any'], { list: 'papers', cols: ['student', 'publisher', 'venue', 'volume', 'award'] }, v, 'sp', ['CAY'], labelsOf(ctx, 'sp')) } };
  }
};

export const C4 = {
  '4.1': s41, '4.2': s42, '4.3': apiSpec(1, 2, 39), '4.4': apiSpec(2, 3, 40), '4.5': apiSpec(3, 4, 41), '4.6': s46,
  '4.7.1': s471, '4.7.2': s472, '4.7.3': s473, '4.7.4': s474
};
