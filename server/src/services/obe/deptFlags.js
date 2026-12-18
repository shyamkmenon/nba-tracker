// Departments with no programme of their own (first year / basic sciences): no vision, mission, PEOs or PSOs.
import { Department } from '../../models/index.js';

let cache = null; let at = 0;
/** Ids (strings) of the departments marked "no vision, mission, PEOs, PSOs" (cached for a minute). */
export async function noOutcomeDepartments() {
  if (!cache || Date.now() - at > 60000) {
    cache = new Set((await Department.find({ noOutcomes: true }).select('_id').lean()).map((d) => String(d._id)));
    at = Date.now();
  }
  return cache;
}
export const clearDepartmentFlags = () => { cache = null; };
/** { noPso } for applicableAkeys, from an offering (its department populated or an id). */
export async function applicableOpts(off) {
  return { noPso: (await noOutcomeDepartments()).has(String(off.department?._id ?? off.department)) };
}

/**
 * Offerings a department looks after: its own and, for a department without its own programme (first year), the course
 * files of other departments that its staff handle (as coordinator or division faculty).
 */
export async function handledOfferingsQuery(deptId) {
  if (!(await noOutcomeDepartments()).has(String(deptId))) return { department: deptId };
  const { User } = await import('../../models/index.js');
  const staff = (await User.find({ departmentRef: deptId }).select('_id').lean()).map((u) => u._id);
  return { $or: [{ department: deptId }, { coordinator: { $in: staff } }, { 'divisions.faculty': { $in: staff } }] };
}
