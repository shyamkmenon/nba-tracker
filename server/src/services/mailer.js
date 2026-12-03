import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transport = null;
if (env.smtp.host) {
  transport = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined
  });
}

/** Sends an email. Without SMTP settings it prints the email instead (useful while developing). */
export async function sendMail({ to, subject, text }) {
  if (!to) return;
  if (!transport) {
    console.log(`[mail:dev] to=${to} | ${subject}\n${text}\n`);
    return;
  }
  try {
    await transport.sendMail({ from: env.smtp.from, to, subject, text });
  } catch (err) {
    console.error('[mail] failed:', err.message);
  }
}
