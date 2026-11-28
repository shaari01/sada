// الإصدار 2 — «ضبط النغمات» (معادل بسيط، قوالب الآلات، معادل متقدم بعشرة نطاقات) و«فضاء» (التوزيع، التموج، خط التوزيع، الاتساع).
import { EQ_PRESETS, EQ_BANDS, INSTRUMENT_PRESETS } from '../audio/effects.js';
import { getTrack, findClip, clipEnd } from '../core/project.js';
import { renderTrack } from '../core/mix.js';
import { sideRatio } from '../dsp/space.js';
import { dialog, h, slider, segmented, toast, confirmDlg } from '../ui/dom.js';
import { livePreview } from '../ui/preview.js';

const db = (v) => (v > 0 ? '+' : '') + v + ' dB';
const panLabel = (v) => (Math.abs(v) < 0.03 ? 'وسط' : `${v < 0 ? 'يسار' : 'يمين'} ${Math.round(Math.abs(v) * 100)}%`);

export function setup(app) {
  const { state } = app; const A = app.actions; const E = app.effectDialog;

  // ---------- tone ----------
  A.eqSimple = () => {
    const b = slider({ label: 'الضخم (Bass)', min: -12, max: 12, step: 0.5, value: 0, fmt: db });
    const m = slider({ label: 'الوسط', min: -12, max: 12, step: 0.5, value: 0, fmt: db });
    const t = slider({ label: 'الحاد (Treble)', min: -12, max: 12, step: 0.5, value: 0, fmt: db });
    return E('معادل بسيط', 'ارفع الضخم ليقوى الإيقاع والباص، والحاد ليبرز الكمان والصنج، أو اخفضهما.', [b, m, t], () => ({ type: 'eq3', bass: b.get(), mid: m.get(), treble: t.get() }), 'معادل بسيط',
      { fx: 'eq3', setSpec: (p) => { b.set(p.bass); m.set(p.mid); t.set(p.treble); } });
  };
  A.eqPresets = () => {
    const all = INSTRUMENT_PRESETS.map((k) => [k, EQ_PRESETS[k]]);
    const opts = app.visibleBuiltins('eq', all); let pre = opts[0][0];
    const amt = slider({ label: 'القوة', min: 0, max: 150, step: 5, value: 100, fmt: (v) => v + '%' });
    const seg = segmented(opts.map(([k, v]) => ({ value: k, label: v.label })), pre, (v) => (pre = v));
    seg.classList.add('seg-wrap');
    return E('قوالب الآلات', null, [seg, amt], () => ({ type: 'eq', preset: pre, amount: amt.get() / 100 }), null,
      { fx: 'eqpre', setSpec: (p) => { if (opts.some(([k]) => k === p.preset)) { pre = p.preset; seg.set(pre); } amt.set(Math.round((p.amount ?? 1) * 100)); } });
  };
  A.eq = () => {
    const bands = EQ_BANDS.map((f) => slider({ label: f >= 1000 ? f / 1000 + ' ك.هرتز' : f + ' هرتز', min: -12, max: 12, step: 0.5, value: 0, fmt: db }));
    const flat = h('button', { type: 'button', class: 'chip', onclick: () => bands.forEach((b) => b.set(0)) }, 'تصفير');
    return E('معادل متقدم (10 نطاقات)', 'من الأعمق (31 هرتز) إلى الأحد (16 ك.هرتز).', [h('div', { class: 'chips' }, flat), ...bands], () => ({ type: 'eq', preset: 'custom', gains: bands.map((b) => b.get()) }), 'معادل متقدم',
      { fx: 'eq', setSpec: (p) => { if (p.gains?.length === bands.length) p.gains.forEach((g, i) => bands[i].set(g)); else toast('هذا القالب من المعادل القديم'); } });
  };

  // ---------- space ----------
  A.pan = async () => {
    const tr = app.track; const cf = state.selectedClipId && findClip(app.project, state.selectedClipId);
    let target = cf && cf.track.id === tr.id ? 'part' : 'track';
    const s = slider({ label: 'التوزيع', min: -1, max: 1, step: 0.05, value: target === 'part' ? cf.clip.pan || 0 : tr.pan || 0, fmt: panLabel });
    const seg = segmented([{ value: 'track', label: 'المسار كله' }, ...(cf ? [{ value: 'part', label: 'الجزء المحدد' }] : [])], target, (v) => { target = v; s.set(v === 'part' ? cf.clip.pan || 0 : tr.pan || 0); });
    const apply = (p) => { const t = getTrack(p, tr.id); if (target === 'part') { const c = t.clips.find((x) => x.id === cf.clip.id); if (c) c.pan = s.get(); } else { t.pan = s.get(); t.panEnv = []; } };
    const a = target === 'part' ? cf.clip.start : state.cursor; const b = Math.min(a + 15, Math.max(a + 1, app.projectDuration()));
    const pv = livePreview(app, { range: { a, b }, source: async () => ({ sampleRate: 1, channels: [new Float32Array(1)] }),
      process: () => { const c = structuredClone(app.project); apply(c); return renderTrack(getTrack(c, tr.id), a, b, app.getSource, c.sampleRate, { volume: true, envelope: true }); } });
    const body = h('div', {}, seg, s, h('div', { class: 'chips' }, ...[[-1, 'يسار'], [0, 'وسط'], [1, 'يمين']].map(([v, l]) => h('button', { type: 'button', class: 'chip', onclick: () => s.set(v) }, l))),
      tr.panEnv?.length ? h('p', { class: 'note' }, 'لهذا المسار «خط توزيع»؛ تثبيت التوزيع للمسار كله يحذفه.') : null, h('p', { class: 'note' }, 'استمع بسماعتين لتميّز اليمين من اليسار.'), pv);
    const ok = await dialog({ title: 'التوزيع (يمين / يسار)', body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: false }, { label: 'اعتماد', value: true, primary: true }] });
    pv.stop(); if (ok) app.commit(target === 'part' ? 'توزيع الجزء' : 'توزيع المسار', apply);
  };
  A.autoPan = () => {
    const bpm = app.project.bpm; let sync = bpm ? 'beat' : 'free';
    const rate = slider({ label: 'السرعة', min: 0.05, max: 4, step: 0.05, value: 0.5, fmt: (v) => v.toFixed(2) + ' دورة/ث' });
    const beats = slider({ label: 'نبضات لكل دورة', min: 1, max: 16, step: 1, value: 4, fmt: (v) => v + ' نبضة' });
    const depth = slider({ label: 'العمق', min: 0, max: 100, step: 5, value: 80, fmt: (v) => v + '%' });
    const freeBox = h('div', {}, rate), beatBox = h('div', {}, beats, h('p', { class: 'note' }, bpm ? `الإيقاع: ${Math.round(bpm)} BPM` : 'اكتشف الإيقاع أولًا من تبويب «أجزاء».'));
    const show = () => { freeBox.hidden = sync !== 'free'; beatBox.hidden = sync !== 'beat'; };
    const seg = segmented([{ value: 'free', label: 'سرعة حرة' }, { value: 'beat', label: 'مع الإيقاع' }], sync, (v) => { sync = v; show(); }); show();
    const spec = () => ({ type: 'autopan', rate: sync === 'beat' && bpm ? bpm / 60 / beats.get() : rate.get(), depth: depth.get() / 100 });
    return E('التموج بين السماعتين', 'يتنقل الصوت بين اليمين واليسار. استمع بسماعتين.', [seg, freeBox, beatBox, depth], spec, 'التموج',
      { fx: 'autopan', setSpec: (p) => { rate.set(p.rate); depth.set(Math.round(p.depth * 100)); sync = 'free'; seg.set('free'); show(); } });
  };
  A.width = () => {
    const r = app.range(); if (!r) return toast('افتح ملفًا أولًا');
    const mono = sideRatio(app.renderRange(r.a, Math.min(r.b, r.a + 10))) < 0.002;
    const w = slider({ label: 'الاتساع', min: 0, max: 200, step: 5, value: 140, fmt: (v) => (v === 0 ? 'أحادي' : v + '%') });
    return E('اتساع الصوت', mono ? '⚠️ هذا الصوت أحادي (القناتان متطابقتان)، فالتوسيع لا يغيّره. يمكنك تضييقه فقط، أو استخدام «التموج» أو «التردد».' : 'أقل من 100% يضيّق الصوت نحو الوسط، وأكثر منه يوسّعه بين السماعتين.', [w], () => ({ type: 'width', width: w.get() / 100 }), 'الاتساع',
      { fx: 'width', setSpec: (p) => w.set(Math.round(p.width * 100)) });
  };
  A.panEnvTool = () => {
    const tl = app.timeline; const on = tl.tool === 'envelope' && tl.envKey === 'panEnv';
    tl.tool = on ? 'select' : 'envelope'; tl.envKey = on ? 'envelope' : 'panEnv'; tl.redraw(); app.renderToolbar();
    if (!on) toast('خط التوزيع: المس لإضافة نقطة، واسحبها لأعلى (يمين) أو لأسفل (يسار)، والمس مرتين لحذفها', 'info', 4500);
  };
  A.panEnvClear = async () => { const t = app.track; if (!t.panEnv?.length) return toast('لا يوجد خط توزيع'); if (await confirmDlg('مسح خط التوزيع', 'إرجاع المسار إلى الوسط؟')) app.commit('مسح خط التوزيع', (p) => { getTrack(p, t.id).panEnv = []; }); };
}
