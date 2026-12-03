import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { scheduleReminders } from './services/reminderJob.js';

async function main() {
  await connectDb();
  const app = createApp();
  app.listen(env.port, () => console.log(`[server] NBA Tracker API on http://localhost:${env.port}`));
  scheduleReminders();
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
