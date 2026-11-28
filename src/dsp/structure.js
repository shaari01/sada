// بنية الأغنية: كشف السكتات، وكشف الأجزاء المتكررة (تشابه الكروما الذاتي).
import { stft } from './fft.js';

/** silent regions [[a, b], …] in seconds: RMS below (peak × thresholdDb) for at least minDur */
export function findSilences(mono, sr, { thresholdDb = -40, minDur = 0.8, win = 0.02 } = {}) {
  const w = Math.max(1, Math.round(win * sr)), n = Math.floor(mono.length / w);
  let peak = 0; for (let i = 0; i < mono.length; i++) { const v = Math.abs(mono[i]); if (v > peak) peak = v; }
  if (!peak) return mono.length ? [[0, mono.length / sr]] : [];
  const thr = peak * Math.pow(10, thresholdDb / 20); const out = []; let start = -1;
  for (let f = 0; f <= n; f++) {
    let quiet = false;
    if (f < n) { let e = 0; for (let i = f * w; i < (f + 1) * w; i++) e += mono[i] * mono[i]; quiet = Math.sqrt(e / w) < thr; }
    if (quiet && start < 0) start = f;
    if ((!quiet || f === n) && start >= 0) { const a = (start * w) / sr, b = Math.min(mono.length / sr, ((f === n && quiet ? n : f) * w) / sr); if (b - a >= minDur) out.push([a, b]); start = -1; }
  }
  return out;
}

/** given silences, the cut list that keeps `keep` seconds of silence (half on each side) — used by «حذف السكتات» */
export function silenceCuts(silences, keep = 0.3) {
  return silences.map(([a, b]) => [a + keep / 2, b - keep / 2]).filter(([a, b]) => b - a > 0.02);
}

function decimate(mono, sr, target = 11025) {
  const k = Math.max(1, Math.floor(sr / target)); if (k === 1) return [mono, sr];
  const out = new Float32Array(Math.floor(mono.length / k));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += mono[i * k + j]; out[i] = s / k; }
  return [out, sr / k];
}
/** chroma (12) + loudness per frame of `hop` seconds */
export function chromaFrames(mono, sr, hop = 0.25) {
  const [x, r] = decimate(mono, sr); const size = 4096, h = Math.max(256, Math.round(hop * r));
  const frames = [], energy = [];
  const bins = []; for (let k = 1; k < size / 2; k++) { const fr = (k * r) / size; if (fr < 55 || fr > 2500) continue; bins.push([k, ((Math.round(69 + 12 * Math.log2(fr / 440)) % 12) + 12) % 12]); }
  // pad so the first frames are centred
  stft(x, size, h, (f, re, im) => {
    const c = new Float32Array(12); let e = 0;
    for (const [k, pc] of bins) { const m = Math.hypot(re[k], im[k]); c[pc] += m; e += m * m; }
    let nrm = 0; for (let i = 0; i < 12; i++) nrm += c[i] * c[i]; nrm = Math.sqrt(nrm) || 1;
    for (let i = 0; i < 12; i++) c[i] /= nrm;
    frames.push(c); energy.push(Math.sqrt(e));
  });
  return { frames, energy, hop: h / r, offset: size / 2 / r };
}
/**
 * Repeated sections: pairs {a:[s,e], b:[s,e], score} where b repeats a (b later).
 * Self-similarity of chroma along diagonals; runs of high similarity at least minLen seconds.
 */
export function detectRepeats(mono, sr, { minLen = 6, thr = 0.92, maxGap = 2, max = 8 } = {}) {
  const { frames, energy, hop, offset } = chromaFrames(mono, sr);
  const F = frames.length; if (F < 4) return [];
  const eMax = Math.max(...energy) || 1; const loud = energy.map((e) => e > eMax * 0.05);
  const minF = Math.max(2, Math.round(minLen / hop)); const runs = [];
  const sim = (i, j) => { const a = frames[i], b = frames[j]; let s = 0; for (let k = 0; k < 12; k++) s += a[k] * b[k]; return s; };
  for (let L = minF; L < F - minF + 1; L++) {
    let start = -1, gap = 0, sum = 0, cnt = 0;
    for (let i = 0; i + L <= F; i++) {
      const ok = i + L < F && loud[i] && loud[i + L] && sim(i, i + L) >= thr;
      if (ok) { if (start < 0) { start = i; sum = 0; cnt = 0; } gap = 0; sum += sim(i, i + L); cnt++; }
      else if (start >= 0) {
        gap++;
        if (gap > maxGap || i + L >= F) { const end = i - gap + 1; if (end - start >= minF) runs.push({ i0: start, i1: end, L, score: sum / cnt }); start = -1; gap = 0; }
      }
    }
  }
  runs.sort((x, y) => (y.i1 - y.i0) * y.score - (x.i1 - x.i0) * x.score);
  const picked = []; const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > 0.3 * Math.min(a1 - a0, b1 - b0);
  for (const r of runs) {
    const b0 = r.i0 + r.L, b1 = r.i1 + r.L;
    if (picked.some((p) => overlap(p.i0 + p.L, p.i1 + p.L, b0, b1) || overlap(p.i0, p.i1, b0, b1))) continue;
    picked.push(r); if (picked.length >= max) break;
  }
  const t = (f) => Math.max(0, +(f * hop + offset - hop / 2).toFixed(2));
  return picked.map((r) => ({ a: [t(r.i0), t(r.i1)], b: [t(r.i0 + r.L), t(r.i1 + r.L)], score: +r.score.toFixed(3) })).sort((x, y) => x.b[0] - y.b[0]);
}
