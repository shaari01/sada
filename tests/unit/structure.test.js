import { describe, it, expect } from 'vitest';
import { findSilences, silenceCuts, detectRepeats } from '../../src/dsp/structure.js';

const sr = 22050;
const tone = (f, s) => Float32Array.from({ length: Math.round(s * sr) }, (_, i) => 0.5 * Math.sin(2 * Math.PI * f * i / sr));
const cat = (...xs) => { const n = xs.reduce((m, x) => m + x.length, 0), o = new Float32Array(n); let p = 0; for (const x of xs) { o.set(x, p); p += x.length; } return o; };

describe('structure', () => {
  it('finds long silences only', () => {
    const x = cat(tone(440, 1), new Float32Array(sr * 1.5), tone(440, 1), new Float32Array(sr * 0.3), tone(440, 1));
    const s = findSilences(x, sr, { minDur: 0.8 });
    expect(s.length).toBe(1); expect(s[0][0]).toBeCloseTo(1, 1); expect(s[0][1]).toBeCloseTo(2.5, 1);
    const cuts = silenceCuts(s, 0.4); expect(cuts[0][1] - cuts[0][0]).toBeCloseTo(1.1, 1);
  });
  it('detects a repeated melody', () => {
    const melody = (notes) => cat(...notes.map((f) => tone(f, 0.75)));
    const A = melody([262, 330, 392, 523, 494, 440, 392, 349, 330, 294]); // 7.5 s
    const B = melody([196, 220, 247, 175, 165, 147, 185, 208]); // 6 s different
    const x = cat(A, B, A, melody([311, 370, 415, 466]));
    const r = detectRepeats(x, sr, { minLen: 5 });
    expect(r.length).toBeGreaterThan(0);
    const best = r.find((p) => Math.abs(p.b[0] - 13.5) < 1.5);
    expect(best).toBeTruthy(); expect(best.a[0]).toBeLessThan(1.5); expect(best.b[1] - best.b[0]).toBeGreaterThan(5);
  });
});
