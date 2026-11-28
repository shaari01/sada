// واجهتا التابلت واللابتوب:
// - لوحة الخصائص (للجزء المحدد وللمسار) ظاهرة دائمًا في الجانب، وتُطوى بلمسة.
// - في اللابتوب: قائمة نصية كاملة، وشريط خيارات، وتبويبات المشاريع المفتوحة، ولوحة التاريخ والمكتبة،
//   وشريط الحالة (التكبير بالنسبة المئوية)، وقائمة الزر الأيمن، واختصارات قابلة للتغيير.
import { h, $, safeRange, toast, dialog, fmtTime } from './dom.js';
import { icon } from './icons.js';
import { TABS, TOOL_INDEX } from './toolmap.js';
import { uiMode, onUIChange, UI_MODES, setUIChoice } from './layout.js';
import { findClip, clipEnd, getTrack, projectDuration } from '../core/project.js';
import { state, undo, redo, saveNow, loadProject } from '../storage/store.js';
import { listAssets, onAssets, loadAssets } from '../storage/assets.js';

const panLabel = (v) => (Math.abs(v) < 0.03 ? 'وسط' : `${v < 0 ? 'يسار' : 'يمين'} ${Math.round(Math.abs(v) * 100)}%`);
const LS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };

// ---------- keyboard shortcuts (defaults from the tool map; the user can change them) ----------
export const DEFAULT_KEYS = Object.fromEntries([...TOOL_INDEX.values()].filter((t) => t.key).map((t) => [t.id, t.key]));
Object.assign(DEFAULT_KEYS, { play: 'Space', undo: 'Ctrl+Z', redo: 'Ctrl+Y' });
export const keyMap = () => ({ ...DEFAULT_KEYS, ...(LS('naghma.keys') || {}) });
export function comboOf(e) {
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return null;
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
}

export function setupDesktop(app) {
  const tl = app.timeline; const A = app.actions;
  const commitLive = (label, fn) => app.commit(label, fn);

  // ---------- properties panel ----------
  const props = $('#props');
  function renderProps() {
    if (uiMode() === 'mobile') { props.innerHTML = ''; return; }
    const p = app.project; if (!p) return;
    const tr = app.track; const f = state.selectedClipId && findClip(p, state.selectedClipId);
    const sec = (title, ...kids) => h('details', { class: 'pnl', open: true }, h('summary', {}, title), h('div', { class: 'pnl-in' }, ...kids));
    const row = (label, ctl) => h('div', { class: 'prop' }, h('span', {}, label), ctl);
    const out = [];
    if (f) {
      const c = f.clip, cid = c.id;
      const gain = safeRange({ compact: true, label: 'مستوى الجزء', min: 0, max: 200, step: 1, value: Math.round((c.gain ?? 1) * 100), fmt: (v) => v + '%', onChange: (v) => commitLive('مستوى الجزء', (pp) => { const x = findClip(pp, cid); if (x) x.clip.gain = v / 100; }) });
      const pan = safeRange({ compact: true, label: 'توزيع الجزء', min: -1, max: 1, step: 0.05, value: c.pan || 0, fmt: panLabel, onChange: (v) => commitLive('توزيع الجزء', (pp) => { const x = findClip(pp, cid); if (x) x.clip.pan = v; }) });
      const mx = Math.max(0.1, Math.min(10, c.duration / 2));
      const fi = safeRange({ compact: true, label: 'تلاشي الدخول', min: 0, max: +mx.toFixed(1), step: 0.1, value: Math.min(mx, c.fadeIn || 0), fmt: (v) => v.toFixed(1) + ' ث', onChange: (v) => commitLive('تلاشي الجزء', (pp) => { const x = findClip(pp, cid); if (x) { x.clip.fadeIn = v; x.clip.fadeCurve = 'equal'; } }) });
      const fo = safeRange({ compact: true, label: 'تلاشي الخروج', min: 0, max: +mx.toFixed(1), step: 0.1, value: Math.min(mx, c.fadeOut || 0), fmt: (v) => v.toFixed(1) + ' ث', onChange: (v) => commitLive('تلاشي الجزء', (pp) => { const x = findClip(pp, cid); if (x) { x.clip.fadeOut = v; x.clip.fadeCurve = 'equal'; } }) });
      out.push(sec('الجزء المحدد',
        h('p', { class: 'prop-info' }, `يبدأ ${fmtTime(c.start)} · المدة ${fmtTime(c.duration)}`),
        row('المستوى', gain), row('التوزيع', pan), row('دخول', fi), row('خروج', fo),
        h('div', { class: 'prop-btns' },
          h('button', { type: 'button', class: 'chip', onclick: () => A.speed() }, icon('Gauge', 14), ' السرعة'),
          h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!c.mute), onclick: () => A.partMute() }, icon(c.mute ? 'Volume2' : 'VolumeX', 14), c.mute ? ' إلغاء الكتم' : ' كتم'),
          h('button', { type: 'button', class: 'chip', onclick: () => A.dupPart() }, icon('CopyPlus', 14), ' تكرار'),
          h('button', { type: 'button', class: 'chip danger', onclick: () => A.partDelete() }, icon('Trash2', 14), ' حذف'))));
    } else out.push(sec('الجزء المحدد', h('p', { class: 'note' }, 'اختر جزءًا من البطاقات أو من الموجة لتظهر خصائصه هنا.')));
    const tid = tr.id;
    const vol = safeRange({ compact: true, label: 'مستوى المسار', min: 0, max: 150, step: 1, value: Math.round(tr.volume * 100), fmt: (v) => v + '%', onChange: (v) => commitLive('مستوى المسار', (pp) => { getTrack(pp, tid).volume = v / 100; }) });
    const tpan = safeRange({ compact: true, label: 'توزيع المسار', min: -1, max: 1, step: 0.05, value: tr.pan || 0, fmt: panLabel, onChange: (v) => commitLive('توزيع المسار', (pp) => { const t = getTrack(pp, tid); t.pan = v; t.panEnv = []; }) });
    const role = { main: 'رئيسي', bg: 'خلفية' }[tr.role] || 'عادي';
    out.push(sec('المسار: ' + tr.name, row('المستوى', vol), row('التوزيع', tpan),
      h('div', { class: 'prop-btns' },
        h('button', { type: 'button', class: 'chip', 'aria-pressed': String(tr.mute), onclick: () => commitLive('كتم', (pp) => { const t = getTrack(pp, tid); t.mute = !t.mute; }) }, 'كتم'),
        h('button', { type: 'button', class: 'chip', 'aria-pressed': String(tr.solo), onclick: () => commitLive('منفرد', (pp) => { const t = getTrack(pp, tid); t.solo = !t.solo; }) }, 'منفرد'),
        h('button', { type: 'button', class: 'chip', title: 'رئيسي / خلفية', onclick: () => A.mainBg() }, icon('Layers', 14), ' ' + role))));
    if (uiMode() === 'laptop') {
      // history
      const hist = h('ol', { class: 'hist' }, h('li', { class: 'h-base', title: 'ارجع إلى البداية', onclick: () => { while (state.undo.length) undo(); } }, 'البداية'),
        ...state.undo.map((u, i) => h('li', { 'data-h': i, title: 'ارجع إلى هنا', onclick: () => { const n = state.undo.length - 1 - i; for (let k = 0; k < n; k++) undo(); } }, u.label)),
        ...state.redo.slice().reverse().map((r, i) => h('li', { class: 'redo', onclick: () => { for (let k = 0; k <= i; k++) redo(); } }, r.label)));
      out.push(sec('التاريخ', hist));
      // library
      const sounds = listAssets('sound');
      out.push(sec('المكتبة', sounds.length ? h('div', { class: 'lib-mini' }, ...sounds.map((a) => h('button', { type: 'button', class: 'chip', title: 'أدرج عند المؤشر', onclick: () => app.useLibrarySound?.(a, 'cursor') }, icon('Plus', 12), ' ' + a.name))) : h('p', { class: 'note' }, 'لا أصوات بعد.'),
        h('button', { type: 'button', class: 'chip', onclick: () => A.library() }, icon('Library', 14), ' مكتبتي')));
    }
    const open = LS('naghma.panels') || {};
    out.forEach((d) => { const k = d.querySelector('summary').textContent.split(':')[0]; if (open[k] === false) d.open = false; d.addEventListener('toggle', () => { const o = LS('naghma.panels') || {}; o[k] = d.open; LS('naghma.panels', o); }); });
    const hst = out.find((d) => d.querySelector('.hist'));
    props.replaceChildren(...out);
    if (hst) { const l = hst.querySelector('.hist'); l.scrollTop = l.scrollHeight; }
  }
  app.renderProps = renderProps;
  onAssets(() => uiMode() === 'laptop' && renderProps()); loadAssets();

  // collapse the side panel with one touch (tablet), resize it with the mouse (laptop)
  const side = $('#side');
  const toggle = h('button', { type: 'button', class: 'side-toggle', 'aria-label': 'طي اللوحة الجانبية', title: 'طي / فتح اللوحة', onclick: () => { document.body.classList.toggle('side-collapsed'); LS('naghma.sideCollapsed', document.body.classList.contains('side-collapsed')); setTimeout(() => { tl.layout(); }, 50); } }, icon('ChevronLeft', 16));
  const grip = h('div', { class: 'side-grip', title: 'اسحب لتغيير العرض' });
  side.prepend(toggle, grip);
  if (LS('naghma.sideCollapsed')) document.body.classList.add('side-collapsed');
  const w0 = LS('naghma.sideW'); if (w0) document.documentElement.style.setProperty('--side-w', w0 + 'px');
  grip.addEventListener('pointerdown', (e) => {
    grip.setPointerCapture(e.pointerId); const x0 = e.clientX, w = side.getBoundingClientRect().width;
    const mv = (ev) => { const nw = Math.max(200, Math.min(520, w + (ev.clientX - x0))); document.documentElement.style.setProperty('--side-w', nw + 'px'); };
    const up = () => { grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); LS('naghma.sideW', Math.round(side.getBoundingClientRect().width)); tl.layout(); };
    grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up);
  });

  // ---------- laptop: text menu bar ----------
  const menubar = $('#menubar'); let openMenu = null;
  const closeMenus = () => { openMenu?.remove(); openMenu = null; menubar.querySelectorAll('[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false')); };
  function menuItems(id) {
    if (id === 'view') return [
      ...UI_MODES.map(([v, l]) => ({ label: 'واجهة ' + l, run: () => setUIChoice(v) })), { sep: true },
      { label: 'تكبير', key: '+', run: () => tl.zoom(1.5) }, { label: 'تصغير', key: '-', run: () => tl.zoom(0.66) }, { label: 'ملاءمة الشاشة', run: () => tl.fit() }, { label: '100%', run: () => setZoom(100) }, { sep: true },
      { label: 'مسار واحد', run: () => app.setView('single') }, { label: 'كل المسارات', run: () => app.setView('multi') }];
    if (id === 'help') return [{ label: 'دليل الأدوات', run: () => A.guide?.() }, { label: 'اختصارات لوحة المفاتيح', run: () => A.shortcuts() }, { label: 'الإعدادات', run: () => A.settings() }];
    const km = keyMap(); const tab = TABS.find((t) => t.id === id);
    return tab.tools.filter((t) => A[t.id]).map((t) => ({ label: t.label, key: km[t.id], hint: t.hint, run: () => { app.selectTab(tab.id); A[t.id](); } }));
  }
  function renderMenubar() {
    menubar.innerHTML = '';
    const order = ['home', ...TABS.filter((t) => t.id !== 'home').map((t) => t.id), 'view', 'help'];
    const names = { home: 'ملف', view: 'عرض', help: 'مساعدة' };
    for (const id of order) {
      const b = h('button', { type: 'button', class: 'mb', 'data-menu': id, 'aria-haspopup': 'true', 'aria-expanded': 'false' }, names[id] || TABS.find((t) => t.id === id).label);
      b.onclick = (e) => {
        e.stopPropagation(); const was = b.getAttribute('aria-expanded') === 'true'; closeMenus(); if (was) return;
        b.setAttribute('aria-expanded', 'true'); const r = b.getBoundingClientRect();
        openMenu = h('div', { class: 'menu', role: 'menu', style: { top: r.bottom + 'px', right: Math.max(4, innerWidth - r.right) + 'px' } },
          ...menuItems(id).map((it) => (it.sep ? h('hr') : h('button', { type: 'button', role: 'menuitem', title: it.hint || '', onclick: () => { closeMenus(); it.run(); } }, h('span', {}, it.label), it.key ? h('kbd', {}, it.key) : null))));
        document.body.append(openMenu);
      };
      b.onmouseenter = () => { if (openMenu && b.getAttribute('aria-expanded') !== 'true') b.click(); };
      menubar.append(b);
    }
  }
  document.addEventListener('click', (e) => { if (openMenu && !e.target.closest('.menu')) closeMenus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });

  // ---------- laptop: open projects as tabs ----------
  const projTabs = h('div', { class: 'proj-tabs', id: 'projTabs' });
  let openIds = LS('naghma.openProjects') || [];
  function renderProjTabs() {
    const p = app.project; if (!p) return;
    if (!openIds.includes(p.id)) { openIds.push(p.id); }
    openIds = openIds.slice(-8); LS('naghma.openProjects', openIds);
    const names = LS('naghma.projNames') || {}; names[p.id] = p.name; LS('naghma.projNames', names);
    projTabs.replaceChildren(...openIds.map((id) => h('div', { class: 'pt' + (id === p.id ? ' on' : ''), 'data-project-tab': id },
      h('button', { type: 'button', class: 'pt-n', onclick: async () => { if (id === app.project.id) return; app.player.stop(); await saveNow(); if (!(await loadProject(id))) { openIds = openIds.filter((x) => x !== id); renderProjTabs(); toast('المشروع غير موجود'); } } }, names[id] || 'مشروع'),
      openIds.length > 1 ? h('button', { type: 'button', class: 'pt-x', 'aria-label': 'إغلاق التبويب', onclick: async () => { openIds = openIds.filter((x) => x !== id); LS('naghma.openProjects', openIds); if (id === app.project.id) { await saveNow(); await loadProject(openIds.at(-1)); } else renderProjTabs(); } }, icon('X', 12)) : null)));
  }

  // ---------- laptop: options bar (numeric selection) and status bar ----------
  const opts = h('div', { class: 'optbar', id: 'optbar' });
  $('#main').prepend(projTabs, opts);
  const num = (val, onset, title) => { const i = h('input', { type: 'number', class: 'num', step: '0.01', min: 0, value: (+val).toFixed(2), title }); i.addEventListener('change', () => { const v = parseFloat(i.value); if (isFinite(v)) onset(Math.max(0, v)); }); return i; };
  function renderOpts() {
    if (uiMode() !== 'laptop' || !app.project) return; const s = state.selection; const toolName = { select: 'تحديد', move: 'تحريك', envelope: tl.envKey === 'panEnv' ? 'خط التوزيع' : 'خط الغلاف' }[tl.tool] || tl.tool;
    const setSel = (a, b) => { state.selection = [Math.min(a, b), Math.max(a, b)]; app.emit('selection'); };
    opts.replaceChildren(h('b', {}, 'الأداة: ' + toolName),
      h('label', {}, 'المؤشر', num(state.cursor, (v) => { state.cursor = v; app.emit('selection'); }, 'موضع المؤشر بالثواني')),
      s && s[1] > s[0] ? h('span', { class: 'opt-sel' }, h('label', {}, 'من', num(s[0], (v) => setSel(v, s[1]))), h('label', {}, 'إلى', num(s[1], (v) => setSel(s[0], v))), h('label', {}, 'المدة', num(s[1] - s[0], (v) => setSel(s[0], s[0] + v)))) : h('span', { class: 'note' }, 'اسحب على الموجة لتحديد جزء، أو اكتب الأرقام بعد التحديد.'),
      app.project.bpm ? h('span', {}, `الإيقاع ${Math.round(app.project.bpm)} BPM`) : '');
  }
  const zoomInp = h('input', { type: 'number', class: 'num zoom-inp', min: 1, step: 10, title: 'نسبة التكبير (100% = 100 بكسل لكل ثانية)' });
  function setZoom(pct) { const t = tl.timeAt ? tl.timeAt(tl.wrap.clientWidth / 2) : 0; tl.pps = Math.max(0.5, Math.min(30000, pct)); tl.scroll = Math.max(0, t - tl.wrap.clientWidth / 2 / tl.pps); tl.redraw(); renderStatus(); }
  zoomInp.addEventListener('change', () => { const v = parseFloat(zoomInp.value); if (isFinite(v) && v > 0) setZoom(v); });
  const statusInfo = h('span', { class: 'st-info' });
  $('#statusbar').append(h('label', { class: 'st-zoom' }, icon('ZoomIn', 14), zoomInp, '%'),
    h('button', { type: 'button', class: 'chip', onclick: () => { tl.fit(); renderStatus(); } }, 'ملاءمة'), h('button', { type: 'button', class: 'chip', onclick: () => setZoom(100) }, '100%'), statusInfo);
  function renderStatus() {
    if (uiMode() !== 'laptop' || !app.project) return; zoomInp.value = Math.round(tl.pps);
    const p = app.project; statusInfo.textContent = `المدة ${fmtTime(projectDuration(p))} · ${p.tracks.length} مسار · ${p.sampleRate || 48000} هرتز · المؤشر ${fmtTime(state.cursor)}`;
  }
  const origRedraw = tl.redraw.bind(tl); let stT; tl.redraw = () => { origRedraw(); clearTimeout(stT); stT = setTimeout(renderStatus, 60); };

  // ---------- right-click menu on a part (timeline or card) ----------
  function contextMenu(x, y, clipId) {
    closeMenus(); if (clipId) { const f = findClip(app.project, clipId); if (f) { state.selectedClipId = clipId; state.selection = [f.clip.start, clipEnd(f.clip)]; app.emit('selection'); } }
    const items = clipId ? [['السرعة', 'Gauge', () => A.speed()], ['المستوى', 'Volume2', () => A.partLevel()], ['التلاشي', 'TrendingUp', () => A.partFade()], ['التوزيع', 'MoveHorizontal', () => A.partPan()], ['تكرار', 'CopyPlus', () => A.dupPart()], ['كتم / إلغاء', 'VolumeX', () => A.partMute()], ['حذف', 'Trash2', () => A.partDelete()]]
      : [['لصق', 'ClipboardPaste', () => A.paste()], ['تقسيم هنا', 'SquareSplitHorizontal', () => A.split()], ['علامة', 'Flag', () => A.marker()], ['تحديد الكل', 'ChevronsLeftRight', () => A.selectAll()]];
    if (!clipId && state.selection && state.selection[1] > state.selection[0]) items.unshift(['قص', 'Scissors', () => A.cut()], ['نسخ', 'Copy', () => A.copy()], ['حذف', 'Trash2', () => A.del()]);
    openMenu = h('div', { class: 'menu ctx', role: 'menu', style: { top: Math.min(y, innerHeight - items.length * 34 - 10) + 'px', left: Math.min(x, innerWidth - 200) + 'px' } },
      ...items.map(([l, ic, run]) => h('button', { type: 'button', role: 'menuitem', onclick: () => { closeMenus(); run(); } }, icon(ic, 15), h('span', {}, l))));
    document.body.append(openMenu);
  }
  $('#timeline').addEventListener('contextmenu', (e) => {
    e.preventDefault(); const r = tl.over.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    const hit = tl._hitClip?.(x, y); state.cursor = Math.max(0, tl.timeAt(x)); contextMenu(e.clientX, e.clientY, hit?.clip?.id);
  });
  $('#cards').addEventListener('contextmenu', (e) => { const c = e.target.closest('.card'); if (!c) return; e.preventDefault(); const clip = app.track.clips.slice().sort((a, b) => a.start - b.start)[+c.dataset.index]; contextMenu(e.clientX, e.clientY, clip?.id); });

  // ---------- shortcuts page (view + change) ----------
  A.shortcuts = async () => {
    let km = keyMap(); const rows = [];
    const all = [{ id: 'play', label: 'تشغيل / إيقاف' }, { id: 'undo', label: 'تراجع' }, { id: 'redo', label: 'إعادة' }, ...[...TOOL_INDEX.values()].filter((t) => A[t.id])];
    for (const t of all) {
      const k = h('button', { type: 'button', class: 'kbd-btn', 'data-key-for': t.id, title: 'اضغط ثم اكتب الاختصار الجديد' }, km[t.id] || '—');
      k.onclick = () => { k.textContent = 'اضغط المفاتيح…'; k.classList.add('rec');
        const on = (e) => { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { done(); return; } if (e.key === 'Backspace' || e.key === 'Delete') { km[t.id] = ''; done(); return; } const c = comboOf(e); if (!c) return; for (const [id, v] of Object.entries(km)) if (v === c && id !== t.id) km[id] = ''; km[t.id] = c; done(); };
        const done = () => { window.removeEventListener('keydown', on, true); k.classList.remove('rec'); rows.forEach((r) => { r.k.textContent = km[r.id] || '—'; }); };
        window.addEventListener('keydown', on, true); };
      rows.push({ id: t.id, k });
    }
    const table = h('div', { class: 'kbd-list' }, ...all.map((t, i) => h('div', { class: 'kbd-row' }, t.icon ? icon(t.icon, 16) : h('span'), h('span', {}, t.label), rows[i].k)));
    const r = await dialog({ title: 'اختصارات لوحة المفاتيح', wide: true, body: h('div', {}, h('p', { class: 'note' }, 'اضغط أي اختصار ثم اكتب الجديد. Backspace يحذفه، وEsc يلغي.'), table),
      actions: [{ label: 'الافتراضية', value: 'reset' }, { label: 'إلغاء', value: false }, { label: 'حفظ', value: true, primary: true }] });
    if (r === 'reset') { LS('naghma.keys', {}); toast('أُعيدت الاختصارات الافتراضية'); }
    else if (r) { const diff = {}; for (const [id, v] of Object.entries(km)) if (v !== DEFAULT_KEYS[id]) diff[id] = v; LS('naghma.keys', diff); toast('حُفظت الاختصارات'); }
  };

  // ---------- refresh ----------
  const refresh = () => { renderProps(); renderOpts(); renderStatus(); if (uiMode() === 'laptop') renderProjTabs(); };
  app.onChange((k) => { if (k === 'project' || k === 'loaded' || k === 'selection') refresh(); });
  onUIChange((m) => { renderMenubar(); refresh(); });
  renderMenubar(); refresh();
}
