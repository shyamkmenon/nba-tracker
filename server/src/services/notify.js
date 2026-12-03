import { Notification } from '../models/index.js';
import { sendMail } from './mailer.js';
import { env } from '../config/env.js';

/** In-app notice + email for one user. */
export async function notifyUser(user, { type, title, message, task, link }) {
  if (!user) return;
  await Notification.create({ user: user._id, type, title, message, task: task?._id, link: link || '' });
  const url = link ? `${env.clientUrl}${link}` : env.clientUrl;
  await sendMail({ to: user.email, subject: `[NBA Tracker] ${title}`, text: `${message}\n\nOpen: ${url}` });
}
