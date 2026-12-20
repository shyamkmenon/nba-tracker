// /api/branding: the logos, favicon and sign-in / footer texts. Reading is open (the sign-in page needs it before
// anyone is signed in); changing is for the super admin.
import { Router } from 'express';
import multer from 'multer';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler, httpError } from '../middleware/common.js';
import { brandingInfo, brandImage, saveBrandText, saveBrandImage, resetBrandImage, BRAND_IMAGES } from '../services/branding.js';
import { ROLES } from '../utils/roles.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });
const superadmin = [authenticate, authorize(ROLES.SUPERADMIN)];

router.get('/', asyncHandler(async (_req, res) => res.json(await brandingInfo())));

/** The picture. With ?v=<version> it may be kept by browsers and Firebase Hosting for a day (the address changes when it does). */
router.get('/img/:kind', asyncHandler(async (req, res) => {
  const img = await brandImage(req.params.kind);
  if (!img) throw httpError(404, 'Not found.');
  res.set('Cache-Control', req.query.v ? 'public, max-age=86400' : 'public, max-age=300');
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');   // Word / other sites may show the logo too
  res.type('png').send(img.buf);
}));

router.put('/', ...superadmin, asyncHandler(async (req, res) => {
  await saveBrandText(req.body || {}, req.user._id);
  res.json({ message: 'Saved. The sign-in page, footer and exports use it now.', branding: await brandingInfo() });
}));

router.put('/img/:kind', ...superadmin, upload.single('file'), asyncHandler(async (req, res) => {
  if (!BRAND_IMAGES[req.params.kind]) throw httpError(404, 'Unknown picture.');
  if (!req.file) throw httpError(400, 'Choose a picture.');
  try { await saveBrandImage(req.params.kind, req.file.buffer, req.user._id); } catch (e) { throw httpError(e.status || 400, e.message); }
  res.json({ message: `${BRAND_IMAGES[req.params.kind].label} saved.`, branding: await brandingInfo() });
}));

router.delete('/img/:kind', ...superadmin, asyncHandler(async (req, res) => {
  if (!BRAND_IMAGES[req.params.kind]) throw httpError(404, 'Unknown picture.');
  await resetBrandImage(req.params.kind);
  res.json({ message: `${BRAND_IMAGES[req.params.kind].label}: back to the original picture.`, branding: await brandingInfo() });
}));

export default router;
