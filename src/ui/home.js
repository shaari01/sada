// قائمة البيت (هي الشاشة الأولى): جديد، فتح، حفظ، حفظ باسم، إعدادات، إنهاء، ثم بطاقات المشاريع.
import { h, $, dialog, confirmDlg, segmented, toast, download } from './dom.js';
import { icon } from './icons.js';
import { listProjects, loadProject, deleteProject, setProject, saveNow, state } from '../storage/store.js';
import { newProject, newTrack, projectDuration } from '../core/project.js';
import { audioCtx } from '../audio/engine.js';
import { UI_MODES, uiChoice, setUIChoice, themeChoice, setTheme } from './layout.js';
import { HOME_ITEMS } from './toolmap.js';

export const APP_NAME = 'نغمة';

function thumbCanvas(thumb) {
  const cv = h('canvas', { width: 160, height: 48, class: 'pc-wave' });
  const g = cv.getContext('2d'); g.fillStyle = '#4FC3F7';
  if (thumb?.length) { const w = 160 / thumb.length; thumb.forEach((v, i) => { const a = Math.max(1, v * 22); g.fillRect(i * w, 24 - a, Math.max(1, w - 1), a * 2); }); }
  else { g.fillStyle = '#2A2A2A'; g.fillRect(0, 23, 160, 2); }
  return cv;
}

export function goFullscreen() {
  const m = document.documentElement.dataset.ui;
  if (m !== 'mobile' || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}
const PINS = 'sada.pinnedProjects';
const getPins = () => { try { return JSON.parse(localStorage.getItem(PINS) || '[]'); } catch { return []; } };
const setPins = (a) => { try { localStorage.setItem(PINS, JSON.stringify(a)); } catch {} };
const fresh = () => { const p = newProject('مشروع جديد', audioCtx().sampleRate); p.tracks.push(newTrack(1)); return p; };

export function setupHome(app) {
  const root = $('#home'); const A = app.actions;
  const hide = () => { root.hidden = true; document.body.classList.remove('at-home'); app.timeline?.layout(); setTimeout(() => app.timeline?.fit(), 30); };
  const enter = () => { goFullscreen(); hide(); };
  // يطلب الصوت مباشرة (النقر على الملف قبل ملء الشاشة حتى لا يُستهلك إذن اللمسة)
  A.newProject = () => { app.player.stop(); saveNow(); setProject(fresh()); $('#fileInput').click(); hide(); };
  A.open = () => $('#fileInput').click();
  A.save = async () => { await saveNow(); toast('✓', 'info', 900); };
  A.saveAs = () => saveAsDialog(app);
  A.settings = () => settingsDialog(app);
  A.quit = async () => { await saveNow(); app.player.stop(); try { window.close(); } catch {} setTimeout(() => { if (!window.closed) { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); app.showHome(); } }, 150); };
  const RUN = { newProject: A.newProject, open: () => { app.player.stop(); A.open(); hide(); }, save: A.save, saveAs: A.saveAs, settings: A.settings, quit: A.quit };
  async function render() {
    await saveNow().catch(() => {});
    const list = await listProjects().catch(() => []);
    const hasWork = state.project?.tracks.some((t) => t.clips.length);
    const pins = getPins();
    list.sort((a, b) => (pins.includes(b.id) - pins.includes(a.id)));
    const card = (it) => {
      const pinned = pins.includes(it.id);
      const open = async () => { app.player.stop(); if (it.id !== state.project?.id) await loadProject(it.id); enter(); };
      const act = (ic, label, cls, fn) => h('button', { type: 'button', class: 'pc-act ' + cls + (cls === 'pc-pin' && pinned ? ' on' : ''), 'aria-label': label, title: label, 'data-testid': cls, onclick: (e) => { e.stopPropagation(); fn(); } }, icon(ic, 18));
      return h('div', { class: 'pc' + (pinned ? ' pinned' : ''), 'data-project': it.name },
        h('button', { type: 'button', class: 'pc-open', onclick: open },
          thumbCanvas(it.thumb), h('b', {}, it.name), h('small', {}, new Date(it.updated).toLocaleDateString('ar'))),
        h('div', { class: 'pc-acts' },
          act('pin', pinned ? 'إلغاء التثبيت' : 'تثبيت', 'pc-pin', () => { const p2 = getPins().filter((x) => x !== it.id); if (!pinned) p2.unshift(it.id); setPins(p2); render(); }),
          act('open', 'فتح', 'pc-go', open),
          act('trash', 'حذف', 'pc-del', async () => {
            if (!(await confirmDlg('حذف', `«${it.name}»`, 'احذف'))) return;
            if (it.id === state.project?.id) setProject(fresh());
            await deleteProject(it.id); setPins(getPins().filter((x) => x !== it.id)); render();
          })));
    };
    root.replaceChildren(h('div', { class: 'home-in' },
      h('div', { class: 'hm-head' }, h('div', { class: 'hm-brand' }, h('img', { src: './icons/icon-192.png', width: 32, height: 32, alt: '' }), h('h1', {}, APP_NAME)), h('span', { class: 'hm-sp' }), hasWork ? h('button', { type: 'button', class: 'ib', 'aria-label': 'رجوع', 'data-home': 'back', onclick: enter }, icon('X', 20)) : null),
      h('nav', { class: 'hm-rows' }, ...HOME_ITEMS.map((it) => h('button', { type: 'button', class: 'hm-row', 'data-home': it.id, onclick: () => RUN[it.id]() }, icon(it.icon, 20), h('span', {}, it.label)))),
      list.length ? h('div', { class: 'pc-grid' }, ...list.slice(0, 30).map(card)) : null));
  }
  app.showHome = async () => {
    app.player.stop();
    try { // waveform thumbnail for the project card
      const p = state.project; if (p?.tracks.some((t) => t.clips.length)) { const end = Math.min(app.projectDuration(), 300); const pcm = app.renderRange(0, end, p.tracks.find((t) => t.clips.length)); const N = 40, ch = pcm.channels[0], step = Math.max(1, Math.floor(ch.length / N)); p.thumb = Array.from({ length: N }, (_, i) => { let m = 0; for (let j = i * step; j < Math.min(ch.length, (i + 1) * step); j += 32) m = Math.max(m, Math.abs(ch[j])); return +m.toFixed(3); }); }
    } catch {}
    document.body.classList.add('at-home'); root.hidden = false; await render();
  };
  app.hideHome = hide;
  A.goHome = () => app.showHome();
}

/** حفظ باسم: الاسم والصيغة (بدل التصدير)، ومنها كل مسار منفصلًا، وإلى «مشهد»، والمشاركة */
export async function saveAsDialog(app) {
  const A = app.actions; const p = state.project;
  const { FORMATS, safeName } = await import('../tools/export.js');
  let fmt = (() => { try { return localStorage.getItem('sada.fmt') || 'mp3'; } catch { return 'mp3'; } })();
  const name = h('input', { class: 'inp', value: safeName(p.name), dir: 'auto', 'aria-label': 'الاسم', 'data-testid': 'saveas-name' });
  const opts = [...FORMATS.map((f) => ({ value: f.value, label: f.label })), { value: 'stems', label: 'كل مسار' }, { value: 'mashhad', label: 'مشهد' }, { value: 'share', label: 'مشاركة' }];
  if (!opts.some((o) => o.value === fmt)) fmt = 'mp3';
  const seg = segmented(opts, fmt, (v) => (fmt = v)); seg.dataset.testid = 'saveas-fmt';
  const ok = await dialog({ title: 'حفظ باسم', body: h('div', {}, name, seg), actions: [{ label: 'إلغاء', value: false }, { label: 'حفظ', value: true, primary: true }] });
  if (!ok) return;
  const n = name.value.trim() || p.name;
  if (n !== p.name) app.commit('الاسم', (pp) => { pp.name = n; });
  await saveNow();
  if (!projectDuration(state.project)) return toast('لا صوت');
  if (fmt === 'stems') return A.exportStems({ auto: true });
  if (fmt === 'mashhad') return A.sendVideo();
  if (fmt === 'share') return A.share();
  return A.export({ auto: true, format: fmt, name: n });
}

export async function settingsDialog(app) {
  const uiSeg = segmented(UI_MODES.map(([v, l]) => ({ value: v, label: l })), uiChoice(), (v) => { setUIChoice(v); });
  const thSeg = segmented([{ value: 'dark', label: 'داكنة' }, { value: 'light', label: 'فاتحة' }], themeChoice(), (v) => setTheme(v));
  const gsSeg = segmented([{ value: 'on', label: 'تعمل' }, { value: 'off', label: 'معطلة' }], app.settings.gestures ? 'on' : 'off', (v) => { app.settings.gestures = v === 'on'; });
  gsSeg.dataset.testid = 'set-gestures';
  const body = h('div', { class: 'settings' },
    h('h3', {}, 'الواجهة'), uiSeg,
    h('h3', {}, 'السمة'), thSeg,
    h('h3', {}, 'الإيماءات'), gsSeg,
    h('div', { class: 'set-links' },
      app.actions.guide ? h('button', { type: 'button', class: 'btn', 'data-action': 'guide', onclick: () => app.actions.guide() }, icon('BookOpen', 18), ' الدليل') : null,
      app.actions.shortcuts ? h('button', { type: 'button', class: 'btn', 'data-action': 'shortcuts', onclick: () => app.actions.shortcuts() }, icon('Keyboard', 18), ' الاختصارات') : null));
  await dialog({ title: 'الإعدادات', body, actions: [{ label: 'إغلاق', value: true }] });
}
