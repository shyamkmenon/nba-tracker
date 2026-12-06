// R2: QAR roles and deadlines — pure rules (no database), so the tests can run them.
//
//   Criterion team (one per department, CAY and criterion C1 … C9):
//     - a CRITERION COORDINATOR and MEMBERS, chosen by the super admin, IQAC, department admin, HoD or PC;
//     - the criterion's DEADLINE, set by the PC / OBE coordinator (also the super admin, IQAC, department admin, HoD).
//   The criterion coordinator gives each sub-criterion to a member (the workspace owner) and sets each
//   sub-criterion's deadline, on or before the criterion's deadline. The coordinator can open and fill every
//   sub-criterion of the criterion; a member sees only the sub-criteria given to them.
import { ROLES, hasAnyRole } from '../../utils/roles.js';
import { diffDays, toDateOnly, isoDay } from '../../utils/dates.js';
import { can } from '../permissions.js';

const S = (x) => String(x?._id ?? x ?? '');

/** People who see every department and every workspace (read only, unless they are also reviewers). */
export const VIEW_ALL = [ROLES.SUPERADMIN, ROLES.PRINCIPAL, ROLES.IQAC, ROLES.VIEWER];

/** May this user choose criterion coordinators and members for this department? */
export function canSetTeams(user, deptId) {
  return can(user, 'teams', 'edit', deptId);         // action control matrix (R6)
}

/** May this user set the criterion deadlines for this department? (PC / OBE coordinator, and the admins) */
export function canSetCriterionDeadlines(user, deptId) {
  return can(user, 'deadlines', 'edit', deptId);     // action control matrix (R6)
}

/** May this user change the record settings (upload / template / link switches, own templates)? */
export function canManageRecords(user, deptId) {
  return can(user, 'records', 'edit', deptId);
}

/** The criterion code of a sub-criterion: "4.1.2" → "C4". */
export const criterionOf = (code) => `C${String(code).split('.')[0]}`;

/** The user's place in a team: 'coordinator', 'member' or null. */
export function teamRole(team, userId) {
  if (!team) return null;
  if (S(team.coordinator) === S(userId)) return 'coordinator';
  if ((team.members || []).some((m) => S(m) === S(userId))) return 'member';
  return null;
}

/**
 * Who may open (see) a sub-criterion's workspace: everyone with a view-all role, the reviewers of the department,
 * the coordinator of its criterion, and its owner.
 */
export function canOpenWorkspace({ viewAll, isReviewer, isCoordinator, ownerId, userId }) {
  return Boolean(viewAll || isReviewer || isCoordinator || (ownerId && S(ownerId) === S(userId)));
}

/** The deadline that counts for a sub-criterion: its own, else the criterion's; the earlier one when both are set. */
export function effectiveDeadline(subDeadline, criterionDeadline) {
  const a = toDateOnly(subDeadline); const b = toDateOnly(criterionDeadline);
  if (a && b) return a < b ? a : b;
  return a || b || null;
}

/** Problem with a sub-criterion deadline ('' = fine). */
export function subDeadlineProblem(subDeadline, criterionDeadline, code = '') {
  const a = toDateOnly(subDeadline); const b = toDateOnly(criterionDeadline);
  if (!a || !b) return '';
  return a > b ? `${code ? `${code}: ` : ''}the deadline ${isoDay(a)} is after the criterion's deadline ${isoDay(b)}.` : '';
}

/** Done for deadline purposes: submitted or verified. */
export const isDone = (status) => status === 'submitted' || status === 'verified';

/**
 * The deadline reminder a sub-criterion needs today (or null). Sent to the owner (or the coordinator when it has no
 * owner): 7 days before, 2 days before, on the day, the day after, and then every 7 days while it is overdue.
 * Keys include the deadline, so a changed deadline starts again. Only the latest due reminder is sent (no flood).
 */
export function deadlineReminder(deadline, status, today, sentKeys = []) {
  const d = toDateOnly(deadline);
  if (!d || isDone(status)) return null;
  const left = diffDays(d, today);
  const day = isoDay(d);
  const sent = new Set(sentKeys);
  if (left > 7) return null;
  if (left >= 0) {
    const kind = left === 0 ? 'd0' : left <= 2 ? 'd2' : 'd7';
    const key = `${kind}|${day}`;
    return sent.has(key) ? null : { kind, key, daysLeft: left, deadline: day };
  }
  const late = -left;
  const round = Math.floor((late - 1) / 7);                 // 1–7 days late: round 0, 8–14: round 1 …
  const key = `od${round}|${day}`;
  return sent.has(key) ? null : { kind: 'overdue', key, daysLate: late, deadline: day, escalate: late >= 7 };
}

/** The message of a deadline reminder. */
export function reminderText(r, code, title, cay) {
  if (r.kind === 'overdue') return { title: `Overdue ${r.daysLate} day${r.daysLate === 1 ? '' : 's'}: NBA ${code}`, message: `${code} ${title} (CAY ${cay}) was due on ${r.deadline}. Please complete and submit it.` };
  if (r.kind === 'd0') return { title: `Due today: NBA ${code}`, message: `${code} ${title} (CAY ${cay}) is due today (${r.deadline}).` };
  return { title: `Due in ${r.daysLeft} day${r.daysLeft === 1 ? '' : 's'}: NBA ${code}`, message: `${code} ${title} (CAY ${cay}) is due on ${r.deadline}.` };
}

/** Pure: check a team change. Returns { error } or { value: { coordinator, members } } (coordinator not in members). */
export function cleanTeam({ coordinator, members }, deptPeopleIds) {
  const ok = new Set((deptPeopleIds || []).map(S));
  const c = coordinator ? S(coordinator) : '';
  if (c && !ok.has(c)) return { error: 'The coordinator must be an active member of this department.' };
  const ms = [...new Set((members || []).map(S))].filter((m) => m && m !== c);
  const bad = ms.filter((m) => !ok.has(m));
  if (bad.length) return { error: 'Every member must be an active member of this department.' };
  return { value: { coordinator: c || null, members: ms } };
}
