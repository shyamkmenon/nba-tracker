// The college's branding (Administration → Branding): logos, favicon, the sign-in page and footer texts.
// Read once per visit and shared by every page; the favicon follows it.
import { useEffect, useState } from 'react';

const FALLBACK = {
  appName: 'NBA Tracker',
  tagline: 'Accreditation work for the department in one place: from course files to the Self Assessment Report.',
  showFeatures: true,
  credit: 'Department of Computer Science & Engineering',
  copyright: 'Sahrdaya College of Engineering & Technology (Autonomous)',
  logoInExports: true,
  v: 0,
  images: {}
};

let current = null;
let pending = null;
const listeners = new Set();

/** The address of a picture: logo | logo-light | favicon (with the version, so a new picture shows at once). */
export const brandImg = (kind, b = current) => `/api/branding/img/${kind}${b?.v ? `?v=${b.v}` : ''}`;

function applyFavicon(b) {
  let link = document.querySelector('link[rel="icon"]');
  if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
  link.type = 'image/png'; link.href = brandImg('favicon', b);
}

export function loadBranding(force = false) {
  if (!force && current) return Promise.resolve(current);
  if (!force && pending) return pending;
  pending = fetch('/api/branding').then((r) => (r.ok ? r.json() : FALLBACK)).catch(() => FALLBACK).then((b) => {
    current = { ...FALLBACK, ...b }; pending = null;
    applyFavicon(current);
    listeners.forEach((f) => f(current));
    return current;
  });
  return pending;
}

/** After the super admin saves: every page shows the new branding. */
export function setBranding(b) { current = { ...FALLBACK, ...b }; applyFavicon(current); listeners.forEach((f) => f(current)); }

export function useBranding() {
  const [b, setB] = useState(current || FALLBACK);
  useEffect(() => { listeners.add(setB); loadBranding().then(setB); return () => listeners.delete(setB); }, []);
  return b;
}

/** The colour logo as a data URL for PDFs made in the browser (jsPDF), or null when exports go without it. */
export async function exportLogoDataUrl() {
  const b = await loadBranding();
  if (!b.logoInExports) return null;
  try {
    const blob = await (await fetch(brandImg('logo', b))).blob();
    const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
    const size = await new Promise((ok) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok(null); i.src = url; });
    return size ? { url, ...size } : null;
  } catch { return null; }
}
