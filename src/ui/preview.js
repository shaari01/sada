// "Live preview" bar for tool dialogs: loops the selection (≤15 s) through the tool and
// re-renders automatically whenever any control in the dialog changes.
import { h } from './dom.js';
import { icon } from './icons.js';

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#4FC3F7';
function peaks(pcm, W) {
  const ch = pcm.channels, n = ch[0].length, out = new Float32Array(W);
  for (let x = 0; x < W; x++) { const a = Math.floor((x / W) * n), b = Math.max(a + 1, Math.floor(((x + 1) / W) * n)); let m = 0; for (let i = a; i < b; i += Math.max(1, ((b - a) / 64) | 0)) for (const c of ch) { const v = Math.abs(c[i] || 0); if (v > m) m = v; } out[x] = m; }
  return out;
}
/** isolation-page hero: the whole track faded with the range highlighted, and the part alone as a big waveform */
function makeHero(app, range) {
  const ctxCv = h('canvas', { class: 'iso-ctx', 'aria-hidden': 'true' }), big = h('canvas', { class: 'iso-wave', 'data-testid': 'iso-wave' });
  const wrap = h('div', { class: 'iso-hero-in' }, ctxCv, big);
  let pcm = null, raf = 0;
  const fit = (c) => { const dpr = devicePixelRatio || 1, r = c.getBoundingClientRect(); c.width = Math.max(1, r.width * dpr); c.height = Math.max(1, r.height * dpr); return [c.getContext('2d'), c.width, c.height, dpr]; };
  function drawCtx() {
    const [g, W, H] = fit(ctxCv); if (W < 2) return;
    const end = Math.max(range.b, app.projectDuration?.() || range.b) || 1;
    let full = null; try { full = app.renderRange(0, Math.min(end, 600)); } catch {}
    g.clearRect(0, 0, W, H);
    const xa = (range.a / end) * W, xb = (range.b / end) * W;
    g.fillStyle = css('--accent') + '33'; g.fillRect(xa, 0, Math.max(2, xb - xa), H);
    if (full) { const pk = peaks(full, W); for (let x = 0; x < W; x++) { const inR = x >= xa && x <= xb; g.fillStyle = inR ? css('--accent') : css('--muted') + '66'; const a = pk[x] * H * 0.48; g.fillRect(x, H / 2 - a, 1, Math.max(1, a * 2)); } }
  }
  function drawBig() {
    const [g, W, H, dpr] = fit(big); if (W < 2) return;
    g.clearRect(0, 0, W, H); g.fillStyle = css('--line'); g.fillRect(0, H / 2, W, 1);
    if (pcm) { const pk = peaks(pcm, W); g.fillStyle = css('--accent'); for (let x = 0; x < W; x++) { const a = Math.min(1, pk[x]) * H * 0.46; g.fillRect(x, H / 2 - a, 1, Math.max(1, a * 2)); } }
    const pl = app.player; if (pl.playing && pl.preview && pl.previewDur) { const x = ((pl.position() % pl.previewDur) / pl.previewDur) * W; g.fillStyle = css('--cursor'); g.fillRect(x - dpr, 0, 2 * dpr, H); }
  }
  const loop = () => { drawBig(); raf = requestAnimationFrame(loop); };
  wrap.setPCM = (p) => { pcm = p; drawBig(); };
  wrap.start = () => { requestAnimationFrame(() => { drawCtx(); drawBig(); }); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); };
  wrap.stop = () => cancelAnimationFrame(raf);
  return wrap;
}

const clonePCM = (p) => ({ sampleRate: p.sampleRate, channels: p.channels.map((c) => c.slice()) });

export function livePreview(app, { range, process, maxSec = 15, autoStart = true, source }) {
  let on = false, base = null, timer = null, gen = 0;
  const label = h('span', {}, 'معاينة');
  const btn = h('button', { type: 'button', class: 'btn preview-btn', 'data-testid': 'preview' }, icon('Play', 18), label);
  const status = h('span', { class: 'note' }, 'استمع للنتيجة قبل الاعتماد؛ تتحدث تلقائيًا مع كل تغيير.');
  const ui = () => { btn.replaceChildren(icon(on ? 'Pause' : 'Play', 18), h('span', {}, on ? 'إيقاف المعاينة' : 'معاينة')); btn.classList.toggle('on', on); };
  async function run() {
    if (!on) return; const my = ++gen;
    status.textContent = 'جارٍ تجهيز المعاينة…';
    try {
      if (!base) base = source ? await source() : app.renderRange(range.a, Math.min(range.b, range.a + maxSec));
      const out = await process(clonePCM(base));
      if (!on || my !== gen || !out) return;
      const pos = app.player.playing && app.player.preview ? app.player.position() : 0;
      const dur = out.channels[0].length / out.sampleRate;
      app.player.playPCM(out, null, { loop: true, offset: dur > 0 ? pos % dur : 0 }); hero.setPCM(out);
      status.textContent = `تُعزف المعاينة بتكرار (${dur.toFixed(1)} ث)${range.b - range.a > maxSec ? ' — أول ' + maxSec + ' ثانية من النطاق' : ''}`;
    } catch (e) { status.textContent = 'تعذّرت المعاينة: ' + e.message; }
  }
  btn.onclick = () => { on = !on; ui(); if (on) run(); else { gen++; app.player.stop(); status.textContent = 'المعاينة متوقفة.'; } };
  const el = h('div', { class: 'preview-bar' }, btn, status);
  const hero = makeHero(app, range); el.hero = hero;
  el.attach = (container) => {
    const kick = () => { if (!on) return; clearTimeout(timer); timer = setTimeout(run, 280); };
    for (const ev of ['input', 'click', 'pointerup', 'keyup']) container.addEventListener(ev, (e) => { if (e.target.closest('.preview-btn')) return; kick(); });
    hero.start();
    if (autoStart) { on = true; ui(); run(); }
  };
  el.stop = () => { on = false; gen++; clearTimeout(timer); hero.stop(); app.player.stop(); };
  ui();
  return el;
}
