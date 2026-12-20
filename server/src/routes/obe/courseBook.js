// The complete course file in one click (mounted at /api/obe/offerings/:oid):
//   GET    /book?format=pdf|docx   the course file: facing sheet, index, statements, outcomes, course details, COs,
//                                  syllabus, mapping, course plans, tools and weights, every assessment with its marks
//                                  per division, internal marks, university result, exit survey, attainment, gaps, appendix
//   GET    /book/appendix          the appendix documents
//   POST   /book/appendix          add one (PDF, with a title): the coordinator and the division faculty
//   DELETE /book/appendix/:docId   remove one: its uploader or the coordinator
// Common parts appear once; division parts (plans, marks, internal marks) once per division, in division order.
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { Assessment, Mark, AttainmentRun, ImprovementAction, YearStatements, Department, User, UniversityResult, CourseDocument, Course, Institution } from '../../models/index.js';
import { asyncHandler, httpError } from '../../middleware/common.js';
import { load, lettersOf, logAction, refresh } from './course.js';
import { weightRows } from './assess.js';
import { sheet as internalSheet } from './rubric.js';
import { classList, uniSummaryOf, surveySummaryOf, surveyTools, finalRuns } from './results.js';
import { resultInputs } from '../../services/obe/checklist.js';
import { mappingReport } from '../../services/obe/courseFile.js';
import { attainmentTables, divisionComparison } from '../../services/obe/attainmentBuild.js';
import { METHODS, finalMark, setOf } from '../../services/obe/rubric.js';
import { scopeItems, summaryOf } from '../../services/obe/assessments.js';
import { outcomesFor } from '../../services/obe/deptOutcomes.js';
import { letterSort } from '../../services/obe/offerings.js';
import { pdfProblem, safeName } from '../../services/obe/documents.js';
import { saveFile, openFile } from '../../services/storage.js';
import { templateLeaves } from '../../services/obe/toolTree.js';
import { renderBookPdf } from '../../services/obe/bookPdf.js';
import { renderBookDocx } from '../../services/obe/bookDocx.js';
import { exportLogo } from '../../services/branding.js';

const router = Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } });
const S = (x) => String(x?._id ?? x ?? '');
const isId = (x) => mongoose.isValidObjectId(x);

const c = (t, cl = '') => ({ t: t === null || t === undefined ? '' : String(t), c: cl });
const n2 = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '–' : String(Math.round(Number(v) * 100) / 100));
const lv = (v) => c(v === null || v === undefined ? '–' : n2(v), v === null || v === undefined ? '' : `val v${Math.max(1, Math.min(3, Math.round(Number(v)))) || ''}`.trim());
const lines = (t) => String(t || '').split(/\r?\n/).map((x) => x.replace(/^\s*[-•*\d.)]+\s*/, '').trim()).filter(Boolean);
const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/** The stored file as a Buffer. */
const fileBuffer = (id) => new Promise((resolve, reject) => {
  const chunks = [];
  openFile(id, 'coursefiles').on('data', (d) => chunks.push(d)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
});
const currentDoc = (offId, docType, division = null) => CourseDocument.findOne({ offering: offId, docType, division, isCurrent: true }).sort({ versionNo: -1 }).lean();

// ------------------------------------------------------------------ the book model

async function buildBook(ctx) {
  const { off, rules } = ctx;
  const letters = lettersOf(off); const multi = letters.length > 1;
  const year = off.academicYear?.label || '';
  const course = off.course || {};
  const facultyOf = Object.fromEntries(off.divisions.map((d) => [d.letter, d.faculty]));
  const divTitle = (l) => (multi ? `Division ${l}${facultyOf[l]?.name ? ` (${facultyOf[l].name})` : ''}` : '');
  if (ctx.cos.length) await refresh(ctx);

  // people and departments
  const peopleIds = [...new Set([...off.divisions.map((d) => S(d.faculty)).filter(Boolean), S(off.coordinator)].filter(Boolean))];
  const people = await User.find({ _id: { $in: peopleIds } }).select('name designation departmentRef').lean();
  const courseDoc = await Course.findById(course._id).select('department').lean();
  const deptIds = [...new Set([S(off.department), S(courseDoc?.department), ...people.map((p) => S(p.departmentRef))].filter(Boolean))];
  const depts = Object.fromEntries((await Department.find({ _id: { $in: deptIds } }).select('code name vision mission').lean()).map((d) => [S(d._id), d]));
  const dept = depts[S(off.department)] || {};
  const handling = {};
  for (const l of letters) {
    const f = facultyOf[l]; if (!f) continue;
    const p = people.find((x) => S(x._id) === S(f)); const dn = depts[S(p?.departmentRef)]?.name || 'Other department';
    ((handling[dn] = handling[dn] || {})[p?.name || f.name] = handling[dn][p?.name || f.name] || []).push(l);
  }
  const handlingText = Object.entries(handling).map(([dn, ppl]) => `${dn}: ${Object.entries(ppl).map(([n, ls]) => (multi ? `${n} (${ls.join(', ')})` : n)).join(', ')}`).join('\n') || '–';
  const coord = off.coordinator ? `${off.coordinator.name}${off.coordinator.designation ? `, ${off.coordinator.designation}` : ''}` : '–';
  const ltpc = [course.L, course.T, course.P, course.R].every((v) => v === null || v === undefined) ? (course.ltpc || '') : [course.L, course.T, course.P, course.R].map((v) => v ?? 0).join('-');

  const facing = {
    institution: ctx.institutionName, logo: await exportLogo(), address: '', department: dept.name || '', code: course.code || '', name: course.name || '', year, semester: off.semesterNo,
    rows: [
      ['Course code', course.code || ''], ['Course name', course.name || ''],
      ['Course category', off.category?.name || ''], ['Course type', course.courseType ? `${course.courseType.code} – ${course.courseType.name}` : '–'],
      ['L-T-P-R / Credits', `${ltpc || '–'}${course.credits != null ? ` / ${course.credits}` : ''}`],
      ['Offering department', depts[S(courseDoc?.department)]?.name || dept.name || ''],
      ['Handling department and faculty', handlingText],
      ['Course coordinator', coord],
      ['Batch', off.batch || '–'], ['Semester / academic year', `S${off.semesterNo} / ${year}`],
      ['Divisions', letters.map((l) => `${l}${facultyOf[l]?.name ? ` – ${facultyOf[l].name}` : ''}`).join('\n') || '–'],
      ['Scheme', course.scheme?.name || '–']
    ],
    signs: ['Course coordinator', 'Programme coordinator', 'Head of the Department']
  };

  const parts = [];
  let no = 0;
  const top = (title, blocks = [], o = {}) => { no++; const p = { no: String(no), title, level: 1, blocks, ...o }; parts.push(p); return p; };
  let sub = 0;
  const child = (title, blocks = [], o = {}) => { sub++; const p = { no: `${no}.${sub}`, title, level: 2, blocks, ...o }; parts.push(p); return p; };
  const begin = (title, blocks = [], o = {}) => { sub = 0; return top(title, blocks, o); };
  const attach = async (doc) => (doc ? { pdf: await fileBuffer(doc.storageId).catch(() => null) } : { missing: true, blocks: [{ type: 'p', text: 'Not uploaded yet.', italic: true, muted: true }] });

  // 1–5: statements of the institute and the department (the year's statements when the department has them)
  const ys = await YearStatements.findOne({ department: off.department, cay: year }).lean();
  const ver = await outcomesFor(off.department, off.outcomeSet, year);
  const inst = await Institution.findOne({ key: 'main' }).select('vision mission address').lean();
  const instVision = ys?.instVision || inst?.vision || ''; const instMission = ys?.instMission || inst?.mission || '';
  facing.address = inst?.address || '';
  begin('Vision and Mission of the Institute', [{ type: 'h', text: 'Vision' }, { type: 'p', text: instVision || '–' }, { type: 'h', text: 'Mission' }, ...(lines(instMission).length ? [{ type: 'list', items: lines(instMission) }] : [{ type: 'p', text: '–' }])]);
  // a first-year / basic sciences department has no vision, mission, PEOs or PSOs of its own
  if (!ctx.noOutcomes) begin('Vision and Mission of the Department', [{ type: 'h', text: 'Vision' }, { type: 'p', text: ys?.deptVision || dept.vision || '–' }, { type: 'h', text: 'Mission' }, ...(lines(ys?.deptMission || dept.mission).length ? [{ type: 'list', items: lines(ys?.deptMission || dept.mission) }] : [{ type: 'p', text: '–' }])]);
  const peos = ys?.peos?.length ? ys.peos : (ver?.outcomes || []).filter((o) => o.type === 'PEO').sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (!ctx.noOutcomes) begin('Programme Educational Objectives (PEOs)', [peos.length ? { type: 'table', head: ['PEO', 'Statement'], rows: peos.map((p) => [c(p.code, 'co'), c(p.statement, 'txt')]) } : { type: 'p', text: '–' }]);
  const pos = ctx.tree.filter((o) => o.type === 'PO'); const psos = ctx.tree.filter((o) => o.type === 'PSO');
  begin('Programme Outcomes (POs)', [{ type: 'table', head: ['PO', 'Outcome', 'Statement'], rows: pos.map((p) => [c(p.code, 'co'), c(p.title, 'txt'), c(p.statement, 'txt')]) }]);
  if (!ctx.noOutcomes) begin('Programme Specific Outcomes (PSOs)', [psos.length ? { type: 'table', head: ['PSO', 'Statement'], rows: psos.map((p) => [c(p.code, 'co'), c(p.title ? `${p.title}: ${p.statement}` : p.statement, 'txt')]) } : { type: 'p', text: '–' }]);

  // 6–7: the course and its outcomes
  begin('Course Details', [{ type: 'kv', rows: [
    ...facing.rows,
    ['Contact hours per week', course.hoursPerWeek ?? '–'], ['CIA / ESE marks', `${course.ciaMarks ?? '–'} / ${course.eseMarks ?? '–'}`]
  ] }]);
  begin('Course Outcomes (COs)', [
    { type: 'p', text: 'After the successful completion of the course, the students will be able to:' },
    { type: 'table', head: ['CO', 'Course Outcome', "Bloom's level", 'K-level'], rows: ctx.cos.map((x) => [c(`CO${x.co_no}`, 'co'), c(x.statement, 'txt'), c(x.bloom), c(x.kLevel)]) }
  ]);

  // 8: syllabus
  begin('Syllabus', [], await attach(await currentDoc(off._id, 'syllabus')));

  // 9: mapping
  if (ctx.cos.length) {
    const R = mappingReport(ctx.cos, ctx.tree, ctx.cells, ctx.wks);
    const blocks = [];
    if (ctx.wks.length) blocks.push({ type: 'h', text: 'CO – WK mapping' }, { type: 'table', ...R.wkT, small: true }, { type: 'p', text: ctx.wks.map((w) => `${w.code}: ${String(w.statement).replace(/\s*\([\s\S]*$/, '')}`).join('\n'), size: 7.5, muted: true });
    if (R.wkPo?.rows?.length) blocks.push({ type: 'h', text: 'CO – PO mapping with respect to WK' }, { type: 'table', ...R.wkPo, small: true });
    blocks.push({ type: 'h', text: ctx.noOutcomes ? 'Final CO – PO mapping' : 'Final CO – PO – PSO mapping' }, { type: 'table', head: R.final.head, rows: R.final.avg?.length ? [...R.final.rows, R.final.avg] : R.final.rows, small: true },
      { type: 'p', text: `3 – High, 2 – Medium${rules.ignore_low_mapping ? '' : ', 1 – Low'}, "-" – No correlation (from the % of performance indicators mapped).`, size: 8, muted: true });
    if (R.just.rows.length) blocks.push({ type: 'h', text: 'Justification for the mapping' }, { type: 'table', ...R.just });
    begin((ctx.noOutcomes ? 'CO – PO Mapping' : 'CO – PO – PSO Mapping'), blocks, { landscape: true });
  } else begin((ctx.noOutcomes ? 'CO – PO Mapping' : 'CO – PO – PSO Mapping'), [{ type: 'p', text: 'The COs are not entered yet.', italic: true, muted: true }], { missing: true });

  // 10–11: course plans, one per division
  for (const [type, title] of [['proposed_plan', 'Course Plan (proposed)'], ['actual_plan', 'Course Plan (actual)']]) {
    if (!multi) { begin(title, [], await attach(await currentDoc(off._id, type, letters[0] ?? null))); continue; }
    begin(title, [{ type: 'p', text: `One plan for each division (${letters.join(', ')}), on the following pages.`, muted: true }]);
    for (const l of letters) child(divTitle(l), [], await attach(await currentDoc(off._id, type, l)));
  }

  // 12: tools, cut-offs and weights
  const w = await weightRows(ctx);
  const leaves = templateLeaves(ctx.template);
  const cut = (k) => rules.co_target?.[k] ?? rules.target_pct;
  begin('Assessment Tools, CO Cut-offs and Weights', [
    { type: 'p', text: `A student achieves a question (or a CO) when the mark is at least the CO's cut-off % of its maximum. Attainment level 3 when at least ${n2(rules.levels?.[0])}% of the students achieve it, level 2 from ${n2(rules.levels?.[1])}%, level 1 from ${n2(rules.levels?.[2])}%, else level 0.` },
    { type: 'h', text: 'CO cut-offs' },
    { type: 'table', head: ['CO', 'Cut-off (% of the CO mark)', 'Set by'], rows: ctx.cos.map((x) => [c(`CO${x.co_no}`, 'co'), c(`${n2(cut(x.co_no))}%`), c(rules.co_target?.[x.co_no] != null ? 'Course coordinator' : (ctx.deptTargetPct != null ? 'Programme coordinator (department)' : 'Institution'), 'txt')]) },
    { type: 'h', text: 'Assessment tools and their weights' },
    { type: 'table', head: ['Group', 'Tool / assessment', 'Weight', 'Share of the CO attainment'], rows: w.map((r) => [c((r.groups || []).map((g) => `${g.label} (${n2(g.weight)})`).join(' › '), 'txt'), c(r.label, 'txt'), c(n2(r.own ?? r.weight)), c(r.scale != null ? `${n2(r.scale * Number(r.own ?? r.weight ?? 0) * 100)}%` : '–')]) },
    { type: 'p', text: `Tools of the ${off.category?.name || ''} category: ${leaves.map((l) => l.label).join(', ')}.`, size: 8.5, muted: true }
  ]);

  // 13: assessments: set-up, then marks per division
  const all = await Assessment.find({ offering: off._id }).sort({ seqNo: 1, _id: 1 }).lean();
  const order = leaves.map((l) => l.key);
  all.sort((a, b) => (order.indexOf(a.componentKey) - order.indexOf(b.componentKey)) || ((a.seqNo ?? 0) - (b.seqNo ?? 0)));
  const toolName = Object.fromEntries(leaves.map((l) => [l.key, l.label]));
  begin('Assessments', [{ type: 'table', head: ['Assessment', 'Tool', 'Held on', 'Type', 'Maximum', 'COs', 'Marks of'], rows: all.map((a) => [
    c(a.name, 'txt'), c(toolName[a.componentKey] || a.componentKey, 'txt'), c(dateText(a.heldOn)), c(a.kind === 'rubric' ? 'Rubric' : (a.mode === 'division' ? 'Own paper per division' : 'Common paper')),
    c(a.kind === 'rubric' ? n2(a.rubric?.outOf) : n2(a.maxTotal)),
    c([...new Set((a.items || []).flatMap((it) => it.cos || []).concat(a.cos || []))].sort((x, y) => x - y).map((k) => `CO${k}`).join(', ')),
    c((a.uploads || []).map((u) => u.division).sort(letterSort).join(', ') || '–')
  ]) }]);
  const lists = {};
  for (const l of letters) lists[l] = Object.values(await classList(off, multi ? l : null));
  // a task on several COs with a weight for each: "CO1 (60%), CO2 (40%)"
  const coList = (it) => (it.cos || []).map((k) => ((it.cos || []).length > 1 && it.coWeights?.[k] != null ? `CO${k} (${n2(it.coWeights[k])}%)` : `CO${k}`)).join(', ');
  const coCount = ctx.cos.length ? Math.max(...ctx.cos.map((x) => x.co_no)) : 0;
  for (const a of all) {
    const marks = await Mark.find({ assessment: a._id }).lean();
    const byStudent = new Map(marks.map((m) => [S(m.student), m.marks || {}]));
    const setup = [];
    setup.push({ type: 'kv', rows: [['Tool', toolName[a.componentKey] || a.componentKey], ['Held on', dateText(a.heldOn) || '–'], ['Weight in its tool', a.weight != null ? n2(a.weight) : 'as the template'],
      ...(a.kind === 'rubric' ? [['Final mark', `${METHODS[a.rubric?.method] || a.rubric?.method || ''}${a.rubric?.method === 'best' ? ` (N = ${a.rubric?.bestN})` : ''}, out of ${n2(a.rubric?.outOf)}`]] : [['Maximum marks', n2(a.maxTotal)]])] });
    if (a.kind === 'rubric') {
      setup.push({ type: 'h', text: `${a.rubric?.taskWord || 'Task'}s` }, { type: 'table', head: ['No.', 'Title', 'COs', 'Rubric', 'Maximum'], rows: (a.items || []).map((it) => [c(it.qno, 'co'), c(it.title, 'txt'), c(coList(it)), c(setOf(a.rubric, it).name || '', 'txt'), c(n2(it.maxMarks))]) });
      const panels = Object.entries(a.panel || {}).filter(([, l]) => (l || []).length);
      if (panels.length) setup.push({ type: 'h', text: 'Evaluation panel' }, { type: 'p', text: "A student's mark is the average of the evaluators' marks, criterion by criterion." }, { type: 'table', head: ['Division', 'Evaluators'], rows: panels.sort(([x], [y]) => letterSort(x, y)).map(([l, list]) => [c(multi ? divTitle(l) : 'All students', 'txt'), c(list.map((e) => e.name).join(', '), 'txt')]) });
      for (const s of a.rubric?.sets || []) setup.push({ type: 'h', text: `Rubric: ${s.name}` }, { type: 'table', head: ['Criterion', 'Maximum'], rows: (s.criteria || []).map((k) => [c(k.label, 'txt'), c(n2(k.max))]) });
    } else {
      const groups = Object.fromEntries((a.groups || []).map((g) => [`${g.division ?? ''}|${g.label}`, g.answerCount]));
      setup.push({ type: 'h', text: 'Questions' }, { type: 'table', head: ['Question', 'COs', 'Maximum', 'Choice group', ...(a.mode === 'division' ? ['Division'] : [])], rows: (a.items || []).map((it) => [
        c(it.qno, 'co'), c((it.cos || []).map((k) => `CO${k}`).join(', ')), c(n2(it.maxMarks)), c(it.group ? `${it.group} (answer ${groups[`${it.division ?? ''}|${it.group}`] ?? 1})` : ''), ...(a.mode === 'division' ? [c(it.division || 'All')] : [])]) });
    }
    begin(a.name, setup);
    // the question paper(s): one for a common paper, one per division for a division-wise assessment
    const qps = await CourseDocument.find({ offering: off._id, assessment: a._id, docType: 'question_paper', isCurrent: true }).lean();
    for (const l of (a.mode === 'division' && multi ? letters : [null])) {
      const d = qps.find((x) => (x.division ?? null) === l) || (l === null ? qps[0] : null);
      child(l === null ? `${a.name} · Question paper` : `${a.name} · Question paper · ${divTitle(l)}`, [], await attach(d || null));
    }
    for (const l of letters) {
      const studs = lists[l];
      const items = a.kind === 'rubric' ? (a.items || []) : scopeItems(a.items, multi ? l : null);
      const rows = studs.filter((s) => byStudent.has(s._id));
      const blocks = [];
      if (!rows.length) { child(multi ? `${a.name} · ${divTitle(l)}` : `${a.name} · Marks`, [], { missing: true }); continue; }
      {
        if (a.kind !== 'rubric') {
          const sum = summaryOf(items, a.groups || [], rows.map((s) => byStudent.get(s._id)), coCount, rules);
          blocks.push({ type: 'h', text: 'Result per question' }, { type: 'table', head: ['Question', 'COs', 'Maximum', 'Cut-off', 'Attempted', 'Achieved', '% achieved', 'Level'], rows: items.map((it) => { const r = sum.items[S(it._id)] || {}; return [c(it.qno, 'co'), c(coList(it)), c(n2(it.maxMarks)), c(`${n2(r.cutoff)}%`), c(r.attempted ?? 0), c(r.achieved ?? 0), c(n2(r.pct)), lv(r.level)]; }) },
            { type: 'h', text: 'CO attainment in this assessment' }, { type: 'table', head: ['CO', ...Object.keys(sum.co).filter((k) => sum.co[k] !== null).map((k) => `CO${k}`)], rows: [[c('Level', 'co'), ...Object.values(sum.co).filter((v) => v !== null).map(lv)]] });
        }
        const head = ['Sl.', 'Register No', 'Name', ...items.map((it) => `${it.qno}${it.cos?.length ? `\n(CO${it.cos.join(',')})` : ''}\n[${n2(it.maxMarks)}]`), a.kind === 'rubric' ? `Final\n[${n2(a.rubric?.outOf)}]` : 'Total'];
        blocks.push({ type: 'h', text: 'Marks' }, { type: 'table', small: true, head, rows: rows.map((s, i) => {
          const m = byStudent.get(s._id);
          const vals = items.map((it) => m[S(it._id)] ?? null);
          const last = a.kind === 'rubric' ? finalMark(a.rubric, items.map((it) => ({ mark: m[S(it._id)] ?? null, max: it.maxMarks }))) : vals.filter((v) => v !== null && v !== '').reduce((x, y) => x + Number(y), 0);
          return [c(i + 1), c(s.regNo), c(s.name, 'txt'), ...vals.map((v) => c(v === null || v === '' ? '' : n2(v))), c(n2(last), 'val')];
        }) });
      }
      child(multi ? `${a.name} · ${divTitle(l)}` : `${a.name} · Marks`, blocks, { landscape: items.length > 9 });
    }
  }

  // 14: internal marks sheet per division
  {
    const s0 = await internalSheet(ctx, letters[0] ?? null);
    begin('Internal Marks', [
      { type: 'p', text: 'The internal (CIA) marks of each student: attendance, each internal tool (its assessments taken from the marks entered, averaged or the best, and scaled to the tool\'s marks), grace marks and the total. The same tools, without attendance, make the Internal part of the CO attainment.' },
      { type: 'table', head: ['Parameter', 'Marks', 'From'], rows: [
        [c('Attendance', 'txt'), c(n2(s0.attendanceMax)), c('Attendance of the student', 'txt')],
        ...s0.cols.map((x) => [c(x.group ? `${x.group} › ${x.name}` : x.name, 'txt'), c(n2(x.outOf)), c(`${x.methodText}: ${x.assessments.filter((a) => a.included).map((a) => a.name).join(', ') || '–'}${x.assessments.some((a) => !a.included) ? ` (not counted: ${x.assessments.filter((a) => !a.included).map((a) => a.name).join(', ')})` : ''}`, 'txt')]),
        ...(s0.graceMax > 0 ? [[c('Grace', 'txt'), c(`up to ${n2(s0.graceMax)}`), c('', 'txt')]] : []),
        [c('Total', 'txt'), c(n2(s0.maxTotal)), c('', 'txt')]
      ] }
    ]);
  }
  for (const l of letters) {
    const s = await internalSheet(ctx, l);
    const cols = s.cols.filter((x) => x.outOf);
    child(multi ? `Internal marks · ${divTitle(l)}` : 'Internal marks', s.rows.length ? [{ type: 'table', small: true,
      head: ['Sl.', 'Register No', 'Name', `Attendance\n[${n2(s.attendanceMax)}]`, ...cols.map((x) => `${x.name}\n[${n2(x.outOf)}]`), ...(s.graceMax > 0 ? [`Grace\n[${n2(s.graceMax)}]`] : []), `Total\n[${n2(s.maxTotal)}]`],
      rows: s.rows.map((r, i) => [c(i + 1), c(r.regNo), c(r.name, 'txt'), c(n2(r.attendance)), ...cols.map((x) => c(n2(r.vals[x._id]))), ...(s.graceMax > 0 ? [c(n2(r.grace))] : []), c(n2(r.total), 'val')]) }] : [{ type: 'p', text: 'No students in the class list yet.', italic: true, muted: true }], { landscape: cols.length > 5 });
  }

  // 15: university result
  const inputs = resultInputs(ctx.template);
  const uniKinds = [['university_grade', 'grade', 'Grade'], ['university_mark', 'mark', 'End-semester mark']].filter(([k]) => inputs[k]);
  if (uniKinds.length) {
    const res = new Map((await UniversityResult.find({ offering: off._id }).lean()).map((r) => [S(r.student), r]));
    const blocks = [];
    for (const [, kind, label] of uniKinds) {
      const rowsOf = [];
      for (const l of letters) { const u = await uniSummaryOf(off, kind, rules, multi ? l : null); rowsOf.push([c(multi ? l : 'All', 'co'), c(u.students ?? 0), c(u.attempted ?? 0), c(u.achieved ?? 0), c(n2(u.pct)), lv(u.level), c(Object.entries(u.distribution || {}).sort().map(([g, k]) => `${g}: ${k}`).join(' · '), 'txt')]); }
      if (multi) { const u = await uniSummaryOf(off, kind, rules, null); rowsOf.push([c('All', 'co'), c(u.students ?? 0), c(u.attempted ?? 0), c(u.achieved ?? 0), c(n2(u.pct)), lv(u.level), c(Object.entries(u.distribution || {}).sort().map(([g, k]) => `${g}: ${k}`).join(' · '), 'txt')]); }
      blocks.push({ type: 'h', text: `${label}: summary` }, { type: 'table', head: ['Division', 'Students', 'Appeared', 'Achieved', '% achieved', 'Level', 'Distribution'], rows: rowsOf });
    }
    begin('University Examination Result', blocks);
    for (const l of letters) {
      const studs = lists[l].filter((s) => res.has(s._id));
      child(multi ? `University result · ${divTitle(l)}` : 'University result of each student', studs.length ? [{ type: 'table', small: true, head: ['Sl.', 'Register No', 'Name', ...uniKinds.map(([, , lb]) => lb)], rows: studs.map((s, i) => { const r = res.get(s._id); return [c(i + 1), c(s.regNo), c(s.name, 'txt'), ...uniKinds.map(([, kind]) => c(kind === 'grade' ? (r.grade || '') : (r.mark ?? '')))]; }) }] : [{ type: 'p', text: 'Not entered yet.', italic: true, muted: true }]);
    }
  }

  // 16: course exit survey (and other rating surveys)
  const tools = surveyTools(ctx.template);
  if (tools.length && ctx.cos.length) {
    const blocks = [];
    for (const t of tools) {
      blocks.push({ type: 'h', text: t.label });
      const scopes = multi ? [...letters, null] : [null];
      const rows = [];
      for (const sc of scopes) {
        const s = await surveySummaryOf(off, ctx.cos, t.key, rules, sc);
        rows.push([c(sc === null ? (multi ? 'All' : '–') : sc, 'co'), ...ctx.cos.map((x) => { const v = s[x.co_no] || {}; return c(v.responses ? `${n2(v.pct)}% · L${v.level ?? '–'}` : '–'); })]);
      }
      blocks.push({ type: 'table', head: ['Division', ...ctx.cos.map((x) => `CO${x.co_no}`)], rows }, { type: 'p', text: `% of the students who rated the CO at or above the cut-off, and the level.`, size: 8, muted: true });
    }
    begin('Course Exit Survey', blocks);
  }

  // 17: attainment (the final run of the course; else the latest)
  const runOf = async (division) => await AttainmentRun.findOne({ offering: off._id, division, isFinal: true }).lean() || AttainmentRun.findOne({ offering: off._id, division }).sort({ runNo: -1 }).lean();
  const run = await runOf(null);
  const divRuns = [];
  if (!run && multi) for (const l of letters) { const x = await runOf(l); if (x) divRuns.push([l, x]); }
  if (!run && divRuns.length) {
    begin('Course Attainment', [{ type: 'p', text: `The combined attainment of all divisions is not calculated yet. Each division's own attainment follows (divisions ${divRuns.map(([l]) => l).join(', ')}).`, muted: true }]);
    for (const [l, x] of divRuns) {
      const T = attainmentTables(x.detail);
      child(`Attainment · ${divTitle(l)}`, [{ type: 'p', text: `Run #${x.runNo} of ${dateText(x.runAt)}${x.isFinal ? ' (final)' : ' (not marked final yet)'}.`, muted: true },
        { type: 'h', text: 'CO attainment by assessment tool' }, { type: 'table', ...T.byTool, small: true },
        { type: 'h', text: 'CO attainment' }, { type: 'table', ...T.co },
        { type: 'h', text: 'CO – PO / PSO attainment' }, { type: 'table', ...T.po, small: true }], { landscape: true });
    }
  } else if (run) {
    const T = attainmentTables(run.detail);
    const blocks = [{ type: 'p', text: `Run #${run.runNo} of ${dateText(run.runAt)}${run.isFinal ? ' (final)' : ' (not marked final yet)'}.`, muted: true },
      { type: 'h', text: 'CO attainment by assessment tool' }, { type: 'table', ...T.byTool, small: true },
      { type: 'h', text: 'CO attainment' }, { type: 'table', ...T.co },
      { type: 'h', text: 'CO – PO / PSO attainment' }, { type: 'table', ...T.po, small: true }];
    if (multi) { const cmp = divisionComparison(await finalRuns(off), run.detail); if (cmp) blocks.push({ type: 'h', text: 'Divisions compared' }, { type: 'table', ...cmp.co }, ...(cmp.po ? [{ type: 'table', ...cmp.po, small: true }] : [])); }
    if (run.detail.warnings?.length) blocks.push({ type: 'h', text: 'Notes' }, { type: 'list', items: run.detail.warnings });
    begin('Course Attainment', blocks, { landscape: true });
  } else begin('Course Attainment', [{ type: 'p', text: 'The attainment is not calculated yet.', italic: true, muted: true }], { missing: true });

  // 18: gaps and actions
  const acts = await ImprovementAction.find({ offering: off._id }).lean();
  const ord = Object.fromEntries(ctx.tree.map((o, i) => [o.code, i]));
  acts.sort((a, b) => (ord[a.code] ?? 999) - (ord[b.code] ?? 999));
  begin('Gap Analysis and Actions Taken', acts.length ? [{ type: 'table', head: ['PO / PSO', 'Observation', 'Action proposed'], rows: acts.map((x) => [c(x.code || 'General', 'co'), c(x.observation, 'txt'), c(x.actionPlan || '', 'txt')]) }] : [{ type: 'p', text: 'Not written yet.', italic: true, muted: true }], acts.length ? {} : { missing: true });

  // appendix: documents the faculty added
  const app = await CourseDocument.find({ offering: off._id, docType: 'other', isCurrent: true }).sort({ uploadedAt: 1 }).lean();
  if (app.length) {
    no++; sub = 0;
    parts.push({ no: '', title: 'Appendix', level: 1, blocks: [{ type: 'list', numbered: true, items: app.map((d) => `${d.title || d.originalName}${d.division ? ` (division ${d.division})` : ''}`) }] });
    let k = 0;
    for (const d of app) { k++; parts.push({ no: `A${k}`, title: d.title || d.originalName, level: 2, pdf: await fileBuffer(d.storageId).catch(() => null) }); }
  }

  return {
    title: `Course file – ${course.code} ${course.name} (${year})`, author: off.coordinator?.name || '',
    footer: `${course.code} ${course.name} · Course file ${year}`, facing, parts
  };
}

// ------------------------------------------------------------------ routes

router.get('/book', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const kind = req.query.format === 'docx' ? 'docx' : 'pdf';
  const book = await buildBook(ctx);
  const buf = kind === 'pdf' ? await renderBookPdf(book) : await renderBookDocx(book);
  const name = `Course_file_${`${ctx.off.course?.code || 'course'}_${ctx.off.academicYear?.label || ''}`.replace(/[^\w.-]+/g, '_')}.${kind}`;
  res.setHeader('Content-Type', kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buf);
}));

const appView = (d, names) => ({ _id: d._id, title: d.title || d.originalName, originalName: d.originalName, division: d.division, size: d.size, uploadedBy: names[S(d.uploadedBy)] || '', mine: false, uploadedAt: d.uploadedAt });

router.get('/book/appendix', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  const docs = await CourseDocument.find({ offering: ctx.off._id, docType: 'other', isCurrent: true }).sort({ uploadedAt: 1 }).lean();
  const names = Object.fromEntries((await User.find({ _id: { $in: docs.map((d) => d.uploadedBy) } }).select('name').lean()).map((u) => [S(u._id), u.name]));
  const canAdd = !ctx.off.isLocked && (ctx.canEdit || ctx.role === 'member');
  res.json({ canAdd, maxMb: ctx.maxMb, list: docs.map((d) => ({ ...appView(d, names), canRemove: canAdd && (ctx.canEdit || S(d.uploadedBy) === S(req.user._id)) })) });
}));

router.post('/book/appendix', upload.single('file'), asyncHandler(async (req, res) => {
  const ctx = await load(req);
  if (ctx.off.isLocked) throw httpError(403, 'This course file is locked.');
  if (!(ctx.canEdit || ctx.role === 'member')) throw httpError(403, 'Only the coordinator and the faculty of the course can add documents.');
  const title = String(req.body.title || '').trim().slice(0, 160);
  if (!title) throw httpError(400, 'Give the document a title (it is shown in the index).');
  const problem = pdfProblem(req.file?.buffer, ctx.maxMb);
  if (problem) throw httpError(400, problem);
  const name = safeName(req.file.originalname);
  const storageId = await saveFile({ buffer: req.file.buffer, filename: name, contentType: 'application/pdf', bucketName: 'coursefiles', metadata: { offering: S(ctx.off._id), docType: 'other', uploadedBy: S(req.user._id) } });
  await CourseDocument.create({ offering: ctx.off._id, docType: 'other', division: null, title, originalName: name, storageId, mimeType: 'application/pdf', size: req.file.size, versionNo: 1, isCurrent: true, uploadedBy: req.user._id, uploadedAt: new Date() });
  logAction(ctx.off._id, req.user, 'doc:appendix', title);
  res.json({ ok: true, message: `"${title}" added to the appendix.` });
}));

router.delete('/book/appendix/:docId', asyncHandler(async (req, res) => {
  const ctx = await load(req);
  if (!isId(req.params.docId)) throw httpError(404, 'Document not found.');
  const d = await CourseDocument.findOne({ _id: req.params.docId, offering: ctx.off._id, docType: 'other' });
  if (!d) throw httpError(404, 'Document not found.');
  if (ctx.off.isLocked || !(ctx.canEdit || S(d.uploadedBy) === S(req.user._id))) throw httpError(403, 'Only the coordinator or the person who added it can remove it.');
  d.isCurrent = false; await d.save();         // kept as a record, left out of the course file
  logAction(ctx.off._id, req.user, 'doc:appendix-remove', d.title || d.originalName);
  res.json({ ok: true, message: `"${d.title || d.originalName}" removed from the appendix.` });
}));

export default router;
