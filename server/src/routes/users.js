import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/index.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler, validate, httpError } from '../middleware/common.js';
import { ALL_ROLES, ROLES, MANAGERS } from '../utils/roles.js';

const router = Router();

const userFields = {
  name: z.string().min(2),
  email: z.string().email(),
  roles: z.array(z.enum(ALL_ROLES)).min(1),
  duties: z.array(z.string()).default([]),
  designation: z.enum(['Professor', 'Associate Professor', 'Assistant Professor', 'Professor of Practice', 'Other']).optional(),
  qualification: z.string().optional(),
  hasPhD: z.boolean().optional(),
  joiningDate: z.coerce.date().optional(),
  isActive: z.boolean().optional(),
  departmentRef: z.string().nullable().optional()
};

router.get('/', asyncHandler(async (_req, res) => {
  res.json(await User.find().sort({ name: 1 }));
}));

router.post('/', authorize(...MANAGERS),
  validate(z.object({ ...userFields, password: z.string().min(8) })),
  asyncHandler(async (req, res) => {
    const { password, ...data } = req.body;
    // Only a super admin can create another super admin.
    if (data.roles.includes(ROLES.SUPERADMIN) && !req.user.roles.includes(ROLES.SUPERADMIN)) throw httpError(403, 'Only a super admin can do that.');
    const user = await User.create({ ...data, passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json(user);
  }));

router.patch('/:id', authorize(...MANAGERS),
  validate(z.object(userFields).partial()),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) throw httpError(404, 'User not found.');
    if (req.body.roles?.includes(ROLES.SUPERADMIN) && !req.user.roles.includes(ROLES.SUPERADMIN)) throw httpError(403, 'Only a super admin can do that.');
    Object.assign(user, req.body);
    await user.save();
    res.json(user);
  }));

// "Delete" = archive. The person keeps their history for NBA records.
router.delete('/:id', authorize(...MANAGERS), asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'User not found.');
  if (String(user._id) === String(req.user._id)) throw httpError(400, 'You cannot archive yourself.');
  user.isActive = false;
  await user.softDelete();
  res.json({ ok: true });
}));

export default router;
