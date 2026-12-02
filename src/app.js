// Shared application context used by all tool modules.
import { state, commit, emit, addSource, getSource, onChange, undo } from './storage/store.js';
import { Player, decodeFile, renderProject } from './audio/engine.js';
import { activeTrack, trackEnd, replaceRange, projectDuration, findClip, clipEnd, shiftMarkers } from './core/project.js';
import { renderTrack } from './core/mix.js';
import { pcmDuration } from './core/pcm.js';
import { uid } from './core/ids.js';
import { toast, progressDlg } from './ui/dom.js';

export const app = {
  state, commit, emit, addSource, getSource, onChange, toast,
  tabs: [], tabTools: new Map(),
  player: new Player(() => state.project, (id) => getSource(id)),
  get project() { return state.project; },
  get track() { return activeTrack(state.project); },
  /** register a toolbar tab; tools() returns an array of button descriptors */
  tab(id, label, tools, order = 50) { this.tabs.push({ id, label, order }); this.tabs.sort((a, b) => a.order - b.order); this.tabTools.set(id, tools); },
  /** current working range on the active track: selection, else selected clip, else whole track */
  range({ allowWhole = true } = {}) {
    const s = state.selection; const end = this.allTracks ? projectDuration(state.project) : trackEnd(this.track);
    // a selection that runs past the end of the audio (e.g. after an undo) is clipped to the audio
    if (s && Math.min(s[1], end) - s[0] > 0.005) return { a: s[0], b: Math.min(s[1], end), kind: 'selection' };
    if (state.selectedClipId) { const f = findClip(state.project, state.selectedClipId); if (f && f.track.id === state.project.activeTrackId) return { a: f.clip.start, b: clipEnd(f.clip), kind: 'clip' }; }
    if (!allowWhole) return null;
    const e = end; return e > 0 ? { a: 0, b: e, kind: 'track' } : null;
  },
  renderRange(a, b, track = this.track) { return renderTrack(track, a, b, getSource, state.project.sampleRate, { channels: 2 }); },
  /** Process [range] of the active track through fn(pcm) → pcm, replacing it (length may change). */
  async processRange(label, fn, { range = this.range(), progressTitle } = {}) {
    if (!range) { toast('لا يوجد صوت في هذا المسار', 'error'); return null; }
    const pg = progressTitle ? progressDlg(progressTitle) : null;
    try {
      const input = this.renderRange(range.a, range.b);
      const out = await fn(input, (p) => pg?.set(p));
      if (!out) return null;
      const id = addSource(uid('src'), out, { name: label });
      const nd = pcmDuration(out), trackId = state.project.activeTrackId;
      // «الكل»: يُعالج كل مسار آخر فيه صوت في النطاق نفسه بالمعالجة نفسها
      const more = [];
      if (this.allTracks) for (const t of state.project.tracks) {
        if (t.id === trackId || !t.clips.some((c) => c.start < range.b && clipEnd(c) > range.a)) continue;
        const o = await fn(this.renderRange(range.a, range.b, t), () => {});
        if (o) more.push([t.id, addSource(uid('src'), o, { name: label }), pcmDuration(o)]);
      }
      commit(label, (p) => {
        const tr = p.tracks.find((t) => t.id === trackId);
        replaceRange(tr, range.a, range.b, id, nd);
        for (const [tid, sid, d] of more) replaceRange(p.tracks.find((t) => t.id === tid), range.a, range.b, sid, d);
        if (p.tracks.length === 1 && Math.abs(nd - (range.b - range.a)) > 1e-3) shiftMarkers(p, range.b, nd - (range.b - range.a), range.a + nd, range.b);
      });
      state.selection = [range.a, range.a + nd]; state.selectedClipId = null;
      emit('selection');
      return out;
    } catch (e) { console.error(e); toast('تعذّر التنفيذ: ' + e.message, 'error', 5000); return null; }
    finally { pg?.close(); }
  },
  async importFiles(files, { newTrack = false, at = null } = {}) {
    const { importFiles } = await import('./tools/files.js');
    return importFiles(this, files, { newTrack, at });
  },
  decodeFile, projectDuration: () => projectDuration(state.project),
  renderMixdown(opts = {}) { return renderProject(state.project, getSource, opts); },
  undoSilent() { undo(); state.redo.pop(); },
  stopPlayback() { this.player.stop(); },
};
window.sada = app; // handy for debugging & automated browser tests
