// «نغمة» في نموذج «كلمة» (التصحيحات الموحّدة 1–10 والرسالة 4 §3):
// شريط علوي رفيع (🏠 يسارًا، و⬚ ⟲ 🔍 ↶ ↷ ▶ يمينًا)، ثم شاشة العمل، ثم صف الأدوات، ثم صف الطبقات، ثم التبويبات.
import './styles.css';
import { app } from './app.js';
import { state, undo, redo, loadProject, setProject, saveNow } from './storage/store.js';
import { dbGet } from './storage/db.js';
import { newProject, newTrack, getTrack, projectDuration, findClip, clipEnd, trackEnd } from './core/project.js';
import { sortEnv } from './core/envelope.js';
import { Timeline } from './ui/timeline.js';
import { h, $, fmtTime, toast, dialog } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { minMax } from './ui/peaks.js';
import { setupEdit } from './tools/edit.js';
import { setupExport } from './tools/export.js';
import { setup as setupModel } from './tools/model.js';
import { audioCtx } from './audio/engine.js';
import { TABS, TOOL_INDEX, TOP_ITEMS } from './ui/toolmap.js';
import { onUIChange, uiMode } from './ui/layout.js';
import { setupHome } from './ui/home.js';
import { setupDesktop, keyMap, comboOf } from './ui/desktop.js';
import { setupGuide } from './ui/guide.js';
import { ibtn, withName, showTip, ctxMenu, closeCtx, ctxOpen, flash, setIsoHost, isoOpen, isoTool, isoCmds, pickCmd, okIso, cancelIso, closeIso, refreshIso, togglePreview, previewOn } from './ui/cmd.js';
import { makeHero } from './ui/preview.js';

const modules = import.meta.glob('./tools/phase*.js', { eager: true });

app.actions = {};
app.view = 'multi';
app.allTracks = false;
app.settings = { get gestures() { try { return localStorage.getItem('naghma.gestures') !== 'off'; } catch { return true; } }, set gestures(v) { try { localStorage.setItem('naghma.gestures', v ? 'on' : 'off'); } catch {} } };
setupEdit(app);
setupExport(app);
for (const k of Object.keys(modules).sort()) modules[k].setup?.(app);
setupModel(app);
const A = app.actions;

// ---------- شاشة العمل: المساران دائمًا ----------
const tl = new Timeline($('#timeline'), {
  getProject: () => state.project, getSource: app.getSource, state, player: app.player,
  onSelect: (sel, live) => { if (!live) renderLayers(); },
  onCursor: (t) => { state.cursor = t; if (app.player.playing && !app.player.preview) A.play(t); tl.redrawOverlay(); updateTime(); },
  onTrackActivate: (id) => { if (state.project.activeTrackId !== id) { state.project.activeTrackId = id; tl.layout(); renderLayers(); } },
  onMarkerTap: (m) => { state.cursor = m.t; app.emit('selection'); app.selectTab('edit'); app.runTool('marker'); },
  onClipMove: (clipId, start, trackId) => A.moveClip?.(clipId, start, trackId),
  onEnvelopeEdit: (trackId, kind, arg, live) => envelopeEdit(trackId, kind, arg, live),
});
app.timeline = tl;
tl.setMode('multi');
app.setView = () => { tl.setMode('multi'); };
// رأس كل مسار: رقمه بلونه فقط (لا كلمات)
tl.renderHeaders = (root, tracks, laneH) => {
  root.replaceChildren(...tracks.map((t, i) => h('button', { type: 'button', class: 'trk-n' + (t.id === state.project.activeTrackId && !app.allTracks ? ' on' : '') + (t.mute ? ' muted' : ''), style: { height: laneH + 'px', '--tc': t.color }, 'aria-label': t.name, 'data-track': t.id, onclick: () => setActive(t.id) }, String(i + 1))));
};

let envSnapshot = null;
function envelopeEdit(trackId, kind, arg, live) {
  const p = state.project; const tr = getTrack(p, trackId); if (!tr) return; const K = tl.envKey || 'envelope'; const DEF = K === 'panEnv' ? 0 : 1; if (!tr[K]) tr[K] = [];
  if (kind === 'delete') { app.commit('حذف نقطة', (pp) => { getTrack(pp, trackId)[K].splice(arg, 1); }); return; }
  if (kind === 'commit') { if (envSnapshot) { const before = envSnapshot; envSnapshot = null; const after = structuredClone(p); state.project = before; app.commit('تعديل الغلاف', (pp) => { Object.assign(getTrack(pp, trackId), { [K]: getTrack(after, trackId)[K] }); }); } return; }
  if (live && !envSnapshot) envSnapshot = structuredClone(p);
  if (kind === 'add') {
    const pt = { t: arg.t, v: arg.v, curve: 'linear' };
    if (!live) { app.commit('نقطة غلاف', (pp) => { const t = getTrack(pp, trackId); if (!t[K]) t[K] = []; if (!t[K].length) t[K].push({ t: 0, v: DEF, curve: 'linear' }); t[K].push(pt); t[K] = sortEnv(t[K]); }); return; }
    if (!tr[K].length && arg.t > 0.05) tr[K].push({ t: 0, v: DEF, curve: 'linear' });
    tr[K].push(pt); tr[K] = sortEnv(tr[K]); tl.drawBase(); return tr[K].indexOf(pt);
  }
  if (kind === 'move') {
    const pt = tr[K][arg.idx]; if (!pt) return;
    const prev = tr[K][arg.idx - 1], next = tr[K][arg.idx + 1];
    pt.t = Math.max(prev ? prev.t + 0.001 : 0, Math.min(next ? next.t - 0.001 : 1e9, arg.t)); pt.v = Math.round(arg.v * 100) / 100;
    tl.drawBase(); toast(K === 'panEnv' ? (Math.abs(pt.v) < 0.03 ? '0' : (pt.v < 0 ? 'ي ' : 'م ') + Math.round(Math.abs(pt.v) * 100)) : Math.round(pt.v * 100) + '%', 'info', 700);
  }
}
const ensureTwo = () => { const p = state.project; if (!p) return; while (p.tracks.length < 2) p.tracks.push(newTrack(p.tracks.length)); if (!getTrack(p, p.activeTrackId)) p.activeTrackId = p.tracks[0].id; };

// ---------- التشغيل ----------
app.loop = false;
let lastFrom = 0;
A.play = (from = state.cursor) => { if (from >= projectDuration(state.project) - 0.01) from = 0; lastFrom = from; app.player.play(from, null, false); };
A.pause = () => { const pos = app.player.position(); app.player.stop(); if (pos != null && !app.player.range) state.cursor = pos; updateTime(); tl.redrawOverlay(); };
A.playSelection = () => { const r = selRange(); if (!r) return A.play(lastFrom); app.player.play(r[0], r[1], app.loop); };
A.loopSelection = () => { app.loop = !app.loop; if (app.loop) A.playSelection(); else if (app.player.playing) A.pause(); };
const selRange = () => { const s = state.selection; if (s && s[1] - s[0] > 0.01) return s; const f = state.selectedClipId && findClip(state.project, state.selectedClipId); return f ? [f.clip.start, clipEnd(f.clip)] : null; };
/** ⟲ إعادة تشغيل المحدد من أوله (بدل اليد) */
A.replay = () => { if (isoOpen() && isoTool()?.preview) { if (!previewOn()) togglePreview(); else { togglePreview(); togglePreview(); } return; } const r = selRange(); if (r) app.player.play(r[0], r[1], false); else A.play(lastFrom); };
const playToggle = () => { if (isoOpen() && togglePreview()) return; app.player.playing ? A.pause() : A.play(); };
app.liveReplay = () => { if (app.player.playing && !app.player.preview) A.play(app.player.position() ?? state.cursor); };

// ---------- الشريط العلوي ----------
const top = $('#topbar');
const tb = {};
const topBtn = (it, run, cls = '') => (tb[it.id] = ibtn(it.icon, it.label, run, { cls: 'top ' + cls, testid: 'top-' + it.id, attrs: { 'data-top': it.id } }));
const T = Object.fromEntries(TOP_ITEMS.map((x) => [x.id, x]));
const homeBtn = ibtn('House', 'البيت', () => app.showHome(), { cls: 'top homeb', testid: 'top-home', attrs: { id: 'homeBtn' } });
const isoX = ibtn('X', 'تجاهل', () => cancelIso(), { cls: 'top iso-only', testid: 'iso-x', attrs: { id: 'iso-x' } });
const isoOk = ibtn('Check', 'اعتماد', () => okIso(), { cls: 'top iso-only ok', testid: 'iso-ok', attrs: { id: 'iso-ok' } });
export function doUndo() { const l = undo(); if (l) flash('↶'); if (isoOpen()) refreshIso(); }
export function doRedo() { const l = redo(); if (l) flash('↷'); if (isoOpen()) refreshIso(); }
function zoomMenu() {
  const r = tb.zoom.getBoundingClientRect();
  ctxMenu(r.left + r.width / 2, r.bottom + 60, [
    { id: 'zin', icon: 'ZoomIn', label: 'تكبير', key: '+', run: () => tl.zoom(1.6) },
    { id: 'zout', icon: 'ZoomOut', label: 'تصغير', key: '−', run: () => tl.zoom(0.6) },
    { id: 'fit', icon: 'Maximize2', label: 'ملاءمة', key: '0', run: () => tl.fit() },
  ], { testid: 'zoommenu' });
}
function selectBtn() {
  if (app.multi) return exitMulti();
  if (tl.tool !== 'select') { tl.tool = 'select'; tl.envKey = 'envelope'; tl.redraw(); renderToolbar(); return; }
  if (state.selection || state.selectedClipId) { state.selection = null; state.selectedClipId = null; app.emit('selection'); }
  else A.selectAll();
}
A.selectTool = selectBtn;
top.append(homeBtn, h('span', { class: 'tb-sp' }), isoX, isoOk,
  topBtn(T.selectTool, selectBtn), topBtn(T.replay, () => A.replay()), topBtn(T.zoom, zoomMenu, 'noiso'),
  topBtn(T.undo, doUndo), topBtn(T.redo, doRedo), topBtn(T.play, playToggle, 'play'));
const timeEl = $('#timeBadge');
function syncTop() {
  tb.undo.disabled = !state.undo.length; tb.redo.disabled = !state.redo.length;
  const playing = isoOpen() ? previewOn() : app.player.playing && !app.player.preview;
  const want = playing ? 'Pause' : 'Play';
  if (tb.play.dataset.ic !== want) { tb.play.dataset.ic = want; tb.play.replaceChildren(icon(want, 20)); }
  tb.selectTool.classList.toggle('on', tl.tool === 'select' && !app.multi);
}
app.player.on((pl) => {
  const pos = pl.position();
  if (pos != null && !pl.preview) { timeEl.textContent = fmtTime(pos); tl.ensureVisible(pos); }
  tl.redrawOverlay(); syncTop();
  if (!pl.playing) updateTime();
});
function updateTime() { timeEl.textContent = fmtTime(app.player.position() ?? state.cursor); }

// ---------- التبويبات والأدوات (أيقونات فقط) ----------
let currentTab = 'edit';
const PRESSED = { moveTool: () => tl.tool === 'move' };
app.toolTab = (id) => TOOL_INDEX.get(id)?.tab;
app.selectTab = (id) => { if (!TABS.some((t) => t.id === id)) return; if (isoOpen()) closeIso(); exitMulti(true); currentTab = id; renderTabs(); renderToolbar(); };
function renderTabs() {
  $('#tabs').replaceChildren(...TABS.map((tab) => ibtn(tab.icon, tab.label, () => app.selectTab(tab.id), { cls: 'tab' + (tab.id === currentTab ? ' on' : ''), testid: 'tab-' + tab.id, attrs: { role: 'tab', 'aria-selected': String(tab.id === currentTab), 'data-tab': tab.id } })));
}
/** قائمة الأداة السياقية: أوامرها بكلمات قرب الإصبع، واختيار أمر يفتح صفحة العزل عليه */
function toolMenu(tdef, x, y) {
  if (!tdef.cmds?.length) return false;
  ctxMenu(x, y, tdef.cmds.map(([cid, ic, label]) => ({ id: cid, icon: ic || 'Circle', label, run: () => { app.runTool(tdef.id); const i = isoCmds().findIndex((c) => c.id === cid); if (i >= 0) pickCmd(i); } })), { testid: 'toolmenu' });
  return true;
}
function renderToolbar() {
  if (app.multi) return renderMulti();
  const tab = TABS.find((t) => t.id === currentTab) || TABS[0];
  $('#toolbar').replaceChildren(...tab.tools.map((tdef) => {
    const b = h('button', { type: 'button', class: 'ib tool' + (PRESSED[tdef.id]?.() ? ' on' : ''), 'aria-label': tdef.label, 'data-action': tdef.id, 'data-testid': 'tool-' + tdef.id }, icon(tdef.icon, 20));
    return withName(b, tdef.label, () => app.runTool(tdef.id), { onLong: (e) => { if (!toolMenu(tdef, e.clientX, e.clientY)) showTip(b, tdef.label); } });
  }));
  syncTop();
}
app.renderToolbar = renderToolbar;

// ---------- صف الطبقات: 1 — 2 — الكل، ثم أجزاء المسار ----------
function setActive(id) {
  app.allTracks = false; state.project.activeTrackId = id; state.selectedClipId = null; tl.layout(); renderLayers(); renderToolbar();
}
function setAll() { app.allTracks = !app.allTracks; tl.layout(); renderLayers(); }
function thumb(c, color) {
  const W = 52, H = 22; const cv = h('canvas', { width: W * 2, height: H * 2 });
  const src = app.getSource(c.sourceId); const g = cv.getContext('2d'); g.fillStyle = color;
  if (src) { const sr = src.sampleRate; for (let x = 0; x < W * 2; x++) { const mm = minMax(src, (c.offset + (x / (W * 2)) * c.duration) * sr, (c.offset + ((x + 1) / (W * 2)) * c.duration) * sr); if (!mm) continue; const a = Math.max(1, Math.min(1, Math.max(-mm[0], mm[1]) * (c.gain ?? 1)) * H); g.fillRect(x, H - a, 1, a * 2); } }
  return cv;
}
function renderLayers() {
  const p = state.project; if (!p) return;
  const root = $('#layers');
  const trk = p.tracks.map((t, i) => {
    const on = app.multi?.type === 'track' ? app.multi.ids.has(t.id) : (!app.allTracks && t.id === p.activeTrackId);
    const b = h('button', { type: 'button', class: 'ib lt' + (on ? ' on' : '') + (t.mute ? ' muted' : ''), style: { '--tc': t.color }, 'aria-label': t.name, 'data-track-btn': i + 1, 'data-testid': 'trk-' + (i + 1) }, h('b', { class: 'ib-t' }, String(i + 1)));
    return withName(b, t.name, () => (app.multi?.type === 'track' ? toggleMulti(t.id) : setActive(t.id)), { onLong: () => (app.multi?.type === 'track' ? toggleMulti(t.id) : enterMulti('track', t.id)) });
  });
  const allB = withName(h('button', { type: 'button', class: 'ib lt all' + (app.allTracks ? ' on' : ''), 'aria-label': 'الكل', 'data-testid': 'trk-all' }, h('b', { class: 'ib-t' }, 'الكل')), 'الكل', setAll);
  const tracks = app.allTracks ? p.tracks : [getTrack(p, p.activeTrackId)];
  const parts = tracks.flatMap((t) => t.clips.slice().sort((a, b) => a.start - b.start).map((c) => [t, c]));
  const cards = parts.map(([t, c], i) => {
    const sel = app.multi?.type === 'clip' ? app.multi.ids.has(c.id) : state.selectedClipId === c.id;
    const b = h('button', { type: 'button', class: 'lpart' + (sel ? ' on' : '') + (c.mute ? ' muted' : ''), 'aria-label': 'جزء ' + (i + 1), 'data-part': i, 'data-testid': 'part' }, thumb(c, t.color));
    const pick = () => { if (app.multi?.type === 'clip') return toggleMulti(c.id); state.project.activeTrackId = t.id; state.selection = [c.start, clipEnd(c)]; state.selectedClipId = c.id; state.cursor = c.start; app.emit('selection'); };
    return withName(b, fmtTime(c.duration, false), pick, { onLong: () => (app.multi?.type === 'clip' ? toggleMulti(c.id) : enterMulti('clip', c.id)) });
  });
  root.replaceChildren(h('div', { class: 'ltracks' }, ...trk, allB), h('div', { class: 'lparts', dir: 'ltr' }, ...cards));
  root.querySelector('.lpart.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
app.renderLayers = renderLayers;

// ---------- التحديد المتعدد (§9) ----------
function enterMulti(type, id) {
  if (isoOpen()) closeIso();
  app.multi = { type, ids: new Set(id ? [id] : []) };
  renderMulti(); renderLayers();
}
function toggleMulti(id) { if (!app.multi) return; const s = app.multi.ids; s.has(id) ? s.delete(id) : s.add(id); renderMulti(); renderLayers(); }
function exitMulti(quiet) { if (!app.multi) return; app.multi = null; document.body.classList.remove('multi-on'); if (!quiet) { renderToolbar(); renderLayers(); } }
function multiCmds() {
  const m = app.multi, p = () => state.project, ids = () => new Set(m.ids);
  const all = () => { (m.type === 'track' ? p().tracks : p().tracks.flatMap((t) => (app.allTracks || t.id === p().activeTrackId ? t.clips : []))).forEach((x) => m.ids.add(x.id)); renderMulti(); renderLayers(); };
  const cmds = [['X', 'خروج', () => exitMulti()], ['CheckCheck', 'الكل', all]];
  if (m.type === 'clip') cmds.push(
    ['CopyPlus', 'تكرار', () => { const s = ids(); app.commit('تكرار المحدد', (pp) => { for (const t of pp.tracks) { const add = t.clips.filter((c) => s.has(c.id)); let at = trackEnd(t); for (const c of add) { t.clips.push({ ...structuredClone(c), id: 'clp_' + Math.random().toString(36).slice(2, 9), start: at }); at += c.duration; } } }); }],
    ['VolumeX', 'كتم', () => { const s = ids(); app.commit('كتم المحدد', (pp) => { for (const t of pp.tracks) for (const c of t.clips) if (s.has(c.id)) c.mute = !c.mute; }); }],
    ['Trash2', 'حذف', () => { const s = ids(); app.commit('حذف المحدد', (pp) => { for (const t of pp.tracks) t.clips = t.clips.filter((c) => !s.has(c.id)); }); state.selectedClipId = null; exitMulti(); }]);
  else cmds.push(
    ['VolumeX', 'كتم', () => { const s = ids(); app.commit('كتم المسارات', (pp) => { for (const t of pp.tracks) if (s.has(t.id)) t.mute = !t.mute; }); }],
    ['Headphones', 'منفرد', () => { const s = ids(); app.commit('منفرد', (pp) => { for (const t of pp.tracks) if (s.has(t.id)) t.solo = !t.solo; }); }],
    ['Merge', 'دمج', async () => { const s = [...ids()]; exitMulti(); await A.mergeTracks(s); }],
    ['Trash2', 'حذف', () => { const s = ids(); app.commit('حذف المسارات', (pp) => { pp.tracks = pp.tracks.filter((t) => !s.has(t.id)); while (pp.tracks.length < 2) pp.tracks.push(newTrack(pp.tracks.length)); if (!getTrack(pp, pp.activeTrackId)) pp.activeTrackId = pp.tracks[0].id; }); exitMulti(); }]);
  return cmds;
}
function renderMulti() {
  if (!app.multi) return;
  document.body.classList.add('multi-on');
  $('#toolbar').replaceChildren(h('span', { class: 'mcount', 'data-testid': 'mcount' }, String(app.multi.ids.size)), ...multiCmds().map(([ic, label, run]) => ibtn(ic, label, run, { cls: 'tool', testid: 'multi-' + ic })));
}
app.enterMulti = enterMulti; app.exitMulti = exitMulti;

// ---------- القائمة السياقية (ضغط مطوّل أو الزر الأيمن) ----------
function mainMenuItems() {
  const f = state.selectedClipId && findClip(state.project, state.selectedClipId);
  const hasSel = !!(state.selection && state.selection[1] - state.selection[0] > 0.005);
  const items = [
    { id: 'all', icon: 'CheckCheck', label: 'الكل', key: 'Ctrl+A', run: () => A.selectAll() },
    { id: 'copy', icon: 'Copy', label: 'نسخ', key: 'Ctrl+C', disabled: !hasSel, run: () => A.copy() },
    { id: 'paste', icon: 'ClipboardPaste', label: 'لصق', key: 'Ctrl+V', disabled: !state.clipboard, run: () => A.paste() },
    { id: 'delete', icon: 'Trash2', label: 'حذف', key: 'Delete', disabled: !hasSel, danger: true, run: () => A.del() },
  ];
  if (f) items.push('-',
    { id: 'part', icon: 'SlidersHorizontal', label: 'الجزء', run: () => app.runTool('part') },
    { id: 'pdup', icon: 'CopyPlus', label: 'تكرار', key: 'Ctrl+D', run: () => A.dupPart() },
    { id: 'pmute', icon: f.clip.mute ? 'Volume2' : 'VolumeX', label: f.clip.mute ? 'صوت' : 'كتم', run: () => A.partMute() },
    { id: 'pfwd', icon: 'ChevronRight', label: 'للأمام', run: () => A.partMove(-1) },
    { id: 'pback', icon: 'ChevronLeft', label: 'للخلف', run: () => A.partMove(1) },
    { id: 'pdel', icon: 'Trash2', label: 'حذف الجزء', danger: true, run: () => A.partDelete() });
  if (hasSel || f) items.push('-', { id: 'replay', icon: 'RotateCcw', label: 'إعادة', key: 'L', run: () => A.replay() }, { id: 'loop', icon: 'Repeat', label: 'تكرار', on: app.loop, run: () => A.loopSelection() });
  return items;
}
export function showContext(x, y) {
  if (document.body.classList.contains('at-home')) return;
  if (isoOpen()) return ctxMenu(x, y, isoCmds().map((c, i) => ({ id: c.id, icon: c.icon || 'Circle', label: c.label, on: c.on?.(), run: () => pickCmd(i) })), { testid: 'ctxmenu' });
  ctxMenu(x, y, mainMenuItems(), { testid: 'ctxmenu' });
}
app.showContext = showContext;

// ---------- الإيماءات (§4): تعمل في الشاشة الرئيسية وفي صفحة العزل ----------
(function gestures() {
  const st = $('#main'); const pts = new Map(); let g = null, lp = 0;
  st.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      g = { t0: performance.now(), max: 1, moved: false, start: new Map(pts) };
      clearTimeout(lp); const x = e.clientX, y = e.clientY;
      lp = setTimeout(() => { if (g && !g.moved && g.max === 1 && pts.size === 1 && app.settings.gestures) { g.long = true; tl.drag = null; navigator.vibrate?.(12); showContext(x, y); } }, 520);
    } else if (g) {
      g.max = Math.max(g.max, pts.size); g.start.set(e.pointerId, { x: e.clientX, y: e.clientY }); clearTimeout(lp);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; g.pinch = { t: performance.now(), d: Math.hypot(a.x - b.x, a.y - b.y) || 1, pps: tl.pps, ratio: 1 }; }
      if (pts.size === 3) tl.pinch = null;
    }
  }, true);
  st.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.start.get(e.pointerId);
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 12) { g.moved = true; clearTimeout(lp); }
    if (g.pinch && pts.size === 2) { const [a, b] = [...pts.values()]; g.pinch.ratio = (Math.hypot(a.x - b.x, a.y - b.y) || 1) / g.pinch.d; }
  }, true);
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (g?.pinch && pts.size < 2 && !g.pinchDone) { g.pinchDone = true; const q = g.pinch; if (app.settings.gestures && performance.now() - q.t < 320 && Math.abs(q.ratio - 1) > 0.25) setTimeout(() => tl.fit(), 0); }
    if (pts.size || !g) return;
    clearTimeout(lp);
    const d = performance.now() - g.t0, n = g.max, ok = !g.moved && !g.long && d < 250 && app.settings.gestures;
    g = null;
    if (ok && n === 2) doUndo(); else if (ok && n === 3) doRedo();
  };
  st.addEventListener('pointerup', up, true);
  st.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); if (!pts.size) { g = null; clearTimeout(lp); } }, true);
  st.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (e.pointerType === 'touch' || (g && g.long)) return;
    const r = tl.over.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const x = e.clientX - r.left, y = e.clientY - r.top; const hit = tl._hitClip?.(x, y);
      if (hit?.clip && !(state.selection && state.selection[1] > state.selection[0])) { state.selectedClipId = hit.clip.id; state.project.activeTrackId = hit.track.id; app.emit('selection'); }
    }
    showContext(e.clientX, e.clientY);
  });
})();

// ---------- صفحة العزل ----------
setIsoHost({ app, hero: (range) => makeHero(app, range), onChange: () => { syncTop(); setTimeout(() => tl.layout(), 0); } });
document.addEventListener('iso', (e) => { if (!e.detail) renderToolbar(); });

// ---------- مزامنة الحالة ----------
app.onChange((kind) => {
  if (kind === 'project' || kind === 'loaded') {
    if (kind === 'loaded') { ensureTwo(); app.allTracks = false; exitMulti(true); }
    if (app.multi) { const live = new Set([...state.project.tracks.map((t) => t.id), ...state.project.tracks.flatMap((t) => t.clips.map((c) => c.id))]); for (const id of [...app.multi.ids]) if (!live.has(id)) app.multi.ids.delete(id); }
    if (kind === 'loaded') { tl.layout(); setTimeout(() => tl.fit(), 30); } else tl.layout();
    renderLayers(); renderToolbar(); syncTop();
    if (isoOpen()) refreshIso();
  }
  if (kind === 'selection') { tl.redrawOverlay(); updateTime(); renderLayers(); }
});

// ---------- لوحة المفاتيح ----------
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, dialog, select')) return;
  if (e.key === 'Escape') { if (ctxOpen()) return closeCtx(); if (isoOpen()) return void cancelIso(); if (app.multi) return exitMulti(); return; }
  if (e.key === 'Enter' && isoOpen()) { e.preventDefault(); return void okIso(); }
  const combo = comboOf(e); if (!combo) return;
  const fixed = { 'Ctrl+S': () => A.save(), 'Ctrl+Shift+S': () => A.saveAs(), 'Ctrl+O': () => A.open(), 'Ctrl+A': () => A.selectAll(), 'Ctrl+Shift+Z': doRedo, Backspace: () => A.del(), '+': () => tl.zoom(1.5), '=': () => tl.zoom(1.5), '-': () => tl.zoom(0.66), '0': () => tl.fit() };
  const km = keyMap(); const id = Object.keys(km).find((k) => km[k] && km[k].toUpperCase() === combo.toUpperCase());
  const run = { play: playToggle, undo: doUndo, redo: doRedo, replay: () => A.replay() };
  if (id && (run[id] || T[id] || TOOL_INDEX.has(id) || A[id])) { e.preventDefault(); (run[id] || (TOOL_INDEX.has(id) ? () => app.runTool(id) : A[id]))(); return; }
  if (fixed[combo]) { e.preventDefault(); fixed[combo](); }
});

// ---------- الملفات ----------
$('#fileInput').addEventListener('change', async (e) => { const files = [...e.target.files]; e.target.value = ''; const nt = app._importNewTrack; app._importNewTrack = false; app.hideHome?.(); await app.importFiles(files, { newTrack: nt }); setTimeout(() => tl.fit(), 50); });
document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop-hover'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop-hover'); });
document.addEventListener('drop', async (e) => { e.preventDefault(); document.body.classList.remove('drop-hover'); const files = [...(e.dataTransfer?.files || [])]; if (files.length) { app.hideHome?.(); await app.importFiles(files); tl.fit(); } });
if ('launchQueue' in window) window.launchQueue.setConsumer(async (lp) => { const files = await Promise.all((lp.files || []).map((f) => f.getFile())); if (files.length) { app.hideHome?.(); await app.importFiles(files); tl.fit(); } });
window.addEventListener('pagehide', () => saveNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });

// ---------- الإقلاع ----------
setupHome(app);
setupDesktop(app);
setupGuide(app);
onUIChange(() => { tl.layout(); setTimeout(() => tl.fit(), 30); });
async function boot() {
  renderTabs();
  const last = await dbGet('settings', 'lastProject').catch(() => null);
  const ok = last && (await loadProject(last).catch(() => false));
  if (!ok) setProject(newProject('مشروع جديد', 48000));
  ensureTwo(); renderToolbar(); renderLayers();
  await app.showHome();
  try { if (navigator.storage?.persist) navigator.storage.persist(); } catch {}
}
boot();
window.__naghma = { showContext, enterMulti, exitMulti, doUndo, doRedo, flash };

// ---------- عامل الخدمة ----------
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  import('virtual:pwa-register').then(({ registerSW }) => {
    const upd = registerSW({ immediate: true, onNeedRefresh() { dialog({ title: 'تحديث', body: h('p', {}, '↻'), actions: [{ label: 'لاحقًا', value: false }, { label: 'حدّث', value: true, primary: true }] }).then(async (r) => { if (r) { await saveNow(); upd(true); } }); }, onOfflineReady() {} });
  });
}
