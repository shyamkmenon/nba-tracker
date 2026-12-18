// Assessments of a course file (ported from public/course/assess.php, assessment.php and app/lib/Assessments.php).
// Pure: no database. Shapes:
//   item:   { _id, qno, optionNo, csvHeader, maxMarks, group: 'A'..'F' | null, cos: [coNo] }
//   groups: [{ label, answerCount }]
//   row (form): { key, id, header, qno, option, cos, max, group, include, remove }
import { option } from './lmsReader.js';
import { assessmentSummary, assessmentMaxTotal } from './attainmentRun.js';
import { itemLeaves } from './checklist.js';
import { phpInt } from './offerings.js';
import { ptrim, toFloat, num } from './php.js';

export const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F'];
export const A_STATUS = { draft: ['Not set up', 'not_started'], configured: ['Questions set, no marks', 'in_progress'], marks_loaded: ['Marks loaded', 'submitted'], verified: ['Checked', 'approved'] };

/** The question rows of a form (assessment.php form_rows). */
export function formRows(list) {
  return (list || []).map((r, i) => {
    const qno = String(r.qno ?? '').replace(/\s+/g, '').toLowerCase();
    const opt = ptrim(String(r.option ?? ''));
    return {
      key: String(r.key ?? i),
      id: r.id ? String(r.id) : '',
      header: String(r.header ?? ''),
      qno,
      option: opt !== '' ? opt : option(qno),
      cos: [...new Set((r.cos || []).map(phpInt))],
      max: toFloat(r.max),
      group: GROUPS.includes(r.group) ? r.group : '',
      include: Boolean(r.include),
      remove: Boolean(r.remove)
    };
  });
}

/** How many options students answer in each choice group (form_answers). */
export function formAnswers(g) {
  return Object.fromEntries(GROUPS.map((x) => [x, Math.max(1, phpInt(g?.[x] ?? 1))]));
}

/** Problems that must be fixed before saving (validate_rows). */
export function validateRows(rows, coCount, answers, allowedCos = null) {
  const err = []; const seen = new Set(); const opts = {};
  for (const r of rows) {
    if (!r.include || r.remove) continue;
    const name = r.qno !== '' ? `Q${r.qno}` : (r.header || 'a question');
    if (r.qno === '') err.push(`A question number is missing (${name}).`);
    else if (seen.has(r.qno)) err.push(`Question ${r.qno} appears twice.`);
    seen.add(r.qno);
    if (!r.cos.length) err.push(`${name}: choose at least one CO.`);
    for (const c of r.cos) if (c < 1 || c > coCount) err.push(`${name}: CO${c} does not exist in this course (it has ${coCount} COs).`);
    if (allowedCos) for (const c of r.cos) if (c >= 1 && c <= coCount && !allowedCos.includes(c)) err.push(`${name}: CO${c} is not one of the COs fixed for this assessment (${allowedCos.map((x) => `CO${x}`).join(', ')}).`);
    if (r.max <= 0) err.push(`${name}: enter the maximum mark.`);
    if (r.group !== '') (opts[r.group] = opts[r.group] || new Set()).add(r.option);
  }
  for (const [g, o] of Object.entries(opts)) {
    if (o.size < 2) err.push(`Choice group ${g} has only one question option (${[...o].join(', ')}). A choice group needs at least two, e.g. Q7 and Q8.`);
    else if (answers[g] >= o.size) err.push(`Choice group ${g}: students answer ${answers[g]} of ${o.size} options, so it is not a choice. Lower the "answer" number.`);
  }
  return [...new Set(err)];
}

/**
 * The new question list (save_items) for one scope: the common paper (division null) or one division's own questions.
 * Existing items of that scope keep their id (and so their marks); rows with an id that are removed or not used are
 * dropped; items of the scope not in the form stay, at the end. Items of other scopes are not touched.
 * newId() makes ids for new items. Returns { items, groups, maxTotal, colToItem: { rowKey: itemId } }.
 */
export function buildItems(existing, rows, answers, newId, division = null, existingGroups = []) {
  const inScope = (it) => (it.division ?? null) === division;
  const used = [...new Set(rows.filter((r) => r.include && !r.remove && r.group).map((r) => r.group))];
  const groups = [...(existingGroups || []).filter((g) => (g.division ?? null) !== division), ...used.map((g) => ({ label: g, answerCount: answers[g], division }))];
  const scoped = (existing || []).filter(inScope);
  const byId = new Map(scoped.map((it) => [String(it._id), it]));
  const items = (existing || []).filter((it) => !inScope(it)); const colToItem = {}; const touched = new Set();
  for (const r of rows) {
    if (r.id && (r.remove || !r.include)) { touched.add(r.id); continue; }
    if (!r.include || r.remove) continue;
    const old = r.id ? byId.get(r.id) : null;
    const id = old ? old._id : newId();
    if (old) touched.add(r.id);
    items.push({ _id: id, qno: r.qno, optionNo: r.option, csvHeader: r.header || old?.csvHeader || null, maxMarks: r.max, group: r.group || null, cos: r.cos, division });
    colToItem[r.key] = String(id);
  }
  for (const it of scoped) if (!touched.has(String(it._id))) items.push({ ...it, group: it.group && used.includes(it.group) ? it.group : null });
  const flat = rows.filter((r) => r.include && !r.remove).map((r) => ({ max: r.max, group: r.group, option: r.option }));
  return { items, groups, maxTotal: assessmentMaxTotal(flat, answers), colToItem };
}

/** The questions a division answers: the common paper and its own questions. */
export const scopeItems = (items, div) => (items || []).filter((it) => (it.division ?? null) === null || it.division === div);
/** The questions of one scope only (null = the common paper). */
export const ownItems = (items, div) => (items || []).filter((it) => (it.division ?? null) === (div ?? null));
/** The choice-group answer counts of one scope, as the form shows them. */
export const scopeAnswers = (groups, div) => Object.fromEntries((groups || []).filter((g) => (g.division ?? null) === (div ?? null)).map((g) => [g.label, g.answerCount]));

/** Items in the shape of the attainment engine. */
export function engineItems(items, groups) {
  // a choice group belongs to one scope: group A of division A is not group A of division B
  const key = (label, div) => `${div ?? ''}:${label}`;
  const ans = Object.fromEntries((groups || []).map((g) => [key(g.label, g.division ?? null), g.answerCount]));
  return items.map((it) => ({ id: String(it._id), option_no: it.optionNo, choice_group_id: it.group ? key(it.group, it.division ?? null) : null, answer_count: it.group ? ans[key(it.group, it.division ?? null)] ?? 1 : null, max_marks: it.maxMarks, cos: it.cos, co_weights: it.coWeights || null }));
}

/** Steps 1 and 2 for one assessment: marks = [{ itemId: mark | null }] one per student. */
export const summaryOf = (items, groups, marks, coCount, rules) => assessmentSummary(engineItems(items, groups), marks, coCount, rules);

/** How a new assessment's questions are set: repeating tools (assignments) per division, others one common paper. */
export const defaultMode = (leaf) => (leaf.multiple ? 'division' : 'common');

/** Name of a new assessment: the one given, else "Assignment 3" (repeating tools) or the tool's name. */
export function newAssessmentName(given, leaf, count) {
  const g = ptrim(String(given ?? ''));
  if (g) return g;
  return leaf.multiple ? `${leaf.label.replace(/s$/, '')} ${count + 1}` : leaf.label;
}

/**
 * Tools that do not yet reach their minimum number (tool_shortfalls).
 * assessments: [{ componentKey, items: [...], uploads: [{ division }] }]; letters: all divisions.
 * div given: assessments with marks of that division; null: with marks of every division; setupOnly: with questions.
 */
export function toolShortfalls(template, assessments, letters, div = null, setupOnly = false) {
  const out = [];
  for (const l of itemLeaves(template)) {
    const min = phpInt(l.min ?? 1);
    if (min <= 0) continue;
    let have = 0;
    for (const a of assessments.filter((x) => x.componentKey === l.key)) {
      if (setupOnly) { if (a.mode === 'division' ? (a.cos || []).length : (a.items || []).length) have++; continue; }
      const done = (a.uploads || []).map((u) => String(u.division));
      if (div !== null ? done.includes(div) : letters.every((x) => done.includes(x))) have++;
    }
    if (have < min) {
      const what = setupOnly ? 'with questions set up' : (div !== null ? `with marks of division ${div}` : 'with marks of every division');
      out.push(`${l.label}: ${min > 1 ? `at least ${min} needed` : 'needed'} ${what}, found ${have}.`);
    }
  }
  return out;
}

/** Question rows offered from an LMS file (the preview's "define" table). */
export function previewRows(parsed, coCount, allowedCos = null) {
  return Object.entries(parsed.questions).map(([col, q]) => ({
    key: col, id: '', header: q.label, qno: q.qno, option: q.option, cos: q.cos.filter((c) => c <= coCount && (!allowedCos || allowedCos.includes(c))),
    max: toFloat(q.max ?? 0), group: parsed.suggest?.[col] ?? '', include: true, remove: false
  }));
}

/** Column of the file guessed for each existing question: same question number (Q and spaces ignored). */
export function guessMap(items, parsed) {
  const norm = (s) => String(s ?? '').replace(/^q|\s+/gi, '').toLowerCase();
  const map = {};
  for (const it of items) {
    map[String(it._id)] = '';
    for (const [col, q] of Object.entries(parsed.questions)) if (norm(q.qno) === norm(it.qno)) { map[String(it._id)] = col; break; }
  }
  return map;
}

/** Check a "match" form: { itemId: column }. Returns { colToItem, errors }. */
export function checkMap(items, parsed, map) {
  const ids = new Set(items.map((it) => String(it._id)));
  const colToItem = {};
  for (const [itemId, col] of Object.entries(map || {})) {
    if (col !== '' && col !== null && col !== undefined && ids.has(itemId) && parsed.questions[String(col)]) colToItem[String(col)] = itemId;
  }
  const errors = [];
  if (!Object.keys(colToItem).length) errors.push('Match at least one column of the file to a question.');
  const picked = Object.values(map || {}).filter((c) => c !== '' && c !== null && c !== undefined).map(String);
  if (picked.length !== new Set(picked).size) errors.push('Two questions are matched to the same column. Each column can fill one question.');
  return { colToItem, errors };
}

/** Register number used for a student of an LMS file (no number: by name). */
export const regOf = (s) => (s.reg_no !== '' ? s.reg_no : `NAME-${s.name.toUpperCase()}`).trim().toUpperCase();

// ------------------------------------------------------------------ blank marks CSV (assessment.php ?template=1)

/** One CSV line as PHP fputcsv() writes it (comma, double quotes). */
export function csvLine(fields) {
  return `${fields.map((f) => {
    const s = String(f ?? '');
    return /[,"\\\n\r\t ]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')}\n`;
}

export function templateCsv(items, students) {
  const head = ['Register No', 'Student Name', ...items.map((i) => `${/^\d/.test(i.qno) ? 'Q' : ''}${i.qno.toUpperCase()} (${i.cos.map((c) => `CO${c}`).join(',')}) [${num(i.maxMarks)}]`)];
  return `﻿${csvLine(head)}${students.map((s) => csvLine([s.regNo, s.name, ...items.map(() => '')])).join('')}`;
}

export const templateFilename = (code, name, div, multi) => `${`${code}_${name}${multi ? `_div${div}` : ''}`.replace(/[^\w.-]+/g, '_')}_marks.csv`;
