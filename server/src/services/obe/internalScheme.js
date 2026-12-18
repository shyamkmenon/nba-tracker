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
  // group: the sub-group(s) of the Internal group the tool sits in, e.g. "Theory part" (PBL: theory + project)
  // weight: the tool's share of the group, through its sub-groups (Theory part 0.6 × CAT-1 0.5 = 0.3)
  const eff = {};
  const walk = (n, w) => { if (isLeaf(n)) { eff[n.key] = w; return; } n.children.forEach((c) => walk(c, w * toFloat(c.weight ?? 0))); };
  walk(g || template, 1);
  return leaves.filter(scoredByFaculty).map((l) => ({ key: l.key, label: l.label, weight: eff[l.key] ?? toFloat(l.weight ?? 0), optional: !g, group: (l.path || []).slice(1).join(' › ') }));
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
  // the suggested marks of the tools with none yet: shares of what is left, rounded to 0.5; the last takes the remainder
  const suggested = {}; let given = 0;
  rest.forEach((t, i) => { const m = i === rest.length - 1 ? Math.max(0, xround(left - given, 2)) : half(left * (rest.some((x) => x.weight > 0) ? (t.weight || 0) / wsum : 1 / rest.length)); suggested[t.key] = m; given += m; });
  const out = allTools.map((t) => {
    const s = saved[t.key] || {};
    const marks = !t.included ? 0 : s.marks != null ? toFloat(s.marks) : legacy[t.key] != null ? legacy[t.key] : suggested[t.key] ?? 0;
    return { key: t.key, label: t.label, group: t.group || '', weight: t.weight, marks, method: INTERNAL_METHODS[s.method] ? s.method : 'average', saved: s.marks != null, optional: t.optional, included: t.included };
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

/**
 * Set the weights inside the Internal group (in place) in proportion to the internal marks: at every level a child's
 * weight = the marks under it / the marks under its group (2 decimals, the last one takes the rounding). With
 * "Theory part" (25 marks) and "Project part" (15) the parts get 0.63 / 0.37 and the tools of each part their shares.
 * Returns false when there are no marks to go by.
 */
export function applyInternalWeights(group, scheme) {
  const marks = Object.fromEntries(scheme.tools.map((t) => [t.key, toFloat(t.marks)]));
  const under = (n) => (isLeaf(n) ? (marks[n.key] ?? 0) : n.children.reduce((x, c) => x + under(c), 0));
  if (!(under(group) > 0)) return false;
  const walk = (n) => {
    if (isLeaf(n)) return;
    const total = under(n);
    if (total > 0) {
      const live = n.children.filter((c) => under(c) > 0);
      let acc = 0;
      n.children.forEach((c) => {
        if (!live.includes(c)) { c.weight = 0; return; }
        const w = c === live[live.length - 1] ? xround(1 - acc, 2) : xround(under(c) / total, 2);
        c.weight = w; acc += w;
      });
    }
    n.children.forEach(walk);
  };
  walk(group);
  return true;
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
