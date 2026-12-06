// QAR evaluation sheet — the calculation, shared by the server (saving, Word report) and the web page (live marks).
// Pure JavaScript, no imports.
//
// The sheet (data/qar_evaluation.json): criteria → items (a group heading, or a sub-criterion with parts A, B, C …).
// Each sub-criterion keeps records (documents) to be checked: per part, or one list shared by all parts.
//   kind "a" (document-based): marks of a part = its maximum × (records ticked ÷ records of its list), rounded to 0.5.
//   kind "e" (formula / band):  the evaluator types the marks of each part.
// The evaluator may type a mark over a calculated one. An unticked record is "not available" and needs a reason;
// the reasons (and the evaluator's own remarks) make the "Observations of Evaluators" of the sub-criterion.
// Grade of a criterion from its % of maximum marks: Y ≥ 75, C 60–75, W 40–60, D < 40 (or the evaluator's override).
//
// The evaluation is one "state" object (as in the design):
//   c:<block>|<j> = true (record ticked)   r:<block>|<j> = reason (not available)   o:<block> = evaluator's remarks
//   v:<no>|<A>    = typed marks of a part   g:<crit> = grade override               m:<field> = audit details
// <block> = "<no>|A" (records of part A) or "<no>|S" (records shared by all parts).

export const r05 = (n) => Math.round(n * 2) / 2;
export const fmt = (n) => (Math.round(n * 100) / 100).toString();
export const gradeOf = (pct) => (pct >= 75 ? 'Y' : pct >= 60 ? 'C' : pct >= 40 ? 'W' : 'D');
export const GRADE_TEXT = { Y: 'Complied', C: 'Concern', W: 'Weakness', D: 'Deficiency' };
const L = (i) => String.fromCharCode(65 + i);

export const META_FIELDS = [
  ['auditee', 'Name of Auditee'], ['prog', 'Program / Degree'], ['date', 'Date of Audit'], ['dept', 'Department'],
  ['from', 'Reporting period from'], ['to', 'Reporting period to'], ['ay', 'Academic Year and Semester'],
  ['aud1', 'Auditor 1 Name'], ['aud2', 'Auditor 2 Name']
];

/** The sheet with blocks and part keys worked out (a copy; the input is not changed). */
export function prepare(criteria) {
  return criteria.map((c) => ({
    ...c,
    items: c.items.map((it) => {
      if (it.group) return { ...it };
      const blocks = it.shared
        ? [{ id: `${it.no}|S`, p: it.p || [], records: it.records || [], label: 'this sub-criterion' }]
        : it.parts.map((p, i) => ({ id: `${it.no}|${L(i)}`, p: p.p || [], records: p.records || [], label: it.parts.length > 1 ? `part ${L(i)}` : 'this sub-criterion' }));
      const parts = it.parts.map((p, i) => ({ ...p, key: `${it.no}|${L(i)}`, letter: L(i), block: it.shared ? blocks[0].id : blocks[i].id }));
      return { ...it, blocks, parts };
    })
  }));
}

/** The observation text of a sub-criterion: the records not available (with reasons) and the remarks. */
export function observationLines(it, state) {
  const lines = [];
  for (const b of it.blocks) {
    const gaps = b.records.map((r, j) => [r, Boolean(state[`c:${b.id}|${j}`]), String(state[`r:${b.id}|${j}`] || '').trim()]).filter((x) => !x[1]);
    const pre = it.blocks.length > 1 ? `${b.id.split('|')[1]}. ` : '';
    if (gaps.length) lines.push(`${pre}Not available: ${gaps.map(([r, , w]) => `${r} (${w || 'reason not given'})`).join('; ')}.`);
    const rm = String(state[`o:${b.id}`] || '').trim();
    if (rm) lines.push(pre + rm);
  }
  return lines.length ? lines : ['All records available.'];
}

/**
 * Everything worked out from the state.
 * Returns { criteria: [{ crit, title, max, got, pct, grade, autoGrade, override, have, miss, noReason, todo,
 *   items: [{ group, no, title, max, kind, tot, pending, parts: [{ key, letter, text, marks, auto, val, typed }],
 *             blocks: [{ id, label, p, total, ticked, gaps: [[record, reason]] }], observation: [lines] }] }],
 *   max, got, pct, have, miss, noReason, todo }
 */
export function evaluate(prepared, state = {}) {
  const G = { max: 0, got: 0, have: 0, miss: 0, noReason: 0, todo: 0 };
  const criteria = prepared.map((c) => {
    const C = { got: 0, have: 0, miss: 0, noReason: 0, todo: 0 };
    const items = c.items.map((it) => {
      if (it.group) return { group: true, no: it.no, title: it.title, max: it.max, tot: 0 };
      const blocks = it.blocks.map((b) => {
        let ticked = 0; const gaps = [];
        b.records.forEach((r, j) => {
          if (state[`c:${b.id}|${j}`]) ticked++;
          else { const why = String(state[`r:${b.id}|${j}`] || '').trim(); gaps.push([r, why]); if (!why) C.noReason++; }
        });
        C.have += ticked; C.miss += gaps.length;
        return { id: b.id, label: b.label, p: b.p, total: b.records.length, ticked, frac: b.records.length ? ticked / b.records.length : 0, gaps };
      });
      const byId = new Map(blocks.map((b) => [b.id, b]));
      let tot = 0; let pending = 0;
      const parts = it.parts.map((p) => {
        const auto = it.kind === 'a' ? r05(p.marks * byId.get(p.block).frac) : null;
        const typedRaw = state[`v:${p.key}`];
        const typed = typedRaw === undefined || typedRaw === null || typedRaw === '' ? undefined : Math.max(0, Math.min(p.marks, Number(typedRaw)));
        const val = typed !== undefined && !Number.isNaN(typed) ? typed : auto;
        if (val === null) pending++; else tot += val;
        return { key: p.key, letter: p.letter, text: p.text, marks: p.marks, auto, val, typed: typed !== undefined };
      });
      C.todo += pending; C.got += tot;
      return { group: false, no: it.no, title: it.title, max: it.max, kind: it.kind, src: it.src, tot, pending, parts, blocks, observation: observationLines(it, state) };
    });
    // group totals (e.g. 1.1 = 1.1.1 + 1.1.2 …)
    for (const g of items.filter((x) => x.group)) g.tot = items.filter((x) => !x.group && x.no.startsWith(`${g.no}.`)).reduce((a, x) => a + x.tot, 0);
    const pct = c.max ? (C.got / c.max) * 100 : 0;
    const autoGrade = gradeOf(pct);
    const override = state[`g:${c.crit}`] || '';
    G.max += c.max; G.got += C.got; G.have += C.have; G.miss += C.miss; G.noReason += C.noReason; G.todo += C.todo;
    return { crit: c.crit, title: c.title, max: c.max, got: C.got, pct, grade: override || autoGrade, autoGrade, override, have: C.have, miss: C.miss, noReason: C.noReason, todo: C.todo, items };
  });
  return { criteria, ...G, pct: G.max ? (G.got / G.max) * 100 : 0 };
}

/** What still stops the evaluation from being finalised ([] = nothing). */
export function finaliseProblems(result, state) {
  const p = [];
  if (result.todo) p.push(`${result.todo} mark(s) still to enter (formula / band parts).`);
  if (result.noReason) p.push(`${result.noReason} record(s) not available without a reason.`);
  if (!String(state['m:date'] || '').trim()) p.push('Enter the date of audit (Front Page).');
  if (!String(state['m:aud1'] || '').trim()) p.push('Enter the name of auditor 1 (Front Page).');
  return p;
}

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Which Document Tracker record (data/nba_records.json) each record of the sheet is: matched by name within the
 * Document Tracker section of the item (src). Returns Map "<block>|<j>" → tracker key.
 */
export function matchRecordKeys(prepared, trackerSections) {
  const bySec = new Map(trackerSections.map((s) => [s.no, s.rows.flatMap((r) => r.records)]));
  const out = new Map();
  for (const c of prepared) {
    for (const it of c.items) {
      if (it.group) continue;
      const pool = bySec.get(it.src) || [];
      for (const b of it.blocks) {
        b.records.forEach((name, j) => {
          const hit = pool.find((x) => norm(x.name) === norm(name));
          if (hit) out.set(`${b.id}|${j}`, hit.key);
        });
      }
    }
  }
  return out;
}

/**
 * The department's status of each record of the sheet (from the criterion workspaces, R3):
 * Map "<block>|<j>" → { status: 'available' | 'not_available' | '', reason }.
 */
export function departmentStatus(prepared, trackerSections, states) {
  const out = new Map();
  for (const [k, key] of matchRecordKeys(prepared, trackerSections)) {
    const st = states[key];
    out.set(k, { status: st?.status || '', reason: st?.reason || '' });
  }
  return out;
}

/**
 * The evaluation as a reflection of the workspaces: every record the evaluator has not decided yet (no tick and no
 * untick saved) takes the department's status — Available → ticked; Not available → unticked, with the department's
 * remark as the reason. What the evaluator decided is kept.
 */
export function applyDepartment(state, deptStatus) {
  const out = { ...state };
  for (const [k, d] of deptStatus) {
    if (Object.prototype.hasOwnProperty.call(out, `c:${k}`)) continue;
    if (d.status === 'available') out[`c:${k}`] = true;
    else if (d.status === 'not_available') {
      out[`c:${k}`] = false;
      if (!String(out[`r:${k}`] || '').trim() && d.reason) out[`r:${k}`] = `As per department: ${d.reason}`;
    }
  }
  return out;
}

/**
 * Ticks and reasons proposed from the department's Document status, for every record (replacing the evaluator's
 * ticks): Available → ticked; Not available → its reason. Returns { set, matched, total }.
 */
export function proposeFromRecords(prepared, trackerSections, states) {
  const set = {}; let matched = 0; let total = 0;
  for (const c of prepared) for (const it of c.items) if (!it.group) for (const b of it.blocks) total += b.records.length;
  for (const [k, d] of departmentStatus(prepared, trackerSections, states)) {
    if (!d.status) continue;
    matched++;
    if (d.status === 'available') set[`c:${k}`] = true;
    else { set[`c:${k}`] = false; if (d.reason) set[`r:${k}`] = `As per department: ${d.reason}`; }
  }
  return { set, matched, total };
}

/** Keep only the keys the sheet knows (and sensible values), so a saved state cannot grow without limit. */
export function cleanState(prepared, state) {
  const ok = new Set(); const parts = new Map(); const crits = new Set();
  for (const c of prepared) {
    crits.add(String(c.crit));
    for (const it of c.items) {
      if (it.group) continue;
      for (const b of it.blocks) { ok.add(`o:${b.id}`); b.records.forEach((_, j) => { ok.add(`c:${b.id}|${j}`); ok.add(`r:${b.id}|${j}`); }); }
      for (const p of it.parts) parts.set(`v:${p.key}`, p.marks);
    }
  }
  const out = {};
  for (const [k, v] of Object.entries(state || {})) {
    if (k.startsWith('c:') && ok.has(k)) out[k] = Boolean(v);
    else if ((k.startsWith('r:') || k.startsWith('o:')) && ok.has(k) && String(v).trim()) out[k] = String(v).slice(0, 3000);
    else if (parts.has(k) && v !== '' && v !== null && !Number.isNaN(Number(v))) out[k] = Math.max(0, Math.min(parts.get(k), Math.round(Number(v) * 2) / 2));
    else if (k.startsWith('g:') && crits.has(k.slice(2)) && ['Y', 'C', 'W', 'D'].includes(v)) out[k] = v;
    else if (k.startsWith('m:') && META_FIELDS.some(([f]) => `m:${f}` === k)) out[k] = String(v ?? '').slice(0, 300);
  }
  return out;
}
