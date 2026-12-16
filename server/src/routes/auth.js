import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { User } from '../models/index.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';

const router = Router();

// At most 10 login attempts per 15 minutes for one account from one address.
// (Counting by address alone would make a whole college network share 10 tries, because many people
//  reach the app through the same public address.)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase()}`,
  message: { error: 'Too many sign-in attempts for this email. Wait 15 minutes and try again, or ask the NBA coordinator to reset your password.' },
  validate: { trustProxy: false }
});

router.post('/login', loginLimiter, validate(z.object({ email: z.string().email(), password: z.string().min(1) })), asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() }).select('+passwordHash');
  const ok = user && user.isActive && await bcrypt.compare(req.body.password, user.passwordHash);
  if (!ok) throw httpError(401, 'Email or password is wrong.');
  user.lastLoginAt = new Date();
  await user.save();
  res.json({ token: signToken(user), user: user.toJSON() });
}));

router.get('/me', authenticate, (req, res) => res.json({ user: req.user.toJSON() }));

router.post('/change-password', authenticate,
  validate(z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8, 'Use at least 8 characters') })),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!await bcrypt.compare(req.body.currentPassword, user.passwordHash)) throw httpError(400, 'Current password is wrong.');
    user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    user.mustChangePassword = false;
    await user.save();
    res.json({ ok: true });
  }));

export default router;
