// أدوات «نغمة» في نموذج «كلمة»: لكل أداة إما أمر مباشر (run) أو صفحة عزل بأوامرها (iso).
// المعالجة نفسها من وحدات المراحل السابقة؛ هنا الأوامر والمنزلقات والمعاينة فقط.
import { getTrack, findClip, clipEnd, splitAt, deleteRange, insertSilence, trackEnd, shiftMarkers, newTrack, newClip, projectDuration, sortClips, reorderClips } from '../core/project.js';
import { renderTrack, renderMix, panGains } from '../core/mix.js';
import { mixdownMono, pcmDuration } from '../core/pcm.js';
import { applyRamp, envValueAt } from '../core/envelope.js';
import { voiceActivity, duckEnvelope } from '../core/duck.js';
import { findSilences, silenceCuts } from '../dsp/structure.js';
import { EQ_BANDS } from '../audio/effects.js';
import { uid } from '../core/ids.js';
import { bakeFade } from './phase3-level.js';
import { crossfadeClips } from './phase4-tracks.js';
import { speedPoints } from './phase2-speed.js';
import { curveEditor } from '../ui/curve.js';
import { toast, promptDlg, confirmDlg, progressDlg } from '../ui/dom.js';
import { openIso, closeIso, refreshIso } from '../ui/cmd.js';
import { TOOL_INDEX } from '../ui/toolmap.js';
import { MARKER_PRESETS } from './edit.js';

const SHAPES = ['linear', 'smooth', 'fast', 'slow'];
const pct = (v) => (v > 0 ? '+' : '') + Math.round(v) + '%';
const dbf = (v) => (v > 0 ? '+' : '') + v + ' dB';
const sec = (v) => (+v).toFixed(1) + ' ث';
const panLabel = (v) => (Math.abs(v) < 0.03 ? '0' : `${v < 0 ? 'ي' : 'م'} ${Math.round(Math.abs(v) * 100)}`);

export function setup(app) {
  const { state } = app; const A = app.actions;
  const T = (app.tools = {});
  const lbl = (id) => TOOL_INDEX.get(id)?.label || id;
  /** أوامر الأداة كما في خريطة الأدوات (الأيقونة والاسم)، مع سلوك كل أمر */
  const C = (toolId, cmdId, extra) => { const d = TOOL_INDEX.get(toolId)?.cmds?.find((x) => x[0] === cmdId) || [cmdId, 'Circle', cmdId]; return { id: cmdId, icon: d[1] || undefined, txt: d[1] ? undefined : d[2], label: d[2], ...extra }; };
  const needSel = () => { const s = state.selection; if (!s || s[1] - s[0] < 0.005) { toast('حدّد جزءًا أولًا'); return null; } return s; };
  const selClip = (quiet) => { const id = state.selectedClipId; const f = id && findClip(app.project, id); if (!f && !quiet) toast('اختر جزءًا أولًا'); return f; };
  const iso = (id, spec) => { T[id] = { iso: spec }; };
  const run = (id, fn) => { T[id] = { run: fn }; };
  app.runTool = (id) => { const t = T[id]; if (!t) return A[id]?.(); if (t.run) return t.run(); const s = t.iso(); if (s) openIso({ id, icon: TOOL_INDEX.get(id)?.icon, label: lbl(id), ...s }); };

  /** تعديل حي لخاصية في المشروع: يتغير الصوت أثناء السحب، وخطوة تراجع واحدة عند الإفلات */
  function liveSet(label, mutate) {
    let pre = null;
    return (v, P, done) => {
      if (!pre) pre = structuredClone(state.project);
      if (!done) { mutate(state.project, v); app.timeline.redraw(); app.liveReplay?.(); return; }
      state.project = pre; pre = null; app.commit(label, (p) => mutate(p, v)); app.liveReplay?.();
    };
  }
  const toggle = (label, fn) => () => app.commit(label, fn);
  /** المسارات الأخرى للمعاينة (منزلق «الباقي») */
  app.renderOthers = (a, b) => { const p = structuredClone(app.project); const id = p.activeTrackId; p.tracks = p.tracks.filter((t) => t.id !== id); return p.tracks.some((t) => t.clips.length) ? renderMix(p, a, b, app.getSource) : null; };

  // ======================= تحرير =======================
  run('cut', () => A.cut()); run('copy', () => A.copy()); run('paste', () => A.paste()); run('del', () => A.del());
  run('dupPart', () => A.dupPart()); run('trim', () => A.trim()); run('reverse', () => A.reverse());
  const splitPts = (label, pts) => { const tid = app.project.activeTrackId; const end = trackEnd(app.track); pts = pts.filter((t) => t > 0.05 && t < end - 0.05); if (!pts.length) return toast('لا نقاط'); app.commit(label, (p) => { for (const t of app.allTracks ? p.tracks : [getTrack(p, tid)]) for (const x of pts) splitAt(t, x); }); };
  iso('split', () => ({ cmds: () => [
    C('split', 'cursor', { run: () => { const s = state.selection; splitPts('تقسيم', s && s[1] > s[0] ? [s[0], s[1]] : [state.cursor]); } }),
    C('split', 'markers', { run: () => splitPts('تقسيم عند العلامات', app.project.markers.map((m) => m.t)) }),
    C('split', 'silences', { run: () => { const tr = app.track; const end = trackEnd(tr); if (!end) return; const pcm = app.renderRange(0, end, tr); splitPts('تقسيم عند السكتات', findSilences(mixdownMono(pcm), pcm.sampleRate, { minDur: 0.6, thresholdDb: -40 }).map(([a, b]) => (a + b) / 2)); } }),
  ] }));
  iso('shorten', () => {
    const s = needSel(); if (!s) return null; const P = { len: 80 };
    const pa = Math.max(0, s[0] - 3);
    return { P, preview: 'mix', range: () => ({ a: pa, b: s[0] + 3 }),
      mix: (P) => { const t = structuredClone(app.track); deleteRange(t, s[0], s[1], { crossfade: P.len / 1000 }); return renderTrack(t, pa, Math.min(trackEnd(t), s[0] + 3), app.getSource, app.project.sampleRate); },
      cmds: () => [C('shorten', 'len', { slider: { min: 10, max: 500, step: 10, get: (P) => P.len, set: (v, P) => (P.len = v), fmt: (v) => v + ' م.ث' } })],
      apply: (P) => { const tid = app.project.activeTrackId; app.commit('تقصير', (p) => { deleteRange(getTrack(p, tid), s[0], s[1], { crossfade: P.len / 1000 }); if (p.tracks.length === 1) shiftMarkers(p, s[1], -(s[1] - s[0]), s[0], s[1]); }); state.selection = null; state.cursor = s[0]; app.emit('selection'); } };
  });
  const cutsFor = (pcm, P) => silenceCuts(findSilences(mixdownMono(pcm), pcm.sampleRate, { minDur: P.min, thresholdDb: P.thr }), P.keep);
  const removeCuts = (pcm, cuts) => {
    const sr = pcm.sampleRate; const keepIdx = []; let pos = 0; for (const [a, b] of cuts) { keepIdx.push([pos, Math.round(a * sr)]); pos = Math.round(b * sr); } keepIdx.push([pos, pcm.channels[0].length]);
    const n = keepIdx.reduce((m, [a, b]) => m + Math.max(0, b - a), 0); const fadeN = Math.round(0.008 * sr);
    return { sampleRate: sr, channels: pcm.channels.map((ch) => { const o = new Float32Array(n); let w = 0; for (const [a, b] of keepIdx) for (let i = a; i < b; i++) { let g = 1; if (i - a < fadeN && a > 0) g = (i - a) / fadeN; if (b - i < fadeN && b < ch.length) g = Math.min(g, (b - i) / fadeN); o[w++] = ch[i] * g; } return o; }) };
  };
  iso('removeSilences', () => {
    if (!app.range()) return toast('لا صوت'), null; const P = { min: 1, keep: 0.25, thr: -42 };
    return { P, preview: 'fx', process: (pcm, P) => removeCuts(pcm, cutsFor(pcm, P)),
      cmds: () => [
        C('removeSilences', 'min', { slider: { min: 0.3, max: 5, step: 0.1, get: (P) => P.min, set: (v, P) => (P.min = v), fmt: sec } }),
        C('removeSilences', 'keep', { slider: { min: 0, max: 1, step: 0.05, get: (P) => P.keep, set: (v, P) => (P.keep = v), fmt: (v) => v.toFixed(2) + ' ث' } }),
        C('removeSilences', 'thr', { slider: { min: -60, max: -20, step: 1, get: (P) => P.thr, set: (v, P) => (P.thr = v), fmt: (v) => v + ' dB' } }),
        C('removeSilences', 'repeats', { run: () => { closeIso(); A.detectRepeats(); } }),
      ],
      apply: async (P, r) => { let n = 0; const out = await app.processRange('حذف السكتات', (pcm) => { const c = cutsFor(pcm, P); n = c.length; return c.length ? removeCuts(pcm, c) : null; }, { range: r }); toast(out ? `− ${n}` : '0'); } };
  });
  iso('silence', () => { const P = { dur: 1 }; return { P, cmds: () => [C('silence', 'dur', { slider: { min: 0.1, max: 10, step: 0.1, get: (P) => P.dur, set: (v, P) => (P.dur = v), fmt: sec } })],
    apply: (P) => { const at = state.cursor, tid = app.project.activeTrackId; app.commit('إدراج صمت', (p) => { for (const t of app.allTracks ? p.tracks : [getTrack(p, tid)]) insertSilence(t, at, P.dur); if (p.tracks.length === 1) shiftMarkers(p, at, P.dur); }); } }; });
  const nearMarker = () => { const ms = app.project.markers; if (!ms.length) return null; return ms.reduce((b, m) => (Math.abs(m.t - state.cursor) < Math.abs(b.t - state.cursor) ? m : b)); };
  const goto = (t) => { state.cursor = t; app.timeline.ensureVisible(t); app.emit('selection'); };
  iso('marker', () => ({ cmds: () => [
    C('marker', 'add', { run: () => { const t = state.cursor; const name = MARKER_PRESETS[Math.min(app.project.markers.length, MARKER_PRESETS.length - 1)]; app.commit('علامة', (p) => { p.markers.push({ id: uid('mrk'), t, name }); p.markers.sort((a, b) => a.t - b.t); }); } }),
    C('marker', 'prev', { run: () => { const m = [...app.project.markers].reverse().find((x) => x.t < state.cursor - 0.01); if (m) goto(m.t); } }),
    C('marker', 'next', { run: () => { const m = app.project.markers.find((x) => x.t > state.cursor + 0.01); if (m) goto(m.t); } }),
    C('marker', 'sel', { run: () => { const m = nearMarker(); if (!m) return; const nx = app.project.markers.find((x) => x.t > m.t + 1e-6); state.selection = [m.t, nx ? nx.t : projectDuration(app.project)]; state.cursor = m.t; app.emit('selection'); } }),
    C('marker', 'ren', { run: async () => { const m = nearMarker(); if (!m) return; const n = await promptDlg('علامة', m.name, MARKER_PRESETS); if (n) app.commit('تسمية علامة', (p) => { const x = p.markers.find((y) => y.id === m.id); if (x) x.name = n; }); } }),
    C('marker', 'delm', { run: () => { const m = nearMarker(); if (m) app.commit('حذف علامة', (p) => { p.markers = p.markers.filter((y) => y.id !== m.id); }); } }),
  ] }));

  // ======================= مؤثرات =======================
  iso('speed', () => {
    const r = app.range(); if (!r) return toast('لا صوت'), null; const cur = r.b - r.a;
    const P = { mode: 'fixed', pct: 0, tape: false, from: 1, to: 1.3, curve: [{ u: 0, s: 1 }, { u: 0.5, s: 1.3 }, { u: 1, s: 1 }], semis: 0 };
    const params = (P) => {
      if (P.mode === 'gradual' || P.mode === 'curve') return { speed: 1, points: speedPoints(P.mode, { from: P.from, to: P.to, shape: 'linear', curve: P.curve }), semitones: P.semis };
      const k = 1 + P.pct / 100; return { speed: k, semitones: (P.tape ? 12 * Math.log2(k) : 0) + P.semis };
    };
    const fixed = (v) => ({ min: -50, max: 100, step: 1, get: (P) => P.pct, set: (x, P) => { P.mode = 'fixed'; P.pct = x; }, fmt: pct, ...v });
    return { P, preview: 'fx', process: (pcm, P) => app.applySpeedPitch(pcm, params(P)),
      cmds: (P) => [
        ...[-20, -10, -5, -2, 2, 5, 10, 20].map((v) => C('speed', 'p' + v, { run: (P) => { P.mode = 'fixed'; P.pct = v; }, on: () => P.mode === 'fixed' && P.pct === v })),
        C('speed', 'pct', { slider: fixed() }),
        C('speed', 'tape', { run: (P) => { P.tape = !P.tape; }, on: () => P.tape }),
        C('speed', 'dur', { slider: { min: +(cur * 0.5).toFixed(1), max: +(cur * 2).toFixed(1), step: 0.1, get: (P) => +(cur / (1 + P.pct / 100)).toFixed(1), set: (x, P) => { P.mode = 'fixed'; P.pct = (cur / Math.max(0.05, x) - 1) * 100; }, fmt: sec } }),
        C('speed', 'from', { slider: { min: 0.5, max: 2, step: 0.01, get: (P) => P.from, set: (x, P) => { P.mode = 'gradual'; P.from = x; }, fmt: (v) => v.toFixed(2) + '×' }, on: () => P.mode === 'gradual' }),
        C('speed', 'to', { slider: { min: 0.5, max: 2, step: 0.01, get: (P) => P.to, set: (x, P) => { P.mode = 'gradual'; P.to = x; }, fmt: (v) => v.toFixed(2) + '×' }, on: () => P.mode === 'gradual' }),
        C('speed', 'curve', { el: (P, kick) => { P.mode = 'curve'; const ce = curveEditor({ points: P.curve, min: 0.5, max: 2, fmt: (v) => v.toFixed(2) + '×', onChange: (pts) => { P.curve = pts; kick(); } }); setTimeout(kick, 0); return ce; }, on: () => P.mode === 'curve' }),
        C('speed', 'pitch', { slider: { min: -12, max: 12, step: 1, get: (P) => P.semis, set: (x, P) => (P.semis = x), fmt: (v) => (v > 0 ? '+' : '') + v } }),
      ],
      apply: async (P, r) => { const pr = params(P); if (!pr.points && Math.abs(pr.speed - 1) < 1e-4 && !pr.semitones) return; await app.processRange(P.mode === 'fixed' ? 'تغيير السرعة' : 'سرعة تدريجية', (pcm, onP) => app.applySpeedPitch(pcm, pr, onP), { range: r, progressTitle: lbl('speed') }); } };
  });
  iso('fade', () => {
    const r = app.range(); if (!r) return toast('لا صوت'), null; const isSel = r.kind === 'selection';
    const P = { kind: 'in', len: Math.min(3, (r.b - r.a) / 2), shape: 'linear', from: Math.round(envValueAt(app.track.envelope, r.a) * 100), to: 30, xlen: 2 };
    const sub = (P) => (isSel ? [r.a, r.b] : P.kind === 'out' ? [r.b - P.len, r.b] : [r.a, r.a + P.len]);
    const rampSpan = (P) => (isSel ? [r.a, r.b] : [state.cursor, state.cursor + P.len]);
    return { P, preview: 'mix', range: () => r,
      mix: (P) => {
        const tr = app.track;
        if (P.kind === 'ramp') { const [a, b] = rampSpan(P); const pa = Math.max(0, a - 1.5), pb = Math.min(trackEnd(tr), pa + 15); const pcm = app.renderRange(pa, pb); const env = applyRamp(tr.envelope, a, b, P.from / 100, P.to / 100, P.shape); const sr = pcm.sampleRate; for (const ch of pcm.channels) for (let i = 0; i < ch.length; i++) ch[i] *= envValueAt(env, pa + i / sr); return pcm; }
        if (P.kind === 'xfade') { const f = selClip(true); if (!f) return app.renderRange(r.a, Math.min(r.b, r.a + 15)); const t = structuredClone(f.track); crossfadeClips(t, f.clip.id, P.xlen); const c = t.clips.find((x) => x.id === f.clip.id); const a = Math.max(0, clipEnd(c) - P.xlen - 2); return renderTrack(t, a, a + P.xlen + 4, app.getSource, app.project.sampleRate); }
        const [a, b] = sub(P); const pa = P.kind === 'out' ? Math.max(r.a, b - 15) : a, pb = P.kind === 'out' ? b : Math.min(r.b, a + 15);
        const pcm = app.renderRange(pa, pb); const sr = pcm.sampleRate; const i0 = Math.round((a - pa) * sr), i1 = Math.round((b - pa) * sr);
        const seg = { sampleRate: sr, channels: pcm.channels.map((c) => c.subarray(i0, i1)) }; bakeFade(seg, P.kind, P.shape); return pcm;
      },
      cmds: (P) => [
        C('fade', 'in', { run: (P) => { P.kind = 'in'; }, on: () => P.kind === 'in' }),
        C('fade', 'out', { run: (P) => { P.kind = 'out'; }, on: () => P.kind === 'out' }),
        isSel && P.kind !== 'xfade' ? null : C('fade', 'len', { slider: P.kind === 'xfade' ? { min: 0.1, max: 8, step: 0.1, get: (P) => P.xlen, set: (v, P) => (P.xlen = v), fmt: sec } : { min: 0.1, max: Math.max(0.2, +Math.min(15, r.b - r.a).toFixed(1)), step: 0.1, get: (P) => P.len, set: (v, P) => (P.len = v), fmt: sec } }),
        C('fade', 'ramp', { run: (P) => { P.kind = 'ramp'; }, on: () => P.kind === 'ramp' }),
        P.kind === 'ramp' ? C('fade', 'rfrom', { slider: { min: 0, max: 150, step: 1, get: (P) => P.from, set: (v, P) => (P.from = v), fmt: (v) => v + '%' } }) : null,
        P.kind === 'ramp' ? C('fade', 'rto', { slider: { min: 0, max: 150, step: 1, get: (P) => P.to, set: (v, P) => (P.to = v), fmt: (v) => v + '%' } }) : null,
        C('fade', 'xfade', { run: (P) => { if (!selClip()) return; P.kind = 'xfade'; }, on: () => P.kind === 'xfade' }),
        P.kind === 'xfade' ? null : C('fade', 'shape', { run: (P) => { P.shape = SHAPES[(SHAPES.indexOf(P.shape) + 1) % SHAPES.length]; toast({ linear: 'خطي', smooth: 'ناعم', fast: 'سريع', slow: 'بطيء' }[P.shape], 'info', 900); } }),
      ],
      apply: async (P) => {
        const tid = app.project.activeTrackId;
        if (P.kind === 'ramp') { const [a, b] = rampSpan(P); app.commit(`تدرج ${P.from}% ← ${P.to}%`, (p) => { const t = getTrack(p, tid); t.envelope = applyRamp(t.envelope, a, b, P.from / 100, P.to / 100, P.shape); }); return; }
        if (P.kind === 'xfade') { const f = selClip(); if (!f) return; let ok = false; app.commit('تلاشٍ متقاطع', (p) => { const ff = findClip(p, f.clip.id); ok = ff && crossfadeClips(ff.track, f.clip.id, P.xlen); }); if (!ok) { app.undoSilent(); toast('لا جزء ملاصق بعده', 'error'); } return; }
        const [a, b] = sub(P); await app.processRange(P.kind === 'in' ? 'تلاشي دخول' : 'تلاشي خروج', async (pcm) => bakeFade(pcm, P.kind, P.shape), { range: { a, b, kind: 'selection' } });
      } };
  });
  const fxSpec = (P) => ({ gain: { type: 'gain', db: P.db }, norm: { type: 'normalize', db: P.norm }, comp: { type: 'comp', threshold: P.th, ratio: P.ra, makeup: P.mk } })[P.mode];
  iso('level', () => {
    if (!app.range()) return toast('لا صوت'), null; const P = { mode: 'gain', db: 6, norm: -1, th: -24, ra: 4, mk: 6 };
    const S = (id, mode, k, min, max, step, fmt) => C('level', id, { slider: { min, max, step, get: (P) => P[k], set: (v, P) => { P.mode = mode; P[k] = v; }, fmt }, on: () => P.mode === mode });
    return { P, preview: 'fx', process: (pcm, P) => app.runEffect(fxSpec(P), pcm),
      cmds: (P) => [S('gain', 'gain', 'db', -20, 20, 0.5, dbf), S('norm', 'norm', 'norm', -12, 0, 0.5, (v) => v + ' dB'),
        C('level', 'comp', { run: (P) => { P.mode = 'comp'; }, on: () => P.mode === 'comp' }),
        P.mode === 'comp' ? S('cth', 'comp', 'th', -60, 0, 1, (v) => v + ' dB') : null, P.mode === 'comp' ? S('cra', 'comp', 'ra', 1, 20, 0.5, (v) => v + ':1') : null, P.mode === 'comp' ? S('cmk', 'comp', 'mk', 0, 20, 0.5, dbf) : null,
        C('level', 'env', { run: () => { closeIso(); A.envTool(); } }),
        C('level', 'envx', { run: () => { const tid = app.track.id; if (app.track.envelope.length) app.commit('مسح الغلاف', (p) => { getTrack(p, tid).envelope = []; }); } })],
      apply: (P, r) => app.processRange({ gain: 'تضخيم', norm: 'تطبيع', comp: 'ضاغط (Compressor)' }[P.mode], (pcm, onP) => app.runEffect(fxSpec(P), pcm, onP), { range: r }) };
  });
  const PRESET_CMDS = { drumsUp: 'drumsUp', drumsDown: 'drumsDown', violin: 'violin', piano: 'piano', clear: 'clear', bassUp: 'bass', deharsh: 'deharsh', phone: 'phone', radio: 'radio' };
  const eqSpec = (P) => (P.mode === 'eq3' ? { type: 'eq3', bass: P.bass, mid: P.mid, treble: P.treble } : P.mode === 'preset' ? { type: 'eq', preset: P.preset, amount: P.amount / 100 } : { type: 'eq', preset: 'custom', gains: P.gains });
  iso('eq', () => {
    if (!app.range()) return toast('لا صوت'), null; const P = { mode: 'eq3', bass: 0, mid: 0, treble: 0, preset: 'drumsUp', amount: 100, gains: EQ_BANDS.map(() => 0), bands: false };
    const S3 = (k) => C('eq', k, { slider: { min: -12, max: 12, step: 0.5, get: (P) => P[k], set: (v, P) => { P.mode = 'eq3'; P[k] = v; }, fmt: dbf }, on: () => P.mode === 'eq3' && P[k] !== 0 });
    return { P, preview: 'fx', process: (pcm, P) => app.runEffect(eqSpec(P), pcm),
      cmds: (P) => [S3('bass'), S3('mid'), S3('treble'),
        ...Object.entries(PRESET_CMDS).map(([cid, key]) => C('eq', cid, { run: (P) => { P.mode = 'preset'; P.preset = key; }, on: () => P.mode === 'preset' && P.preset === key })),
        P.mode === 'preset' ? C('eq', 'amount', { slider: { min: 0, max: 150, step: 5, get: (P) => P.amount, set: (v, P) => (P.amount = v), fmt: (v) => v + '%' } }) : null,
        C('eq', 'bands', { run: (P) => { P.bands = !P.bands; if (P.bands) P.mode = 'bands'; }, on: () => P.bands }),
        ...(P.bands ? EQ_BANDS.map((f, i) => ({ id: 'b' + i, txt: f >= 1000 ? f / 1000 + 'k' : String(f), label: f >= 1000 ? f / 1000 + ' ك.هرتز' : f + ' هرتز', slider: { min: -12, max: 12, step: 0.5, get: (P) => P.gains[i], set: (v, P) => { P.mode = 'bands'; P.gains[i] = v; }, fmt: dbf }, on: () => P.gains[i] !== 0 })) : [])],
      apply: (P, r) => app.processRange({ eq3: 'معادل بسيط', preset: 'قوالب الآلات', bands: 'معادل متقدم' }[P.mode], (pcm, onP) => app.runEffect(eqSpec(P), pcm, onP), { range: r }) };
  });
  iso('space', () => {
    if (!app.range()) return toast('لا صوت'), null; const tr = app.track; const cf = selClip(true); const part = cf && cf.track.id === tr.id;
    const bpm = app.project.bpm;
    const P = { mode: 'pan', pan: part ? cf.clip.pan || 0 : tr.pan || 0, rate: 0.5, beat: false, beats: 4, depth: 80, width: 140 };
    const spec = (P) => (P.mode === 'auto' ? { type: 'autopan', rate: P.beat && bpm ? bpm / 60 / P.beats : P.rate, depth: P.depth / 100 } : { type: 'width', width: P.width / 100 });
    return { P, preview: 'fx',
      process: async (pcm, P) => { if (P.mode !== 'pan') return app.runEffect(spec(P), pcm); const [gl, gr] = panGains(P.pan); const [L, R] = pcm.channels; if (R) { for (let i = 0; i < L.length; i++) { L[i] *= gl; R[i] *= gr; } } return pcm; },
      cmds: (P) => [
        C('space', 'pan', { slider: { min: -1, max: 1, step: 0.05, get: (P) => P.pan, set: (v, P) => { P.mode = 'pan'; P.pan = v; }, fmt: panLabel }, on: () => P.mode === 'pan' }),
        C('space', 'auto', { run: (P) => { P.mode = 'auto'; }, on: () => P.mode === 'auto' }),
        P.mode === 'auto' && !P.beat ? C('space', 'rate', { slider: { min: 0.05, max: 4, step: 0.05, get: (P) => P.rate, set: (v, P) => (P.rate = v), fmt: (v) => v.toFixed(2) } }) : null,
        P.mode === 'auto' && bpm ? C('space', 'beat', { run: (P) => { P.beat = !P.beat; }, on: () => P.beat }) : null,
        P.mode === 'auto' && P.beat ? { id: 'beats', txt: '♩', label: 'نبضات', slider: { min: 1, max: 16, step: 1, get: (P) => P.beats, set: (v, P) => (P.beats = v), fmt: (v) => v } } : null,
        P.mode === 'auto' ? C('space', 'depth', { slider: { min: 0, max: 100, step: 5, get: (P) => P.depth, set: (v, P) => (P.depth = v), fmt: (v) => v + '%' } }) : null,
        C('space', 'width', { slider: { min: 0, max: 200, step: 5, get: (P) => P.width, set: (v, P) => { P.mode = 'width'; P.width = v; }, fmt: (v) => v + '%' }, on: () => P.mode === 'width' }),
        C('space', 'penv', { run: () => { closeIso(); A.panEnvTool(); } }),
        C('space', 'penvx', { run: () => { const t = app.track; if (t.panEnv?.length) app.commit('مسح خط التوزيع', (p) => { getTrack(p, t.id).panEnv = []; }); } })],
      apply: async (P, r) => {
        if (P.mode === 'pan') { app.commit(part ? 'توزيع الجزء' : 'توزيع المسار', (p) => { const t = getTrack(p, tr.id); if (part) { const c = t.clips.find((x) => x.id === cf.clip.id); if (c) c.pan = P.pan; } else { t.pan = P.pan; t.panEnv = []; } }); return; }
        await app.processRange(P.mode === 'auto' ? 'التموج' : 'الاتساع', (pcm) => app.runEffect(spec(P), pcm), { range: r });
      } };
  });
  const fxTool = (id, P, spec, cmds, label) => iso(id, () => { if (!app.range()) return toast('لا صوت'), null; const p = structuredClone(P); return { P: p, preview: 'fx', process: (pcm, P) => app.runEffect(spec(P), pcm), cmds, apply: (P, r) => app.processRange(label, (pcm, onP) => app.runEffect(spec(P), pcm, onP), { range: r }) }; });
  fxTool('echo', { time: 0.35, fb: 0.4, mix: 0.4 }, (P) => ({ type: 'echo', time: P.time, feedback: P.fb, mix: P.mix }), () => [
    C('echo', 'time', { slider: { min: 0.05, max: 1.5, step: 0.01, get: (P) => P.time, set: (v, P) => (P.time = v), fmt: (v) => v.toFixed(2) + ' ث' } }),
    C('echo', 'fb', { slider: { min: 0, max: 0.85, step: 0.01, get: (P) => P.fb, set: (v, P) => (P.fb = v), fmt: (v) => Math.round(v * 100) + '%' } }),
    C('echo', 'mix', { slider: { min: 0, max: 1, step: 0.01, get: (P) => P.mix, set: (v, P) => (P.mix = v), fmt: (v) => Math.round(v * 100) + '%' } })], 'صدى (Echo)');
  iso('reverb', () => {
    if (!app.range()) return toast('لا صوت'), null; const P = { preset: 'hall', mix: 0.35 };
    const spec = (P) => ({ type: 'reverb', preset: P.preset, mix: P.mix });
    return { P, preview: 'fx', process: (pcm, P) => app.runEffect(spec(P), pcm),
      cmds: (P) => [...[['room', 'room'], ['hall', 'hall'], ['mosque', 'mosque'], ['spacev', 'space']].map(([cid, k]) => C('reverb', cid, { run: (P) => { P.preset = k; }, on: () => P.preset === k })),
        C('reverb', 'mix', { slider: { min: 0, max: 1, step: 0.01, get: (P) => P.mix, set: (v, P) => (P.mix = v), fmt: (v) => Math.round(v * 100) + '%' } })],
      apply: (P, r) => app.processRange('تردد (Reverb)', (pcm, onP) => app.runEffect(spec(P), pcm, onP), { range: r }) };
  });
  iso('noise', () => {
    if (!app.range()) return toast('لا صوت'), null; const P = { mode: 'denoise', strength: 1, freq: 'auto' };
    const spec = (P) => (P.mode === 'denoise' ? { type: 'denoise', strength: P.strength } : { type: 'hum', freq: P.freq });
    return { P, preview: 'fx', process: (pcm, P) => app.runEffect(spec(P), pcm),
      cmds: (P) => [C('noise', 'denoise', { run: (P) => { P.mode = 'denoise'; }, on: () => P.mode === 'denoise' }),
        P.mode === 'denoise' ? C('noise', 'strength', { slider: { min: 0.2, max: 2, step: 0.1, get: (P) => P.strength, set: (v, P) => (P.strength = v), fmt: (v) => v.toFixed(1) } }) : null,
        C('noise', 'hum', { run: (P) => { P.mode = 'hum'; P.freq = 'auto'; }, on: () => P.mode === 'hum' && P.freq === 'auto' }),
        C('noise', 'h60', { run: (P) => { P.mode = 'hum'; P.freq = 60; }, on: () => P.mode === 'hum' && P.freq === 60 }),
        C('noise', 'h50', { run: (P) => { P.mode = 'hum'; P.freq = 50; }, on: () => P.mode === 'hum' && P.freq === 50 })],
      apply: (P, r) => app.processRange(P.mode === 'denoise' ? 'إزالة الضوضاء' : 'إزالة الطنين', (pcm, onP) => app.runEffect(spec(P), pcm, onP), { range: r, progressTitle: lbl('noise') }) };
  });

  // ======================= مسار =======================
  iso('add', () => ({ cmds: () => [
    C('add', 'file', { run: () => { closeIso(); A.importTrack(); } }),
    C('add', 'studio', { run: () => { closeIso(); A.importStudio(); } }),
    C('add', 'rec', { run: () => { closeIso(); A.record(); } }),
    C('add', 'empty', { run: () => A.addTrack() })] }));
  const duckEnvFor = (pp, main, P) => { const mt = getTrack(pp, main); const end = trackEnd(mt); if (!end) return null; const pcm = renderTrack(mt, 0, end, app.getSource, pp.sampleRate, { channels: 1 }); return duckEnvelope(voiceActivity(pcm.channels[0], pcm.sampleRate, { sens: P.sens / 100 }), { level: P.lvl / 100, attack: 0.3, release: 0.7 }); };
  const applyMain = (pp, P) => { const env = duckEnvFor(pp, P.main, P); for (const t of pp.tracks) { if (t.id === P.main) t.role = 'main'; else { t.role = 'bg'; if (env) t.envelope = env.map((x) => ({ ...x })); } } };
  iso('mainBg', () => {
    const p = app.project; if (p.tracks.filter((t) => t.clips.length).length < 2) return toast('مساران'), null;
    const P = { main: p.activeTrackId, lvl: 30, sens: 15 }; const t0 = state.cursor;
    return { P, preview: 'mix', range: () => ({ a: t0, b: Math.min(t0 + 15, Math.max(t0 + 1, app.projectDuration())) }),
      mix: (P, a, b) => { const c = structuredClone(app.project); applyMain(c, P); return renderMix(c, a, b, app.getSource); },
      cmds: (P) => [...app.project.tracks.map((t, i) => ({ id: 'm' + i, txt: String(i + 1), label: t.name, run: (P) => { P.main = t.id; }, on: () => P.main === t.id })),
        C('mainBg', 'lvl', { slider: { min: 0, max: 90, step: 5, get: (P) => P.lvl, set: (v, P) => (P.lvl = v), fmt: (v) => v + '%' } }),
        C('mainBg', 'sens', { slider: { min: 5, max: 50, step: 1, get: (P) => P.sens, set: (v, P) => (P.sens = v), fmt: (v) => v + '%' } })],
      apply: (P) => app.commit('رئيسي / خلفية', (pp) => applyMain(pp, P)) };
  });
  iso('trackLevel', () => {
    const tid = app.track.id; const tr = () => getTrack(app.project, tid);
    return { cmds: () => [
      C('trackLevel', 'vol', { slider: { min: 0, max: 150, step: 1, get: () => Math.round(tr().volume * 100), set: liveSet('مستوى المسار', (p, v) => { getTrack(p, tid).volume = v / 100; }), fmt: (v) => v + '%' } }),
      C('trackLevel', 'tpan', { slider: { min: -1, max: 1, step: 0.05, get: () => tr().pan || 0, set: liveSet('توزيع المسار', (p, v) => { const t = getTrack(p, tid); t.pan = v; t.panEnv = []; }), fmt: panLabel } }),
      C('trackLevel', 'mute', { run: toggle('كتم', (p) => { const t = getTrack(p, tid); t.mute = !t.mute; }), on: () => tr()?.mute }),
      C('trackLevel', 'solo', { run: toggle('منفرد', (p) => { const t = getTrack(p, tid); t.solo = !t.solo; }), on: () => tr()?.solo }),
      C('trackLevel', 'color', { color: { get: () => tr().color, set: liveSet('لون المسار', (p, v) => { getTrack(p, tid).color = v; }) } }),
      C('trackLevel', 'rename', { run: () => A.renameTrack(tid) }),
      C('trackLevel', 'dupt', { run: () => A.dupTrack() }),
      C('trackLevel', 'delt', { run: async () => { if (app.project.tracks.length < 2) return; closeIso(); await A.delTrack(); } })] };
  });
  run('merge', () => A.mergeTracks());
  A.mergeTracks = async (ids) => {
    const p = app.project; const list = (ids ? p.tracks.filter((t) => ids.includes(t.id)) : p.tracks).filter((t) => t.clips.length && !t.mute);
    if (list.length < 2) return toast('مساران');
    const pg = progressDlg(lbl('merge'));
    try {
      const pcm = await app.renderMixdown({ trackFilter: (t) => list.some((x) => x.id === t.id) });
      const id = app.addSource(uid('src'), pcm, { name: 'دمج' }); const d = pcmDuration(pcm); const keep = new Set(list.map((t) => t.id));
      app.commit('دمج المسارات', (pp) => { for (const t of pp.tracks) if (keep.has(t.id)) t.mute = true; const t = newTrack(pp.tracks.length, 'دمج'); t.clips.push(newClip(id, d, 0)); pp.tracks.push(t); pp.activeTrackId = t.id; });
    } catch (e) { toast(e.message, 'error'); } finally { pg.close(); }
  };
  iso('rhythm', () => ({ cmds: () => [
    C('rhythm', 'bpm', { run: () => A.detectBpm() }),
    C('rhythm', 'grid', { run: () => A.grid(), on: () => !!app.project.grid }),
    C('rhythm', 'magnet', { run: () => A.magnet(), on: () => app.timeline.magnet !== false }),
    C('rhythm', 'tempo', { run: () => A.matchTempo() }),
    C('rhythm', 'key', { run: () => A.matchKey() }),
    C('rhythm', 'snap', { run: () => A.snapClip() })] }));
  run('moveTool', () => A.moveTool());

  // ======================= فصل =======================
  iso('separate', () => { if (!trackEnd(app.track)) return toast('لا صوت'), null; return { cmds: () => [
    C('separate', 'two', { run: () => { closeIso(); A.separate({ parts: 2 }); } }),
    C('separate', 'four', { run: () => { closeIso(); A.separate({ parts: 4 }); } }),
    C('separate', 'stems', { run: () => { closeIso(); A.importStems(); } })] }; });
  const stemLevel = (which) => () => {
    const st = app.project.tracks.filter((t) => t.stem && t.stem !== 'original' && (which === 'vocals' ? t.stem === 'vocals' : t.stem !== 'vocals'));
    if (!st.length) return toast('افصل أولًا'), null; const ids = st.map((t) => t.id);
    const label = which === 'vocals' ? 'مستوى المغني' : 'مستوى الموسيقى';
    return { cmds: () => [{ id: 'lvl', icon: TOOL_INDEX.get(which).icon, label: TOOL_INDEX.get(which).label, slider: { min: 0, max: 150, step: 1, get: () => { const t = getTrack(app.project, ids[0]); return t.mute ? 0 : Math.round(t.volume * 100); }, set: liveSet(label, (p, v) => { for (const id of ids) { const t = getTrack(p, id); t.volume = v / 100; t.mute = v === 0; } }), fmt: (v) => v + '%' } }] };
  };
  iso('vocals', stemLevel('vocals')); iso('music', stemLevel('music'));
  run('keepVocals', () => A.keepVocals()); run('keepMusic', () => A.keepMusic());

  // ======================= الجزء (من القائمة السياقية) =======================
  iso('part', () => {
    const f = selClip(); if (!f) return null; const cid = f.clip.id; const cl = () => findClip(app.project, cid)?.clip; const mx = Math.max(0.1, Math.min(10, f.clip.duration / 2));
    const fade = (k) => liveSet('تلاشي الجزء', (p, v) => { const c = findClip(p, cid)?.clip; if (c) { c[k] = v; c.fadeCurve = 'equal'; } });
    return { cmds: () => [
      { id: 'pgain', icon: 'Volume2', label: 'المستوى', slider: { min: 0, max: 200, step: 1, get: () => Math.round((cl()?.gain ?? 1) * 100), set: liveSet('مستوى الجزء', (p, v) => { const c = findClip(p, cid)?.clip; if (c) c.gain = v / 100; }), fmt: (v) => v + '%' } },
      { id: 'ppan', icon: 'MoveHorizontal', label: 'توزيع', slider: { min: -1, max: 1, step: 0.05, get: () => cl()?.pan || 0, set: liveSet('توزيع الجزء', (p, v) => { const c = findClip(p, cid)?.clip; if (c) c.pan = v; }), fmt: panLabel } },
      { id: 'pin', icon: 'TrendingUp', label: 'دخول', slider: { min: 0, max: +mx.toFixed(1), step: 0.1, get: () => Math.min(mx, cl()?.fadeIn || 0), set: fade('fadeIn'), fmt: sec } },
      { id: 'pout', icon: 'TrendingDown', label: 'خروج', slider: { min: 0, max: +mx.toFixed(1), step: 0.1, get: () => Math.min(mx, cl()?.fadeOut || 0), set: fade('fadeOut'), fmt: sec } },
      { id: 'pmute', icon: 'VolumeX', label: 'كتم', run: () => A.partMute(), on: () => !!cl()?.mute },
      { id: 'pspeed', icon: 'Gauge', label: 'سرعة', run: () => { closeIso(); state.selection = [f.clip.start, clipEnd(f.clip)]; app.runTool('speed'); } }] };
  });

  // ======================= الكل: الأوامر على كل المسارات =======================
  app.moveClipIndex = (dir) => A.partMove(dir);
  return T;
}
export { sortClips, reorderClips, refreshIso };
