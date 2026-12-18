// Keeps the NBA tasks of a course file in step with its checklist (see nbaLink.js syncedStatus).
import { Task } from '../../models/index.js';
import { syncedStatus } from './nbaLink.js';

/** Update the course-file tasks of one offering. Never throws: a failed sync must not stop a save. */
export async function syncObeTasks(off, userId = null) {
  try {
    const tasks = await Task.find({ 'source.kind': 'obe', 'source.offering': off._id, status: { $ne: 'archived' } });
    for (const t of tasks) {
      const want = syncedStatus(t, off);
      if (!want) continue;
      t.history.push({ by: userId, from: t.status, to: want, note: 'from the course file' });
      t.status = want;
      if (want === 'submitted' || want === 'verified') t.redFlag = false;
      await t.save();
    }
  } catch (e) {
    console.error('[obe] task sync failed:', e.message);
  }
}

/**
 * Make sure the course-file tasks of one offering exist for its faculty (R8): called when a course is added or its
 * divisions / faculty change. Works when the offering's semester is set up and its tasks were generated; then missing
 * tasks are created, tasks of a changed faculty member are handed over, and tasks no longer needed are archived.
 * Never throws.
 */
export async function ensureObeTasks(offeringId, userId = null) {
  try {
    const { Offering, Department, Program, Semester } = await import('../../models/index.js');
    const { planObeTasks } = await import('./nbaLink.js');
    const { applicableAkeys, offeringTemplate } = await import('./checklist.js');
    const { ACTIVITY_KEYS, ACTIVITY_LABEL } = await import('./activities.js');
    const o = await Offering.findById(offeringId).populate('course', 'code name').populate('category', 'template').lean();
    if (!o) return { created: 0 };
    const dept = await Department.findById(o.department).select('code').lean();
    const code = String(dept?.code || '').toUpperCase();
    const programs = (await Program.find().select('_id department').lean()).filter((p) => String(p.department || '').toUpperCase() === code);
    const sem = await Semester.findOne({ program: { $in: programs.map((p) => p._id) }, academicYear: o.academicYear, term: String(o.term).toUpperCase() }).populate('academicYear');
    if (!sem || !sem.tasksGeneratedAt) return { created: 0, reason: 'semester tasks not generated yet' };
    const one = {
      _id: o._id, code: o.course?.code || '', name: o.course?.name || '', coordinator: o.coordinator || null,
      divisions: o.divisions.map((d) => ({ letter: d.letter, faculty: d.faculty || null })),
      applicable: applicableAkeys(ACTIVITY_KEYS, offeringTemplate(o.templateSnapshot, o.category?.template), o.divisions.length, await (await import('./deptFlags.js')).applicableOpts(o)),
      labels: ACTIVITY_LABEL
    };
    const { plans } = planObeTasks({ semester: sem.toObject({ virtuals: true }), academicYear: sem.academicYear, offerings: [one] });
    const { todayInZone } = await import('../../utils/dates.js');
    const { env } = await import('../../config/env.js');
    if (sem.lastWorkingDay && new Date(sem.lastWorkingDay) < todayInZone(env.timezone)) {   // same rule as "Generate tasks"
      for (const p of plans) {
        p.catchUp = true; p.originalDue = p.dueDate;
        if (sem.catchUpBy) { p.dueDate = sem.catchUpBy > p.dueDate ? sem.catchUpBy : p.dueDate; p.quiet = false; } else p.quiet = true;
      }
    }
    const existing = await Task.find({ 'source.kind': 'obe', 'source.offering': o._id });
    const byKey = new Map(existing.map((t) => [t.key, t]));
    let created = 0; let moved = 0; let archived = 0;
    for (const p of plans) {
      const t = byKey.get(p.key);
      if (!t) {
        await Task.create({ ...p, semester: sem._id, history: [{ by: userId, to: 'not_started', note: 'course assigned' }] });
        created++;
      } else if (String(t.assignee) !== String(p.assignee) && !['verified', 'archived'].includes(t.status)) {
        t.history.push({ by: userId, from: t.status, to: t.status, note: 'faculty changed' });
        t.assignee = p.assignee; t.sentKeys = [];
        await t.save(); moved++;
      } else if (t.status === 'archived') {
        t.status = 'not_started'; t.assignee = p.assignee; t.history.push({ by: userId, from: 'archived', to: 'not_started', note: 'needed again' });
        await t.save(); created++;
      }
    }
    const keys = new Set(plans.map((p) => p.key));
    for (const t of existing) {
      if (!keys.has(t.key) && !['verified', 'archived'].includes(t.status)) {
        t.history.push({ by: userId, from: t.status, to: 'archived', note: 'no longer needed (divisions or faculty changed)' });
        t.status = 'archived'; t.key = `${t.key}:archived:${Date.now()}`;   // frees the key, as "Generate tasks" does
        await t.save(); archived++;
      }
    }
    return { created, moved, archived };
  } catch (e) {
    console.error('[obe] ensure tasks failed:', e.message);
    return { created: 0 };
  }
}
