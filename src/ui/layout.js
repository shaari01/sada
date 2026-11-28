// اختيار الواجهة: جوال (<600)، تابلت (600–1199 أو لمس كبير)، لابتوب (≥1200 مع فأرة). يمكن تثبيتها يدويًا من الإعدادات.
const KEY = 'naghma.ui', THEME = 'naghma.theme';
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
export const UI_MODES = [['auto', 'تلقائي'], ['mobile', 'الجوال'], ['tablet', 'التابلت'], ['laptop', 'اللابتوب']];
export function detectUI(w = window.innerWidth) {
  const fine = window.matchMedia?.('(pointer: fine)').matches;
  if (w < 600) return 'mobile';
  if (w >= 1200 && fine) return 'laptop';
  return 'tablet';
}
export const uiChoice = () => get(KEY) || 'auto';
export const uiMode = () => document.documentElement.dataset.ui || 'mobile';
const subs = new Set();
export const onUIChange = (f) => subs.add(f);
export function applyUI() {
  const c = uiChoice(); const m = c === 'auto' ? detectUI() : c;
  const prev = document.documentElement.dataset.ui;
  document.documentElement.dataset.ui = m;
  document.documentElement.dataset.theme = get(THEME) || 'dark';
  if (prev !== m) subs.forEach((f) => f(m, prev));
  return m;
}
export function setUIChoice(v) { set(KEY, v === 'auto' ? null : v); return applyUI(); }
export const themeChoice = () => get(THEME) || 'dark';
export function setTheme(v) { set(THEME, v === 'dark' ? null : v); applyUI(); }
let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(applyUI, 120); });
applyUI();
