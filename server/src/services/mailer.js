// Sending e-mail. Three ways, chosen from server/.env:
//   1. BREVO_API_KEY set   -> Brevo's e-mail API over HTTPS (works on hosts that block mail ports, e.g. Render free)
//   2. SMTP_HOST set       -> an SMTP server (college mail, Gmail / Google Workspace with an app password, …)
//   3. neither             -> the e-mail is printed in the server window instead (while developing)
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const brevoKey = process.env.BREVO_API_KEY || '';
let transport = null;
if (!brevoKey && env.smtp.host) {
  transport = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    connectionTimeout: 15000
  });
}

/** How e-mail is sent now: 'brevo', 'smtp' or 'console'. */
export const mailMode = () => (brevoKey ? 'brevo' : (transport ? 'smtp' : 'console'));

/** "NBA Tracker <nba@college.ac.in>" → { name, email } */
export function parseFrom(from) {
  const m = String(from || '').match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || 'NBA Tracker', email: m[2].trim() } : { name: 'NBA Tracker', email: String(from || '').trim() };
}

/** Sends one e-mail and throws on failure (used by the test button). */
export async function sendMailOrThrow({ to, subject, text }) {
  if (!to) throw new Error('No e-mail address.');
  if (brevoKey) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: parseFrom(env.smtp.from), to: [{ email: to }], subject, textContent: text })
    });
    if (!res.ok) throw new Error(`Brevo said ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return 'brevo';
  }
  if (transport) { await transport.sendMail({ from: env.smtp.from, to, subject, text }); return 'smtp'; }
  console.log(`[mail:dev] to=${to} | ${subject}\n${text}\n`);
  return 'console';
}

/** Sends an e-mail; failures are logged, never thrown (reminders must not stop because one mail fails). */
export async function sendMail(mail) {
  if (!mail.to) return;
  try { await sendMailOrThrow(mail); } catch (err) { console.error('[mail] failed:', err.message); }
}
