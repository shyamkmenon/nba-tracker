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
