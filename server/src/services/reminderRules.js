// Reminder rules: decide which reminders a task needs today.
// Pure function (no database, no email) so it can be unit-tested.
//
// Rules (from the work plan, Section 5):
//   - remind the owner 7 days and 2 days before the due date, and on the due date
//     (the due-date alert also goes to the coordinator)
//   - the day after the due date: "overdue" reminder to the owner
//   - 3 days overdue: escalate to the HoD
//   - 7 days overdue: red flag on the Principal / IQAC dashboard
// Every reminder is sent only once; `sentKeys` remembers what was already sent.
// If the nightly job missed some days, only the most recent reminder is sent (no flood).

import { diffDays } from '../utils/dates.js';

const DONE = ['submitted', 'verified', 'archived'];

export function decideReminders(task, today, opts = {}) {
  const redFlagAfterDays = opts.redFlagAfterDays ?? 7;
  const sent = new Set(task.sentKeys || []);
  const actions = [];
  const markKeys = [];

  if (DONE.includes(task.status)) return { actions, markKeys, daysLeft: null };

  const daysLeft = diffDays(task.dueDate, today);
  const reminderDays = [...new Set((task.reminderDays?.length ? task.reminderDays : [7, 2, 0]).map(Number))]
    .filter((d) => d >= 0)
    .sort((a, b) => b - a);

  if (daysLeft >= 0) {
    // Reminders whose day has come (daysLeft <= d). Send only the latest one.
    const due = reminderDays.filter((d) => daysLeft <= d && !sent.has(`remind-${d}`));
    if (due.length) {
      const d = Math.min(...due);
      actions.push({ type: 'remind', to: 'owner', kind: d === 0 ? 'due_today' : 'before_due', daysLeft });
      if (d === 0) actions.push({ type: 'remind', to: 'coordinator', kind: 'due_today', daysLeft });
      due.forEach((x) => markKeys.push(`remind-${x}`)); // older ones are now pointless
    }
    return { actions, markKeys, daysLeft };
  }

  const overdue = -daysLeft;
  const escalateAfter = task.escalateAfterDays ?? 3;

  if (!sent.has('overdue')) {
    actions.push({ type: 'remind', to: 'owner', kind: 'overdue', daysOverdue: overdue });
    markKeys.push('overdue');
  }
  if (overdue >= escalateAfter && !sent.has('escalate')) {
    actions.push({ type: 'escalate', to: 'hod', daysOverdue: overdue });
    markKeys.push('escalate');
  }
  if (overdue >= redFlagAfterDays && !sent.has('redflag')) {
    actions.push({ type: 'redflag', daysOverdue: overdue });
    markKeys.push('redflag');
  }
  // Earlier "before due" reminders are no longer useful.
  reminderDays.forEach((d) => { if (!sent.has(`remind-${d}`)) markKeys.push(`remind-${d}`); });
  return { actions, markKeys, daysLeft };
}

/** The weekly digest goes out on Mondays (day 1). `today` is a date-only value. */
export function isDigestDay(today) {
  return today.getUTCDay() === 1;
}
