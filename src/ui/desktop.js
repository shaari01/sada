// اللابتوب: اختصارات لوحة المفاتيح (قابلة للتغيير). القوائم النصية واللوحة الجانبية حُذفت (أيقونات فقط)،
// وكل أمر صار في القائمة السياقية (الزر الأيمن) وفي صف أوامر الأداة.
import { h, toast, dialog } from './dom.js';
import { icon } from './icons.js';
import { TOOL_INDEX, TOP_ITEMS } from './toolmap.js';

const LS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };

export const DEFAULT_KEYS = Object.fromEntries([...TOP_ITEMS, ...TOOL_INDEX.values()].filter((t) => t.key).map((t) => [t.id, t.key]));
export const keyMap = () => ({ ...DEFAULT_KEYS, ...(LS('naghma.keys') || {}) });
export function comboOf(e) {
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return null;
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
}

export function setupDesktop(app) {
  const A = app.actions;
  // ---------- shortcuts page (view + change) ----------
  A.shortcuts = async () => {
    let km = keyMap(); const rows = [];
    const all = [...TOP_ITEMS.filter((t) => t.key), ...TOOL_INDEX.values()];
    for (const t of all) {
      const k = h('button', { type: 'button', class: 'kbd-btn', 'data-key-for': t.id, title: 'اضغط ثم اكتب الاختصار الجديد' }, km[t.id] || '—');
      k.onclick = () => { k.textContent = 'اضغط المفاتيح…'; k.classList.add('rec');
        const on = (e) => { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { done(); return; } if (e.key === 'Backspace' || e.key === 'Delete') { km[t.id] = ''; done(); return; } const c = comboOf(e); if (!c) return; for (const [id, v] of Object.entries(km)) if (v === c && id !== t.id) km[id] = ''; km[t.id] = c; done(); };
        const done = () => { window.removeEventListener('keydown', on, true); k.classList.remove('rec'); rows.forEach((r) => { r.k.textContent = km[r.id] || '—'; }); };
        window.addEventListener('keydown', on, true); };
      rows.push({ id: t.id, k });
    }
    const table = h('div', { class: 'kbd-list' }, ...all.map((t, i) => h('div', { class: 'kbd-row' }, t.icon ? icon(t.icon, 16) : h('span'), h('span', {}, t.label), rows[i].k)));
    const r = await dialog({ title: 'اختصارات لوحة المفاتيح', wide: true, body: h('div', {}, table),
      actions: [{ label: 'الافتراضية', value: 'reset' }, { label: 'إلغاء', value: false }, { label: 'حفظ', value: true, primary: true }] });
    if (r === 'reset') { LS('naghma.keys', {}); toast('أُعيدت الاختصارات الافتراضية'); }
    else if (r) { const diff = {}; for (const [id, v] of Object.entries(km)) if (v !== DEFAULT_KEYS[id]) diff[id] = v; LS('naghma.keys', diff); toast('حُفظت الاختصارات'); }
  };

}
