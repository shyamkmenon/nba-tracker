// R8.1: colour themes. Each user picks one; it is kept in this browser (localStorage).
export const THEMES = [
  { key: 'indigo', name: 'Indigo & Gold', swatch: 'linear-gradient(135deg, #2E2A78 55%, #F5B942 55%)' },
  { key: 'teal', name: 'Teal & Coral', swatch: 'linear-gradient(135deg, #11514F 55%, #F2785C 55%)' },
  { key: 'maroon', name: 'Maroon & Gold', swatch: 'linear-gradient(135deg, #6B1529 55%, #E3B23C 55%)' },
  { key: 'forest', name: 'Forest & Sand', swatch: 'linear-gradient(135deg, #1F4D3D 55%, #E0A83B 55%)' },
  { key: 'navy', name: 'Classic Navy', swatch: 'linear-gradient(135deg, #14213D 55%, #7FA6EA 55%)' }
];
const KEY = 'nba-theme';
export function getTheme() {
  try { const t = localStorage.getItem(KEY); return THEMES.some((x) => x.key === t) ? t : 'indigo'; } catch { return 'indigo'; }
}
export function applyTheme(t = getTheme()) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* private mode: the theme lasts for this visit */ }
}
