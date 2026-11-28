import { describe, it, expect } from 'vitest';
import { autoPan, stereoWidth, sideRatio } from '../../src/dsp/space.js';
import { panGains, renderTrack } from '../../src/core/mix.js';
const sr = 8000; const tone = (n) => Float32Array.from({ length: n }, (_, i) => Math.sin(i / 3));
describe('space', () => {
  it('pan gains', () => { expect(panGains(0)).toEqual([1, 1]); const [l, r] = panGains(-1); expect(l).toBeCloseTo(1); expect(r).toBeCloseTo(0); });
  it('auto-pan moves the sound left and right', () => {
    const x = tone(sr * 2); const o = autoPan({ sampleRate: sr, channels: [x, x] }, { rate: 1, depth: 1 });
    const e = (c, a, b) => { let s = 0; for (let i = a; i < b; i++) s += c[i] * c[i]; return s; };
    expect(e(o.channels[1], 1800, 2200)).toBeGreaterThan(e(o.channels[0], 1800, 2200) * 5); // quarter cycle → right
    expect(e(o.channels[0], 5800, 6200)).toBeGreaterThan(e(o.channels[1], 5800, 6200) * 5); // three quarters → left
  });
  it('width 0 makes mono, side ratio detects mono', () => {
    const L = tone(1000), R = Float32Array.from({ length: 1000 }, (_, i) => Math.cos(i / 5));
    const m = stereoWidth({ sampleRate: sr, channels: [L, R] }, 0); expect(sideRatio(m)).toBeLessThan(1e-9);
    expect(sideRatio({ sampleRate: sr, channels: [L, R] })).toBeGreaterThan(0.1);
  });
  it('muted clips are silent and clip pan applies', () => {
    const src = { sampleRate: sr, channels: [tone(sr)] }; const get = () => src;
    const tr = { clips: [{ id: 'a', sourceId: 's', offset: 0, duration: 1, start: 0, gain: 1, fadeIn: 0, fadeOut: 0, pan: 1 }, { id: 'b', sourceId: 's', offset: 0, duration: 1, start: 1, gain: 1, fadeIn: 0, fadeOut: 0, mute: true }], envelope: [], volume: 1, pan: 0 };
    const o = renderTrack(tr, 0, 2, get, sr);
    let l = 0, r = 0, m = 0; for (let i = 0; i < sr; i++) { l += Math.abs(o.channels[0][i]); r += Math.abs(o.channels[1][i]); m += Math.abs(o.channels[0][sr + i]) + Math.abs(o.channels[1][sr + i]); }
    expect(l).toBeLessThan(1e-6); expect(r).toBeGreaterThan(100); expect(m).toBe(0);
  });
});
