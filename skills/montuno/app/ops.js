// Claude's edits: a list of small changes, checked and applied together to the newest version of the timeline.
const { clean } = require('./making.js');
const NUM = ['start', 'dur', 'in', 'x', 'y', 'size', 'scale', 'volume', 'fadeIn', 'fadeOut', 'motionDur', 'transDur', 'leading', 'spacing', 'radius'];
const ONE = { fit: ['cover', 'contain', 'original'], align: ['left', 'center'], anim: ['none', 'rise', 'highlight'], drift: ['in', 'out'],
  motionIn: ['fade', 'up', 'down', 'left', 'right', 'zoom', 'pop'], motionOut: ['fade', 'up', 'down', 'left', 'right', 'zoom', 'pop'], trans: ['dissolve', 'left', 'up', 'push', 'zoom', 'black'] };
const FLAG = ['bg', 'shadow', 'italic', 'accentItalic', 'dip', 'wrap'], COLOR = ['color', 'accent', 'bgColor', 'badgeColor'], REST = ['id', 'track', 'media', 'label', 'text', 'font', 'weight', 'badge', 'times', 'making'];
const FONTS = ['', 'Archivo', 'Archivo Wide', 'Archivo Narrow', 'DM Serif Display', 'Figtree', 'Poppins', 'Playfair Display', 'Tiro Devanagari Hindi'];
const KNOWN = [...NUM, ...Object.keys(ONE), ...FLAG, ...COLOR, ...REST];
// says no to a value the editor cannot draw, instead of keeping it and failing at the export
function props(o, notes) {
  for (const [k, v] of Object.entries(o)) { if (v === null) continue;
    if (!KNOWN.includes(k)) throw Error(`there is no setting "${k}". Settings: ${KNOWN.join(', ')}`);
    if (NUM.includes(k) && !Number.isFinite(v)) throw Error(`${k} must be a number, not ${JSON.stringify(v)}`);
    if (ONE[k] && v !== '' && !ONE[k].includes(v)) throw Error(`${k} must be one of ${ONE[k].join(', ')}, not ${JSON.stringify(v)}`);
    if (FLAG.includes(k) && typeof v !== 'boolean') throw Error(`${k} must be true or false`);
    if (COLOR.includes(k) && v !== '' && !/^#[0-9a-f]{6}$/i.test(v)) throw Error(`${k} must be a colour like #ff8a3d, not ${JSON.stringify(v)}`);
    if (k === 'font' && !FONTS.includes(v)) notes.push(`"${v}" is not one of the editor's fonts, so it only shows if it is installed on this computer`); }
}
const clone = o => JSON.parse(JSON.stringify(o)), near = 0.001;
function apply(project, ops, media) {
  if (!Array.isArray(ops) || !ops.length) throw Error('ops must be a list with at least one change');
  const p = clone(project), touched = new Set(), notes = [], fr = t => Math.round(t * p.fps) / p.fps, end = c => c.start + c.dur;
  const used = new Set([...p.clips, ...p.tracks].map(x => x.id)), id = pre => { let i = 1; while (used.has(pre + i)) i++; used.add(pre + i); return pre + i; };
  const track = k => { const t = p.tracks.find(t => t.id === k) || p.tracks.find(t => t.name.toLowerCase() === String(k).toLowerCase()); if (!t) throw Error(`no track "${k}"`); return t; };
  const clip = k => { const c = p.clips.find(c => c.id === k); if (!c) throw Error(`no clip "${k}"`); return c; };
  const free = c => { const t = track(c.track); if (t.lock) throw Error(`track "${t.name}" is locked by the user`); return c; };
  const tidy = c => { c.start = fr(c.start); c.dur = Math.max(1 / p.fps, fr(c.dur)); touched.add(c.id); };
  // a scene that is still being made (making.js). Made again, only pictures newer than the version in use count
  const make = c => { if (c.making) { c.making = clean(c.making, c, track(c.track).kind, media(c.media)?.placed); c.media ??= ''; c.label ||= c.media ? '' : (c.making.file || '').split(/[\\/]/).pop().replace(/\.\w+$/, '') || 'New scene'; if (!c.label) delete c.label; } };
  const put = (o, props) => { for (const [k, v] of Object.entries(props)) if (v === null) delete o[k]; else o[k] = v; };
  ops.forEach((op, i) => { try {
    const { do: what, ...a } = op; if (what === 'add' || what === 'set') { const { newTrack, ...o } = a; props(o, notes); }
    if (what === 'add') { const { newTrack, ...c } = a; if (newTrack) throw Error('add the track first'); c.track = track(c.track).id; if (c.id && used.has(c.id)) throw Error(`id "${c.id}" is taken`); c.id ? used.add(c.id) : c.id = id('k');
      if (!Number.isFinite(c.start) || !Number.isFinite(c.dur)) throw Error('start and dur are needed'); p.clips.push(free(c)); tidy(c); make(c); }
    else if (what === 'set') { const { id: k, ...rest } = a, c = free(clip(k)); if (rest.track !== undefined) rest.track = track(rest.track).id; put(c, rest); if (rest.media && !rest.making) delete c.making; free(c); tidy(c); if (rest.making) make(c); else if (c.making && !c.media && (c.in || 0) + c.dur > c.making.dur) c.making = { ...c.making, dur: +((c.in || 0) + c.dur).toFixed(3) }; }
    else if (what === 'split') { const c = free(clip(a.id)), t = fr(a.at); if (t <= c.start + near || t >= end(c) - near) throw Error('the split point is outside the clip');
      const r = { ...clone(c), id: a.newId && !used.has(a.newId) ? a.newId : id('k'), start: t, dur: end(c) - t, in: (c.in || 0) + t - c.start, fadeIn: 0 }; used.add(r.id); delete r.trans; delete r.motionIn; delete c.motionOut; if (c.times) { const n = t - c.start; r.times = c.times.map(x => +(x - n).toFixed(3)); }
      c.dur = t - c.start; c.fadeOut = 0; p.clips.push(r); tidy(c); tidy(r); }
    else if (what === 'remove') { const c = free(clip(a.id)), s = c.start, e = end(c), main = p.tracks.filter(t => t.kind === 'video').pop()?.id === c.track; p.clips = p.clips.filter(o => o !== c); touched.add(c.id);
      if (a.close) p.clips = p.clips.filter(o => { const t = track(o.track); if (t.lock || o.track !== c.track && !main) return true; const oe = end(o);
        if (o.start >= e - near) { o.start = fr(o.start - c.dur); return true; } if (oe <= s + near || t.kind === 'audio') return true; // music keeps playing
        if (o.start >= s - near && oe <= e + near) return false; if (o.start < s && oe > e) o.dur -= c.dur; else if (o.start < s) o.dur = s - o.start; else { o.in = (o.in || 0) + e - o.start; o.start = s; o.dur = oe - e; } return true; }); }
    else if (what === 'track' && a.remove) { const t = track(a.id); if (t.lock) throw Error(`track "${t.name}" is locked by the user`); if (p.clips.some(c => c.track === t.id)) throw Error(`track "${t.name}" still has clips`); p.tracks = p.tracks.filter(x => x !== t); }
    else if (what === 'track') { if (a.id) put(p.tracks.find(t => t.id === a.id) || (() => { throw Error(`no track "${a.id}"`); })(), Object.fromEntries(['name', 'off', 'voice'].filter(k => k in a).map(k => [k, a[k]])));
      else { if (!['text', 'video', 'audio'].includes(a.kind) || !a.name) throw Error('a new track needs a name and a kind: text, video or audio'); if (p.tracks.some(t => t.name.toLowerCase() === a.name.toLowerCase())) throw Error(`there already is a track "${a.name}"`);
        const at = a.above ? p.tracks.indexOf(track(a.above)) : a.kind === 'audio' ? p.tracks.length : 0; p.tracks.splice(at, 0, { id: id('t'), name: a.name, kind: a.kind }); } }
    else if (what === 'frame') { if (a.fps && a.fps !== p.fps) throw Error(`the frame rate stays ${p.fps}: it cannot be changed once a video exists`); for (const k of ['width', 'height']) if (a[k]) p[k] = a[k]; }
    else throw Error(`unknown change "${what}": use add, set, split, remove, track or frame`);
  } catch (e) { throw Error(`change ${i + 1}: ${e.message}`); } });
  for (const c of p.clips) if (touched.has(c.id)) {
    const t = track(c.track); if (t.kind === 'text' && !c.accent && /\*[^\s*](?:[^*\n]*[^\s*])?\*/.test(c.text || '')) c.accent = '#ffb23e'; // *words* need a colour, or the stars would show
    if (t.kind !== 'text' && (c.media || !c.making)) { const m = media(c.media); if (!m) throw Error(c.media ? `clip ${c.id}: there is no file "${c.media}" in this video` : `clip ${c.id}: it needs "media", or "making" while its file is still being made`); if (m.status === 'error') throw Error(`clip ${c.id}: "${c.media}" could not be read, so it cannot be used`);
      if ((m.kind === 'audio') !== (t.kind === 'audio')) throw Error(`clip ${c.id}: "${c.media}" does not belong on a ${t.kind} track`);
      if (m.duration && (c.in || 0) + c.dur > m.duration + 0.05) throw Error(`clip ${c.id}: runs past the end of "${c.media}", which is ${m.duration.toFixed(2)} s long`); }
    const o = p.clips.find(o => o !== c && o.track === c.track && o.start < end(c) - near && end(o) > c.start + near);
    if (o) throw Error(`clips ${c.id} (${c.start.toFixed(2)}-${end(c).toFixed(2)}) and ${o.id} (${o.start.toFixed(2)}-${end(o).toFixed(2)}) overlap on "${t.name}": move or trim one, or use another track`);
  }
  return { project: p, touched: [...touched], notes: [...new Set(notes)] };
}
module.exports = { apply };
