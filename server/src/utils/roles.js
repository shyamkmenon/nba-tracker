// System roles decide what a user may do in the app (permissions).
// "Duties" are job titles such as "Project coordinator" that decide which tasks a user gets.

export const ROLES = Object.freeze({
  SUPERADMIN: 'superadmin',          // IT / IQAC admin: everything, incl. NBA master structure
  DEPT_ADMIN: 'dept_admin',          // OBE: admin of one department (HoD or NBA coordinator)
  PRINCIPAL: 'principal',            // Principal / IQAC head: view all, institute-level data
  IQAC: 'iqac',                      // IQAC coordinator: audits, year statements, all departments (view)
  HOD: 'hod',                        // Head of Department
  COORDINATOR: 'coordinator',        // NBA / Programme coordinator
  CRITERION_OWNER: 'criterion_owner',// Owner of one or more criteria (C1..C9)
  OBE_COORDINATOR: 'obe_coordinator',
  FACULTY: 'faculty',
  LAB_INCHARGE: 'lab_incharge',
  AUDITOR: 'auditor',                // external QAR auditor / evaluator (R4)
  VIEWER: 'viewer'                   // read-only (mock NBA team)
});

export const ALL_ROLES = Object.values(ROLES);

// Who may manage the NBA structure, semesters and task templates.
export const MANAGERS = [ROLES.SUPERADMIN, ROLES.HOD, ROLES.COORDINATOR];

// Who may verify evidence (never their own upload - checked in the route).
export const VERIFIERS = [ROLES.SUPERADMIN, ROLES.HOD, ROLES.COORDINATOR, ROLES.CRITERION_OWNER, ROLES.OBE_COORDINATOR];

// Owner names used in the master sheet that mean "every teaching faculty member".
// (In Phase 2 "Course faculty" will be narrowed to the faculty of each course.)
export const ALL_FACULTY_OWNERS = ['course faculty', 'all faculty', 'project guides', 'mentors'];

// When no user has the duty named in a template, fall back to a role.
export const OWNER_ROLE_FALLBACK = {
  'hod': ROLES.HOD,
  'programme coordinator': ROLES.COORDINATOR,
  'nba coordinator': ROLES.COORDINATOR,
  'obe coordinator': ROLES.OBE_COORDINATOR,
  'lab in-charge': ROLES.LAB_INCHARGE,
  'iqac': ROLES.IQAC
};

export function hasAnyRole(user, roles) {
  return Boolean(user && Array.isArray(user.roles) && user.roles.some((r) => roles.includes(r)));
}

/** OBE: may this user manage this department (its PSOs, courses, offerings ...)? */
export function canManageDepartment(user, departmentId) {
  if (hasAnyRole(user, [ROLES.SUPERADMIN])) return true;
  return hasAnyRole(user, [ROLES.DEPT_ADMIN]) && departmentId != null && String(user.departmentRef) === String(departmentId);
}

/**
 * Who verifies a department's course files (approve / return / unlock): the super admin, the department admin,
 * and the department's HoD, programme coordinator (PC) and OBE / IQAC coordinator.
 */
export function canReviewDepartment(user, deptId) {
  if (!user) return false;
  if (hasAnyRole(user, [ROLES.SUPERADMIN])) return true;
  const own = deptId && String(user.departmentRef ?? '') === String(deptId);
  return Boolean(own && hasAnyRole(user, [ROLES.DEPT_ADMIN, ROLES.HOD, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR]));
}
