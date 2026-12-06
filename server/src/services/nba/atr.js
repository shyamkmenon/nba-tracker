// R5: Action Taken Report (ATR) on a QAR audit — pure rules (no database).
//
// After an evaluation (department or external) is finalised, every sub-criterion with an auditor remark (records not
// available, or the auditor's own remarks) becomes a row: Criterion | Sub-criterion | Auditor remarks | Action taken
// (with a deadline and who does it) | Remarks by IQAC | Principal response.
// Each criterion's rows move through the verification flow together:
//   action (criterion coordinator writes the actions and deadlines)  →  pc (programme coordinator verifies)
//   →  hod (HoD verifies)  →  iqac (IQAC adds remarks, verifies)  →  principal (principal responds)  →  closed
// At any verifying step the rows can be returned to the criterion coordinator with a note.
import { ROLES, hasAnyRole } from '../../utils/roles.js';

export const STAGES = ['action', 'pc', 'hod', 'iqac', 'principal', 'closed'];
export const STAGE_LABEL = { action: 'Criterion coordinator: action taken', pc: 'PC: verify', hod: 'HoD: verify', iqac: 'IQAC: remarks', principal: 'Principal: response', closed: 'Closed' };
export const STAGE_SHORT = { action: 'Coordinator', pc: 'PC', hod: 'HoD', iqac: 'IQAC', principal: 'Principal', closed: 'Closed' };
export const nextStage = (s) => STAGES[Math.min(STAGES.indexOf(s) + 1, STAGES.length - 1)];

const S = (x) => String(x?._id ?? x ?? '');
const ownDept = (user, deptId) => S(user?.departmentRef) === S(deptId);

/**
 * May this user act on a criterion's rows at this stage?
 * action: the criterion coordinator (if the criterion has none: the HoD / PC / department admin);
 * pc: the programme coordinator; hod: the HoD; iqac: IQAC; principal: the principal. The super admin may act anywhere.
 */
export function canActAt(user, stage, { deptId, isCoordinator = false, hasCoordinator = true }) {
  if (!user || stage === 'closed') return false;
  if (hasAnyRole(user, [ROLES.SUPERADMIN])) return true;
  if (stage === 'action') return isCoordinator || (!hasCoordinator && ownDept(user, deptId) && hasAnyRole(user, [ROLES.HOD, ROLES.COORDINATOR, ROLES.DEPT_ADMIN]));
  if (stage === 'pc') return ownDept(user, deptId) && hasAnyRole(user, [ROLES.COORDINATOR]);
  if (stage === 'hod') return ownDept(user, deptId) && hasAnyRole(user, [ROLES.HOD]);
  if (stage === 'iqac') return hasAnyRole(user, [ROLES.IQAC]);
  if (stage === 'principal') return hasAnyRole(user, [ROLES.PRINCIPAL]);
  return false;
}

/** The ATR rows from an evaluation result (evaluate() of shared/qarEval.js): sub-criteria with an auditor remark. */
export function rowsFromEvaluation(result) {
  const rows = [];
  for (const c of result.criteria) {
    for (const it of c.items) {
      if (it.group) continue;
      const lines = it.observation.filter((l) => l !== 'All records available.');
      if (!lines.length) continue;
      rows.push({ key: it.no, crit: c.crit, title: it.title, remarks: lines.join('\n'), marks: it.tot, max: it.max });
    }
  }
  return rows;
}

/**
 * Bring the rows up to date with the evaluation (when it was reopened and changed): new remarks are added, changed
 * remarks are updated (the action stays), rows whose remarks went away are marked "dropped" (kept for the record).
 */
export function mergeRows(old, fresh) {
  const byKey = new Map(old.map((r) => [r.key, r]));
  const out = fresh.map((f) => {
    const o = byKey.get(f.key);
    return o ? { ...o, remarks: f.remarks, title: f.title, marks: f.marks, max: f.max, dropped: false } : { ...f, action: '', deadline: null, responsible: null, done: false, iqacRemark: '', principalResponse: '', dropped: false };
  });
  for (const o of old) if (!fresh.some((f) => f.key === o.key)) out.push({ ...o, dropped: true });
  return out.sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
}

/** What stops the criterion coordinator from sending a criterion's rows to the PC ([] = nothing). */
export function actionProblems(rows) {
  const p = [];
  for (const r of rows.filter((x) => !x.dropped)) {
    if (String(r.action || '').trim().split(/\s+/).filter(Boolean).length < 3) p.push(`${r.key}: write the action taken / planned (a few words).`);
    if (!r.deadline) p.push(`${r.key}: give a deadline.`);
  }
  return p;
}

/** Counts for the screen: rows, actions written, done, overdue (deadline passed, not done). today = Date (day). */
export function rowCounts(rows, today) {
  const live = rows.filter((r) => !r.dropped);
  const overdue = live.filter((r) => r.deadline && !r.done && new Date(r.deadline) < today).length;
  return { total: live.length, withAction: live.filter((r) => String(r.action || '').trim()).length, done: live.filter((r) => r.done).length, overdue };
}
