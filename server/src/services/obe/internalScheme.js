// The internal (CIA) mark of a course: attendance + every tool of the "Internal" group of the course's tools, each with
// the marks the coordinator / PC give it, + grace marks. The same tools (without attendance) make the Internal part of
// the CO attainment, so the internal mark and the attainment always use the same assessments.
//
// Stored in Offering.cia: { attendanceMax, graceMax, attendance: { studentId: mark }, grace: {…},
//                           scheme: { toolKey: { marks, method, included } },   (method: 'average' | 'best')
//                           excluded: [assessmentId] }   (assessments the coordinator leaves out of the internal mark)
// A course with an Internal group always counts all its tools; one without (lab …) lets the coordinator pick them.
import { templateLeaves } from './toolTree.js';
import { xround, toFloat } from './php.js';

const isLeaf = (n) => !n.children || n.children.length === 0;
export const INTERNAL_METHODS = { average: 'Average of its assessments', best: 'Best of its assessments' };
const isInternalGroup = (n) => !isLeaf(n) && /internal/i.test(String(n.label || ''));
const scoredByFaculty = (l) => ['items', undefined, null, ''].includes(l.input);

/** The internal group of a template (null when the category has none). */
export function internalGroup(node) {
  if (!node || isLeaf(node)) return null;
  if (isInternalGroup(node)) return node;
  for (const c of node.children || []) { const g = internalGroup(c); if (g) return g; }
  return null;
}

/**
 * The tools counted in the internal mark: the leaves of the Internal group; for a category with no such group
 * (lab, seminar, project …), every tool the faculty mark (not the university result or a survey).
 */
export function internalTools(template) {
  const g = internalGroup(template);
  const leaves = g ? templateLeaves(g) : templateLeaves(template);
  return leaves.filter(scoredByFaculty).map((l) => ({ key: l.key, label: l.label, weight: toFloat(l.weight ?? 0), optional: !g }));
}

const half = (x) => Math.round(x * 2) / 2;

/**
 * The scheme in force: the saved one, else a first suggestion — attendance as saved (5), each tool the sum of the
 * "converted to" marks its assessments had (earlier versions), and the rest of the course's CIA shared among the other
 * tools in proportion to their attainment weights.
 */
export function schemeOf(off, template, assessments) {
  const cia = off.cia || {};
  const saved = cia.scheme || {};
  const excluded = new Set((cia.excluded || []).map(String));
  const allTools = internalTools(template).map((t) => ({ ...t, included: !t.optional || saved[t.key]?.included !== false }));
  const tools = allTools.filter((t) => t.included);
  const attendanceMax = toFloat(cia.attendanceMax ?? 5);
  const graceMax = toFloat(cia.graceMax ?? 0);
  const total = off.course?.ciaMarks != null ? toFloat(off.course.ciaMarks) : 40;
  const legacy = {};
  for (const t of tools) {
    const list = assessments.filter((a) => a.componentKey === t.key && a.kind !== 'rubric' && a.outOf != null && !excluded.has(String(a._id)));
    if (list.length) legacy[t.key] = list.reduce((x, a) => x + toFloat(a.outOf), 0);
  }
  const rest = tools.filter((t) => saved[t.key]?.marks == null && legacy[t.key] == null);
  const left = Math.max(0, total - attendanceMax - tools.reduce((x, t) => x + (saved[t.key]?.marks != null ? toFloat(saved[t.key].marks) : (legacy[t.key] ?? 0)), 0));
  const wsum = rest.reduce((x, t) => x + (t.weight || 0), 0) || rest.length || 1;
  const out = allTools.map((t) => {
    const s = saved[t.key] || {};
    const marks = !t.included ? 0 : s.marks != null ? toFloat(s.marks) : legacy[t.key] != null ? legacy[t.key] : half(left * ((t.weight || (rest.length ? 1 : 0)) / wsum));
    return { key: t.key, label: t.label, weight: t.weight, marks, method: INTERNAL_METHODS[s.method] ? s.method : 'average', saved: s.marks != null, optional: t.optional, included: t.included };
  });
  const counted = out.filter((t) => t.included);
  return { attendanceMax, graceMax, tools: counted, allTools: out, excluded: [...excluded], ciaMarks: off.course?.ciaMarks ?? null, maxTotal: xround(attendanceMax + counted.reduce((x, t) => x + t.marks, 0), 2), saved: Boolean(cia.scheme) };
}

/** A tool's share of the internal mark from a student's fractions (0–1) in its assessments; null when none counts. */
export function toolFraction(fracs, method) {
  const xs = fracs.filter((f) => f !== null && f !== undefined);
  if (!xs.length) return null;
  return method === 'best' ? Math.max(...xs) : xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Weights of the Internal group for the attainment, in proportion to the tools' internal marks (they add up to 1). */
export function attainmentWeightsFrom(scheme) {
  const list = scheme.tools.filter((t) => t.marks > 0);
  const sum = list.reduce((x, t) => x + t.marks, 0);
  if (!sum) return {};
  const out = {}; let acc = 0;
  list.forEach((t, i) => { const w = i === list.length - 1 ? xround(1 - acc, 2) : xround(t.marks / sum, 2); out[t.key] = w; acc += w; });
  return out;
}
