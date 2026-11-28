// الشاشة الأم: مشروع جديد، ومشاريعي (بطاقات بموجة مصغرة)، وفتح ملف صوتي، والإعدادات.
import { h, $, dialog, confirmDlg, segmented, toast } from './dom.js';
import { icon } from './icons.js';
import { listProjects, loadProject, deleteProject, setProject, saveNow, state } from '../storage/store.js';
import { newProject } from '../core/project.js';
import { audioCtx } from '../audio/engine.js';
import { UI_MODES, uiChoice, setUIChoice, themeChoice, setTheme } from './layout.js';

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

export function setupHome(app) {
  const root = $('#home');
  const hide = () => { root.hidden = true; document.body.classList.remove('at-home'); app.timeline?.layout(); setTimeout(() => app.timeline?.fit(), 30); };
  const enter = () => { goFullscreen(); hide(); };
  async function render() {
    await saveNow().catch(() => {});
    const list = await listProjects().catch(() => []);
    const recent = list.slice(0, 30);
    const card = (it) => h('div', { class: 'pc', 'data-project': it.name },
      h('button', { type: 'button', class: 'pc-open', onclick: async () => { app.player.stop(); if (it.id !== state.project?.id) await loadProject(it.id); enter(); } },
        thumbCanvas(it.thumb), h('b', {}, it.name), h('small', {}, new Date(it.updated).toLocaleDateString('ar'))),
      h('button', { type: 'button', class: 'pc-del', 'aria-label': 'حذف ' + it.name, title: 'حذف', onclick: async () => {
        if (!(await confirmDlg('حذف المشروع', `حذف «${it.name}» نهائيًا؟`, 'احذف'))) return;
        if (it.id === state.project?.id) setProject(newProject('مشروع جديد', audioCtx().sampleRate));
        await deleteProject(it.id); render();
      } }, icon('Trash2', 16)));
    root.replaceChildren(h('div', { class: 'home-in' },
      h('header', { class: 'home-top' }, h('div', { class: 'logo' }, 'ن'), h('div', {}, h('h1', {}, APP_NAME), h('p', {}, 'تحرير الصوت والموسيقى')),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'الإعدادات', title: 'الإعدادات', 'data-home': 'settings', onclick: () => settingsDialog(app) }, icon('Settings', 22))),
      h('div', { class: 'home-actions' },
        h('button', { type: 'button', class: 'ha primary', 'data-home': 'new', onclick: () => { app.player.stop(); setProject(newProject('مشروع جديد', audioCtx().sampleRate)); enter(); } }, icon('FilePlus2', 26), h('span', {}, 'مشروع جديد')),
        h('button', { type: 'button', class: 'ha', 'data-home': 'open', onclick: () => { app.player.stop(); setProject(newProject('مشروع جديد', audioCtx().sampleRate)); enter(); $('#fileInput').click(); } }, icon('FolderOpen', 26), h('span', {}, 'فتح ملف صوتي')),
        state.project && (state.project.tracks.some((t) => t.clips.length)) ? h('button', { type: 'button', class: 'ha', 'data-home': 'continue', onclick: enter }, icon('Play', 26), h('span', {}, 'متابعة: ' + state.project.name)) : null),
      h('h2', {}, 'مشاريعي'),
      recent.length ? h('div', { class: 'pc-grid' }, ...recent.map(card)) : h('p', { class: 'note' }, 'لا توجد مشاريع محفوظة بعد.')));
  }
  app.showHome = async () => {
    app.player.stop();
    try { // a small waveform thumbnail for the project card
      const p = state.project; if (p?.tracks.some((t) => t.clips.length)) { const end = Math.min(app.projectDuration(), 300); const pcm = app.renderRange(0, end, p.tracks.find((t) => t.clips.length)); const N = 40, ch = pcm.channels[0], step = Math.max(1, Math.floor(ch.length / N)); p.thumb = Array.from({ length: N }, (_, i) => { let m = 0; for (let j = i * step; j < Math.min(ch.length, (i + 1) * step); j += 32) m = Math.max(m, Math.abs(ch[j])); return +m.toFixed(3); }); }
    } catch {}
    document.body.classList.add('at-home'); root.hidden = false; await render();
  };
  app.hideHome = hide;
  app.actions.goHome = () => app.showHome();
  app.actions.settings = () => settingsDialog(app);
}

export async function settingsDialog(app) {
  const uiSeg = segmented(UI_MODES.map(([v, l]) => ({ value: v, label: l })), uiChoice(), (v) => { setUIChoice(v); });
  const thSeg = segmented([{ value: 'dark', label: 'داكنة' }, { value: 'light', label: 'فاتحة' }], themeChoice(), (v) => setTheme(v));
  const body = h('div', { class: 'settings' },
    h('h3', {}, 'الواجهة'), uiSeg, h('p', { class: 'note' }, '«تلقائي» يختار واجهة الجوال أو التابلت أو اللابتوب حسب الشاشة.'),
    h('h3', {}, 'السمة'), thSeg,
    app.actions.guide ? h('button', { type: 'button', class: 'btn', 'data-action': 'guide', onclick: () => app.actions.guide() }, icon('BookOpen', 18), ' دليل الأدوات') : null,
    app.actions.shortcuts ? h('button', { type: 'button', class: 'btn', 'data-action': 'shortcuts', onclick: () => app.actions.shortcuts() }, icon('Keyboard', 18), ' اختصارات لوحة المفاتيح') : null,
  );
  await dialog({ title: 'الإعدادات', body, actions: [{ label: 'إغلاق', value: true }] });
  toast('حُفظت الإعدادات');
}
