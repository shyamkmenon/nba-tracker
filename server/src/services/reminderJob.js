// The nightly reminder job. It uses decideReminders() for the rules and does the sending here.
import cron from 'node-cron';
import { Task, User } from '../models/index.js';
import { decideReminders, isDigestDay } from './reminderRules.js';
import { notifyUser } from './notify.js';
import { sendMail } from './mailer.js';
import { todayInZone, addDays, isoDay } from '../utils/dates.js';
import { ROLES } from '../utils/roles.js';
import { env } from '../config/env.js';
import { runNbaDeadlines } from './nba/deadlineJob.js';
import { runAtrDeadlines } from './nba/atrDeadlineJob.js';
import { runAuditReminders } from './nba/auditReminderJob.js';

const OPEN = ['not_started', 'in_progress', 'rejected'];

function messageFor(action, task) {
  const due = isoDay(task.dueDate);
  switch (action.kind || action.type) {
    case 'before_due': return { title: `Due in ${action.daysLeft} day(s): ${task.title}`, message: `"${task.title}" is due on ${due}.` };
    case 'due_today': return { title: `Due today: ${task.title}`, message: `"${task.title}" is due today (${due}).` };
    case 'overdue': return { title: `Overdue: ${task.title}`, message: `"${task.title}" was due on ${due}. Please complete it.` };
    case 'escalate': return { title: `Overdue ${action.daysOverdue} days: ${task.title}`, message: `"${task.title}" given to ${task.assignee?.name} was due on ${due} and is ${action.daysOverdue} days overdue.` };
    default: return { title: task.title, message: '' };
  }
}

export async function runReminders(today = todayInZone(env.timezone)) {
  const horizon = addDays(today, 60); // reminders can start up to 60 days before the due date (e.g. 30, 14, 7, 2, 0)
  const tasks = await Task.find({ status: { $in: OPEN }, quiet: { $ne: true }, dueDate: { $lte: horizon } }).populate('assignee').populate('template', 'code');
  const hods = await User.find({ roles: ROLES.HOD, isActive: true });
  const coordinators = await User.find({ roles: ROLES.COORDINATOR, isActive: true });
  let sent = 0;
  // tasks every faculty member gets (the semester report, T32): one summary to the coordinator / HoD, not one per person
  const GROUPED = ['T32'];
  const grouped = {};   // `${kind}|${title}` → { msg, link, names: [] }

  for (const task of tasks) {
    const { actions, markKeys } = decideReminders(task, today);
    for (const a of actions) {
      const msg = messageFor(a, task);
      const link = task.link || `/tasks?focus=${task._id}`;   // course-file tasks open the course file
      if (a.type === 'remind' && a.to === 'owner') { await notifyUser(task.assignee, { type: a.kind, ...msg, task, link }); sent += 1; }
      const group = GROUPED.includes(task.template?.code) && (a.to === 'coordinator' || a.type === 'escalate');
      if (group) {
        const k = `${a.type === 'escalate' ? 'escalate' : 'due_today'}|${task.title}`;
        (grouped[k] = grouped[k] || { kind: a.type === 'escalate' ? 'escalate' : 'due_today', title: task.title, due: task.dueDate, link: task.link ? task.link.replace('/my-report', '/faculty-reports') : '/tasks', names: [] }).names.push(task.assignee?.name || '?');
        if (a.type === 'redflag') task.redFlag = true;
        continue;
      }
      if (a.type === 'remind' && a.to === 'coordinator') {
        for (const c of coordinators) if (String(c._id) !== String(task.assignee?._id)) { await notifyUser(c, { type: 'due_today', ...msg, task, link }); sent += 1; }
      }
      if (a.type === 'escalate') { for (const h of hods) { await notifyUser(h, { type: 'escalate', ...msg, task, link }); sent += 1; } }
      if (a.type === 'redflag') task.redFlag = true;
    }
    if (markKeys.length) {
      task.sentKeys = [...new Set([...task.sentKeys, ...markKeys])];
      await task.save();
    }
  }

  for (const g of Object.values(grouped)) {
    const who = g.kind === 'escalate' ? hods : coordinators;
    const title = g.kind === 'escalate' ? `${g.names.length} faculty overdue: ${g.title}` : `Due today for ${g.names.length} faculty: ${g.title}`;
    const message = `Not done yet: ${g.names.join(', ')}.`;
    for (const u of who) { await notifyUser(u, { type: g.kind, title, message, link: g.link }); sent += 1; }
  }

  // R2: NBA sub-criterion deadlines
  const nba = await runNbaDeadlines(today).catch((e) => { console.error('[reminders] NBA deadlines failed', e); return { sent: 0 }; });
  sent += nba.sent;
  // R5: action taken report deadlines
  const atr = await runAtrDeadlines(today).catch((e) => { console.error('[reminders] ATR deadlines failed', e); return { sent: 0 }; });
  sent += atr.sent;
  // R6: audit dates
  const aud = await runAuditReminders(today).catch((e) => { console.error('[reminders] audit dates failed', e); return { sent: 0 }; });
  sent += aud.sent;

  if (isDigestDay(today)) await sendWeeklyDigest();
  console.log(`[reminders] ${isoDay(today)}: ${tasks.length} tasks checked, ${sent} notices sent`);
  return { checked: tasks.length, sent };
}

/** One email per person on Mondays with all their open NBA tasks. */
export async function sendWeeklyDigest() {
  const open = await Task.find({ status: { $in: OPEN }, quiet: { $ne: true } }).populate('assignee').sort({ dueDate: 1 });
  const byUser = new Map();
  for (const t of open) {
    if (!t.assignee) continue;
    const k = String(t.assignee._id);
    if (!byUser.has(k)) byUser.set(k, { user: t.assignee, tasks: [] });
    byUser.get(k).tasks.push(t);
  }
  for (const { user, tasks } of byUser.values()) {
    const lines = tasks.map((t) => `- ${isoDay(t.dueDate)}  ${t.title}  [${t.criterionCodes.join(', ')}]`);
    await sendMail({ to: user.email, subject: `[NBA Tracker] Your NBA tasks this week (${tasks.length})`, text: `Pending NBA tasks:\n\n${lines.join('\n')}\n\nOpen: ${env.clientUrl}/tasks` });
  }
}

export function scheduleReminders() {
  cron.schedule(env.reminderCron, () => { runReminders().catch((e) => console.error('[reminders] failed', e)); }, { timezone: env.timezone });
  console.log(`[reminders] scheduled "${env.reminderCron}" (${env.timezone})`);
}
