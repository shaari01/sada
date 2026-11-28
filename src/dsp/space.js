// فضاء: التموج بين السماعتين (Auto-Pan) واتساع الصوت (Stereo Width).
import { panGains } from '../core/mix.js';

const stereo = (pcm) => (pcm.channels.length >= 2 ? pcm.channels : [pcm.channels[0], pcm.channels[0]]);
/** auto-pan: the sound travels left↔right. rate in Hz, depth 0…1, start phase in cycles (0 starts centred going right) */
export function autoPan(pcm, { rate = 0.5, depth = 0.8, phase = 0, shape = 'sine' } = {}) {
  const [L, R] = stereo(pcm), n = L.length, sr = pcm.sampleRate; const oL = new Float32Array(n), oR = new Float32Array(n);
  const tri = (x) => { const f = x - Math.floor(x); return f < 0.25 ? f * 4 : f < 0.75 ? 2 - f * 4 : f * 4 - 4; };
  for (let i = 0; i < n; i++) {
    const ph = phase + (rate * i) / sr; const p = depth * (shape === 'triangle' ? tri(ph) : Math.sin(2 * Math.PI * ph));
    const [gl, gr] = panGains(p); const m = (L[i] + R[i]) * 0.5, s = (L[i] - R[i]) * 0.5;
    // pan the mid (keeps any stereo side content in place)
    oL[i] = (m * gl + s); oR[i] = (m * gr - s);
  }
  return { sampleRate: sr, channels: [oL, oR] };
}
/** stereo width: 0 = mono, 1 = unchanged, 2 = twice as wide (mid/side) */
export function stereoWidth(pcm, width = 1) {
  const [L, R] = stereo(pcm), n = L.length; const oL = new Float32Array(n), oR = new Float32Array(n);
  const comp = width > 1 ? 1 / Math.sqrt(1 + (width - 1) * 0.5) : 1; // keep loudness in check when widening
  for (let i = 0; i < n; i++) { const m = (L[i] + R[i]) * 0.5, s = (L[i] - R[i]) * 0.5 * width; oL[i] = (m + s) * comp; oR[i] = (m - s) * comp; }
  return { sampleRate: pcm.sampleRate, channels: [oL, oR] };
}
/** how different the two channels are: 0 = mono … 1 = fully different (used to warn that width needs stereo) */
export function sideRatio(pcm) {
  const [L, R] = stereo(pcm); let m = 0, s = 0; for (let i = 0; i < L.length; i += 7) { m += (L[i] + R[i]) ** 2; s += (L[i] - R[i]) ** 2; }
  return m + s > 0 ? s / (m + s) : 0;
}
