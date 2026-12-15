import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { scheduleReminders } from './services/reminderJob.js';
import { migrate } from './services/migrate.js';
import { loadPermissions } from './services/permissionStore.js';

async function main() {
  await connectDb();
  await migrate().catch((e) => console.error('[migrate] failed (the app still starts):', e));
  await loadPermissions().catch((e) => console.error('[permissions] using the defaults:', e.message));
  const app = createApp();
  app.listen(env.port, () => console.log(`[server] NBA Tracker API on http://localhost:${env.port}`));
  // On Cloud Run the server sleeps when nobody uses it, so a timer inside it is not reliable.
  // There, Cloud Scheduler calls POST /api/cron/reminders every morning instead (see routes/cron.js).
  // K_SERVICE is set automatically by Cloud Run.
  if (!process.env.K_SERVICE) scheduleReminders();
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
