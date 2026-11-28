// المرحلة 2: السرعة والطبقة (ثابتة وتدريجية ومنحنى)
import { runDSP } from '../dsp/client.js';
import { dialog, h, slider, segmented, toast } from '../ui/dom.js';
import { curveEditor } from '../ui/curve.js';
import { livePreview } from '../ui/preview.js';
import { shape } from '../core/envelope.js';
import { slicePCM } from '../core/pcm.js';

export function speedPoints(mode, o) {
  if (mode === 'fixed') return null;
  if (mode === 'gradual') { const n = 16; return Array.from({ length: n + 1 }, (_, i) => ({ u: i / n, s: o.from + (o.to - o.from) * shape(o.shape, i / n) })); }
  return o.curve;
}
export async function applySpeedPitch(pcm, { speed = 1, points = null, semitones = 0 }, onProgress) {
  if (!points && Math.abs(speed - 1) < 1e-3 && !semitones) return pcm;
  const chans = await runDSP('speedPitch', { channels: pcm.channels, sampleRate: pcm.sampleRate, speed, curvePoints: points, semitones }, { onProgress, transfer: pcm.channels.map((c) => c.buffer) });
  return { sampleRate: pcm.sampleRate, channels: chans };
}

export function setup(app) {
  const A = app.actions;
  async function speedDialog(initialMode = 'fixed') {
    const r = app.range(); if (!r) { toast('افتح ملفًا أولًا'); return; }
    let mode = initialMode;
    const pctFmt = (v) => (v > 0 ? '+' : '') + v + '%';
    const sp = slider({ label: 'نسبة السرعة', min: -50, max: 100, step: 1, value: 0, fmt: pctFmt });
    let tape = false; // false: keep the pitch (default) · true: pitch follows speed, like an old tape
    const tapeSeg = segmented([{ value: false, label: 'دون تغيير الطبقة' }, { value: true, label: 'مع تغيير الطبقة' }], tape, (v) => (tape = v));
    const custom = h('input', { type: 'number', class: 'inp pct-inp', inputmode: 'decimal', step: 'any', placeholder: 'مثل 7 أو ‎-3', 'aria-label': 'نسبة مخصصة' });
    custom.addEventListener('input', () => { const v = parseFloat(custom.value.replace('٫', '.')); if (isFinite(v)) sp.set(Math.max(-50, Math.min(100, v))); });
    const pt = slider({ label: 'الطبقة', min: -12, max: 12, step: 1, value: 0, fmt: (v) => (v > 0 ? '+' : '') + v + ' نصف نغمة' });
    const from = slider({ label: 'سرعة البداية', min: 0.5, max: 2, step: 0.01, value: 1, fmt: (v) => v.toFixed(2) + '×' });
    const to = slider({ label: 'سرعة النهاية', min: 0.5, max: 2, step: 0.01, value: 1.3, fmt: (v) => v.toFixed(2) + '×' });
    let shp = 'linear';
    const shapeSeg = segmented([{ value: 'linear', label: 'خطي' }, { value: 'smooth', label: 'ناعم' }, { value: 'fast', label: 'سريع ثم بطيء' }, { value: 'slow', label: 'بطيء ثم سريع' }], shp, (v) => (shp = v));
    const curve = curveEditor({ points: [{ u: 0, s: 1 }, { u: 0.5, s: 1.3 }, { u: 1, s: 1 }], min: 0.5, max: 2, fmt: (v) => v.toFixed(2) + '×' });
    const pctBtn = (v) => h('button', { type: 'button', class: 'pct-btn' + (v > 0 ? ' up' : ' down'), 'data-pct': v, onclick: () => { sp.set(v); custom.value = ''; } }, pctFmt(v));
    const presets = h('div', { class: 'pct-grid' }, ...[-20, -10, -5, -2].map(pctBtn), ...[2, 5, 10, 20].map(pctBtn));
    const pPresets = h('div', { class: 'chips' }, ...[-2, -1, 1, 2].map((v) => h('button', { type: 'button', class: 'chip', onclick: () => pt.set(v) }, (v > 0 ? '+' : '') + v)));
    const sections = {
      fixed: h('div', {}, presets, h('div', { class: 'pct-custom' }, h('label', {}, 'نسبة مخصصة'), custom, h('span', {}, '%')), sp, tapeSeg),
      pitch: h('div', {}, h('p', { class: 'note' }, 'تغيير طبقة الصوت (المقام) بأنصاف النغمات مع بقاء المدة كما هي.'), pt, pPresets),
      gradual: h('div', {}, h('p', { class: 'note' }, 'يتسارع المقطع (أو يتباطأ) تدريجيًا من سرعة البداية إلى سرعة النهاية، وتبقى طبقة الصوت كما هي.'), from, to, h('p', {}, 'شكل التدرج'), shapeSeg),
      curve: h('div', {}, h('p', { class: 'note' }, 'ارسم منحنى السرعة: المس لإضافة نقطة، واسحبها لأعلى أو أسفل، والمس مرتين لحذفها. اليسار = بداية المقطع.'), curve),
    };
    const holder = h('div', {});
    const show = () => { holder.replaceChildren(sections[mode]); };
    const modeSeg = segmented([{ value: 'fixed', label: 'نسبة' }, { value: 'pitch', label: 'الطبقة' }, { value: 'gradual', label: 'تدريجية' }, { value: 'curve', label: 'منحنى' }], mode, (v) => { mode = v; show(); });
    show();
    const params = () => {
      const semis = mode === 'gradual' || mode === 'curve' ? 0 : pt.get();
      if (mode === 'pitch') return { speed: 1, semitones: semis };
      if (mode === 'fixed') { const k = 1 + sp.get() / 100; return { speed: k, semitones: tape ? 12 * Math.log2(k) : 0 }; }
      return { speed: 1, points: speedPoints(mode, { from: from.get(), to: to.get(), shape: shp, curve: curve.get() }), semitones: 0 };
    };
    const info = h('p', { class: 'note' }, `النطاق: ${r.kind === 'selection' ? 'الجزء المحدد' : r.kind === 'clip' ? 'المقطع المحدد' : 'المسار كاملًا'} (${(r.b - r.a).toFixed(2)} ث)`);
    const pv = livePreview(app, { range: r, process: (pcm) => applySpeedPitch(pcm, params()) });
    const body = h('div', {}, modeSeg, holder, info, pv);
    const res = await dialog({ title: mode === 'fixed' ? 'نسبة السرعة' : mode === 'pitch' ? 'الطبقة وحدها' : mode === 'gradual' ? 'سرعة تدريجية' : 'منحنى السرعة', wide: true, body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: null }, { label: 'اعتماد', value: () => params(), primary: true }] });
    pv.stop();
    if (!res) return;
    const label = mode === 'pitch' ? 'تغيير الطبقة' : mode === 'fixed' ? 'تغيير السرعة' : 'سرعة تدريجية';
    await app.processRange(label, (pcm, onP) => applySpeedPitch(pcm, res, onP), { range: r, progressTitle: label });
  }
  A.speed = () => speedDialog('fixed');
  A.matchDuration = async () => {
    const r = app.range(); if (!r) { toast('افتح ملفًا أولًا'); return; }
    const cur = r.b - r.a; let tape = false;
    const target = h('input', { type: 'number', class: 'inp', inputmode: 'decimal', step: 'any', min: 0.1, value: Math.round(cur), 'aria-label': 'المدة المطلوبة بالثواني' });
    const out = h('p', { class: 'pct-out' });
    const k = () => { const t = parseFloat(String(target.value).replace('٫', '.')); return isFinite(t) && t > 0.05 ? cur / t : 1; };
    const show = () => { const s = k(); out.textContent = `النسبة: ${(s - 1) * 100 > 0 ? '+' : ''}${((s - 1) * 100).toFixed(1)}%`; };
    target.addEventListener('input', show); show();
    const tapeSeg = segmented([{ value: false, label: 'دون تغيير الطبقة' }, { value: true, label: 'مع تغيير الطبقة' }], tape, (v) => (tape = v));
    const params = () => ({ speed: k(), semitones: tape ? 12 * Math.log2(k()) : 0 });
    const pv = livePreview(app, { range: r, process: (pcm) => applySpeedPitch(pcm, params()) });
    const body = h('div', {}, h('p', {}, `المدة الحالية: ${cur.toFixed(2)} ث (${r.kind === 'selection' ? 'الجزء المحدد' : r.kind === 'clip' ? 'الجزء' : 'المسار كاملًا'})`), h('div', { class: 'pct-custom' }, h('label', {}, 'المدة المطلوبة'), target, h('span', {}, 'ث')), out, tapeSeg, pv);
    const ok = await dialog({ title: 'مطابقة مدة', body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: false }, { label: 'اعتماد', value: true, primary: true }] });
    pv.stop(); if (!ok) return; const pr = params();
    if (Math.abs(pr.speed - 1) < 1e-4) return;
    await app.processRange('مطابقة مدة', (pcm, onP) => applySpeedPitch(pcm, pr, onP), { range: r, progressTitle: 'مطابقة مدة' });
  };
  A.pitch = () => speedDialog('pitch');
  A.gradual = () => speedDialog('gradual');
  A.speedCurve = () => speedDialog('curve');
  app.applySpeedPitch = applySpeedPitch;
  app.tab('speed', 'السرعة والطبقة', () => [
    { icon: 'Gauge', label: 'السرعة', id: 'speed' },
    { icon: 'Music2', label: 'الطبقة', id: 'pitch' },
    { icon: 'TrendingUp', label: 'سرعة تدريجية', id: 'gradual' },
    { icon: 'Spline', label: 'منحنى السرعة', id: 'speedCurve' },
  ], 20);
}
export { slicePCM };
