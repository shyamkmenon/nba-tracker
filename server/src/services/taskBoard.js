// R8: "My tasks" — one list for every kind of work a person has:
//   nba    a sub-criterion workspace given to the person (owner), due on its effective deadline
//   crit   a criterion the person coordinates (C1 … C9), due on the criterion's deadline
//   obe    a course-file step (made when a course is given to the faculty)
//   task   a task of the semester calendar (task templates)
//   manual a task made by hand by the HoD / PC / OBE coordinator (NBA or OBE)
//   atr    an action of the Action Taken Report given to the person
// Pure: no database. The route (routes/tasks.js) loads the documents and calls these.
import { isoDay, diffDays } from '../utils/dates.js';

const S = (x) => String(x?._id ?? x ?? '');
export const TASK_TEXT = { not_started: 'Not started', in_progress: 'In progress', submitted: 'Submitted', verified: 'Verified', rejected: 'Returned', archived: 'Archived' };
export const KIND_TEXT = { nba: 'NBA sub-criterion', crit: 'NBA criterion', obe: 'Course file', task: 'Semester task', manual: 'Given task', atr: 'Action taken' };
export const isDoneStatus = (s) => s === 'submitted' || s === 'verified';

/** Days left (negative = late) and the overdue flag, for a due date and a status. */
export function dueFacts(due, done, today, quiet = false) {
  if (!due) return { due: '', daysLeft: null, overdue: false };
  const left = diffDays(due, today);
  return { due: isoDay(due), daysLeft: left, overdue: !done && !quiet && left < 0 };
}

/** One sub-criterion workspace as a board item. */
export function nbaItem({ sub, ws, team, effective, statusText, cay, today, names }) {
  const status = ws?.status || 'not_started';
  const done = isDoneStatus(status);
  const owner = S(ws?.owner);
  return {
    id: `nba:${sub.code}`, kind: 'nba', category: 'NBA', crit: `C${String(sub.code).split('.')[0]}`, code: sub.code,
    title: `${sub.code} ${sub.title}`, status, statusText: statusText[status] || status, done,
    ...dueFacts(effective, done, today),
    owner: owner ? { _id: owner, name: names.get(owner) || '' } : null,
    coordinator: team?.coordinator ? S(team.coordinator) : '',
    link: `/nba/${encodeURIComponent(sub.code)}?cay=${encodeURIComponent(cay)}`
  };
}

/** A criterion the user coordinates: its progress (sub-criteria submitted or verified) and its deadline. */
export function critItem({ crit, team, subItems, cay, today, names }) {
  const doneN = subItems.filter((x) => x.done).length;
  const done = subItems.length > 0 && doneN === subItems.length;
  const noOwner = subItems.filter((x) => !x.owner).length;
  const coord = S(team?.coordinator);
  return {
    id: `crit:${crit.code}`, kind: 'crit', category: 'NBA', crit: crit.code, code: crit.code,
    title: `Coordinate ${crit.code} ${crit.title}`, status: done ? 'submitted' : doneN ? 'in_progress' : 'not_started',
    statusText: `${doneN} of ${subItems.length} sub-criteria submitted${noOwner ? ` · ${noOwner} without owner` : ''}`, done,
    ...dueFacts(team?.deadline, done, today),
    owner: coord ? { _id: coord, name: names.get(coord) || '' } : null, coordinator: coord,
    link: `/nba/teams?cay=${encodeURIComponent(cay)}`
  };
}

/** A Task document (course file, semester calendar or made by hand) as a board item. */
export function taskItem(t, { today, names, me }) {
  const kind = t.source?.kind === 'obe' ? 'obe' : t.source?.kind === 'manual' ? 'manual' : 'task';
  const done = isDoneStatus(t.status);
  const owner = S(t.assignee);
  const codes = t.criterionCodes || [];
  return {
    id: `task:${S(t._id)}`, taskId: S(t._id), kind, category: t.category || (kind === 'obe' ? 'OBE' : 'NBA'),
    crit: codes.length ? `C${String(codes[0]).split('.')[0]}` : '', code: codes.join(', '), criterionCodes: codes,
    title: t.title, description: t.description || '', status: t.status, statusText: TASK_TEXT[t.status] || t.status, done,
    ...dueFacts(t.dueDate, done, today, t.quiet), catchUp: Boolean(t.catchUp),
    owner: owner ? { _id: owner, name: names.get(owner) || '' } : null,
    createdBy: t.createdBy ? { _id: S(t.createdBy), name: names.get(S(t.createdBy)) || '' } : null,
    mine: owner === S(me), link: t.link || ''
  };
}

/** One ATR row given to someone as a board item. */
export function atrItem(atr, row, { today, names }) {
  const owner = S(row.responsible);
  const done = Boolean(row.done);
  return {
    id: `atr:${S(atr._id)}:${row.key}`, kind: 'atr', category: 'NBA', crit: `C${row.crit}`, code: row.key,
    title: `ATR ${row.key}: ${row.action || row.title || 'action'}`, description: row.remarks || '',
    status: done ? 'verified' : 'in_progress', statusText: done ? 'Done' : 'Open', done,
    ...dueFacts(row.deadline, done, today),
    owner: owner ? { _id: owner, name: names.get(owner) || '' } : null,
    link: `/qar/atr?cay=${encodeURIComponent(atr.cay)}&term=${atr.term}&kind=${atr.kind}`
  };
}

/** Does a task belong to one of these criteria ("C3" ↔ "3.7.2")? */
export const inCriteria = (item, crits) => (item.criterionCodes || [item.code]).some((c) => crits.has(`C${String(c).split('.')[0]}`)) || crits.has(item.crit);

/** Sort: open before done; then by due date (no date last); then by title. */
export function sortItems(list) {
  return [...list].sort((a, b) => (a.done - b.done) || ((a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0) || a.title.localeCompare(b.title));
}

/** Check a task made by hand. Returns { error } or the clean fields. */
export function cleanManual(body, deptPeopleIds) {
  const title = String(body.title || '').trim();
  if (title.length < 3) return { error: 'Write a title (at least 3 letters).' };
  const category = body.category === 'OBE' ? 'OBE' : 'NBA';
  const due = String(body.dueDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return { error: 'Choose the due date.' };
  const ok = new Set((deptPeopleIds || []).map(S));
  const assignees = [...new Set((body.assignees || []).map(S))];
  if (!assignees.length) return { error: 'Choose at least one faculty member.' };
  if (assignees.some((a) => !ok.has(a))) return { error: 'Tasks can be given only to active members of this department.' };
  const codes = [...new Set((body.criterionCodes || []).map((c) => String(c).trim()).filter((c) => /^\d+(\.\d+)*$/.test(c)))];
  const link = String(body.link || '').trim();
  if (link && !/^(\/|https?:\/\/)/.test(link)) return { error: 'The link must start with / (a page of this app) or http(s)://.' };
  return { title, description: String(body.description || '').trim().slice(0, 3000), category, dueDate: new Date(`${due}T00:00:00Z`), assignees, criterionCodes: codes, link };
}
