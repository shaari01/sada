import { oneWord } from './uicons.js';
// نموذج «كلمة» في «نغمة» (التصحيحات الموحّدة §2 و§6 و§8، والرسالة 4 §3):
// - زر أيقونة فقط (20 بكسل، ومساحة لمس 36): لمسة = الأمر، ضغط مطوّل أو مرور الفأرة = الاسم بكلمة واحدة.
// - منزلق رفيع آمن للمس، ومنزلقات اللون الثلاثة (اللون، الإشباع، الدرجة).
// - القائمة السياقية قرب الإصبع: أيقونة + كلمة لكل أمر (والاختصار بجانبها في اللابتوب).
// - صفحة العزل: تختفي التبويبات والطبقات والأدوات، وتبقى شاشة العمل، وتحتها صف أوامر الأداة وأداة تحكم واحدة.
import { h, $, confirmDlg } from './dom.js';
import { icon } from './icons.js';
import { state, undo, emit } from '../storage/store.js';

// ———— فقاعة الاسم ————
let tipEl = null, tipTimer = 0;
export function showTip(el, text) {
  hideTip(); if (!text) return;
  text = oneWord(el, text);
  tipEl = h('div', { class: 'tipb', role: 'tooltip' }, text);
  document.body.append(tipEl);
  const r = el.getBoundingClientRect(), tr = tipEl.getBoundingClientRect();
  tipEl.style.left = Math.max(4, Math.min(innerWidth - tr.width - 4, r.left + r.width / 2 - tr.width / 2)) + 'px';
  const above = r.top - tr.height - 6;
  tipEl.style.top = (above > 4 ? above : r.bottom + 6) + 'px';
  tipTimer = setTimeout(hideTip, 1400);
}
export function hideTip() { clearTimeout(tipTimer); tipEl?.remove(); tipEl = null; }

/** زر أيقونة: لمسة = الأمر، ضغط مطوّل = الاسم (ولا يُنفَّذ)، والفأرة تعرض الاسم عند المرور */
export function ibtn(ic, label, run, { cls = '', testid, size = 20, txt, attrs = {} } = {}) {
  const b = h('button', { type: 'button', class: 'ib' + (cls ? ' ' + cls : ''), 'aria-label': label, 'data-testid': testid, ...attrs });
  if (txt != null) b.append(h('b', { class: 'ib-t' }, txt)); else b.append(icon(ic, size));
  return withName(b, label, run);
}
// بعد الضغط المطوّل تُهمل النقرة التالية (حتى لو أُعيد رسم الزر تحت الإصبع)
let longAt = 0;
export function withName(b, label, run, { onLong } = {}) {
  let timer = 0, long = false, hov = 0;
  b.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    long = false;
    timer = setTimeout(() => { long = true; longAt = performance.now(); if (onLong) onLong(e); else showTip(b, label); navigator.vibrate?.(8); }, 450);
  });
  const stop = () => clearTimeout(timer);
  b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop);
  b.addEventListener('pointerleave', () => { stop(); clearTimeout(hov); });
  b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hov = setTimeout(() => { if (b.isConnected && b.matches(':hover')) showTip(b, label); }, 450); });
  b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (onLong && !long && e.pointerType !== 'touch') onLong(e); });
  b.addEventListener('click', (e) => { clearTimeout(hov); hideTip(); if (long || performance.now() - longAt < 450) { long = false; e.preventDefault(); return; } run?.(e); });
  return b;
}

// ———— منزلق رفيع آمن للمس: لا يتحرك إلا بسحب المقبض نفسه (بالفأرة يعمل النقر على المسار) ————
export function thin({ min, max, step = 0.01, value, fmt = (v) => String(v), oninput, onchange, label = '', testid = 'thin' }) {
  min = +min; max = +max; step = +step;
  let v = Math.min(max, Math.max(min, +value || 0));
  const dec = Math.max(0, (String(step).split('.')[1] || '').length);
  const q = (x) => +Math.min(max, Math.max(min, Math.round((x - min) / step) * step + min)).toFixed(dec);
  const fill = h('div', { class: 'tfill' }), knob = h('div', { class: 'tknob' });
  const track = h('div', { class: 'ttrack', role: 'slider', tabindex: 0, 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max, 'data-testid': testid }, h('div', { class: 'trail' }, fill), knob);
  const val = h('span', { class: 'tval' });
  const paint = () => {
    const p = max > min ? (v - min) / (max - min) : 0;
    fill.style.width = p * 100 + '%'; knob.style.right = `calc(${p * 100}% - 8px)`;
    track.setAttribute('aria-valuenow', v); val.textContent = fmt(v);
  };
  const set = (x, done) => { const nv = q(x); if (nv !== v) { v = nv; paint(); oninput?.(v); } if (done) onchange?.(v); };
  let drag = null;
  track.addEventListener('pointerdown', (e) => {
    const r = track.getBoundingClientRect(), kr = knob.getBoundingClientRect();
    const onKnob = Math.abs(e.clientX - (kr.left + kr.width / 2)) < 24;
    if (!onKnob && e.pointerType !== 'mouse') return;
    e.preventDefault(); e.stopPropagation(); track.setPointerCapture(e.pointerId);
    if (!onKnob) set(min + ((r.right - e.clientX) / r.width) * (max - min));
    drag = { x0: e.clientX, v0: v, w: r.width };
  });
  track.addEventListener('pointermove', (e) => { if (drag) set(drag.v0 + ((drag.x0 - e.clientX) / drag.w) * (max - min)); });
  const end = () => { if (!drag) return; drag = null; onchange?.(v); };
  track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);
  track.addEventListener('keydown', (e) => { const d = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? -1 : 0; if (d) { e.preventDefault(); set(v + d * step, true); } });
  paint();
  const row = h('div', { class: 'thin' }, track, val);
  row._set = (x) => set(x, true); row._get = () => v; row._paint = (x) => { v = q(x); paint(); };
  track._set = row._set;
  return row;
}

// ———— اللون: ثلاثة منزلقات رفيعة تتلون حيًا، ومربع اللون (HEX في اللابتوب فقط) ————
export function hexToHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const n = m ? parseInt(m[1], 16) : 0xffffff;
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let hh = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; }
  return { h: Math.round(hh), s: Math.round(s * 100), l: Math.round(l * 100) };
}
export function hslToHex({ h: hh, s, l }) {
  s /= 100; l /= 100;
  const k = (n) => (n + hh / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export function hslPicker(value, { oninput, onchange } = {}) {
  const c = hexToHsl(value);
  const sw = h('button', { type: 'button', class: 'hswatch', 'aria-label': 'اللون', 'data-testid': 'hsl-swatch' });
  const out = (done) => { const hex = hslToHex(c); sw.style.background = hex; paintGrad(); (done ? onchange : oninput)?.(hex); };
  const mk = (k, max, label) => thin({ min: 0, max, step: 1, value: c[k], fmt: () => '', label, testid: 'hsl-' + k, oninput: (v) => { c[k] = v; out(); }, onchange: () => out(true) });
  const H = mk('h', 360, 'اللون'), S = mk('s', 100, 'الإشباع');
  // الدرجة من الفاتح (يمين) إلى القاتم: قيمة المنزلق = 100 − الإضاءة، لتطابق ألوان المسار
  const L = thin({ min: 0, max: 100, step: 1, value: 100 - c.l, fmt: () => '', label: 'الدرجة', testid: 'hsl-l', oninput: (v) => { c.l = 100 - v; out(); }, onchange: () => out(true) });
  const rail = (row, css) => { row.querySelector('.ttrack').classList.add('grad'); row.querySelector('.trail').style.background = css; };
  function paintGrad() {
    const hues = Array.from({ length: 7 }, (_, i) => `hsl(${i * 60} 100% 50%)`).join(',');
    rail(H, `linear-gradient(to left, ${hues})`);
    rail(S, `linear-gradient(to left, hsl(${c.h} 0% ${c.l}%), hsl(${c.h} 100% ${c.l}%))`);
    rail(L, `linear-gradient(to left, hsl(${c.h} ${c.s}% 100%), hsl(${c.h} ${c.s}% 50%), hsl(${c.h} ${c.s}% 0%))`);
  }
  sw.style.background = hslToHex(c); paintGrad();
  sw.onclick = () => {
    if (document.documentElement.dataset.ui !== 'laptop') return; // في الجوال لا يفتح شيئًا
    const inp = h('input', { class: 'hexin', value: hslToHex(c), dir: 'ltr', maxlength: 7, 'data-testid': 'hsl-hex' });
    sw.replaceWith(inp); inp.focus(); inp.select();
    const fin = () => { if (!inp.isConnected) return; inp.replaceWith(sw); if (/^#?[0-9a-f]{6}$/i.test(inp.value.trim())) { Object.assign(c, hexToHsl(inp.value.trim())); H._paint(c.h); S._paint(c.s); L._paint(100 - c.l); out(true); } };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') fin(); if (e.key === 'Escape') inp.replaceWith(sw); });
    inp.addEventListener('blur', fin);
  };
  return h('div', { class: 'hsl', 'data-testid': 'hsl' }, h('div', { class: 'hsl-rows' }, H, S, L), sw);
}

// ———— القائمة السياقية: قرب الإصبع، صغيرة، أيقونة + كلمة، وعلى اللابتوب الاختصار بجانبها ————
let menu = null;
export function ctxMenu(x, y, items, { testid = 'ctxmenu' } = {}) {
  closeCtx();
  const laptop = document.documentElement.dataset.ui === 'laptop';
  const m = h('div', { class: 'ctxm', role: 'menu', 'data-testid': testid });
  for (const it of items.filter(Boolean)) {
    if (it === '-') { m.append(h('hr')); continue; }
    const b = h('button', { type: 'button', role: 'menuitem', class: 'cmi' + (it.danger ? ' danger' : '') + (it.on ? ' on' : ''), disabled: it.disabled || null, 'data-cmi': it.id || '', onclick: () => { closeCtx(); it.run(); } });
    b.append(icon(it.icon, 18), h('span', {}, it.label));
    if (laptop && it.key) b.append(h('kbd', {}, it.key));
    m.append(b);
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(x - r.width / 2, innerWidth - r.width - 6)) + 'px';
  const up = y - r.height - 14;
  m.style.top = Math.max(6, Math.min(up > 48 ? up : y + 14, innerHeight - r.height - 6)) + 'px';
  menu = m;
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  return m;
}
function outside(e) { if (menu && !menu.contains(e.target)) closeCtx(); }
export function closeCtx() { menu?.remove(); menu = null; document.removeEventListener('pointerdown', outside, true); }
export const ctxOpen = () => !!menu;

// ———— إشعار صغير ↶ / ↷ ————
export function flash(sym) {
  const host = $('#main') || document.body;
  const el = h('div', { class: 'gflash', 'data-testid': 'gflash' }, sym);
  host.append(el); setTimeout(() => el.remove(), 650);
}

// ———— صفحة العزل ————
// tool: { id, icon, label, cmds: (P) => [cmd], P?: {}, preview?: 'fx' | 'mix' | null,
//         process?: async (pcm, P) => pcm, mix?: (P) => pcm, apply?: async (P, range) => void, range?: () => {a,b} }
// cmd:  { id, icon | txt, label, run?, on?: () => bool, slider?: {min,max,step,get,set,fmt}, color?: {get,set}, el?: () => Element }
let cur = null;
let host = null; // { app, hero: (range) => heroEl }
export function setIsoHost(x) { host = x; }
export const isoOpen = () => !!cur;
export const isoTool = () => cur?.tool || null;
export const isoCmds = () => (cur ? cur.cmds : []);

const clonePCM = (p) => ({ sampleRate: p.sampleRate, channels: p.channels.map((c) => c.slice()) });

export function openIso(tool) {
  if (cur) closeIso(true);
  const app = host.app;
  const el = $('#iso');
  const ctl = h('div', { class: 'isoctl' });
  const row = h('div', { class: 'isocmds', role: 'toolbar', 'aria-label': tool.label, 'data-testid': 'isocmds' });
  el.replaceChildren(ctl, row);
  const P = tool.P || {};
  cur = { tool, P, el, ctl, row, mark: state.undo.length, redo0: state.redo.slice(), pick: -1, cmds: [], range: null, base: null, others: null, alpha: 0.5, playing: false, gen: 0, timer: 0, hero: null };
  document.body.classList.add('iso-page');
  el.hidden = false;
  if (tool.preview) {
    cur.range = tool.range ? tool.range() : app.range();
    // مساحة العمل ثابتة: تبقى الموجة كاملة بمساريها وأجزائها، ويُحدَّد «من – إلى» بمقبضين (لا عدادات)
    if (cur.range && tool.preview === 'fx' && !tool.range) {
      cur.editRange = true;
      state.selection = [cur.range.a, cur.range.b]; state.selectedClipId = null;
      cur.bar = rangeBar(app, () => cur?.range, (a, b, done) => setIsoRange(a, b, done));
      el.prepend(cur.bar); emit('selection');
    }
  }
  renderCmds();
  const first = cur.cmds.findIndex((c) => c.slider || c.color || c.el);
  if (first >= 0) showControl(first);
  document.dispatchEvent(new CustomEvent('iso', { detail: tool.id }));
  if (tool.preview && cur.range) { cur.playing = true; kick(0); }
  host.onChange?.();
}

function cmdList() {
  const list = (cur.tool.cmds?.(cur.P) || []).filter(Boolean);
  if (cur.tool.preview === 'fx' && cur.range && host.app.project.tracks.filter((t) => t.clips.length).length > 1)
    list.push({ id: 'others', icon: 'Layers', label: 'الباقي', slider: { min: 0, max: 100, step: 5, get: () => Math.round(cur.alpha * 100), set: (v) => { cur.alpha = v / 100; }, fmt: (v) => v + '%' } });
  return list;
}
export function renderCmds() {
  if (!cur) return;
  const keepId = cur.cmds[cur.pick]?.id;
  cur.cmds = cmdList();
  cur.row.replaceChildren(...cur.cmds.map((c, i) => ibtn(c.icon, c.label, () => pickCmd(i), { txt: c.txt, cls: 'cmd' + (c.on?.() ? ' on' : ''), testid: 'cmd-' + c.id })));
  if (keepId) { cur.pick = cur.cmds.findIndex((c) => c.id === keepId); markPick(); }
}
function markPick() { if (!cur) return; [...cur.row.children].forEach((b, i) => b.classList.toggle('sel', i === cur.pick)); }

export async function pickCmd(i) {
  if (!cur) return; const c = cur.cmds[i]; if (!c) return;
  if (c.run) {
    await c.run(cur.P);
    if (!cur) return;
    renderCmds(); kick();
    if (c.slider || c.color || c.el) showControl(i);
    else if (cur.pick >= 0 && cur.cmds[cur.pick]) showControl(cur.pick);
    return;
  }
  if (c.slider || c.color || c.el) showControl(i);
}
export function showControl(i) {
  if (!cur) return; const c = cur.cmds[i];
  cur.ctl.replaceChildren(); cur.pick = c ? i : -1; markPick(); if (!c) return;
  if (c.slider) {
    const s = c.slider;
    cur.ctl.append(thin({ min: s.min, max: s.max, step: s.step || 1, value: s.get(cur.P), fmt: s.fmt || ((v) => String(Math.round(v))), label: c.label, testid: 'iso-slider',
      oninput: (v) => { s.set(v, cur.P, false); kick(); }, onchange: (v) => { s.set(v, cur.P, true); renderCmds(); kick(); } }));
  } else if (c.color) {
    cur.ctl.append(hslPicker(c.color.get(), { oninput: (hex) => c.color.set(hex, false), onchange: (hex) => c.color.set(hex, true) }));
  } else if (c.el) cur.ctl.append(c.el(cur.P, () => kick()));
}
export function refreshIso() { if (!cur) return; renderCmds(); if (cur.pick >= 0) showControl(cur.pick); }

// المعاينة: تُعزف النتيجة بتكرار (حتى 15 ث) وتتحدث مع كل تغيير
function kick(delay = 260) {
  if (!cur || !cur.tool.preview || !cur.range || !cur.playing) return;
  clearTimeout(cur.timer); cur.timer = setTimeout(render, delay);
}
async function render() {
  const c = cur; if (!c || !c.playing) return; const app = host.app; const my = ++c.gen;
  try {
    const r = c.range, b = Math.min(r.b, r.a + 15);
    let out;
    if (c.tool.preview === 'mix') out = await c.tool.mix(c.P, r.a, Math.max(b, r.a + 1));
    else {
      if (!c.base) c.base = app.renderRange(r.a, b);
      out = await c.tool.process(clonePCM(c.base), c.P);
      if (out && c.alpha > 0) {
        if (c.others === null) c.others = app.renderOthers?.(r.a, b) || false;
        if (c.others) { const n = out.channels[0].length; out.channels.forEach((ch, k) => { const o = c.others.channels[k] || c.others.channels[0]; for (let i = 0; i < Math.min(n, o.length); i++) ch[i] += o[i] * c.alpha; }); }
      }
    }
    if (cur !== c || my !== c.gen || !c.playing || !out) return;
    const pos = app.player.playing && app.player.preview ? app.player.position() : 0;
    const dur = out.channels[0].length / out.sampleRate;
    app.player.playPCM(out, null, { loop: true, offset: dur > 0 ? pos % dur : 0 });
    if (app.timeline) app.timeline.previewSpan = [r.a, b];
  } catch (e) { console.error(e); }
}
export function togglePreview() {
  if (!cur || !cur.tool.preview) return false;
  cur.playing = !cur.playing;
  if (cur.playing) kick(0); else { cur.gen++; host.app.player.stop(); }
  host.onChange?.(); return true;
}
export const previewOn = () => !!cur?.playing;

export function closeIso() {
  if (!cur) return; const c = cur; cur = null;
  clearTimeout(c.timer); c.gen++; if (host.app.timeline) host.app.timeline.previewSpan = null;
  if (c.tool.preview) host.app.player.stop();
  c.tool.onClose?.();
  c.el.hidden = true; c.el.replaceChildren();
  document.body.classList.remove('iso-page');
  document.dispatchEvent(new CustomEvent('iso', { detail: null }));
  host.onChange?.(); emit('selection');
}
export async function okIso() {
  if (!cur) return; const c = cur;
  closeIso();
  if (c.tool.apply) await c.tool.apply(c.P, c.range);
  else if (c.tool.preview === 'fx' && c.range && c.tool.process) await host.app.processRange(c.tool.label, (pcm) => c.tool.process(pcm, c.P), { range: c.range, progressTitle: c.tool.label });
}
let asking = false;
export async function cancelIso() {
  if (!cur || asking) return false;
  const c = cur;
  const changed = state.undo.length > c.mark || c.tool.dirty?.(c.P);
  if (changed) { asking = true; const ok = await confirmDlg('تجاهل؟', '', 'تجاهل'); asking = false; if (!ok || cur !== c) return false; }
  closeIso();
  while (state.undo.length > c.mark) undo();
  state.redo = c.redo0; emit('project');
  return true;
}

// ———— «من – إلى» بالسحب ————
/** يغيّر نطاق الأداة المفتوحة (من مقبضي شريط النطاق أو من مقبضي التحديد على الموجة) */
export function setIsoRange(a, b, done = true) {
  if (!cur?.editRange) return;
  const app = host.app; const D = app.projectDuration() || 0;
  a = Math.max(0, Math.min(a, D)); b = Math.max(a + 0.05, Math.min(b, D));
  state.selection = [a, b]; app.timeline?.redrawOverlay(); cur.bar?.paint();
  if (!done) return;
  if (cur.range && Math.abs(cur.range.a - a) < 1e-4 && Math.abs(cur.range.b - b) < 1e-4) return;
  cur.range = { a, b, kind: 'selection' }; cur.base = null; cur.others = null; kick(0);
}
/** يُستدعى عند تغيّر التحديد على الموجة أثناء فتح الأداة */
export function isoSelChanged() {
  if (!cur?.editRange) return;
  const s = state.selection;
  if (!s || s[1] - s[0] < 0.05) { state.selection = [cur.range.a, cur.range.b]; host.app.timeline?.redrawOverlay(); cur.bar?.paint(); return; }
  setIsoRange(s[0], s[1], true);
}
const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
/** شريط النطاق: المشروع كاملًا بمساريه وأجزائه، والنطاق كتلة ملونة بمقبضين يُسحبان (والكتلة كلها تُسحب) */
export function rangeBar(app, getR, onSet) {
  const cv = h('canvas', { class: 'rbar-cv', 'data-testid': 'rangebar' });
  const bub = h('span', { class: 'rbar-bub', hidden: true });
  const wrap = h('div', { class: 'rbar', dir: 'ltr' }, cv, bub);
  const D = () => Math.max(0.1, app.projectDuration() || 0.1);
  const H = 4; // هامش جانبي حتى يظهر المقبض عند الطرفين
  const xOf = (t, W) => H + (t / D()) * (W - 2 * H);
  const tOf = (x, W) => ((x - H) / (W - 2 * H)) * D();
  let live = null;
  wrap.paint = () => {
    const dpr = devicePixelRatio || 1, r = cv.getBoundingClientRect(); if (r.width < 2) return;
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width, Hh = r.height; g.clearRect(0, 0, W, Hh);
    g.fillStyle = cssv('--panel2'); g.fillRect(H, 4, W - 2 * H, Hh - 8);
    const tracks = app.project.tracks; const lh = (Hh - 12) / Math.max(1, tracks.length);
    tracks.forEach((t, i) => { g.fillStyle = t.color; g.globalAlpha = t.mute ? 0.25 : 0.6; for (const c of t.clips) g.fillRect(xOf(c.start, W), 6 + i * lh, Math.max(1, (c.duration / D()) * (W - 2 * H)), lh - 2); });
    g.globalAlpha = 1;
    const R = live || getR(); if (!R) return;
    const x0 = xOf(R.a, W), x1 = xOf(R.b, W);
    g.fillStyle = '#0009'; g.fillRect(H, 4, x0 - H, Hh - 8); g.fillRect(x1, 4, W - H - x1, Hh - 8);
    g.strokeStyle = cssv('--accent'); g.lineWidth = 2; g.strokeRect(x0, 3, x1 - x0, Hh - 6);
    for (const x of [x0, x1]) { g.fillStyle = cssv('--accent'); g.fillRect(x - 5, 1, 10, Hh - 2); g.fillStyle = '#062330'; g.fillRect(x - 1, Hh / 2 - 6, 2, 12); }
  };
  let drag = null;
  cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', (e) => {
    const R = getR(); if (!R) return; e.preventDefault(); e.stopPropagation(); cv.setPointerCapture(e.pointerId);
    const W = cv.getBoundingClientRect().width, x = e.clientX - cv.getBoundingClientRect().left;
    const x0 = xOf(R.a, W), x1 = xOf(R.b, W);
    const which = Math.abs(x - x0) < 22 && Math.abs(x - x0) <= Math.abs(x - x1) ? 'a' : Math.abs(x - x1) < 22 ? 'b' : x > x0 && x < x1 ? 'move' : (x < x0 ? 'a' : 'b');
    drag = { which, x, a: R.a, b: R.b, W };
    move(e);
  });
  const move = (e) => {
    if (!drag) return;
    const x = e.clientX - cv.getBoundingClientRect().left, t = Math.max(0, Math.min(D(), tOf(x, drag.W)));
    let { a, b } = drag;
    if (drag.which === 'a') a = Math.min(t, b - 0.05); else if (drag.which === 'b') b = Math.max(t, a + 0.05);
    else { const d = ((x - drag.x) / (drag.W - 2 * H)) * D(); const len = b - a; a = Math.max(0, Math.min(D() - len, drag.a + d)); b = a + len; }
    live = { a, b }; onSet(a, b, false);
    bub.hidden = false; bub.textContent = (b - a).toFixed(1) + ' ث'; bub.style.left = Math.max(0, Math.min(drag.W - 50, (xOf(a, drag.W) + xOf(b, drag.W)) / 2 - 25)) + 'px';
  };
  cv.addEventListener('pointermove', move);
  const up = () => { if (!drag) return; drag = null; bub.hidden = true; const L = live; live = null; if (L) onSet(L.a, L.b, true); wrap.paint(); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  new ResizeObserver(() => wrap.paint()).observe(cv);
  requestAnimationFrame(() => wrap.paint());
  return wrap;
}
