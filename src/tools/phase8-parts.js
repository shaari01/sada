// الإصدار 2 — تبويب «أجزاء» وأدوات التحرير الجديدة:
// قائمة الجزء (⋮)، وتكرار الجزء، والتقسيم التلقائي، والرئيسي/الخلفية، وحذف السكتات، وكشف التكرار.
import { getTrack, findClip, clipEnd, sortClips, splitAt, deleteRange, copyRange, insertAt, trackEnd, shiftMarkers, reorderClips, newClip } from '../core/project.js';
import { renderTrack, renderMix } from '../core/mix.js';
import { mixdownMono } from '../core/pcm.js';
import { voiceActivity, duckEnvelope } from '../core/duck.js';
import { findSilences, silenceCuts, detectRepeats } from '../dsp/structure.js';
import { uid } from '../core/ids.js';
import { dialog, h, slider, segmented, toast, confirmDlg, progressDlg, fmtTime } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { livePreview } from '../ui/preview.js';

const panLabel = (v) => (Math.abs(v) < 0.03 ? 'وسط' : `${v < 0 ? 'يسار' : 'يمين'} ${Math.round(Math.abs(v) * 100)}%`);

export function setup(app) {
  const { state } = app; const A = app.actions;
  const selClip = () => { const id = state.selectedClipId; const f = id && findClip(app.project, id); if (!f) toast('اختر جزءًا من شريط الأجزاء أولًا'); return f; };
  const clipRange = (c) => ({ a: c.start, b: clipEnd(c), kind: 'clip' });

  /** non-destructive change of one clip's property, with a live preview of that clip alone */
  async function clipPropDialog(title, f, controls, apply, note) {
    const tid = f.track.id, cid = f.clip.id, r = clipRange(f.clip);
    const pv = livePreview(app, { range: r, source: async () => ({ sampleRate: 1, channels: [new Float32Array(1)] }),
      process: () => { const t = structuredClone(getTrack(app.project, tid)); const c = t.clips.find((x) => x.id === cid); apply(c); c.mute = false; t.clips = [c]; return renderTrack(t, r.a, Math.min(r.b, r.a + 15), app.getSource, app.project.sampleRate); } });
    const body = h('div', {}, note ? h('p', { class: 'note' }, note) : null, ...controls, pv);
    const ok = await dialog({ title, body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: false }, { label: 'اعتماد', value: true, primary: true }] });
    pv.stop(); if (!ok) return false;
    app.commit(title, (p) => { const ff = findClip(p, cid); if (ff) apply(ff.clip); });
    return true;
  }
  A.partLevel = () => { const f = selClip(); if (!f) return; const s = slider({ label: 'مستوى الجزء', min: 0, max: 200, step: 1, value: Math.round((f.clip.gain ?? 1) * 100), fmt: (v) => v + '%' }); return clipPropDialog('مستوى الجزء', f, [s], (c) => { c.gain = s.get() / 100; }); };
  A.partFade = () => {
    const f = selClip(); if (!f) return; const mx = Math.max(0.1, Math.min(10, f.clip.duration / 2));
    const fi = slider({ label: 'تلاشي الدخول', min: 0, max: +mx.toFixed(1), step: 0.1, value: Math.min(mx, f.clip.fadeIn || 0), fmt: (v) => v.toFixed(1) + ' ث' });
    const fo = slider({ label: 'تلاشي الخروج', min: 0, max: +mx.toFixed(1), step: 0.1, value: Math.min(mx, f.clip.fadeOut || 0), fmt: (v) => v.toFixed(1) + ' ث' });
    return clipPropDialog('تلاشي الجزء', f, [fi, fo], (c) => { c.fadeIn = fi.get(); c.fadeOut = fo.get(); c.fadeCurve = 'equal'; });
  };
  A.partPan = () => { const f = selClip(); if (!f) return; const s = slider({ label: 'التوزيع', min: -1, max: 1, step: 0.05, value: f.clip.pan || 0, fmt: panLabel }); return clipPropDialog('توزيع الجزء', f, [s], (c) => { c.pan = s.get(); }, 'يسار ← وسط → يمين. استمع بسماعتين.'); };
  A.partMute = () => { const f = selClip(); if (!f) return; const m = !f.clip.mute; app.commit(m ? 'كتم الجزء' : 'إلغاء كتم الجزء', (p) => { const ff = findClip(p, f.clip.id); if (ff) ff.clip.mute = m; }); toast(m ? 'كُتم الجزء' : 'أُلغي الكتم'); };
  A.partCopy = () => { const f = selClip(); if (!f) return; state.clipboard = copyRange(f.track, f.clip.start, clipEnd(f.clip)); toast('نُسخ الجزء. اختر موضعًا ثم «لصق».'); };
  A.partDelete = () => { const f = selClip(); if (!f) return; const { start: a } = f.clip, b = clipEnd(f.clip), tid = f.track.id; const ripple = app.view === 'single';
    app.commit('حذف الجزء', (p) => { const t = getTrack(p, tid); if (ripple) { deleteRange(t, a, b); if (p.tracks.length === 1) shiftMarkers(p, b, -(b - a), a, b); } else t.clips = t.clips.filter((c) => c.id !== f.clip.id); });
    state.selectedClipId = null; state.selection = null; state.cursor = a; app.emit('selection'); };
  A.dupPart = () => { const f = selClip(); if (!f) return; const at = clipEnd(f.clip), tid = f.track.id, src = structuredClone(f.clip);
    let newId = null; app.commit('تكرار الجزء', (p) => { const t = getTrack(p, tid); const c = { ...src, id: uid('clp'), start: 0 }; newId = c.id; insertAt(t, at, { duration: src.duration, clips: [c] }); });
    const ff = findClip(app.project, newId) || findClip(app.project, app.track.clips.find((c) => Math.abs(c.start - at) < 1e-6)?.id);
    if (ff) { state.selectedClipId = ff.clip.id; state.selection = [ff.clip.start, clipEnd(ff.clip)]; app.emit('selection'); }
    toast('أُضيفت نسخة من الجزء بعده'); };
  A.partMove = (dir) => { const f = selClip(); if (!f) return; const t = f.track; const list = sortClips({ clips: t.clips.slice() }).clips || t.clips.slice().sort((a, b) => a.start - b.start);
    const i = list.findIndex((c) => c.id === f.clip.id), j = i + dir; if (j < 0 || j >= list.length) return toast(dir < 0 ? 'هذا أول جزء' : 'هذا آخر جزء');
    app.commit(dir < 0 ? 'تقديم الجزء' : 'تأخير الجزء', (p) => reorderClips(getTrack(p, t.id), i, j));
    const nf = findClip(app.project, f.clip.id); if (nf) { state.selection = [nf.clip.start, clipEnd(nf.clip)]; app.emit('selection'); } };

  A.partMenu = async (clipId = state.selectedClipId) => {
    if (clipId) state.selectedClipId = clipId; const f = selClip(); if (!f) return;
    const n = sortClips({ clips: f.track.clips.slice() }).clips?.findIndex?.((c) => c.id === f.clip.id);
    const item = (ic, label, v, cls = '') => h('button', { type: 'button', class: 'pm-item ' + cls, 'data-pm': v }, icon(ic, 20), h('span', {}, label));
    const grid = h('div', { class: 'pm-grid' },
      item('Gauge', 'السرعة', 'speed'), item('Volume2', 'المستوى', 'level'), item('TrendingUp', 'التلاشي', 'fade'), item('MoveHorizontal', 'التوزيع', 'pan'),
      item('CopyPlus', 'تكرار', 'dup'), item('Copy', 'نسخ', 'copy'), item(f.clip.mute ? 'Volume2' : 'VolumeX', f.clip.mute ? 'إلغاء الكتم' : 'كتم', 'mute'),
      item('ChevronRight', 'للأمام', 'fwd'), item('ChevronLeft', 'للخلف', 'back'), item('Trash2', 'حذف', 'del', 'danger'));
    let pick = null;
    const r = dialog({ title: `الجزء ${(n ?? 0) + 1} · ${fmtTime(f.clip.duration, false)}`, body: grid, actions: [{ label: 'إغلاق', value: null }] });
    grid.addEventListener('click', (e) => { const b = e.target.closest('[data-pm]'); if (!b) return; pick = b.dataset.pm; b.closest('dialog').querySelector('footer .btn').click(); });
    await r;
    const go = { speed: () => A.speed(), level: A.partLevel, fade: A.partFade, pan: A.partPan, dup: A.dupPart, copy: A.partCopy, mute: A.partMute, fwd: () => A.partMove(-1), back: () => A.partMove(1), del: A.partDelete }[pick];
    if (go) { state.selectedClipId = f.clip.id; state.selection = [f.clip.start, clipEnd(f.clip)]; return go(); }
  };

  // ---------- split automatically (markers / silences) ----------
  A.splitAuto = async () => {
    const tr = app.track; const end = trackEnd(tr); if (!end) return toast('المسار فارغ');
    let how = app.project.markers.length ? 'markers' : 'silences';
    const minD = slider({ label: 'أقل مدة للسكتة', min: 0.2, max: 3, step: 0.1, value: 0.6, fmt: (v) => v.toFixed(1) + ' ث' });
    const thr = slider({ label: 'حد الهدوء', min: -60, max: -20, step: 1, value: -40, fmt: (v) => v + ' dB' });
    const silBox = h('div', {}, minD, thr);
    const seg = segmented([{ value: 'cursor', label: 'عند المؤشر' }, { value: 'markers', label: 'عند العلامات' }, { value: 'silences', label: 'عند السكتات' }], how, (v) => { how = v; silBox.hidden = v !== 'silences'; });
    silBox.hidden = how !== 'silences';
    const ok = await dialog({ title: 'تقسيم إلى أجزاء', body: h('div', {}, seg, silBox, h('p', { class: 'note' }, 'كل جزء يصبح بطاقة في شريط الأجزاء، تحركها وتتحكم في سرعتها ومستواها.')), actions: [{ label: 'إلغاء', value: false }, { label: 'قسّم', value: true, primary: true }] });
    if (!ok) return;
    let pts = [];
    if (how === 'cursor') pts = [state.cursor];
    else if (how === 'markers') pts = app.project.markers.map((m) => m.t);
    else { const pcm = app.renderRange(0, end, tr); pts = findSilences(mixdownMono(pcm), pcm.sampleRate, { minDur: minD.get(), thresholdDb: thr.get() }).map(([a, b]) => (a + b) / 2); }
    pts = pts.filter((t) => t > 0.05 && t < end - 0.05);
    if (!pts.length) return toast(how === 'markers' ? 'لا توجد علامات. ضع علامات من تبويب «تحرير».' : 'لم يُعثر على نقاط تقسيم');
    const tid = tr.id; app.commit('تقسيم إلى أجزاء', (p) => { const t = getTrack(p, tid); for (const x of pts) splitAt(t, x); });
    toast(`قُسّم إلى ${pts.length + 1} جزءًا`);
  };

  // ---------- main / background (ducking the background under the main track) ----------
  A.mainBg = async () => {
    const p = app.project;
    if (p.tracks.length < 2) return toast('تحتاج مسارين: أضف مقطعًا في مسار ثانٍ من «ملف في مسار»', 'info', 5000);
    let main = p.tracks.find((t) => t.role === 'main')?.id || p.activeTrackId;
    const opts = p.tracks.map((t) => ({ value: t.id, label: t.name }));
    const lvl = slider({ label: 'مستوى الخلفية تحت الرئيسي', min: 0, max: 90, step: 5, value: 30, fmt: (v) => v + '%' });
    const sens = slider({ label: 'الحساسية', min: 5, max: 50, step: 1, value: 15, fmt: (v) => v + '%' });
    const envs = (pp) => {
      const mt = getTrack(pp, main); const end = trackEnd(mt); if (!end) return null;
      const pcm = renderTrack(mt, 0, end, app.getSource, pp.sampleRate, { channels: 1 });
      const segs = voiceActivity(pcm.channels[0], pcm.sampleRate, { sens: sens.get() / 100 });
      return duckEnvelope(segs, { level: lvl.get() / 100, attack: 0.3, release: 0.7 });
    };
    const apply = (pp) => { const env = envs(pp); for (const t of pp.tracks) { if (t.id === main) { t.role = 'main'; } else { t.role = 'bg'; if (env) t.envelope = env.map((x) => ({ ...x })); } } };
    const t0 = state.cursor;
    const pv = livePreview(app, { range: { a: t0, b: t0 + 15 }, source: async () => ({ sampleRate: 1, channels: [new Float32Array(1)] }),
      process: () => { const clone = structuredClone(app.project); apply(clone); return renderMix(clone, t0, Math.min(t0 + 15, Math.max(t0 + 1, app.projectDuration())), app.getSource); } });
    const body = h('div', {}, h('p', {}, 'المسار الرئيسي'), segmented(opts, main, (v) => (main = v)), lvl, sens, h('p', { class: 'note' }, 'تنخفض بقية المسارات (الخلفية) تلقائيًا كلما سُمع المسار الرئيسي، وتعود بعده. يُستبدل خط الغلاف في مسارات الخلفية.'), pv);
    const ok = await dialog({ title: 'رئيسي / خلفية', body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: false }, { label: 'اعتماد', value: true, primary: true }] });
    pv.stop(); if (!ok) return;
    app.commit('رئيسي / خلفية', apply);
    app.setView('multi'); toast('حُدد المسار الرئيسي وخُفضت الخلفية تحته');
  };

  // ---------- remove silences ----------
  A.removeSilences = async () => {
    const r = app.range(); if (!r) return toast('افتح ملفًا أولًا');
    const minD = slider({ label: 'أقل مدة للسكتة', min: 0.3, max: 5, step: 0.1, value: 1, fmt: (v) => v.toFixed(1) + ' ث' });
    const keep = slider({ label: 'يبقى من كل سكتة', min: 0, max: 1, step: 0.05, value: 0.25, fmt: (v) => v.toFixed(2) + ' ث' });
    const thr = slider({ label: 'حد الهدوء', min: -60, max: -20, step: 1, value: -42, fmt: (v) => v + ' dB' });
    const info = h('p', { class: 'pct-out' }, '');
    const cutsFor = (pcm) => silenceCuts(findSilences(mixdownMono(pcm), pcm.sampleRate, { minDur: minD.get(), thresholdDb: thr.get() }), keep.get());
    const removeCuts = (pcm, cuts) => { const sr = pcm.sampleRate; const keepIdx = []; let pos = 0; for (const [a, b] of cuts) { keepIdx.push([pos, Math.round(a * sr)]); pos = Math.round(b * sr); } keepIdx.push([pos, pcm.channels[0].length]);
      const n = keepIdx.reduce((m, [a, b]) => m + Math.max(0, b - a), 0); const fadeN = Math.round(0.008 * sr);
      return { sampleRate: sr, channels: pcm.channels.map((ch) => { const o = new Float32Array(n); let w = 0; for (const [a, b] of keepIdx) { for (let i = a; i < b; i++) { let g = 1; if (i - a < fadeN && a > 0) g = (i - a) / fadeN; if (b - i < fadeN && b < ch.length) g = Math.min(g, (b - i) / fadeN); o[w++] = ch[i] * g; } } return o; }) }; };
    const pv = livePreview(app, { range: r, maxSec: 30, process: (pcm) => { const c = cutsFor(pcm); info.textContent = `في المعاينة: ${c.length} سكتة ستُحذف`; return removeCuts(pcm, c); } });
    const body = h('div', {}, h('p', { class: 'note' }, 'يكتشف الصمت الأطول من المدة المحددة ويحذفه، ويُبقي قليلًا منه حتى لا يبدو القطع مفاجئًا.'), minD, keep, thr, info, pv);
    const ok = await dialog({ title: 'حذف السكتات', body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: false }, { label: 'اعتماد', value: true, primary: true }] });
    pv.stop(); if (!ok) return;
    let count = 0;
    const out = await app.processRange('حذف السكتات', (pcm) => { const c = cutsFor(pcm); count = c.length; return c.length ? removeCuts(pcm, c) : null; }, { range: r, progressTitle: 'حذف السكتات' });
    toast(out ? `حُذفت ${count} سكتة` : 'لم يُعثر على سكتات بهذه الإعدادات');
  };

  // ---------- detect repeated sections ----------
  A.detectRepeats = async () => {
    const tr = app.track; const end = trackEnd(tr); if (!end) return toast('المسار فارغ');
    const pg = progressDlg('كشف التكرار'); pg.set(null, 'جارٍ تحليل الأغنية…');
    await new Promise((r) => setTimeout(r, 30));
    let reps = [];
    try { const pcm = app.renderRange(0, Math.min(end, 600), tr); reps = detectRepeats(mixdownMono(pcm), pcm.sampleRate, { minLen: 5 }); } finally { pg.close(); }
    if (!reps.length) return toast('لم يُعثر على أجزاء متكررة واضحة', 'info', 4000);
    let playing = null; const chosen = new Set();
    const list = h('div', { class: 'rep-list' }, ...reps.map((rp, i) => {
      const play = (seg, btn) => { if (playing === btn) { app.player.stop(); playing = null; return; } playing = btn; app.player.play(seg[0], seg[1]); };
      const b1 = h('button', { type: 'button', class: 'chip' }, icon('Play', 14), ` الأصل ${fmtTime(rp.a[0], false)}–${fmtTime(rp.a[1], false)}`);
      const b2 = h('button', { type: 'button', class: 'chip' }, icon('Play', 14), ` التكرار ${fmtTime(rp.b[0], false)}–${fmtTime(rp.b[1], false)}`);
      b1.onclick = () => play(rp.a, b1); b2.onclick = () => play(rp.b, b2);
      const cb = h('input', { type: 'checkbox', 'data-rep': i, onchange: (e) => (e.target.checked ? chosen.add(i) : chosen.delete(i)) });
      return h('div', { class: 'rep-row' }, h('label', {}, cb, h('b', {}, ` حذف التكرار ${i + 1}`), h('small', {}, ` (${(rp.b[1] - rp.b[0]).toFixed(1)} ث، تشابه ${Math.round(rp.score * 100)}%)`)), h('div', { class: 'chips' }, b1, b2));
    }));
    const ok = await dialog({ title: 'كشف التكرار', body: h('div', {}, h('p', { class: 'note' }, 'استمع إلى كل جزء وتكراره، واختر ما تريد حذفه من التكرارات. يُحذف بتلاشٍ متقاطع قصير.'), list), actions: [{ label: 'إلغاء', value: false }, { label: 'احذف المختار', value: true, primary: true }] });
    app.player.stop(); if (!ok || !chosen.size) return;
    const segs = [...chosen].map((i) => reps[i].b).sort((x, y) => y[0] - x[0]); const tid = tr.id;
    app.commit('حذف التكرار', (p) => { const t = getTrack(p, tid); for (const [a, b] of segs) { deleteRange(t, a, b, { crossfade: 0.05 }); if (p.tracks.length === 1) shiftMarkers(p, b, -(b - a), a, b); } });
    toast(`حُذف ${segs.length} تكرار`);
  };
}
