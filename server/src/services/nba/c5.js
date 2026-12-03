// Criterion 5: Faculty Information (100) — data forms and formulas, as in the NBA Tier-I manual (2026),
// Tables 5A, 5.1.2, 5.2.1, 5.3.1, 5.4.1 and 5.5.1, and the department's QAR tables 49–54.
// The yearly numbers of 5.1, 5.2, 5.3 and 5.5 are kept in one store ("C5") per academic year, so the students (S)
// entered in 5.1 also give the required faculty (RF = S ÷ 20) of 5.2, 5.3 and 5.5.

const r2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const f2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '' : r2(x).toFixed(2));
const has = (...xs) => xs.every((x) => x !== null && x !== undefined && x !== '');
const z = (x) => (x === null || x === undefined || x === '' ? 0 : Number(x));
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const int = (key, label, extra = {}) => ({ key, label, type: 'int', min: 0, ...extra });
const Y3 = ['CAY', 'CAYm1', 'CAYm2'];
const yr = (ctx, sec, rel) => ctx.years[sec].find((y) => y.rel === rel)?.label || rel;

/** Students of the department (DS), with allied departments (S), from the 5.1 numbers of one year. */
export function students(x) {
  if (!has(x.B, x.C, x.D)) return null;
  const DS = z(x.B) + z(x.C) + z(x.D) + z(x.otherUG) + z(x.PG);
  return { DS, S: DS + z(x.AS) };
}
/** Required faculty for a 20 : 1 ratio, as a whole number (the manual's example: 1,964 ÷ 20 = 98). */
export const required = (n) => Math.floor(n / 20);

// ---------------------------------------------------------------- 5.1 Student-faculty ratio (30)

export const SFR_SLABS = [[15, 30], [17, 27], [19, 24], [21, 21], [23, 18], [25, 15]];
export const sfrMarks = (sfr) => { const s = SFR_SLABS.find(([max]) => sfr < max); return s ? s[1] : (sfr <= 25 ? 15 : 0); };

const s51 = {
  sections: [{
    key: 'sfr', title: 'Students and faculty (Table 5.1.2)', store: 'C5', years: ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'],
    fields: [
      int('B', 'B = Students in the 2nd year of this programme', { help: 'Count students as sanctioned intake + lateral entry (at most 10% of the intake). Leave out supernumerary quotas.' }),
      int('C', 'C = Students in the 3rd year of this programme'),
      int('D', 'D = Students in the 4th year of this programme'),
      int('otherUG', 'Students (2nd–4th year) of the department\'s other UG engineering programmes, if any', { optional: true }),
      int('PG', 'Students of the department\'s PG engineering programmes (1st + 2nd year), if any', { optional: true }),
      int('AS', 'AS = Students of all UG and PG programmes of allied departments, if any', { optional: true }),
      int('DF', 'DF = Faculty members in the department (regular, and full-time contractual with teaching load)'),
      int('AFal', 'AF = Faculty members in allied departments, if any', { optional: true }),
      int('PoP', 'PoP = Full-time professors of practice, if any', { optional: true }),
      int('FF', 'FF = Faculty with 100% teaching load in first-year courses', { optional: true })
    ]
  }],
  compute(v, ctx) {
    const rows = []; const steps = []; const S = {}; const TF = {}; const sfr = {}; const DS = {};
    for (const rel of ['CAY', 'CAYm1', 'CAYm2', 'CAYm3']) {
      const x = v.sfr[rel]; const st = students(x);
      if (!st) continue;
      DS[rel] = st.DS; S[rel] = st.S;
      if (!has(x.DF)) continue;
      TF[rel] = z(x.DF) + z(x.AFal) + z(x.PoP) - z(x.FF);
      if (TF[rel] > 0) sfr[rel] = st.S / TF[rel];
    }
    rows.push({ section: 'sfr', label: 'DS = students in the department', values: DS });
    rows.push({ section: 'sfr', label: 'S = DS + AS', values: S });
    rows.push({ section: 'sfr', label: 'TF = DF + AF + PoP − FF', values: TF });
    rows.push({ section: 'sfr', label: 'SFR = S ÷ TF', values: Object.fromEntries(Object.entries(sfr).map(([k, x]) => [k, r2(x)])) });
    const need = Y3.filter((rel) => sfr[rel] === undefined);
    if (need.length) { steps.push(`Enter B, C, D and DF for ${need.map((rel) => `${rel} (${yr(ctx, 'sfr', rel)})`).join(', ')} to work out the marks.`); return { rows, parts: { '-': null }, steps, S, DS, TF, sfr }; }
    for (const rel of Y3) steps.push(`SFR ${yr(ctx, 'sfr', rel)} = ${S[rel]} ÷ ${TF[rel]} = ${f2(sfr[rel])}`);
    const a = avg(Y3.map((rel) => sfr[rel])); const m = sfrMarks(r2(a));
    steps.push(`Average SFR = ${f2(a)} : 1, so the marks are ${m} of 30 (below 15 → 30, below 17 → 27, below 19 → 24, below 21 → 21, below 23 → 18, up to 25 → 15, above 25 → 0).`);
    rows.push({ section: 'sfr', label: 'Average SFR for 3 years', values: { CAY: r2(a) } });
    return { rows, parts: { '-': m }, steps, S, DS, TF, sfr, avg: a };
  },
  qar(v, r) {
    const c = {};
    const put = (row, fn) => { c[row] = Object.fromEntries(Y3.map((rel, j) => [j + 1, fn(v.sfr[rel], rel)])); };
    put(1, (x) => x.B ?? ''); put(2, (x) => x.C ?? ''); put(3, (x) => x.D ?? '');
    put(4, (x) => (has(x.B, x.C, x.D) ? z(x.B) + z(x.C) + z(x.D) : ''));
    put(9, (x) => x.otherUG ?? ''); put(12, (x) => x.PG ?? '');
    put(17, (_, rel) => r.DS?.[rel] ?? ''); put(18, (x) => x.AS ?? ''); put(19, (_, rel) => r.S?.[rel] ?? '');
    put(20, (x) => x.DF ?? ''); put(21, (x) => x.AFal ?? '');
    put(22, (x) => (has(x.DF) ? z(x.DF) + z(x.AFal) + z(x.PoP) : '')); put(23, (x) => x.FF ?? '');
    put(24, (_, rel) => (r.sfr?.[rel] !== undefined ? f2(r.sfr[rel]) : ''));
    if (r.avg !== undefined) c[25] = { 1: f2(r.avg) };
    return { 50: { cells: c } };
  }
};

// ---------------------------------------------------------------- 5.2 Faculty qualification (25)

const s52 = {
  sections: [{
    key: 'fq', title: 'Faculty qualification (Table 5.2.1)', store: 'C5', years: Y3,
    fields: [int('X', 'X = Faculty members with a Ph.D. (or equivalent, as per AICTE / UGC)'), int('Y', 'Y = Faculty members with an M.Tech / M.E. (or equivalent)')]
  }],
  compute(v, ctx) {
    const rows = []; const steps = []; const RF = {}; const fqi = {};
    for (const rel of Y3) {
      const x = v.fq[rel]; const st = students(x);
      if (st) RF[rel] = required(st.S);
      if (st && has(x.X, x.Y) && RF[rel] > 0) fqi[rel] = 2.5 * ((10 * x.X + 4 * x.Y) / RF[rel]);
    }
    rows.push({ section: 'fq', label: 'RF = S ÷ 20 (S from 5.1)', values: RF });
    rows.push({ section: 'fq', label: 'FQI = 2.5 × (10X + 4Y) ÷ RF', values: Object.fromEntries(Object.entries(fqi).map(([k, x]) => [k, r2(x)])) });
    const noS = Y3.filter((rel) => RF[rel] === undefined);
    if (noS.length) { steps.push(`Enter the students of ${noS.join(', ')} in 5.1 first: RF (required faculty) is worked out from them.`); return { rows, parts: { '-': null }, steps, RF, fqi }; }
    const need = Y3.filter((rel) => fqi[rel] === undefined);
    if (need.length) { steps.push(`Enter X and Y for ${need.map((rel) => `${rel} (${yr(ctx, 'fq', rel)})`).join(', ')} to work out the marks.`); return { rows, parts: { '-': null }, steps, RF, fqi }; }
    for (const rel of Y3) { const x = v.fq[rel]; steps.push(`FQI ${yr(ctx, 'fq', rel)} = 2.5 × (10 × ${x.X} + 4 × ${x.Y}) ÷ ${RF[rel]} = ${f2(fqi[rel])}`); }
    const a = avg(Y3.map((rel) => fqi[rel])); const m = Math.min(25, a);
    steps.push(`Average FQI = ${f2(a)}, so the marks are ${f2(m)} of 25.`);
    rows.push({ section: 'fq', label: 'Average assessment', values: { CAY: r2(a) } });
    return { rows, parts: { '-': r2(m) }, steps, RF, fqi, avg: a };
  },
  qar(v, r) {
    const c = {};
    Y3.forEach((rel, j) => { const x = v.fq[rel]; c[j + 1] = { 1: x.X ?? '', 2: x.Y ?? '', 3: r.RF?.[rel] ?? '', 4: r.fqi?.[rel] !== undefined ? f2(r.fqi[rel]) : '' }; });
    if (r.avg !== undefined) c[4] = { 1: f2(r.avg) };
    return { 51: { cells: c } };
  }
};

// ---------------------------------------------------------------- 5.3 Faculty cadre proportion (25)

export function cadreMarks(a) {
  if (!a.AF1 && !a.AF2) return 0;
  const m = (a.AF1 / a.RF1 + (a.AF2 / a.RF2) * 0.6 + (a.AF3 / a.RF3) * 0.4) * 12.5;
  return Math.min(25, m);
}

const s53 = {
  sections: [{
    key: 'cadre', title: 'Faculty cadre (Table 5.3.1)', store: 'C5', years: Y3,
    fields: [int('AF1', 'AF1 = Professors available'), int('AF2', 'AF2 = Associate Professors available'), int('AF3', 'AF3 = Assistant Professors available')]
  }],
  compute(v, ctx) {
    const rows = []; const steps = []; const R = {};
    for (const rel of Y3) {
      const x = v.cadre[rel]; const st = students(x);
      if (!st) continue;
      const RF = required(st.S);
      R[rel] = { RF1: RF / 9, RF2: (2 * RF) / 9, RF3: (6 * RF) / 9, AF1: x.AF1, AF2: x.AF2, AF3: x.AF3, ok: has(x.AF1, x.AF2, x.AF3) };
    }
    for (const k of ['RF1', 'RF2', 'RF3']) rows.push({ section: 'cadre', label: `${k} = ${k === 'RF1' ? '1/9' : k === 'RF2' ? '2/9' : '6/9'} × RF (required ${k === 'RF1' ? 'Professors' : k === 'RF2' ? 'Associate Professors' : 'Assistant Professors'})`, values: Object.fromEntries(Object.entries(R).map(([rel, x]) => [rel, r2(x[k])])) });
    const noS = Y3.filter((rel) => !R[rel]);
    if (noS.length) { steps.push(`Enter the students of ${noS.join(', ')} in 5.1 first: the required faculty are worked out from them.`); return { rows, parts: { '-': null }, steps, R }; }
    const need = Y3.filter((rel) => !R[rel].ok);
    if (need.length) { steps.push(`Enter AF1, AF2 and AF3 for ${need.map((rel) => `${rel} (${yr(ctx, 'cadre', rel)})`).join(', ')} to work out the marks.`); return { rows, parts: { '-': null }, steps, R }; }
    const A = Object.fromEntries(['RF1', 'AF1', 'RF2', 'AF2', 'RF3', 'AF3'].map((k) => [k, avg(Y3.map((rel) => R[rel][k]))]));
    const m = cadreMarks(A);
    steps.push(`Averages: RF1 = ${f2(A.RF1)}, AF1 = ${f2(A.AF1)}; RF2 = ${f2(A.RF2)}, AF2 = ${f2(A.AF2)}; RF3 = ${f2(A.RF3)}, AF3 = ${f2(A.AF3)}.`);
    steps.push(!A.AF1 && !A.AF2 ? 'AF1 and AF2 are both 0, so the marks are 0.'
      : `Marks = (AF1/RF1 + AF2/RF2 × 0.6 + AF3/RF3 × 0.4) × 12.5 = (${f2(A.AF1 / A.RF1)} + ${f2((A.AF2 / A.RF2) * 0.6)} + ${f2((A.AF3 / A.RF3) * 0.4)}) × 12.5 = ${f2((A.AF1 / A.RF1 + (A.AF2 / A.RF2) * 0.6 + (A.AF3 / A.RF3) * 0.4) * 12.5)}${m === 25 ? ', limited to 25' : ''}.`);
    return { rows, parts: { '-': r2(m) }, steps, R, A };
  },
  qar(v, r) {
    const c = {};
    Y3.forEach((rel, j) => { const x = r.R?.[rel]; if (x) c[j + 2] = { 1: f2(x.RF1), 2: x.AF1 ?? '', 3: f2(x.RF2), 4: x.AF2 ?? '', 5: f2(x.RF3), 6: x.AF3 ?? '' }; });
    if (r.A) c[5] = { 1: `RF1= ${f2(r.A.RF1)}`, 2: `AF1= ${f2(r.A.AF1)}`, 3: `RF2= ${f2(r.A.RF2)}`, 4: `AF2= ${f2(r.A.AF2)}`, 5: `RF3= ${f2(r.A.RF3)}`, 6: `AF3= ${f2(r.A.AF3)}` };
    return { 52: { cells: c } };
  }
};

// ---------------------------------------------------------------- 5.4 Visiting / adjunct faculty / professor of practice (10)

const Y4 = ['CAY', 'CAYm1', 'CAYm2', 'CAYm3'];
const hoursOf = (list) => (list || []).reduce((a, x) => a + (Number(x.hours) || 0), 0);
const s54 = {
  sections: [{
    key: 'vis', title: 'Visiting / adjunct faculty, professors of practice (part-time or hourly) (Table 5.4.1)', store: '5.4', years: Y4,
    list: { key: 'people', columns: [{ key: 'name', label: 'Name of the person' }, { key: 'org', label: 'Designation & organisation' }, { key: 'course', label: 'Course handled' }, { key: 'hours', label: 'No. of hours', type: 'int' }] }
  }],
  compute(v, ctx) {
    const hours = Object.fromEntries(Y4.map((rel) => [rel, hoursOf(v.vis[rel].people)]));
    const rows = [{ section: 'vis', label: 'Total hours', values: hours }, { section: 'vis', label: 'People', values: Object.fromEntries(Y4.map((rel) => [rel, (v.vis[rel].people || []).length])) }];
    const use = ['CAYm1', 'CAYm2', 'CAYm3'];
    if (!Y4.some((rel) => (v.vis[rel].people || []).length)) return { rows, parts: { A: null, B: null }, steps: ['List the visiting / adjunct faculty of each year (enter none if there were none, and give 0 marks below in your answer).'], hours };
    const a = use.some((rel) => (v.vis[rel].people || []).length) ? 1 : 0;
    const b = use.filter((rel) => hours[rel] >= 50).length * 3;
    return {
      rows, hours, parts: { A: a, B: b },
      steps: [`Part A: ${a ? 'visiting / adjunct faculty were engaged' : 'nobody was engaged in CAYm1–CAYm3'} → ${a} of 1.`,
        `Part B: 3 marks for each year with at least 50 hours: ${use.map((rel) => `${yr(ctx, 'vis', rel)} ${hours[rel]} h`).join(', ')} → ${b} of 9.`]
    };
  },
  qar(v, r, ctx) {
    const labels = Object.fromEntries(ctx.years.vis.map((y) => [y.rel, y.label]));
    const rows = [];
    for (const rel of ['CAY', 'CAYm1', 'CAYm2']) {
      rows.push({ span: `${rel} (${labels[rel]})` });
      const list = v.vis[rel].people || [];
      list.forEach((x, i) => rows.push([String(i + 1), x.name || '', x.org || '', x.course || '', x.hours || '']));
      if (!list.length) rows.push(['–', '', '', '', '']);
      rows.push(['', 'Total no. of hours:', '', '', String(hoursOf(list))]);
    }
    return { 53: { table: { head: ['S.N.', 'Name of the Person', 'Designation & Organization', 'Name of the Course', 'No. of hours handled'], rows } } };
  }
};

// ---------------------------------------------------------------- 5.5 Faculty retention (10)

const s55 = {
  sections: [{
    key: 'ret', title: 'Faculty retention (Table 5.5.1)', store: 'C5', years: Y4,
    fields: [
      int('AFd', 'AF = Faculty members available in the department'),
      int('A', 'A = With less than 1 year at this institute'), int('Bx', 'B = With 1 to 2 years at this institute'),
      int('Cx', 'C = With 2 to 3 years at this institute'), int('Dx', 'D = With 3 to 4 years at this institute'), int('Ex', 'E = With more than 4 years at this institute')
    ]
  }],
  compute(v, ctx) {
    const rows = []; const steps = []; const RF = {}; const FR = {};
    for (const rel of Y4) {
      const x = v.ret[rel]; const st = students(x);
      if (st) RF[rel] = required(st.DS);
      if (st && has(x.A, x.Bx, x.Cx, x.Dx, x.Ex) && RF[rel] > 0) FR[rel] = Math.min(10, ((z(x.Bx) + 2 * z(x.Cx) + 3 * z(x.Dx) + 4 * z(x.Ex)) / RF[rel]) * 2.5);
    }
    rows.push({ section: 'ret', label: 'RF = DS ÷ 20 (DS from 5.1)', values: RF });
    rows.push({ section: 'ret', label: 'FR = ((A×0 + B×1 + C×2 + D×3 + E×4) ÷ RF) × 2.5 (at most 10)', values: Object.fromEntries(Object.entries(FR).map(([k, x]) => [k, r2(x)])) });
    for (const rel of Y4) {
      const x = v.ret[rel];
      if (has(x.AFd, x.A, x.Bx, x.Cx, x.Dx, x.Ex) && z(x.A) + z(x.Bx) + z(x.Cx) + z(x.Dx) + z(x.Ex) !== z(x.AFd)) steps.push(`Check ${yr(ctx, 'ret', rel)}: A + B + C + D + E = ${z(x.A) + z(x.Bx) + z(x.Cx) + z(x.Dx) + z(x.Ex)}, but AF = ${x.AFd}.`);
    }
    const noS = Y3.filter((rel) => RF[rel] === undefined);
    if (noS.length) { steps.unshift(`Enter the students of ${noS.join(', ')} in 5.1 first: RF is worked out from them.`); return { rows, parts: { '-': null }, steps, RF, FR }; }
    const need = Y3.filter((rel) => FR[rel] === undefined);
    if (need.length) { steps.unshift(`Enter A, B, C, D and E for ${need.map((rel) => `${rel} (${yr(ctx, 'ret', rel)})`).join(', ')} to work out the marks.`); return { rows, parts: { '-': null }, steps, RF, FR }; }
    for (const rel of Y3) { const x = v.ret[rel]; steps.push(`FR ${yr(ctx, 'ret', rel)} = ((${x.Bx} + ${2 * x.Cx} + ${3 * x.Dx} + ${4 * x.Ex}) ÷ ${RF[rel]}) × 2.5 = ${f2(FR[rel])}`); }
    const a = Math.min(10, avg(Y3.map((rel) => FR[rel])));
    steps.push(`Average FR = (${Y3.map((rel) => f2(FR[rel])).join(' + ')}) ÷ 3 = ${f2(a)} of 10.`);
    rows.push({ section: 'ret', label: 'Average FR (CAY, CAYm1, CAYm2)', values: { CAY: r2(a) } });
    return { rows, parts: { '-': r2(a) }, steps, RF, FR, avg: a };
  },
  qar(v, r) {
    // the QAR's table has the columns CAYm1, CAYm2, CAYm3
    const c = {}; const cols = ['CAYm1', 'CAYm2', 'CAYm3'];
    const put = (row, fn) => { c[row] = Object.fromEntries(cols.map((rel, j) => [j + 1, fn(v.ret[rel], rel)])); };
    put(1, (_, rel) => r.RF?.[rel] ?? ''); put(2, (x) => x.AFd ?? ''); put(3, (x) => x.A ?? ''); put(4, (x) => x.Bx ?? '');
    put(5, (x) => x.Cx ?? ''); put(6, (x) => x.Dx ?? ''); put(7, (x) => x.Ex ?? ''); put(8, (_, rel) => (r.FR?.[rel] !== undefined ? f2(r.FR[rel]) : ''));
    return { 54: { cells: c } };
  }
};

export const C5 = { '5.1': s51, '5.2': s52, '5.3': s53, '5.4': s54, '5.5': s55 };

// ---------------------------------------------------------------- numbers from the faculty profiles (for the CAY)

/** Count the department's faculty from their profiles, on a given date. Fills the CAY column on request. */
export function profileCounts(users, asOf = new Date()) {
  // For a past year: only those who had joined by then and not yet left; the degree and the designation they held then
  // (a Ph.D. awarded later counts as M.Tech / M.E.; a designation given later counts as the one at joining).
  const active = users.filter((u) => (!u.joiningDate || new Date(u.joiningDate) <= asOf)
    && (u.nbaProfile?.leftOn ? new Date(u.nbaProfile.leftOn) > asOf : u.isActive !== false)
    && !(u.nbaProfile?.association === 'Contractual' && u.nbaProfile?.contractType === 'Part time'));
  const years = (u) => (u.joiningDate ? (asOf - new Date(u.joiningDate)) / (365.25 * 86400e3) : null);
  const deg = (u) => {
    const d = u.nbaProfile?.highestDegree || (u.hasPhD ? 'Ph.D.' : '');
    return d === 'Ph.D.' && u.nbaProfile?.phdOn && new Date(u.nbaProfile.phdOn) > asOf ? 'M.Tech / M.E.' : d;
  };
  const later = (u) => u.nbaProfile?.designatedOn && new Date(u.nbaProfile.designatedOn) > asOf;
  const cadre = (u) => (later(u) ? (u.nbaProfile?.designationAtJoining || '') : u.designation);
  const band = (lo, hi) => active.filter((u) => { const y = years(u); return y !== null && y >= lo && y < hi; }).length;
  return {
    DF: active.length, FF: active.filter((u) => u.nbaProfile?.firstYearOnly).length,
    PoP: active.filter((u) => cadre(u) === 'Professor of Practice').length,
    X: active.filter((u) => deg(u) === 'Ph.D.').length, Y: active.filter((u) => deg(u) === 'M.Tech / M.E.').length,
    AF1: active.filter((u) => cadre(u) === 'Professor').length, AF2: active.filter((u) => cadre(u) === 'Associate Professor').length,
    AF3: active.filter((u) => cadre(u) === 'Assistant Professor').length,
    AFd: active.length, A: band(0, 1), Bx: band(1, 2), Cx: band(2, 3), Dx: band(3, 4), Ex: band(4, 200),
    missing: active.filter((u) => !u.joiningDate || !deg(u) || (later(u) && !u.nbaProfile?.designationAtJoining)).map((u) => u.name)
  };
}

/** SAR Table 5A / QAR table 49, from the faculty profiles. */
export function facultyTable(users, asOf = new Date()) {
  const d = (x) => (x ? new Date(x).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
  const yrs = (u) => (u.joiningDate ? ((asOf - new Date(u.joiningDate)) / (365.25 * 86400e3)).toFixed(1) : '');
  const rows = users.map((u, i) => {
    const p = u.nbaProfile || {};
    const left = p.leftOn && new Date(p.leftOn) <= asOf;
    return [String(i + 1), u.name, p.pan || '', p.apaarId || '', p.highestDegree || (u.hasPhD ? 'Ph.D.' : u.qualification || ''), p.university || '', p.specialization || '',
      d(u.joiningDate), yrs(u), p.designationAtJoining || '', u.designation || '', d(p.designatedOn), p.association || '', p.association === 'Contractual' ? p.contractType || '' : '',
      left ? 'N' : 'Y', left ? d(p.leftOn) : ''];
  });
  return {
    head: ['S.N.', 'Name of the Faculty', 'PAN No.', 'APAAR faculty ID (if any)', 'Highest degree', 'University', 'Area of Specialization', 'Date of Joining in this Institution', 'Experience in years in current institute',
      'Designation at Time of Joining', 'Present Designation', 'Date Designated as Professor / Associate Professor', 'Nature of Association (Regular / Contract)', 'If contractual: full time / part time', 'Currently Associated (Y/N)', 'Date of Leaving (if any)'],
    rows: rows.length ? rows : [['–', ...Array(15).fill('')]]
  };
}
