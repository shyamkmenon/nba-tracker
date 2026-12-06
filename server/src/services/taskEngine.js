// Task engine: turns task templates + semester dates into real tasks with due dates.
// Pure functions only (no database), so they can be unit-tested.
//
// Due date rule:  dueDate = anchorDate(trigger) + offsetDays
// Repeating tasks (weekly / monthly) repeat from the first due date until the last working day.

import { addDays, addMonths, toDateOnly, isoDay } from '../utils/dates.js';
import { ROLES, ALL_FACULTY_OWNERS, OWNER_ROLE_FALLBACK } from '../utils/roles.js';

export const TRIGGERS = ['SEM_START', 'MID_TERM', 'LAST_WORKING_DAY', 'RESULT_DATE', 'YEAR_START', 'YEAR_END', 'EVENT'];
export const REPEATS = ['SEMESTER', 'WEEKLY', 'MONTHLY', 'YEARLY', 'ON_EVENT'];

/** Find the date a trigger points to, or null if that date is not set yet. */
export function anchorDate(trigger, semester, academicYear) {
  switch (trigger) {
    case 'SEM_START': return toDateOnly(semester.startDate);
    case 'MID_TERM': return toDateOnly(semester.midTermDate);
    case 'LAST_WORKING_DAY': return toDateOnly(semester.lastWorkingDay);
    case 'RESULT_DATE': return toDateOnly(semester.resultDate);
    case 'YEAR_START': return toDateOnly(academicYear?.startDate);
    case 'YEAR_END': return toDateOnly(academicYear?.endDate);
    default: return null; // EVENT: created when the event is recorded, not by date
  }
}

/** All due dates for one template in one semester. */
export function dueDatesFor(template, semester, academicYear) {
  if (template.repeat === 'ON_EVENT' || template.trigger === 'EVENT') return { dates: [], reason: 'event-based' };
  if (template.repeat === 'YEARLY' && !semester.isFirstOfYear) return { dates: [], reason: 'yearly task: created in the first semester of the year only' };

  const anchor = anchorDate(template.trigger, semester, academicYear);
  if (!anchor) return { dates: [], reason: `date for ${template.trigger} is not set` };

  const first = addDays(anchor, Number(template.offsetDays) || 0);

  if (template.repeat === 'WEEKLY' || template.repeat === 'MONTHLY') {
    const end = toDateOnly(semester.lastWorkingDay);
    if (!end) return { dates: [], reason: 'last working day is not set' };
    const dates = [];
    let d = first;
    let i = 0;
    while (d.getTime() <= end.getTime() && i < 60) {
      dates.push(d);
      i += 1;
      d = template.repeat === 'WEEKLY' ? addDays(first, 7 * i) : addMonths(first, i);
    }
    return { dates, reason: dates.length ? null : 'first due date falls after the last working day' };
  }
  return { dates: [first], reason: null };
}

/** The page a task opens: the semester QAR (T23), the faculty semester report (T32); none otherwise. */
export function linkFor(template, semester, academicYear) {
  const page = { T23: '/qar/report', T32: '/my-report' }[template.code];
  if (!page) return '';
  const term = String(semester.term || '').toLowerCase() === 'even' ? 'even' : 'odd';
  return `${page}?term=${term}${academicYear?.label ? `&cay=${encodeURIComponent(academicYear.label)}` : ''}`;
}

/** Which users get a task, based on the template's owner name. */
export function resolveAssignees(ownerRole, users) {
  const owner = String(ownerRole || '').trim().toLowerCase();
  const active = users.filter((u) => u.isActive !== false);

  if (ALL_FACULTY_OWNERS.includes(owner)) {
    return { assignees: active.filter((u) => u.roles?.includes(ROLES.FACULTY)), fallback: false };
  }
  // 1) users who hold this duty, e.g. "Project coordinator"
  const byDuty = active.filter((u) => (u.duties || []).some((d) => String(d).trim().toLowerCase() === owner));
  if (byDuty.length) return { assignees: byDuty, fallback: false };

  // 2) a role that matches the owner name (HoD, OBE coordinator, ...)
  const role = OWNER_ROLE_FALLBACK[owner];
  if (role) {
    const byRole = active.filter((u) => u.roles?.includes(role));
    if (byRole.length) return { assignees: byRole, fallback: false };
  }
  // 3) nobody found: give it to the programme coordinator(s) so it is not lost
  return { assignees: active.filter((u) => u.roles?.includes(ROLES.COORDINATOR)), fallback: true };
}

/**
 * Build the list of tasks to create for a semester.
 * Returns { plans, skipped, unassigned }. Each plan has a `key` that is unique,
 * so running this again for the same semester never makes duplicates.
 */
export function planSemesterTasks({ semester, academicYear, templates, users }) {
  const plans = [];
  const skipped = [];
  const unassigned = [];

  for (const t of templates) {
    if (t.isActive === false || t.isDeleted) continue;
    const { dates, reason } = dueDatesFor(t, semester, academicYear);
    if (!dates.length) { skipped.push({ template: t.code, reason }); continue; }

    const { assignees, fallback } = resolveAssignees(t.ownerRole, users);
    if (!assignees.length) { unassigned.push({ template: t.code, ownerRole: t.ownerRole }); continue; }
    if (fallback) unassigned.push({ template: t.code, ownerRole: t.ownerRole, givenTo: 'coordinator' });

    dates.forEach((dueDate, idx) => {
      for (const u of assignees) {
        plans.push({
          key: `${semester._id}:${t._id}:${u._id}:${isoDay(dueDate)}`,
          template: t._id,
          title: dates.length > 1 ? `${t.title} (${idx + 1})` : t.title,
          dueDate,
          assignee: u._id,
          criterionCodes: t.criterionCodes || [],
          evidenceFiles: t.evidenceFiles || [],
          reminderDays: t.reminderDays?.length ? t.reminderDays : [7, 2, 0],
          escalateAfterDays: t.escalateAfterDays ?? 3,
          link: linkFor(t, semester, academicYear)
        });
      }
    });
  }
  return { plans, skipped, unassigned };
}
