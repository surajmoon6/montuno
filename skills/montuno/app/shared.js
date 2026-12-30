// Used by both the editor page and the server, so the preview and the export always agree.
(function (root) {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  // Two clips that touch on a video track can have a transition: `trans` and `transDur` on the second one.
  // Returns id -> { in: {type, d}, out: {type, d} }. "black" is a dip, made of two half-length fades.
  function joins(p) {
    const r = new Map(), put = (id, k, v) => r.set(id, { ...r.get(id), [k]: v });
    for (const c of p.clips) {
      if (!c.trans || p.tracks.find(t => t.id === c.track)?.kind !== 'video') continue;
      const before = p.clips.find(o => o !== c && o.track === c.track && Math.abs(o.start + o.dur - c.start) < 0.02);
      if (!before) continue;
      const v = { type: c.trans, d: Math.min(c.transDur || 0.6, c.dur * 0.9, before.dur * 0.9) };
      put(c.id, 'in', v); put(before.id, 'out', v);
    }
    return r;
  }
  // The clip as the picture shows it: a transition replaces its own fade or motion on that side.
  function seen(c, j) {
    if (!j) return c;
    const o = { ...c };
    if (j.in) { o.motionIn = ''; o.fadeIn = j.in.type === 'black' ? j.in.d / 2 : ['dissolve', 'zoom'].includes(j.in.type) ? j.in.d : 0; }
    if (j.out) { o.motionOut = ''; o.fadeOut = j.out.type === 'black' ? j.out.d / 2 : 0; }
    return o;
  }
  const tail = j => j?.out && j.out.type !== 'black' ? j.out.d : 0; // how long a clip stays visible under the next one
  // When somebody speaks: voice tracks, and video clips with sound. peaks: 25 per second, 0-100.
  const isVoice = t => !!t && (t.voice ?? /voice|narrat|speech|\bvo\b/i.test(t.name));
  function speech(p, media) {
    const l = [];
    for (const c of p.clips) {
      const t = p.tracks.find(t => t.id === c.track), m = media(c.media);
      if (!t || t.off || !m?.peaks || (c.volume ?? 1) < 0.05 || !(t.kind === 'video' || isVoice(t))) continue;
      for (let i = Math.floor((c.in || 0) * 25), n = Math.min(m.peaks.length, Math.floor(((c.in || 0) + c.dur) * 25)); i < n; i++) if (m.peaks[i] > 8) { const a = c.start + i / 25 - (c.in || 0); l.push([a, a + 0.04]); }
    }
    l.sort((a, b) => a[0] - b[0]);
    const r = []; for (const x of l) if (r.length && x[0] - r[r.length - 1][1] < 1) r[r.length - 1][1] = Math.max(r[r.length - 1][1], x[1]); else r.push([...x]);
    return r.map(x => x.map(v => +v.toFixed(2)));
  }
  const DIP = { low: 0.3, down: 0.3, up: 0.6 };
  const dipAt = (l, t) => { let k = 0; for (const [a, b] of l) if (t > a - DIP.down && t < b + DIP.up) k = Math.max(k, Math.min(clamp((t - a + DIP.down) / DIP.down), clamp((b + DIP.up - t) / DIP.up))); return 1 - (1 - DIP.low) * k; };
  const dipExpr = (l, from) => l.length ? `1-${1 - DIP.low}*` + l.map(([a, b]) => `min(clip((t-${(a - DIP.down - from).toFixed(2)})/${DIP.down},0,1),clip((${(b + DIP.up - from).toFixed(2)}-t)/${DIP.up},0,1))`).reduce((x, y) => `max(${x},${y})`) : '1';
  // Two people edit at once: keep every clip I changed since `base`, take the rest from `theirs`.
  function merge(base, mine, theirs) {
    const S = JSON.stringify, by = l => new Map(l.map(x => [x.id, x])), out = { ...theirs };
    for (const k of Object.keys(mine)) if (!['rev', 'clips', 'tracks'].includes(k) && S(mine[k]) !== S(base[k])) out[k] = mine[k];
    for (const k of ['tracks', 'clips']) {
      const b = by(base[k]), m = by(mine[k]), t = by(theirs[k]), changed = i => S(m.get(i)) !== S(b.get(i));
      const l = theirs[k].filter(x => m.has(x.id) || !b.has(x.id) || S(x) !== S(b.get(x.id))).map(x => m.has(x.id) && changed(x.id) ? m.get(x.id) : x);
      for (const x of mine[k]) if (!t.has(x.id) && (!b.has(x.id) || changed(x.id))) k === 'tracks' ? l.splice(Math.min(mine[k].indexOf(x), l.length), 0, x) : l.push(x);
      out[k] = l;
    }
    const tr = new Set(out.tracks.map(t => t.id)), B = by(base.clips), T = by(theirs.clips), hit = (a, c) => a !== c && a.track === c.track && a.start < c.start + c.dur - 0.001 && a.start + a.dur > c.start + 0.001;
    out.clips = out.clips.filter(c => tr.has(c.track)); // both moved something to the same place: the other side wins
    out.clips = out.clips.map(c => S(c) !== S(T.get(c.id)) && S(c) !== S(B.get(c.id)) && out.clips.some(o => S(o) === S(T.get(o.id)) && hit(o, c)) ? T.get(c.id) : c).filter(Boolean);
    return out;
  }
  // Saved history of a video: `base` is the timeline when recording began, each step holds the clips it changed.
  function after(s, st) {
    const gone = new Set(st.gone || []), put = new Map((st.put || []).map(c => [c.id, c])), had = new Set(s.clips.map(c => c.id));
    return { ...s, ...st.frame, tracks: st.tracks || s.tracks, clips: [...s.clips.filter(c => !gone.has(c.id)).map(c => put.get(c.id) || c), ...[...put.values()].filter(c => !had.has(c.id))] };
  }
  // One colour for each track, the same in the editor and on the home page. Captions, voice and music always keep theirs.
  const HUES = { video: ['#63d38c', '#58c4dd', '#b592ff', '#ff7d6e'], text: ['#ff9d5c', '#f59ac0', '#c9b6ff'], audio: ['#c7d64f', '#5ecfc0', '#d9a86a'] };
  function hue(t, all) {
    if (t.kind === 'text' && /caption|subtitle/i.test(t.name)) return '#ffcb4d';
    if (t.kind === 'audio') { if (isVoice(t)) return '#ff64a4'; if (/music|song/i.test(t.name)) return '#86a2ff'; }
    const l = all.filter(x => x.kind === t.kind); if (t.kind === 'video') l.reverse();
    return HUES[t.kind][Math.max(0, l.findIndex(x => x.id === t.id)) % HUES[t.kind].length];
  }
  const cleanName = n => String(n || '').replace(/[\/\\:\x00-\x1f]/g, ' ').replace(/^[.\s]+/, '').trim().slice(0, 80).trim();
  const api = { cleanName, hue, after, merge, joins, seen, tail, isVoice, speech, dipAt, dipExpr };
  if (typeof module === 'object') module.exports = api; else root.Shared = api;
})(this);
