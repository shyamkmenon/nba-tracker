// Daily reminder run, for hosting where the server sleeps between visits (Google Cloud Run).
// Cloud Scheduler calls:  POST /api/cron/reminders   with the header   x-cron-secret: <CRON_SECRET>
// Without CRON_SECRET set on the server, this address is switched off.
import crypto from 'node:crypto';
import { Router } from 'express';
import { runReminders } from '../services/reminderJob.js';
import { asyncHandler } from '../middleware/common.js';

const router = Router();

function secretOk(given) {
  const secret = process.env.CRON_SECRET || '';
  if (secret.length < 32 || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post('/reminders', asyncHandler(async (req, res) => {
  if (!secretOk(req.get('x-cron-secret'))) return res.status(404).json({ error: 'Not found.' });
  const started = Date.now();
  const result = await runReminders();
  res.json({ ok: true, result: result ?? null, seconds: Math.round((Date.now() - started) / 1000) });
}));

export default router;
