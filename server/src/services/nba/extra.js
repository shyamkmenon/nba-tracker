// Data the NBA forms take from outside the forms: the vision, mission, PEOs and PSOs of the academic year (C1), and
// the department's courses with their type, L-T-P-R, credits and hours (1.2.2, 1.2.3). Loaded once per request and
// passed to runSpec as ctx.extra.
// The statements come from the department's statements of that year (YearStatements) when they exist; otherwise from
// the OBE module (the institution, the department and its PSOs / PEOs in force for that year).
import { Institution, Department, OutcomeSet, Course, CourseType, Scheme, YearStatements } from '../../models/index.js';
import { outcomesFor } from '../obe/deptOutcomes.js';

const S = (x) => String(x?._id ?? x ?? '');

/** The statements of a department for a year: from YearStatements, else built from the OBE module. */
export async function liveStatements(deptId, cay) {
  const [inst, dept, set] = await Promise.all([
    Institution.findOne({ key: 'main' }).select('name vision mission').lean(),
    Department.findById(deptId).select('code name vision mission').lean(),
    OutcomeSet.findOne({ isActive: true }).select('_id name').lean()
  ]);
  const dout = set ? await outcomesFor(deptId, set._id, cay) : null;
  const list = (type) => (dout?.outcomes || []).filter((o) => o.type === type).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  return {
    instName: inst?.name || '', instVision: inst?.vision || '', instMission: inst?.mission || '',
    deptCode: dept?.code || '', deptName: dept?.name || '', deptVision: dept?.vision || '', deptMission: dept?.mission || '',
    outcomeSet: set?._id || null,
    peos: list('PEO').map((o) => ({ code: o.code, statement: o.statement })),
    psos: list('PSO').map((o) => ({ code: o.code, title: o.title || '', statement: o.statement }))
  };
}

export async function loadExtra(deptId, cay = '') {
  const [live, ys, courses, schemes, types] = await Promise.all([
    liveStatements(deptId, cay),
    cay ? YearStatements.findOne({ department: deptId, cay }).lean() : null,
    Course.find({ department: deptId, isActive: { $ne: false }, isDeleted: { $ne: true } }).select('code name semesterNo ltpc scheme courseType L T P R credits hoursPerWeek').sort({ semesterNo: 1, code: 1 }).lean(),
    Scheme.find().select('name').lean(),
    CourseType.find().select('code name component').lean()
  ]);
  const st = ys || live;
  const schemeName = new Map(schemes.map((x) => [S(x._id), x.name]));
  const typeOf = new Map(types.map((t) => [S(t._id), t]));
  return {
    statements: { verified: ys?.status === 'verified', exists: Boolean(ys), cay },
    institute: { name: live.instName, vision: st.instVision || '', mission: st.instMission || '' },
    department: { code: live.deptCode, name: live.deptName, vision: st.deptVision || '', mission: st.deptMission || '' },
    peos: st.peos || [], psos: st.psos || [],
    courses: courses.map((c) => ({
      code: c.code, name: c.name, sem: c.semesterNo, ltpc: c.ltpc || '', scheme: schemeName.get(S(c.scheme)) || '',
      type: typeOf.get(S(c.courseType))?.code || '', component: typeOf.get(S(c.courseType))?.component || '',
      L: c.L ?? null, T: c.T ?? null, P: c.P ?? null, R: c.R ?? null, credits: c.credits ?? null, hoursPerWeek: c.hoursPerWeek ?? null
    }))
  };
}
