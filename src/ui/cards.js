// شريط الأجزاء (مثل شريط المقاطع في VivaVideo): كل جزء بطاقة بموجة مصغرة، وقائمة ⋮، وتُسحب لتغيير الترتيب.
import { h, fmtTime } from './dom.js';
import { icon } from './icons.js';
import { activeTrack, sortClips, reorderClips } from '../core/project.js';
import { minMax } from './peaks.js';

export function renderCards(app, root) {
  const p = app.project; root.innerHTML = '';
  if (!p) return;
  const tr = activeTrack(p); const clips = sortClips({ clips: tr.clips.slice() });
  const head = h('div', { class: 'parts-head' }, h('b', {}, 'الأجزاء'), h('small', {}, tr.name), h('div', { id: 'viewSwitch', class: 'viewswitch', role: 'tablist' }));
  const strip = h('div', { class: 'parts-strip', dir: 'ltr' });
  root.append(head, strip);
  strip.append(h('button', { type: 'button', class: 'part-add', 'aria-label': 'إضافة صوت', title: 'إضافة ملف صوتي', onclick: () => app.actions.open() }, icon('Plus', 22)));
  if (!clips.length) strip.append(h('div', { class: 'note part-empty', dir: 'rtl' }, 'افتح ملفًا صوتيًا بزر +'));
  const cards = clips.map((c, i) => {
    const W = 96, H = 30; const cv = h('canvas', { width: W * 2, height: H * 2 });
    const more = h('button', { type: 'button', class: 'part-more', 'aria-label': `خيارات الجزء ${i + 1}`, title: 'خيارات الجزء', 'data-part-menu': i }, icon('EllipsisVertical', 16));
    const card = h('div', { class: 'card' + (app.state.selectedClipId === c.id ? ' sel' : '') + (c.mute ? ' muted' : ''), 'data-index': i, 'data-testid': 'card', role: 'button', tabindex: 0 },
      cv, more, h('div', { class: 'ci', dir: 'rtl' }, h('b', {}, `جزء ${i + 1}`), h('span', {}, fmtTime(c.duration, false))),
      c.mute ? h('span', { class: 'part-badge' }, icon('VolumeX', 12)) : null);
    const src = app.getSource(c.sourceId);
    if (src) { const g = cv.getContext('2d'); g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#4FC3F7'; const sr = src.sampleRate; for (let x = 0; x < W * 2; x++) { const mm = minMax(src, (c.offset + (x / (W * 2)) * c.duration) * sr, (c.offset + ((x + 1) / (W * 2)) * c.duration) * sr); if (!mm) continue; const a = Math.max(-mm[0], mm[1]) * H * (c.gain ?? 1); g.fillRect(x, H - a, 1, Math.max(1, a * 2)); } }
    const select = () => { app.state.selection = [c.start, c.start + c.duration]; app.state.selectedClipId = c.id; app.state.cursor = c.start; app.emit('selection'); };
    more.addEventListener('pointerdown', (e) => e.stopPropagation());
    more.addEventListener('click', (e) => { e.stopPropagation(); select(); app.actions.partMenu?.(c.id); });
    let start = null, moved = false, ghostIndex = i;
    card.addEventListener('pointerdown', (e) => { card.setPointerCapture(e.pointerId); start = e.clientX; moved = false; });
    card.addEventListener('pointermove', (e) => {
      if (start == null || app.view !== 'single') return; if (!moved && Math.abs(e.clientX - start) < 10) return; moved = true; card.classList.add('dragging');
      card.style.transform = `translateX(${e.clientX - start}px)`;
      const rects = cards.map((x) => x.getBoundingClientRect()); ghostIndex = rects.findIndex((r) => e.clientX < r.left + r.width / 2); if (ghostIndex < 0) ghostIndex = rects.length - 1; else if (ghostIndex > i) ghostIndex--;
    });
    card.addEventListener('pointerup', () => {
      card.classList.remove('dragging'); card.style.transform = ''; const was = start; start = null; if (was == null) return;
      if (!moved) { select(); return; }
      if (ghostIndex !== i) app.commit('إعادة ترتيب الأجزاء', (pp) => reorderClips(activeTrack(pp), i, ghostIndex));
    });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } });
    return card;
  });
  strip.append(...cards);
  app.renderViewSwitch?.();
  const sel = strip.querySelector('.card.sel'); if (sel) sel.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
