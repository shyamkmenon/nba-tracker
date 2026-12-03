// Data the NBA forms take from outside the forms: the vision, mission, PEOs and PSOs of the OBE module (C1), and the
// department's courses with their L-T-P-C (1.2.2). Loaded once per request and passed to runSpec as ctx.extra.
import { Institution, Department, DepartmentOutcomes, OutcomeSet, Course, Scheme } from '../../models/index.js';

const S = (x) => String(x?._id ?? x ?? '');

export async function loadExtra(deptId) {
  const [inst, dept, sets, outs, courses, schemes] = await Promise.all([
    Institution.findOne({ key: 'main' }).select('name vision mission').lean(),
    Department.findById(deptId).select('code name vision mission').lean(),
    OutcomeSet.find({ isActive: true }).select('_id name').lean(),
    DepartmentOutcomes.find({ department: deptId }).select('outcomeSet outcomes').lean(),
    Course.find({ department: deptId, isActive: { $ne: false }, isDeleted: { $ne: true } }).select('code name semesterNo ltpc scheme').sort({ semesterNo: 1, code: 1 }).lean(),
    Scheme.find().select('name').lean()
  ]);
  const active = new Set(sets.map(S));
  const mine = outs.find((o) => active.has(S(o.outcomeSet))) || outs[0] || { outcomes: [] };
  const list = (type) => (mine.outcomes || []).filter((o) => o.type === type).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)).map((o) => ({ code: o.code, title: o.title || '', statement: o.statement }));
  const schemeName = new Map(schemes.map((x) => [S(x._id), x.name]));
  return {
    institute: { name: inst?.name || '', vision: inst?.vision || '', mission: inst?.mission || '' },
    department: { code: dept?.code || '', name: dept?.name || '', vision: dept?.vision || '', mission: dept?.mission || '' },
    peos: list('PEO'), psos: list('PSO'),
    courses: courses.map((c) => ({ code: c.code, name: c.name, sem: c.semesterNo, ltpc: c.ltpc || '', scheme: schemeName.get(S(c.scheme)) || '' }))
  };
}
