import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { hasAnyRole } from '../utils/roles.js';
import { runWithUser } from '../utils/context.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), roles: user.roles }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

/** Checks the "Authorization: Bearer <token>" header and loads the user. */
export async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Please sign in.' });
    const payload = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) return res.status(401).json({ error: 'Account not found or disabled.' });
    req.user = user;
    // Everything after this runs "as" this user, so the audit log knows who did it.
    runWithUser(user, () => next());
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

/** Allow only users who have at least one of the given roles. */
export function authorize(...roles) {
  return (req, res, next) => {
    if (hasAnyRole(req.user, roles)) return next();
    return res.status(403).json({ error: 'You do not have permission to do this.' });
  };
}
