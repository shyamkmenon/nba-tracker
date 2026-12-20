// The college's branding: logos, favicon, the texts of the sign-in page and footer, and whether the logo goes on the
// exported documents. The super admin changes them (Administration → Branding); until then the files in
// server/assets/brand and the texts below are used. Pictures are kept in the database (AppSetting), so they survive
// a redeploy on Cloud Run / Render, where the disk is not kept.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppSetting } from '../models/index.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/brand');

/** The pictures: what each is for, and the largest size kept (the browser makes them this small before upload). */
export const BRAND_IMAGES = {
  logo: { file: 'logo.png', label: 'Logo (colour)', use: 'Printed documents: PDF and Word exports, on white paper', max: [1400, 700] },
  'logo-light': { file: 'logo-light.png', label: 'Logo for dark backgrounds (white)', use: 'The coloured panel of the sign-in page', max: [1400, 700] },
  favicon: { file: 'favicon.png', label: 'Favicon (square)', use: 'The small picture in the browser tab and bookmarks', max: [512, 512] }
};

export const BRAND_TEXT_DEFAULTS = {
  appName: 'NBA Tracker',
  tagline: 'Accreditation work for the department in one place: from course files to the Self Assessment Report.',
  showFeatures: true,
  credit: 'Department of Computer Science & Engineering',
  copyright: 'Sahrdaya College of Engineering & Technology (Autonomous)',
  logoInExports: true
};
const LIMITS = { appName: 40, tagline: 240, credit: 120, copyright: 160 };

const S = (x) => String(x ?? '');
const pngSize = (buf) => (buf?.length > 24 && buf.readUInt32BE(0) === 0x89504e47 ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null);

let cache = null; let cachedAt = 0;
const defaults = {};
function defaultImage(kind) {
  if (!defaults[kind]) {
    const buf = fs.readFileSync(path.join(DIR, BRAND_IMAGES[kind].file));
    defaults[kind] = { buf, ...pngSize(buf), custom: false, at: null };
  }
  return defaults[kind];
}

async function loadAll() {
  if (cache && Date.now() - cachedAt < 60_000) return cache;
  const docs = await AppSetting.find({ key: { $in: ['branding', ...Object.keys(BRAND_IMAGES).map((k) => `branding-img:${k}`)] } }).lean();
  const text = { ...BRAND_TEXT_DEFAULTS, ...(docs.find((d) => d.key === 'branding')?.value || {}) };
  const images = {};
  for (const kind of Object.keys(BRAND_IMAGES)) {
    const v = docs.find((d) => d.key === `branding-img:${kind}`)?.value;
    const buf = v?.data ? Buffer.from(v.data, 'base64') : null;
    images[kind] = buf && pngSize(buf) ? { buf, ...pngSize(buf), custom: true, at: v.at || null } : defaultImage(kind);
  }
  // one number that changes whenever anything changes: the pictures' addresses carry it, so browsers fetch them again
  const version = Math.max(0, ...docs.map((d) => new Date(d.updatedAt || 0).getTime())) || 1;
  cache = { text, images, version }; cachedAt = Date.now();
  return cache;
}

export function clearBranding() { cache = null; }

/** What the pages need: the texts, which pictures are the college's own, and the version for the picture addresses. */
export async function brandingInfo() {
  const { text, images, version } = await loadAll();
  return {
    ...text, v: version,
    images: Object.fromEntries(Object.entries(BRAND_IMAGES).map(([k, m]) => [k, { label: m.label, use: m.use, max: m.max, custom: images[k].custom, w: images[k].w, h: images[k].h, at: images[k].at }]))
  };
}

export async function brandImage(kind) {
  if (!BRAND_IMAGES[kind]) return null;
  return (await loadAll()).images[kind];
}

/** The logo for printed documents, or null when the super admin turned it off. { buf, w, h, dataUri } */
export async function exportLogo() {
  const { text, images } = await loadAll();
  if (!text.logoInExports) return null;
  const l = images.logo;
  return { buf: l.buf, w: l.w, h: l.h, dataUri: `data:image/png;base64,${l.buf.toString('base64')}` };
}

export async function saveBrandText(input, userId) {
  const cur = (await AppSetting.findOne({ key: 'branding' }).lean())?.value || {};
  const next = { ...cur };
  for (const k of Object.keys(BRAND_TEXT_DEFAULTS)) {
    if (!(k in input)) continue;
    if (typeof BRAND_TEXT_DEFAULTS[k] === 'boolean') next[k] = Boolean(input[k]);
    else next[k] = S(input[k]).trim().slice(0, LIMITS[k]) || BRAND_TEXT_DEFAULTS[k];
  }
  await AppSetting.updateOne({ key: 'branding' }, { $set: { value: next, updatedBy: userId } }, { upsert: true });
  clearBranding();
}

/** A PNG made by the browser (already made small). Refused if it is not a PNG or is too large. */
export async function saveBrandImage(kind, buf, userId) {
  const meta = BRAND_IMAGES[kind];
  if (!meta) throw Object.assign(new Error('Unknown picture.'), { status: 404 });
  const size = pngSize(buf);
  if (!size) throw Object.assign(new Error('The picture must be a PNG file.'), { status: 400 });
  if (size.w > meta.max[0] * 1.05 || size.h > meta.max[1] * 1.05 || buf.length > 1.5 * 1024 * 1024) throw Object.assign(new Error(`The picture is too large (at most ${meta.max[0]} × ${meta.max[1]} pixels, 1.5 MB).`), { status: 400 });
  await AppSetting.updateOne({ key: `branding-img:${kind}` }, { $set: { value: { data: buf.toString('base64'), at: new Date() }, updatedBy: userId } }, { upsert: true });
  clearBranding();
}

export async function resetBrandImage(kind) {
  await AppSetting.deleteOne({ key: `branding-img:${kind}` });
  // bump the version (the pictures' addresses change, so browsers drop the old one)
  await AppSetting.updateOne({ key: 'branding' }, { $set: { 'value._reset': new Date() } }, { upsert: true });
  clearBranding();
}

// ---------------------------------------------------------------- the logo in Word files written as raw XML

export const WP_NS = 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const EMU_PER_CM = 360000;

/** A centred paragraph with the logo, at most maxWcm wide and maxHcm high (the root element must declare WP_NS). */
export function logoParagraphXml(logo, { maxWcm = 12, maxHcm = 3, after = 120, align = 'center' } = {}) {
  if (!logo) return '';
  const k = Math.min((maxWcm * EMU_PER_CM) / logo.w, (maxHcm * EMU_PER_CM) / logo.h);
  const cx = Math.round(logo.w * k); const cy = Math.round(logo.h * k);
  return `<w:p><w:pPr><w:jc w:val="${align}"/><w:spacing w:after="${after}"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="901" name="Logo"/>`
    + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}
/**
 * Adds what the logo paragraph needs to a finished .docx zip (JSZip): the picture, its content type and
 * relationship, and the drawing namespaces on the document. Call it after document.xml is in the zip.
 */
export async function addLogoToZip(zip, logo) {
  if (!logo) return;
  zip.file('word/media/logo.png', logo.buf);
  const ct = await zip.file('[Content_Types].xml').async('string');
  if (!ct.includes('Extension="png"')) zip.file('[Content_Types].xml', ct.replace('<Default Extension="rels"', '<Default Extension="png" ContentType="image/png"/><Default Extension="rels"'));
  const rels = await zip.file('word/_rels/document.xml.rels').async('string');
  zip.file('word/_rels/document.xml.rels', rels.replace('</Relationships>', '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/></Relationships>'));
  const doc = await zip.file('word/document.xml').async('string');
  if (!doc.includes('xmlns:wp=')) zip.file('word/document.xml', doc.replace('<w:document ', `<w:document ${WP_NS} `));
}

// ---------------------------------------------------------------- the logo in Word files written as HTML (.doc)

/** The address the browser opens the app at (the logo is linked from there; Word fetches it when the file is opened). */
export function publicBase(req) {
  const host = req.get('x-forwarded-host') || req.get('host');
  return host ? `${req.protocol}://${host}` : '';
}

/** A centred logo for an HTML Word file in place of the college name, or '' (exports without logo, or no address). */
export async function logoHtml(req, { maxW = 420, maxH = 110 } = {}) {
  const base = publicBase(req);
  const logo = await exportLogo();
  if (!logo || !base) return '';
  const { version } = await loadAll();
  const k = Math.min(maxW / logo.w, maxH / logo.h);
  return `<p style="text-align:center;margin:0 0 4pt"><img src="${base}/api/branding/img/logo?v=${version}" width="${Math.round(logo.w * k)}" height="${Math.round(logo.h * k)}" alt="Logo"></p>`;
}
