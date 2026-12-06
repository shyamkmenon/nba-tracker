// R6: the action control matrix — which role may do which action in each NBA / QAR section.
// The super admin may do everything (not in the matrix). Department roles (HoD, PC, department admin, OBE coordinator,
// criterion owner, faculty, lab in-charge) act only in their own department; institution roles (IQAC, principal,
// auditor, viewer) act in every department. Relations still apply on top of the matrix (a criterion coordinator for
// their criterion, an owner for their sub-criterion, an auditor on the audit date …).
// The matrix is kept in the database (collection "settings", key "permissions") and cached here; the defaults below are
// the rules the app had before the matrix, so nothing changes until someone edits it.
import { ROLES } from '../utils/roles.js';

const S = (x) => String(x?._id ?? x ?? '');

export const DEPT_ROLES = [ROLES.DEPT_ADMIN, ROLES.HOD, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR, ROLES.CRITERION_OWNER, ROLES.FACULTY, ROLES.LAB_INCHARGE];
export const MATRIX_ROLES = [ROLES.PRINCIPAL, ROLES.IQAC, ROLES.HOD, ROLES.COORDINATOR, ROLES.OBE_COORDINATOR, ROLES.DEPT_ADMIN, ROLES.CRITERION_OWNER, ROLES.FACULTY, ROLES.LAB_INCHARGE, ROLES.AUDITOR, ROLES.VIEWER];

/** Sections and their actions, with the default roles. */
export const SECTIONS = [
  { key: 'statements', label: 'Year statements (vision, mission, PEOs, PSOs)', actions: [{ key: 'edit', label: 'Edit and verify', roles: ['iqac', 'dept_admin', 'hod'] }] },
  { key: 'teams', label: 'Criterion teams', actions: [{ key: 'edit', label: 'Choose coordinators and members', roles: ['iqac', 'dept_admin', 'hod', 'coordinator'] }] },
  { key: 'deadlines', label: 'Criterion deadlines', actions: [{ key: 'edit', label: 'Set criterion deadlines', roles: ['iqac', 'dept_admin', 'hod', 'coordinator', 'obe_coordinator'] }] },
  { key: 'ws_view', label: 'Criterion workspace sections', actions: [{ key: 'edit', label: 'Show or hide "What NBA looks at", "Data" and "Expected marks"', roles: ['dept_admin', 'coordinator'] }] },
  { key: 'ws_answer', label: 'Answer for the SAR / QAR (in each workspace)', actions: [{ key: 'edit', label: 'See and write the answer', roles: ['iqac', 'principal', 'dept_admin', 'hod', 'coordinator', 'obe_coordinator'] }] },
  { key: 'tasks', label: 'Tasks made by hand', actions: [{ key: 'assign', label: 'Create OBE / NBA tasks and give them to faculty of the department', roles: ['hod', 'coordinator', 'obe_coordinator'] }] },
  { key: 'records', label: 'Record settings (upload / template / link)', actions: [{ key: 'edit', label: 'Change switches and templates', roles: ['iqac', 'dept_admin', 'hod', 'coordinator', 'obe_coordinator'] }] },
  { key: 'eval_department', label: 'QAR evaluation by the department', actions: [{ key: 'edit', label: 'Fill and finalise', roles: ['iqac', 'dept_admin', 'hod', 'coordinator', 'obe_coordinator'] }] },
  { key: 'eval_external', label: 'QAR evaluation by an external auditor', actions: [{ key: 'edit', label: 'Fill and finalise (auditors: only on the audit date)', roles: ['iqac', 'auditor'] }] },
  {
    key: 'atr', label: 'Action taken report',
    actions: [
      { key: 'pc', label: 'Verify as PC', roles: ['coordinator'] },
      { key: 'hod', label: 'Verify as HoD', roles: ['hod'] },
      { key: 'iqac', label: 'IQAC remarks', roles: ['iqac'] },
      { key: 'principal', label: 'Principal response', roles: ['principal'] }
    ]
  },
  {
    key: 'schedule', label: 'Audit schedule',
    actions: [
      { key: 'manage', label: 'Schedule audits and assign auditors (any department)', roles: ['iqac', 'principal'] },
      { key: 'date', label: 'Set the audit date of own department', roles: ['hod', 'coordinator', 'dept_admin'] }
    ]
  },
  {
    key: 'overview', label: 'Criteria marks of departments',
    actions: [
      { key: 'all', label: 'View all departments', roles: ['iqac', 'principal', 'viewer'] },
      { key: 'own', label: 'View own department', roles: ['hod', 'coordinator', 'obe_coordinator', 'dept_admin'] }
    ]
  }
];

export const DEFAULTS = Object.fromEntries(SECTIONS.map((s) => [s.key, Object.fromEntries(s.actions.map((a) => [a.key, [...a.roles]]))]));

let matrix = DEFAULTS;
/** Use a matrix (from the database, or null for the defaults). Unknown sections / actions keep their defaults. */
export function setMatrix(m) {
  matrix = Object.fromEntries(SECTIONS.map((s) => [s.key, Object.fromEntries(s.actions.map((a) => {
    const v = m?.[s.key]?.[a.key];
    return [a.key, Array.isArray(v) ? v.filter((r) => MATRIX_ROLES.includes(r)) : [...a.roles]];
  }))]));
  return matrix;
}
export const getMatrix = () => matrix;

/**
 * May this user do this action in this section (for this department)? deptId = null: any department.
 * Department roles count only in their own department.
 */
export function can(user, section, action, deptId = null) {
  if (!user) return false;
  const roles = user.roles || [];
  if (roles.includes(ROLES.SUPERADMIN)) return true;
  const allowed = matrix[section]?.[action] || [];
  return roles.some((r) => allowed.includes(r) && (!DEPT_ROLES.includes(r) || deptId === null || S(user.departmentRef) === S(deptId)));
}

/** Which roles of the user give a right that holds in every department (not only their own). */
export const canAnywhere = (user, section, action) => (user?.roles || []).includes(ROLES.SUPERADMIN) || (user?.roles || []).some((r) => (matrix[section]?.[action] || []).includes(r) && !DEPT_ROLES.includes(r));
