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
  /* ---------- the style of one video on another: how its words look and move, and how its scenes change ---------- */
  const TYPE = ['font', 'weight', 'italic', 'spacing', 'leading'], BOX = ['bg', 'bgColor', 'radius', 'badgeColor', 'shadow'], MOVE = ['anim', 'motionIn', 'motionOut', 'motionDur', 'fadeIn', 'fadeOut'], LOOK = [...TYPE, 'color', 'accent', 'accentItalic', ...BOX, ...MOVE];
  const hex = (h, or) => /^#[0-9a-f]{6}$/i.test(h || '') ? h : or, unit = p => Math.sqrt(p.width * p.height), kindOf = (p, id) => p.tracks.find(t => t.id === id)?.kind, isCaption = t => t.id === 'captions' || /caption|subtitle/i.test(t.name);
  const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }, light = c => lum(hex(c.color, '#ffffff')) > 0.25;
  const vivid = c => { const l = [1, 3, 5].map(i => parseInt(hex(c.color, '#ffffff').slice(i, i + 2), 16)); return Math.max(...l) - Math.min(...l) > 80; }, NONE = ['italic', 'accentItalic', 'bg', 'anim', 'motionIn', 'motionOut', 'fadeIn', 'fadeOut'], nil = v => !v || v === 'none';
  const wear = (o, l, x) => { for (const f of l) if (NONE.includes(f) && nil(o[f]) && nil(x[f])) continue; else if (x[f] === undefined) delete o[f]; else o[f] = x[f]; return o; };
  // The size at which the words fit: a rough measure, because the server cannot draw letters
  const WIDE = { 'Archivo Wide': 0.72, 'Archivo Narrow': 0.4, 'DM Serif Display': 0.5, 'Playfair Display': 0.52 };
  function fits(c, size, p) {
    const k = WIDE[c.font] || 0.57, lines = c.text.replace(/\*/g, '').split('\n').map(l => [...l].length), long = Math.max(1, ...c.text.split(/\s+/).map(w => [...w.replace(/\*/g, '')].length)), W = c.align === 'left' ? Math.max(p.width * 0.2, p.width * 0.46 - (c.x || 0)) : p.width * 0.92;
    size = Math.min(size, W / long / k); while (size > 14 && lines.reduce((n, l) => n + Math.max(1, Math.ceil(l * size * k / W)), 0) * size * (c.leading || 1.12) > p.height * 0.5) size *= 0.95;
    return Math.max(8, Math.round(size));
  }
  const tone = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex(h, '#ffffff').slice(i, i + 2), 16)), m = Math.max(r, g, b), d = m - Math.min(r, g, b); return d && 60 * (m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4); }, turn = (a, b) => { const d = Math.abs(tone(a) - tone(b)); return Math.min(d, 360 - d); };
  const wide = c => WIDE[c.font] || 0.57, starred = c => /\*/.test(c.text), apart = (a, b) => contrast(hex(a, '#ffb23e'), hex(b, '#ffffff')) >= 1.25;
  const over = l => l ? '#1a1a20' : '#ffffff'; // what light and dark words mostly stand on
  // The size of a look, as far as the words then keep to the space they had: no wider than before, and not higher
  function room(c, o, size, p) {
    const had = c.size || 90, rows = c.text.includes('\n') || [...c.text].length * had * wide(c) > p.width * 0.9;
    return Math.max(8, Math.round(Math.min(had * wide(c) / wide(o), rows ? had * (c.leading || 1.12) / (o.leading || 1.12) : had * 1.3, Math.max(had * 0.8, size))));
  }
  // Puts the look x (its sizes times k) on the words c. They keep their place and what they say. Words with nothing behind them
  // stay light or dark, whichever they were, so they can still be read; a box stays when the look has none, and so does the shadow of light words
  // (footage may be behind them). all: the user picked this look for them
  function dress(c, x, k, p, all) {
    const o = { ...c }, take = l => wear(o, l, x), star = starred(c), again = ['font', 'weight', 'italic', 'spacing'].every(f => (c[f] ?? '') === (x[f] ?? ''));
    take(TYPE); if (!all && (c.leading >= 1.25 || c.text.split('\n').length > 3)) { delete o.leading; if (c.leading !== undefined) o.leading = c.leading; } // a list stays as open as it was
    take(MOVE); if (all || x.bg || !c.bg) take(BOX); if (!all && !o.bg && !c.bg && c.shadow !== false && light(c)) wear(o, ['shadow'], c); if (c.badge && !o.badgeColor && c.badgeColor) o.badgeColor = c.badgeColor;
    if (all || x.bg || !c.bg && light(x) === light(c)) take(['color']);
    const behind = o.bg ? hex(o.bgColor, '#090707') : over(light(o)), seen = x.accent && contrast(hex(x.accent, '#ffb23e'), behind) >= 3;
    if (x.accent && (c.accent || !star) && (all || seen && (!star || apart(x.accent, o.color)))) take(['accent', 'accentItalic']);
    if (!all && seen && vivid(c) && !vivid(x) && !star && o.color === x.color) o.color = x.accent; // a line that stood out by its colour still does
    if (x.size && (all || !again)) o.size = all ? fits(o, x.size * k, p) : room(c, o, x.size * k, p); return o;
  }
  // The different ways the words of a video look, the most used first
  function looks(p, max = 6) {
    const l = new Map(); for (const c of p.clips) { if (kindOf(p, c.track) !== 'text') continue; const s = JSON.stringify([...TYPE, 'color', ...BOX, 'anim', 'motionIn'].map(f => c[f] ?? '')), g = l.get(s); if (g) { g.n++; g.size += c.size || 90; } else l.set(s, { n: 1, c, size: c.size || 90 }); }
    return [...l.values()].sort((a, b) => b.n - a.n).slice(0, max).map(({ n, c, size }) => ({ n, text: c.text.replace(/\s+/g, ' ').slice(0, 40), size: Math.round(size / n), y: c.y || 0, ...Object.fromEntries(LOOK.filter(f => c[f] !== undefined).map(f => [f, c[f]])) }));
  }
  function restyle(p, t) {
    const k = unit(p) / unit(t), track = (q, id) => q.tracks.find(x => x.id === id), touched = [], pool = t.clips.filter(c => kindOf(t, c.track) === 'text').map(c => ({ c, tr: track(t, c.track) }));
    // the look of words with the same job: on the track with the same name if there is one, then about as large, about as high in the picture, and just as light or dark
    const type = c => [c.font, c.weight].join(), near = (a, b) => Math.abs(Math.log((a.size || 90) / (b.size || 90))) < 0.12;
    const loud = c => !(c.weight < 650), letter = c => /\p{L}/u.test(c.text), marks = new Map(); for (const { c } of pool) if (c.accent && apart(c.accent, c.color)) marks.set(c.accent, (marks.get(c.accent) || 0) + (starred(c) ? 3 : 1));
    const count = new Map(); for (const { c } of pool) if (letter(c)) { const g = count.get(type(c)); if (g) g.n++; else count.set(type(c), { n: 1, c }); } const tops = [...count.values()].sort((a, b) => b.n - a.n).map(g => g.c); // its letters, the most used first
    const most = m => [...m].sort((a, b) => b[1] - a[1]).map(m => m[0]), mark = most(marks), own = c => starred(c) ? hex(c.accent) : vivid(c) ? c.color : undefined, owns = new Map(); for (const c of p.clips) if (kindOf(p, c.track) === 'text' && own(c)) owns.set(own(c), (owns.get(own(c)) || 0) + 1);
    // what stood out still does: in the look's own colour, or in the colour it had when that is another one than the video mostly uses, because then it says something (blue for cold)
    const mostly = most(owns)[0], lit = (c, x) => own(c) && turn(own(c), mostly) > 40 ? { ...x, [starred(c) ? 'accent' : 'color']: own(c) } : !starred(c) || x.accent && apart(x.accent, x.color) ? x : { ...x, accent: mark.find(a => apart(a, x.color)) || c.accent };
    // the light and the dark colour that the words of the style mostly have, for words where the chosen look only has the other one
    const ink = l => { const m = new Map(); for (const { c, tr } of pool) if (!c.bg && !vivid(c) && !isCaption(tr) && c.color && light(c) === l) m.set(c.color, (m.get(c.color) || 0) + 1); return most(m)[0]; }, inks = [ink(false), ink(true)];
    const shade = (c, x) => c.bg || x.bg || light(c) === light(x) || !inks[+light(c)] ? x : { ...x, color: inks[+light(c)], accent: mark.find(a => apart(a, inks[+light(c)]) && contrast(a, over(light(c))) >= 3) || x.accent };
    const far = (c, x, hue) => (loud(c) !== loud(x) ? 0.6 : 0) + (letter(c) && !letter(x) ? 1.2 : 0) + 1.6 * Math.abs(Math.log((c.size || 90) * unit(t) / ((x.size || 90) * unit(p)))) + Math.abs((c.y || 0) / p.height - (x.y || 0) / t.height) + (!!c.bg !== !!x.bg ? 0.8 : 0) + (!!c.badge !== !!x.badge ? 0.8 : 0) + (type(c) === type(x) ? 0 : 1) + (vivid(c) !== vivid(x) ? 0.5 : 0) + (!c.bg && !x.bg && light(c) !== light(x) ? 2 * hue : 0);
    // words that looked alike before look alike after: one choice for each way the words look, then for every clip the colours that can be read there
    const groups = [], done = new Map(); for (const c of p.clips) { const tr = track(p, c.track); if (tr.kind !== 'text' || tr.lock) continue; const s = type(c) + isCaption(tr) + !!c.bg + !!c.badge, g = groups.find(g => g.s === s && near(g.l[0], c)); if (g) g.l.push(c); else groups.push({ s, cap: isCaption(tr), l: [c] }); }
    for (const { l, cap } of groups) {
      const on = new Set(l.map(c => track(p, c.track).name.toLowerCase())), all = pool.filter(x => isCaption(x.tr) === cap), same = all.filter(x => on.has(x.tr.name.toLowerCase())), from = (same.length ? same : all).map(x => x.c), least = (l, f) => l.reduce((a, b) => f(b) < f(a) ? b : a);
      if (!from.length) { for (const c of l) done.set(c.id, letters(c)); continue; }
      const wears = c => from.some(x => type(x) === type(c) && JSON.stringify(dress(c, { ...lit(c, shade(c, x)), size: 0 }, k, p)) === JSON.stringify(c)), rest = l.filter(c => !(wears(c) && done.set(c.id, { ...c }))); if (!rest.length) continue; // words that already have the style keep it
      const best = least(from, x => rest.reduce((n, c) => n + far(c, x, 0.2), 0)), kin = from.filter(x => type(x) === type(best) && near(x, best));
      for (const c of rest) done.set(c.id, dress(c, { ...lit(c, shade(c, least(kin, x => far({ ...c, size: x.size * unit(p) / unit(t) }, x, 1)))), size: best.size }, k, p));
    }
    // lines that are on the screen together keep their sizes to each other
    const px = c => c.size || 90, all = groups.filter(g => !g.cap).flatMap(g => g.l.map(c => ({ c, s: g.s, f: px(done.get(c.id)) / px(c) }))), together = (a, b) => a === b || a.s === b.s && Math.min(a.c.start + a.c.dur, b.c.start + b.c.dur) - Math.max(a.c.start, b.c.start) > 0.4 && Math.abs(Math.log(px(a.c) / px(b.c))) < 0.4;
    for (const a of all) { const f = Math.min(...all.filter(b => together(a, b)).map(b => b.f)); if (f < a.f) done.get(a.c.id).size = Math.round(px(a.c) * f); }
    function letters(c) {
      const usual = tops.find(x => wide(x) <= wide(c) * 1.1); if (!usual) return { ...c }; const { size, anim, motionIn, motionOut, motionDur, fadeIn, fadeOut } = c; return { ...dress(c, { ...c, ...Object.fromEntries(['font', 'weight', 'italic', 'spacing', 'accent', 'accentItalic'].map(f => [f, usual[f]])), size: 0 }, k, p), ...JSON.parse(JSON.stringify({ size, anim, motionIn, motionOut, motionDur, fadeIn, fadeOut })) }; // captions in a video whose style has none: only its letters, as long as they are not much wider
    }
    const main = q => q.tracks.filter(x => x.kind === 'video').pop()?.id, line = (q, on) => q.clips.filter(c => kindOf(q, c.track) === 'video' && c.track === main(q) === on && !/logo/i.test(c.label || track(q, c.track).name)).sort((a, b) => a.start - b.start), put = new Map(), set = (c, l, x) => put.set(c.id, wear(put.get(c.id) || { ...c }, l, x));
    // scenes change and move in the same rhythm: the first like the first, the second like the second, and then from the start again
    for (const on of [true, false]) { const a = line(t, on), b = line(p, on), moves = a.some(c => c.motionIn || c.motionOut || c.drift);
      b.forEach((c, i) => { if (track(p, c.track).lock) return; if (on && i && a.length > 1 && Math.abs(b[i - 1].start + b[i - 1].dur - c.start) < 0.02) set(c, ['trans', 'transDur'], a[1 + (i - 1) % (a.length - 1)]); if (moves) set(c, ['motionIn', 'motionOut', 'motionDur', 'drift'], a[i % a.length]); }); }
    const S = o => JSON.stringify(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1)), clips = p.clips.map(c => { const tr = track(p, c.track), o = tr.lock ? c : tr.kind === 'text' ? done.get(c.id) || c : put.get(c.id) || c; if (S(o) === S(c)) return c; touched.push(c.id); return o; });
    return { project: { ...p, clips }, touched };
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
  const api = { cleanName, hue, after, merge, joins, seen, tail, isVoice, speech, dipAt, dipExpr, unit, looks, dress, restyle, lum };
  if (typeof module === 'object') module.exports = api; else root.Shared = api;
})(this);
