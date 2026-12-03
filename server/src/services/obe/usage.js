// Is a PO / PSO, PI, category or academic year already used by course work?
// The course collections arrive in later steps (O3, O4); until they exist these counts are 0.
import mongoose from 'mongoose';

const col = (name) => mongoose.connection.collection(name);
const oid = (x) => (mongoose.isValidObjectId(x) ? new mongoose.Types.ObjectId(String(x)) : x);

/** CO-PO/PSO mapping cells (O4): { offering, coId, outcomeId, piIds: [] } */
export async function outcomeUsed(outcomeId) {
  return (await col('comappings').countDocuments({ outcomeId: oid(outcomeId), $or: [{ value: { $ne: null } }, { 'piIds.0': { $exists: true } }] }, { limit: 1 })) > 0;
}

/** The set of PI ids (as strings) that have at least one CO tick. */
export async function usedPiIds(piIds) {
  if (!piIds.length) return new Set();
  const rows = await col('comappings').distinct('piIds', { piIds: { $in: piIds.map(oid) } });
  return new Set(rows.map(String));
}

export async function categoryCourseCount(categoryId) {
  return col('courses').countDocuments({ category: oid(categoryId), isDeleted: { $ne: true } });
}

export async function yearOfferingCount(yearId) {
  return col('offerings').countDocuments({ academicYear: oid(yearId), isDeleted: { $ne: true } });
}

export async function departmentCourseCount(departmentId) {
  return col('courses').countDocuments({ department: oid(departmentId), isDeleted: { $ne: true } });
}

/** Course offerings of a course (a course with offerings cannot be removed). */
export async function courseOfferingCount(courseId) {
  return col('offerings').countDocuments({ course: oid(courseId), isDeleted: { $ne: true } });
}

/**
 * Has anyone entered work for this offering? (offerings.php has_work: COs, assessments or documents.)
 * COs live inside the offering (O4); assessments and documents in their own collections (O5, O6).
 */
export async function offeringHasWork(offering) {
  if ((offering.cos || []).length) return true;
  const q = { offering: oid(offering._id), isDeleted: { $ne: true } };
  return (await col('assessments').countDocuments(q, { limit: 1 })) > 0
    || (await col('coursedocuments').countDocuments(q, { limit: 1 })) > 0;
}

/** Does a division have marks (students), survey responses or documents? (offerings.php division_has_work) */
export async function divisionHasWork(offering, letter) {
  if ((offering.students || []).some((s) => s.division === letter)) return true;
  const q = { offering: oid(offering._id), division: letter, isDeleted: { $ne: true } };
  return (await col('surveyresponses').countDocuments(q, { limit: 1 })) > 0
    || (await col('coursedocuments').countDocuments(q, { limit: 1 })) > 0;
}
