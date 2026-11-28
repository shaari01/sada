import './styles.css';
import { app } from './app.js';
import { state, undo, redo, loadProject, setProject, listProjects, deleteProject, saveNow } from './storage/store.js';
import { dbGet } from './storage/db.js';
import { newProject, activeTrack, getTrack, projectDuration } from './core/project.js';
import { sortEnv } from './core/envelope.js';
import { Timeline } from './ui/timeline.js';
import { renderCards } from './ui/cards.js';
import { h, $, tbtn, fmtTime, toast, dialog, promptDlg, confirmDlg } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { setupEdit } from './tools/edit.js';
import { setupExport } from './tools/export.js';
import { audioCtx } from './audio/engine.js';
import { TABS, TOOL_INDEX } from './ui/toolmap.js';
import { applyUI, onUIChange, uiMode } from './ui/layout.js';
import { setupHome, goFullscreen } from './ui/home.js';

const modules = import.meta.glob('./tools/phase*.js', { eager: true });

app.actions = {};
app.view = 'single';
setupEdit(app);
setupExport(app);
for (const k of Object.keys(modules).sort()) modules[k].setup?.(app);

// ---------- timeline ----------
const tl = new Timeline($('#timeline'), {
  getProject: () => state.project, getSource: app.getSource, state, player: app.player,
  onSelect: (sel, live) => { updateSelInfo(); if (!live) renderCardsNow(); },
  onCursor: (t, seek) => { state.cursor = t; if (app.player.playing && !app.player.preview) app.actions.play(t); tl.redrawOverlay(); updateTime(); },
  onTrackActivate: (id) => { if (state.project.activeTrackId !== id) { state.project.activeTrackId = id; tl.renderHeaders(tl.headers, state.project.tracks, tl.laneH); tl.redraw(); renderToolbar(); } },
  onMarkerTap: (m) => app.actions.markerTap(m),
  onClipMove: (clipId, start, trackId) => app.actions.moveClip?.(clipId, start, trackId),
  onEnvelopeEdit: (trackId, kind, arg, live) => envelopeEdit(trackId, kind, arg, live),
});
app.timeline = tl;
tl.renderHeaders = (root, tracks, laneH) => app.renderHeaders ? app.renderHeaders(root, tracks, laneH) : (root.innerHTML = '');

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
    tl.drawBase(); toast(K === 'panEnv' ? `التوزيع: ${Math.abs(pt.v) < 0.03 ? 'وسط' : (pt.v < 0 ? 'يسار ' : 'يمين ') + Math.round(Math.abs(pt.v) * 100) + '%'}` : `المستوى: ${Math.round(pt.v * 100)}%`, 'info', 900);
  }
}

// ---------- top bar: ✕ (home) · project name · undo · redo · export ----------
$('#homeBtn').append(icon('X', 22)); $('#homeBtn').onclick = () => app.showHome();
const undoBtn = h('button', { class: 'icon-btn', 'aria-label': 'تراجع', title: 'تراجع (Ctrl+Z)', onclick: () => { const l = undo(); if (l) toast('تراجع: ' + l); } }, icon('Undo2'), h('span', { class: 'lbl' }, 'تراجع'));
const redoBtn = h('button', { class: 'icon-btn', 'aria-label': 'إعادة', title: 'إعادة (Ctrl+Y)', onclick: () => { const l = redo(); if (l) toast('إعادة: ' + l); } }, icon('Redo2'), h('span', { class: 'lbl' }, 'إعادة'));
const exportBtn = h('button', { class: 'btn primary top-export', 'aria-label': 'تصدير', title: 'تصدير (Ctrl+E)', onclick: () => app.actions.export() }, 'تصدير');
const installBtn = h('button', { class: 'icon-btn', hidden: true, title: 'تثبيت البرنامج', 'aria-label': 'تثبيت', onclick: async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; installBtn.hidden = true; } } }, icon('Download'));
$('#topActions').append(installBtn, undoBtn, redoBtn, exportBtn);
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; installBtn.hidden = false; });
$('#projName').onclick = async () => { const n = await promptDlg('اسم المشروع', state.project.name); if (n) app.commit('تسمية المشروع', (p) => (p.name = n)); };

// ---------- project actions (tab «الرئيسية») ----------
app.actions.newProject = async () => { await saveNow(); app.player.stop(); setProject(newProject('مشروع جديد', audioCtx().sampleRate)); toast('مشروع جديد'); };
app.actions.save = async () => { await saveNow(); toast('حُفظ المشروع ✓'); };
app.actions.saveAs = async () => {
  const n = await promptDlg('حفظ باسم', state.project.name + ' (نسخة)'); if (!n) return;
  await saveNow(); const copy = structuredClone(state.project); copy.id = 'prj_' + Date.now().toString(36); copy.name = n;
  setProject(copy); await saveNow(); toast(`حُفظت نسخة باسم «${n}»`);
};
app.actions.quit = async () => { await saveNow(); app.player.stop(); try { window.close(); } catch {} setTimeout(() => { if (!window.closed) { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); app.showHome(); toast('حُفظ عملك. أغلق البرنامج من زر التطبيقات في الجهاز.', 'info', 5000); } }, 150); };
app.actions.selectTool = () => { tl.tool = 'select'; tl.envKey = 'envelope'; tl.redraw(); renderToolbar(); };
app.actions.loopSelection = () => { app.loop = !app.loop; loopBtn.setAttribute('aria-pressed', String(app.loop)); renderToolbar(); if (app.loop) app.actions.playSelection(); else if (app.player.playing) app.actions.pause(); };

// ---------- view switch (one track / all tracks), shown in the parts strip header ----------
function renderViewSwitch() {
  const vs = $('#viewSwitch'); if (!vs) return; vs.innerHTML = '';
  for (const [v, label, ic] of [['single', 'مسار', 'AudioWaveform'], ['multi', 'كل المسارات', 'Layers']]) vs.append(h('button', { type: 'button', role: 'tab', 'aria-selected': String(app.view === v), 'data-view': v, title: label, onclick: () => setView(v) }, icon(ic, 16), h('span', {}, label)));
}
app.renderViewSwitch = renderViewSwitch;
function setView(v) { app.view = v; if (v === 'single') { if (tl.tool === 'move') tl.tool = 'select'; } renderViewSwitch(); tl.setMode(v); renderCardsNow(); renderToolbar(); try { localStorage.setItem('sada.view', v); } catch {} }
app.setView = setView;

// ---------- transport ----------
const timeEl = h('span', { class: 'time', 'data-testid': 'time' }, '0:00.00');
const selEl = h('span', { class: 'seltime' });
const playBtn = h('button', { class: 'icon-btn play', 'aria-label': 'تشغيل', title: 'تشغيل/إيقاف (مسافة)', onclick: () => (app.player.playing ? app.actions.pause() : app.actions.play()) }, icon('Play'));
const loopBtn = h('button', { class: 'icon-btn', 'aria-pressed': 'false', title: 'تكرار الجزء المحدد', onclick: () => { app.loop = !app.loop; loopBtn.setAttribute('aria-pressed', String(app.loop)); renderToolbar(); } }, icon('Repeat'), h('span', { class: 'lbl' }, 'تكرار'));
$('#transport').append(
  h('button', { class: 'icon-btn', title: 'إلى البداية', 'aria-label': 'إلى البداية', onclick: () => { state.cursor = 0; tl.scrollTo(0); if (app.player.playing) app.actions.play(0); updateTime(); } }, icon('SkipBack')),
  playBtn,
  timeEl, selEl, h('span', { class: 'sp' }),
  h('button', { class: 'icon-btn', title: 'تصغير', 'aria-label': 'تصغير', onclick: () => tl.zoom(0.6) }, icon('ZoomOut')),
  h('button', { class: 'icon-btn', title: 'ملاءمة', 'aria-label': 'ملاءمة الموجة', onclick: () => tl.fit() }, icon('Maximize2', 24)),
  h('button', { class: 'icon-btn', title: 'تكبير', 'aria-label': 'تكبير', onclick: () => tl.zoom(1.6) }, icon('ZoomIn')),
);
app.loop = false;
app.actions.play = (from = state.cursor) => { if (from >= projectDuration(state.project) - 0.01) from = 0; app.player.play(from, null, false); };
app.actions.playSelection = () => { const s = state.selection; if (!s || s[1] - s[0] < 0.01) { toast('حدّد جزءًا أولًا'); return; } app.player.play(s[0], s[1], app.loop); };
app.actions.pause = () => { const pos = app.player.position(); app.player.stop(); if (pos != null && !app.player.range) state.cursor = pos; updateTime(); tl.redrawOverlay(); };
app.player.on((pl) => {
  const pos = pl.position();
  playBtn.replaceChildren(icon(pl.playing ? 'Pause' : 'Play')); playBtn.setAttribute('aria-label', pl.playing ? 'إيقاف مؤقت' : 'تشغيل');
  if (pos != null && !pl.preview) { timeEl.textContent = fmtTime(pos); tl.ensureVisible(pos); }
  tl.redrawOverlay();
  if (!pl.playing) updateTime();
});
function updateTime() { timeEl.textContent = fmtTime(app.player.position() ?? state.cursor); }
function updateSelInfo() { const s = state.selection; selEl.textContent = s && s[1] > s[0] ? `${fmtTime(s[0])} – ${fmtTime(s[1])} (${(s[1] - s[0]).toFixed(2)} ث)` : ''; }

// ---------- tabs & toolbar (v2: eight tabs from the tool map) ----------
let currentTab = 'edit';
const PRESSED = {
  selectTool: () => tl.tool === 'select', moveTool: () => tl.tool === 'move', envTool: () => tl.tool === 'envelope' && tl.envKey !== 'panEnv',
  panEnvTool: () => tl.tool === 'envelope' && tl.envKey === 'panEnv', grid: () => !!state.project?.grid, magnet: () => tl.magnet !== false, loopSelection: () => !!app.loop,
};
app.toolTab = (id) => TOOL_INDEX.get(id)?.tab;
app.selectTab = (id) => { if (!TABS.some((t) => t.id === id)) return; currentTab = id; renderTabs(); renderToolbar(); };
function renderTabs() {
  const t = $('#tabs'); t.innerHTML = '';
  for (const tab of TABS) t.append(h('button', { role: 'tab', 'aria-selected': String(tab.id === currentTab), 'data-tab': tab.id, title: tab.label, onclick: () => app.selectTab(tab.id) }, icon(tab.icon, 18), h('span', {}, tab.label)));
}
/** long press (touch / pen) shows the one-line hint; the mouse gets it as a title */
function withHint(b, hint) {
  if (!hint) return b; b.title = hint; let timer = null, fired = false;
  b.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; fired = false; timer = setTimeout(() => { fired = true; toast(hint, 'info', 3500); }, 550); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(timer));
  b.addEventListener('click', (e) => { if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; } }, true);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  return b;
}
app.withHint = withHint;
function renderToolbar() {
  const bar = $('#toolbar'); bar.innerHTML = '';
  const tab = TABS.find((t) => t.id === currentTab) || TABS[0];
  for (const tdef of tab.tools) {
    if (!app.actions[tdef.id]) continue;
    const b = tbtn(tdef.icon, tdef.label, () => app.actions[tdef.id]?.(), { id: tdef.id, pressed: PRESSED[tdef.id]?.() });
    bar.append(withHint(b, tdef.hint));
  }
}
app.renderToolbar = renderToolbar;

// ---------- cards & state sync ----------
function renderCardsNow() { renderCards(app, $('#cards')); }
app.onChange((kind) => {
  if (kind === 'project' || kind === 'loaded') {
    $('#projName').textContent = state.project.name;
    undoBtn.disabled = !state.undo.length; redoBtn.disabled = !state.redo.length;
    if (kind === 'loaded') { tl.layout(); setTimeout(() => tl.fit(), 30); } else tl.layout();
    renderCardsNow(); renderToolbar(); updateSelInfo();
  }
  if (kind === 'selection') { tl.redrawOverlay(); updateSelInfo(); updateTime(); renderCardsNow(); }
  if (kind === 'dirty') $('#saveState').textContent = 'غير محفوظ…';
  if (kind === 'saved') $('#saveState').textContent = 'محفوظ ✓';
});

// ---------- keyboard ----------
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, dialog')) return;
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (c && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (c && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
  else if (c && k === 'c') app.actions.copy(); else if (c && k === 'x') app.actions.cut(); else if (c && k === 'v') app.actions.paste();
  else if (c && k === 'a') { e.preventDefault(); app.actions.selectAll(); }
  else if (k === 'delete' || k === 'backspace') app.actions.del();
  else if (k === ' ') { e.preventDefault(); app.player.playing ? app.actions.pause() : app.actions.play(); }
  else if (k === 'm') app.actions.marker();
  else if (c && k === 's') { e.preventDefault(); app.actions.save(); }
  else if (c && k === 'o') { e.preventDefault(); app.actions.open(); }
  else if (c && k === 'e') { e.preventDefault(); app.actions.export(); }
  else if (c && k === 'd') { e.preventDefault(); app.actions.dupPart?.(); }
  else if (!c && k === 's') app.actions.split();
  else if (!c && k === 'l') app.actions.loopSelection();
  else if (k === '+' || k === '=') tl.zoom(1.5); else if (k === '-') tl.zoom(0.66);
});

// ---------- files: input, drag & drop, launch queue (open-with on Windows) ----------
$('#fileInput').addEventListener('change', async (e) => { const files = [...e.target.files]; e.target.value = ''; const nt = app._importNewTrack; app._importNewTrack = false; await app.importFiles(files, { newTrack: nt }); setTimeout(() => tl.fit(), 50); });
document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop-hover'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop-hover'); });
document.addEventListener('drop', async (e) => { e.preventDefault(); document.body.classList.remove('drop-hover'); const files = [...(e.dataTransfer?.files || [])]; if (files.length) { await app.importFiles(files, { newTrack: app.view === 'multi' }); tl.fit(); } });
if ('launchQueue' in window) window.launchQueue.setConsumer(async (lp) => { const files = await Promise.all((lp.files || []).map((f) => f.getFile())); if (files.length) { await app.importFiles(files); tl.fit(); } });
window.addEventListener('pagehide', () => saveNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });

// ---------- boot ----------
setupHome(app);
onUIChange(() => { tl.layout(); renderCardsNow(); setTimeout(() => tl.fit(), 30); });
async function boot() {
  renderTabs();
  let v = 'single'; try { v = localStorage.getItem('sada.view') || 'single'; } catch {}
  document.title = 'نغمة · الصوت والموسيقى';
  const last = await dbGet('settings', 'lastProject').catch(() => null);
  const ok = last && (await loadProject(last).catch(() => false));
  if (!ok) setProject(newProject('مشروع جديد', 48000));
  setView(v);
  await app.showHome();
  try { if (navigator.storage?.persist) navigator.storage.persist(); } catch {}
}
boot();

// ---------- service worker ----------
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  import('virtual:pwa-register').then(({ registerSW }) => {
    const upd = registerSW({ immediate: true, onNeedRefresh() { dialog({ title: 'تحديث جديد', body: h('p', {}, 'يوجد إصدار أحدث من البرنامج. هل تريد التحديث الآن؟ (عملك محفوظ)'), actions: [{ label: 'لاحقًا', value: false }, { label: 'حدّث', value: true, primary: true }] }).then(async (r) => { if (r) { await saveNow(); upd(true); } }); }, onOfflineReady() { toast('البرنامج جاهز للعمل بلا إنترنت ✓'); } });
  });
}
