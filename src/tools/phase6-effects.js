// المرحلة 6: المؤثرات (مع معاينة)، والتسجيل، وفصل الأغنية، وبقية صيغ التصدير
import { processWithChain, audioCtx, decodeFile } from '../audio/engine.js';
import { chainFor, REVERBS, EQ_PRESETS, EQ_BANDS } from '../audio/effects.js';
import { runDSP } from '../dsp/client.js';
import { peakOf, gainPCM, reversePCM, pcmDuration } from '../core/pcm.js';
import { newTrack, newClip, getTrack, trackEnd, projectDuration } from '../core/project.js';
import { renderMix } from '../core/mix.js';
import { autoPan, stereoWidth } from '../dsp/space.js';
import { uid } from '../core/ids.js';
import { dialog, h, slider, segmented, toast, progressDlg, download, fmtTime, confirmDlg } from '../ui/dom.js';
import { registerFormat, registerEncoder, encode, safeName, FORMATS } from './export.js';
import { codecSupported, encodeOGG, encodeM4A } from '../export/codecs.js';
import { encodeWAV } from '../export/wav.js';
import { sendToInbox } from '../storage/db.js';
import { bakeFade } from './phase3-level.js';
import { livePreview } from '../ui/preview.js';
import { presetRow } from '../ui/presets.js';
import { listAssets, getAsset, isHidden } from '../storage/assets.js';

export const COMP_PRESETS = { light: { label: 'خفيف', v: [-18, 2, 3] }, mid: { label: 'متوسط', v: [-24, 4, 6] }, strong: { label: 'قوي', v: [-32, 8, 10] } };
export function normalizeGain(pcm, targetDb = -1) { const pk = peakOf(pcm); return pk > 0 ? Math.pow(10, targetDb / 20) / pk : 1; }

export function setup(app) {
  const { state } = app; const A = app.actions;
  const tail = (spec) => (spec.type === 'reverb' ? 0 : 0);
  async function runEffect(spec, pcm, onP) {
    switch (spec.type) {
      case 'normalize': return gainPCM(pcm, normalizeGain(pcm, spec.db));
      case 'reverse': return reversePCM(pcm);
      case 'width': return stereoWidth(pcm, spec.width);
      case 'autopan': return autoPan(pcm, spec);
      case 'denoise': { const ch = await runDSP('denoise', { channels: pcm.channels, sampleRate: pcm.sampleRate, strength: spec.strength }, { onProgress: onP }); return { sampleRate: pcm.sampleRate, channels: ch }; }
      case 'hum': { const ch = await runDSP('hum', { channels: pcm.channels, sampleRate: pcm.sampleRate, freq: spec.freq }); return { sampleRate: pcm.sampleRate, channels: ch }; }
      case 'reverb': if (String(spec.preset).startsWith('u:')) { const a = getAsset(spec.preset.slice(2)); spec = a ? { ...spec, ir: a.pcm } : { ...spec, preset: 'hall' }; } // fallthrough
      default: return processWithChain(pcm, chainFor(spec), { tail: tail(spec) });
    }
  }
  app.runEffect = runEffect;
  app.effectDialog = (...a) => effectDialog(...a);
  app.visibleBuiltins = (...a) => visible(...a);
  /** generic effect dialog with live preview of (up to) the first 10 s */
  /** built-in choices the user has not hidden (never empty) */
  const visible = (fx, entries) => { const v = entries.filter(([k]) => !isHidden(fx + ':' + k)); return v.length ? v : entries.slice(0, 1); };
  async function effectDialog(title, note, controls, getSpec, label, { fx, setSpec } = {}) {
    const r = app.range(); if (!r) return toast('افتح ملفًا أولًا');
    const info = h('p', { class: 'note' }, `يُطبّق على ${r.kind === 'selection' ? 'الجزء المحدد' : r.kind === 'clip' ? 'المقطع المحدد' : 'المسار كاملًا'} (${(r.b - r.a).toFixed(1)} ث).`);
    const pv = livePreview(app, { range: r, process: (pcm) => runEffect(getSpec(), pcm) });
    const pr = fx && setSpec ? presetRow(fx, getSpec, setSpec) : null;
    const body = h('div', {}, note ? h('p', { class: 'note' }, note) : null, pr, ...controls, info, pv);
    const ok = await dialog({ title, body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: false }, { label: 'اعتماد', value: true, primary: true }] });
    pv.stop(); pr?.dispose();
    if (!ok) return;
    const spec = getSpec();
    await app.processRange(label || title, (pcm, onP) => runEffect(spec, pcm, onP), { range: r, progressTitle: title });
  }
  A.amplify = () => { const s = slider({ label: 'التضخيم', min: -20, max: 20, step: 0.5, value: 6, fmt: (v) => (v > 0 ? '+' : '') + v + ' dB' }); return effectDialog('تضخيم', 'ارفع مستوى الصوت أو اخفضه. (+6 dB ≈ ضعف الارتفاع المسموع تقريبًا)', [s], () => ({ type: 'gain', db: s.get() }), null, { fx: 'gain', setSpec: (p) => s.set(p.db) }); };
  A.normalize = () => { const s = slider({ label: 'أعلى قمة', min: -12, max: 0, step: 0.5, value: -1, fmt: (v) => v + ' dB' }); return effectDialog('تطبيع', 'يرفع الصوت حتى تصل أعلى قمة إلى المستوى المحدد دون تشويه.', [s], () => ({ type: 'normalize', db: s.get() }), null, { fx: 'normalize', setSpec: (p) => s.set(p.db) }); };
  A.compressor = () => {
    let pre = 'mid'; const P = Object.fromEntries(Object.entries(COMP_PRESETS).map(([k, v]) => [k, v.v]));
    const th = slider({ label: 'العتبة', min: -60, max: 0, step: 1, value: -24, fmt: (v) => v + ' dB' }), ra = slider({ label: 'النسبة', min: 1, max: 20, step: 0.5, value: 4, fmt: (v) => v + ':1' }), mk = slider({ label: 'تعويض المستوى', min: 0, max: 20, step: 0.5, value: 6, fmt: (v) => '+' + v + ' dB' });
    const opts = visible('comp', Object.entries(COMP_PRESETS)); if (!opts.some(([k]) => k === pre)) pre = opts[0][0];
    const use = (v) => { th.set(P[v][0]); ra.set(P[v][1]); mk.set(P[v][2]); }; use(pre);
    const seg = segmented(opts.map(([k, v]) => ({ value: k, label: v.label })), pre, (v) => { pre = v; use(v); });
    return effectDialog('ضاغط (Compressor)', 'يقرّب الأصوات العالية والمنخفضة من بعضها فيصبح الصوت أوضح وأثبت.', [seg, th, ra, mk], () => ({ type: 'comp', threshold: th.get(), ratio: ra.get(), makeup: mk.get() }), null,
      { fx: 'comp', setSpec: (p) => { th.set(p.threshold); ra.set(p.ratio); mk.set(p.makeup); seg.set(null); } });
  };
  A.echo = () => { const t = slider({ label: 'زمن الصدى', min: 0.05, max: 1.5, step: 0.01, value: 0.35, fmt: (v) => v.toFixed(2) + ' ث' }), fb = slider({ label: 'التكرار', min: 0, max: 0.85, step: 0.01, value: 0.4, fmt: (v) => Math.round(v * 100) + '%' }), mx = slider({ label: 'قوة الصدى', min: 0, max: 1, step: 0.01, value: 0.4, fmt: (v) => Math.round(v * 100) + '%' }); return effectDialog('صدى (Echo)', 'تكرار الصوت بعد زمن محدد.', [t, fb, mx], () => ({ type: 'echo', time: t.get(), feedback: fb.get(), mix: mx.get() }), null, { fx: 'echo', setSpec: (p) => { t.set(p.time); fb.set(p.feedback); mx.set(p.mix); } }); };
  A.reverb = () => {
    let pre = 'hall'; const mx = slider({ label: 'قوة التردد', min: 0, max: 1, step: 0.01, value: 0.35, fmt: (v) => Math.round(v * 100) + '%' });
    const mine = listAssets('ir').map((a) => ['u:' + a.id, { label: a.name }]);
    const opts = [...(mine.length ? Object.entries(REVERBS).filter(([k]) => !isHidden('reverb:' + k)) : visible('reverb', Object.entries(REVERBS))), ...mine];
    if (!opts.some(([k]) => k === pre)) pre = opts[0][0];
    const seg = segmented(opts.map(([k, v]) => ({ value: k, label: v.label })), pre, (v) => (pre = v));
    return effectDialog('تردد (Reverb)', 'يُشعر بأن الصوت في مكان: غرفة، أو قاعة، أو مسجد، أو فضاء. ويمكنك إضافة غرفك الخاصة من «المكتبة».', [seg, mx], () => ({ type: 'reverb', preset: pre, mix: mx.get() }), null,
      { fx: 'reverb', setSpec: (p) => { if (opts.some(([k]) => k === p.preset)) { pre = p.preset; seg.set(pre); } mx.set(p.mix); } });
  };
  A.denoise = () => { const s = slider({ label: 'القوة', min: 0.2, max: 2, step: 0.1, value: 1, fmt: (v) => v.toFixed(1) }); return effectDialog('إزالة الضوضاء', 'يتعرف على الضوضاء الثابتة (مروحة، هسهسة) من أهدأ أجزاء الصوت ويخفضها. ارفع القوة بحذر حتى لا يصبح الصوت «معدنيًا».', [s], () => ({ type: 'denoise', strength: s.get() }), null, { fx: 'denoise', setSpec: (p) => s.set(p.strength) }); };
  A.hum = () => { let f = 'auto'; const seg = segmented([{ value: 'auto', label: 'تلقائي' }, { value: 60, label: '60 هرتز (السعودية)' }, { value: 50, label: '50 هرتز' }], f, (v) => (f = v)); return effectDialog('إزالة الطنين', 'يزيل طنين الكهرباء وتوافقياته.', [seg], () => ({ type: 'hum', freq: f })); };
  A.reverse = async () => { const r = app.range(); if (!r) return; await app.processRange('عكس', (pcm) => reversePCM(pcm), { range: r }); };

  // ---------- recording ----------
  A.record = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return toast('هذا المتصفح لا يدعم التسجيل', 'error');
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch { return toast('لم يُسمح باستخدام الميكروفون. اسمح به من إعدادات الموقع في المتصفح.', 'error', 6000); }
    const ctx = audioCtx(); const from = state.cursor; const withMusic = projectDuration(app.project) > 0;
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const timer = h('b', { style: { fontSize: '28px', direction: 'ltr', display: 'inline-block' } }, '0:00');
    let recStart = 0, playStart = 0, iv;
    const done = new Promise((res) => (rec.onstop = res));
    rec.onstart = () => { recStart = ctx.currentTime; if (withMusic) { app.player.play(from); playStart = app.player.startCtx; } const t0 = performance.now(); iv = setInterval(() => (timer.textContent = fmtTime((performance.now() - t0) / 1000, false)), 250); };
    rec.start(250);
    const r = await dialog({ title: 'تسجيل', body: h('div', { style: { textAlign: 'center' } }, h('p', {}, h('span', { class: 'rec-dot' }), ' جارٍ التسجيل… ', timer), h('p', { class: 'note' }, withMusic ? 'تُعزف المسارات الأخرى الآن، فغنِّ أو تكلم فوقها. استخدم سماعات حتى لا تُسجَّل الموسيقى مع صوتك.' : 'تكلم أو غنِّ الآن.')), actions: [{ label: 'إلغاء', value: false }, { label: '⏹ إيقاف وحفظ', value: true, primary: true }] });
    clearInterval(iv); rec.stop(); app.player.stop(); stream.getTracks().forEach((t) => t.stop()); await done;
    if (!r || !chunks.length) return;
    try {
      const pcm = await decodeFile(new Blob(chunks, { type: rec.mimeType }));
      // align with the music: drop audio captured before playback started, plus the output/input latency
      const lat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
      const trimSec = withMusic ? Math.max(0, playStart - recStart + lat) : 0;
      const trim = Math.min(pcm.channels[0].length - 1, Math.round(trimSec * pcm.sampleRate));
      const out = { sampleRate: pcm.sampleRate, channels: pcm.channels.map((c) => c.slice(trim)) };
      const id = app.addSource(uid('src'), out, { name: 'تسجيل' }); const d = pcmDuration(out);
      app.commit('تسجيل', (p) => { const empty = p.tracks.length === 1 && !p.tracks[0].clips.length; const t = empty ? p.tracks[0] : newTrack(p.tracks.length, 'تسجيل ' + p.tracks.length); if (!empty) p.tracks.push(t); t.clips.push(newClip(id, d, withMusic ? from : (empty ? 0 : from))); p.activeTrackId = t.id; if (!p.sampleRate) p.sampleRate = ctx.sampleRate; });
      if (app.project.tracks.length > 1) app.setView('multi');
      toast(`سُجّل ${d.toFixed(1)} ث في مسار جديد`);
    } catch (e) { toast('تعذّر حفظ التسجيل: ' + e.message, 'error'); }
  };

  // ---------- song separation ----------
  A.separate = async () => {
    const tr = app.track; const end = trackEnd(tr); if (!end) return toast('المسار فارغ');
    const mobile = document.documentElement.dataset.ui === 'mobile' || /Android|Mobi/i.test(navigator.userAgent);
    const r0 = app.range();
    let parts = 2;
    const body = h('div', {},
      segmented([{ value: 2, label: 'المغني + الموسيقى' }, { value: 4, label: 'المغني، الطبول، الباص، البقية' }], parts, (v) => (parts = v)),
      h('p', { class: 'note' }, 'يُكتم المسار الأصلي وتظهر المسارات المفصولة تحته. بعد الفصل استخدم «المغني والموسيقى» لضبط مستوى كل منهما.'),
      h('p', { class: 'note' }, '⚠️ فصل «تقريبي» بالمعالجة الكلاسيكية يعمل بلا إنترنت، وأقل نقاءً من الذكاء الاصطناعي. للفصل الاحترافي: Demucs على اللابتوب ثم «استيراد مفصولة».'),
      mobile && r0.b - r0.a > 90 ? h('p', { style: { color: 'var(--danger)' } }, `الجزء طويل على الجوال (${Math.round(r0.b - r0.a)} ث): حدّد جزءًا أقصر من دقيقة ونصف، أو افصل على اللابتوب، حتى لا يتوقف البرنامج.`) : null);
    if (!(await dialog({ title: 'فصل الأغنية', body, actions: [{ label: 'إلغاء', value: false }, { label: 'افصل', value: true, primary: true }] }))) return;
    const r = app.range(); const pcm = app.renderRange(r.a, r.b);
    const pg = progressDlg('فصل الأغنية'); let stems;
    try { stems = await runDSP('hpss', { channels: pcm.channels, sampleRate: pcm.sampleRate }, { onProgress: (p) => pg.set(p, `جارٍ الفصل… ${Math.round(p * 100)}%`), transfer: pcm.channels.map((c) => c.buffer) }); } catch (e) { pg.close(); return toast('فشل الفصل: ' + e.message, 'error'); }
    pg.close();
    if (parts === 2) { const n = stems.drums[0].length; stems.music = stems.drums.map((c, ch) => { const o = new Float32Array(n); const b = stems.bass[ch], x = stems.other[ch]; for (let i = 0; i < n; i++) o[i] = c[i] + b[i] + x[i]; return o; }); }
    const names = parts === 2 ? { vocals: 'صوت المغني', music: 'الموسيقى' } : { vocals: 'الصوت البشري', drums: 'الطبول', bass: 'الباص', other: 'البقية' };
    const ids = {}; for (const k of Object.keys(names)) ids[k] = app.addSource(uid('src'), { sampleRate: pcm.sampleRate, channels: stems[k] }, { name: names[k] });
    const d = r.b - r.a, tid = tr.id;
    app.commit('فصل الأغنية', (p) => { const o = getTrack(p, tid); o.mute = true; o.stem = 'original'; for (const k of Object.keys(names)) { const t = newTrack(p.tracks.length, names[k]); t.stem = k; t.clips.push(newClip(ids[k], d, r.a)); p.tracks.push(t); } });
    app.setView('multi'); toast(`فُصلت الأغنية إلى ${parts} مسارات. اضبط مستوياتها من «المغني والموسيقى».`, 'info', 5000);
  };
  const stemTracks = () => app.project.tracks.filter((t) => t.stem && t.stem !== 'original');
  A.stemLevels = async () => {
    const st = stemTracks(); if (!st.length) return toast('افصل الأغنية أولًا من «فصل الأغنية»', 'info', 4000);
    const voc = st.filter((t) => t.stem === 'vocals'), mus = st.filter((t) => t.stem !== 'vocals');
    const v = slider({ label: 'مستوى المغني', min: 0, max: 150, step: 1, value: Math.round((voc[0]?.mute ? 0 : voc[0]?.volume ?? 1) * 100), fmt: (x) => x + '%' });
    const m = slider({ label: 'مستوى الموسيقى', min: 0, max: 150, step: 1, value: Math.round((mus[0]?.mute ? 0 : mus[0]?.volume ?? 1) * 100), fmt: (x) => x + '%' });
    const apply = (p) => { for (const t of p.tracks) { if (!t.stem || t.stem === 'original') continue; const g = (t.stem === 'vocals' ? v.get() : m.get()) / 100; t.volume = g; t.mute = g === 0; } };
    const t0 = state.cursor; const end = Math.min(t0 + 15, projectDuration(app.project));
    const pv = livePreview(app, { range: { a: t0, b: Math.max(end, t0 + 1) }, source: async () => ({ sampleRate: 1, channels: [new Float32Array(1)] }),
      process: () => { const c = structuredClone(app.project); apply(c); return renderMix(c, t0, Math.max(end, t0 + 1), app.getSource); } });
    const body = h('div', {}, v, m, h('p', { class: 'note' }, 'اخفض المغني لتسمع الموسيقى، أو العكس. 0% يكتم المسار.'), pv);
    const ok = await dialog({ title: 'المغني والموسيقى', body, onOpen: () => pv.attach(body), actions: [{ label: 'إلغاء', value: false }, { label: 'اعتماد', value: true, primary: true }] });
    pv.stop(); if (ok) app.commit('مستوى المغني والموسيقى', apply);
  };
  const keepOnly = (which) => {
    const st = stemTracks();
    if (!st.length) { if (which === 'music') return A.karaoke(); return toast('افصل الأغنية أولًا من «فصل الأغنية»', 'info', 4000); }
    app.commit(which === 'music' ? 'الموسيقى فقط' : 'المغني فقط', (p) => { for (const t of p.tracks) { if (!t.stem) continue; if (t.stem === 'original') { t.mute = true; continue; } t.mute = which === 'music' ? t.stem === 'vocals' : t.stem !== 'vocals'; t.solo = false; } });
    app.setView('multi'); toast(which === 'music' ? 'كُتم صوت المغني' : 'بقي صوت المغني وحده. يمكنك إضافة موسيقى أخرى في مسار جديد.', 'info', 4000);
  };
  A.keepMusic = () => keepOnly('music');
  A.keepVocals = () => keepOnly('vocals');
  A.karaoke = async () => {
    const r = app.range(); if (!r) return;
    if (!(await confirmDlg('الموسيقى فقط (طريقة سريعة)', 'لم تُفصل الأغنية بعد، فستُستخدم الطريقة السريعة: يحذف ما في منتصف الاستريو (غالبًا صوت المغني) بطرح القناتين. سريع جدًا، لكنه يحذف الباص والطبول المركزية أيضًا ويجعل الصوت أحاديًا.', 'طبّق'))) return;
    await app.processRange('الموسيقى فقط (كاريوكي)', async (pcm) => { const [L, R] = pcm.channels; const s = new Float32Array(L.length); for (let i = 0; i < s.length; i++) s[i] = (L[i] - R[i]) * 0.7; return { sampleRate: pcm.sampleRate, channels: [s, s.slice()] }; }, { range: r });
  };
  A.importStems = () => { app._importNewTrack = true; app.setView('multi'); toast('اختر ملفات المسارات المفصولة (يمكن اختيار عدة ملفات معًا)'); document.getElementById('fileInput').click(); };

  // ---------- more export formats, ringtone, send to video ----------
  (async () => {
    if (await codecSupported('mp4a.40.2', 48000)) { registerFormat({ value: 'm4a', label: 'M4A', mime: 'audio/mp4' }); registerEncoder('m4a', (pcm, q) => encodeM4A(pcm, (q.kbps || 192) * 1000)); }
    if (await codecSupported('opus', 48000)) { registerFormat({ value: 'ogg', label: 'OGG', mime: 'audio/ogg' }); registerEncoder('ogg', (pcm, q) => encodeOGG(pcm, Math.min(256, q.kbps || 160) * 1000)); }
  })();
  A.ringtone = async () => {
    const s = state.selection; const start = s && s[1] > s[0] ? s[0] : state.cursor;
    const len = slider({ label: 'الطول', min: 5, max: 40, step: 1, value: 30, fmt: (v) => v + ' ث' });
    let fmt = FORMATS.find((f) => f.value === 'm4a') ? 'm4a' : 'mp3';
    const ok = await dialog({ title: 'نغمة رنين', body: h('div', {}, h('p', {}, `تبدأ من ${fmtTime(start)} (ضع المؤشر عند المذهب مثلًا).`), len, h('p', {}, 'الصيغة'), segmented(FORMATS.map((f) => ({ value: f.value, label: f.label })), fmt, (v) => (fmt = v)), h('p', { class: 'note' }, 'يُضاف تلاشٍ ناعم في البداية والنهاية. أندرويد يقبل MP3 وM4A وOGG كنغمات.')), actions: [{ label: 'إلغاء', value: false }, { label: 'صدّر النغمة', value: true, primary: true }] });
    if (!ok) return;
    const end = Math.min(projectDuration(app.project), start + len.get()); if (end - start < 1) return toast('لا يوجد صوت كافٍ بعد المؤشر');
    const pg = progressDlg('نغمة رنين');
    try {
      const pcm = await app.renderMixdown({ t0: start, t1: end }); const sr = pcm.sampleRate;
      const fi = Math.round(0.4 * sr), fo = Math.round(2 * sr), n = pcm.channels[0].length;
      for (const ch of pcm.channels) { for (let i = 0; i < Math.min(fi, n); i++) ch[i] *= i / fi; for (let i = 0; i < Math.min(fo, n); i++) ch[n - 1 - i] *= i / fo; }
      const bytes = await encode(fmt, pcm, { kbps: 192 }); const f = FORMATS.find((x) => x.value === fmt);
      download(bytes, `نغمة - ${safeName(app.project.name)}.${fmt}`, f.mime); toast('صُدّرت النغمة');
    } catch (e) { toast('فشل: ' + e.message, 'error'); } finally { pg.close(); }
  };
  A.sendVideo = async () => {
    if (!projectDuration(app.project)) return toast('لا يوجد صوت');
    const pg = progressDlg('إرسال إلى برنامج الفيديو');
    try {
      const pcm = await app.renderMixdown(); const blob = new Blob([encodeWAV(pcm)], { type: 'audio/wav' });
      await sendToInbox({ id: uid('aud'), name: `${safeName(app.project.name)}.wav`, type: 'audio', mime: 'audio/wav', blob, duration: pcmDuration(pcm), created: Date.now(), from: 'sada' });
      toast('أُرسل الصوت. افتح برنامج الفيديو على الجهاز نفسه تجده في «الوارد من البرامج الأخرى».', 'info', 6000);
    } catch (e) { toast('تعذّر الإرسال: ' + e.message, 'error'); } finally { pg.close(); }
  };
  A.share = async () => {
    const out = await app.actions.export({ returnBytes: true, format: 'mp3', auto: true }); if (!out) return;
    const file = new File([out.bytes], out.file, { type: out.mime });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: app.project.name }); } catch {} } else { download(out.bytes, out.file, out.mime); toast('المشاركة غير مدعومة هنا، فنُزّل الملف بدلًا منها'); }
  };

  app.tab('fx', 'المؤثرات', () => [
    { icon: 'Volume2', label: 'تضخيم', id: 'amplify' },
    { icon: 'BarChart3', label: 'تطبيع', id: 'normalize' },
    { icon: 'Shrink', label: 'ضاغط', id: 'compressor' },
    { icon: 'SlidersHorizontal', label: 'معادل الصوت', id: 'eq' },
    { icon: 'Repeat', label: 'صدى', id: 'echo' },
    { icon: 'Church', label: 'تردد', id: 'reverb' },
    { icon: 'Wind', label: 'إزالة الضوضاء', id: 'denoise' },
    { icon: 'Zap', label: 'إزالة الطنين', id: 'hum' },
    { icon: 'FlipHorizontal2', label: 'عكس', id: 'reverse' },
  ], 60);
  app.tab('rec', 'تسجيل وفصل', () => [
    { icon: 'Mic', label: 'تسجيل', id: 'record' },
    { icon: 'Combine', label: 'فصل الأغنية', id: 'separate' },
    { icon: 'Ear', label: 'إزالة صوت المغني', id: 'karaoke' },
    { icon: 'FilePlus', label: 'استيراد مسارات مفصولة', id: 'importStems' },
  ], 70);
  const prevExport = app.tabTools.get('export');
  app.tabTools.set('export', () => [...prevExport(), { icon: 'Bell', label: 'نغمة رنين', id: 'ringtone' }, { icon: 'Send', label: 'إلى برنامج الفيديو', id: 'sendVideo' }, { icon: 'Share2', label: 'مشاركة', id: 'share' }]);
}
