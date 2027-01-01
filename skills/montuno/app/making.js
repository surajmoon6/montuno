// Scenes that are still being made. A clip with `making` holds its place on the timeline while a renderer works: the editor follows
// the pictures the renderer saves (any program: Blender, a browser, Python), shows them as they arrive, and swaps in the finished file by itself.
//   making: { frames: ["/test/a1_%04d.png", "/frames/a1/%04d.png"], file: "/out/a1.mp4", fps?, first? }, or true for just the name
// `key`, `dur` and `start` (and `since`, when a scene is made again) are added here. A clip without a file yet has media "".
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawn } = require('child_process'), { cleanName } = require('./shared.js');
const PIC = /\.(png|jpe?g|webp|tiff?|bmp|exr|tga)$/i, FILE = { video: /\.(mp4|mov|m4v|webm|mkv|png|jpe?g|webp)$/i, audio: /\.(mp3|wav|m4a|aac|ogg|flac)$/i }, r3 = x => +x.toFixed(3);
const full = (p, what) => {
  if (typeof p !== 'string' || !p.trim()) throw Error(`${what} must be a path`);
  if (/^~[\\/]/.test(p)) p = path.join(os.homedir(), p.slice(2));
  if (!path.isAbsolute(p)) throw Error(`"${p}" must be a full path`);
  return path.normalize(p);
};
function clean(m, c, kind, since) {
  if (m === true) m = {}; if (!m || typeof m !== 'object' || Array.isArray(m)) throw Error('making must look like {"frames": ["/folder/%04d.png"], "file": "/folder/scene.mp4"}, or true');
  const odd = Object.keys(m).find(k => !['frames', 'file', 'fps', 'first', 'key', 'dur', 'start', 'since'].includes(k)); if (odd) throw Error(`making has no "${odd}". It takes frames, file, fps and first`);
  if (kind === 'text') throw Error('words cannot be "making": add them as a text clip');
  const o = { frames: [m.frames ?? []].flat().map(p => full(p, 'frames')) };
  if (o.frames.length > 6) throw Error('frames can have up to 6 places');
  const folder = p => /[\\/]$/.test(p) || (() => { try { return fs.statSync(p).isDirectory(); } catch { return false; } })();
  for (const p of o.frames) if (path.extname(p) && !PIC.test(p) && !/[%#*]/.test(path.extname(p)) && !folder(p)) throw Error(`"${path.basename(p)}" is not a picture: frames are numbered pictures such as /folder/%04d.png`);
  if (m.file != null) { o.file = full(m.file, 'file'); if (!FILE[kind].test(o.file)) throw Error(`"${path.basename(o.file)}" cannot go on ${kind === 'audio' ? 'a sound' : 'a picture'} track`); }
  if (m.fps != null) { if (!(m.fps > 0 && m.fps <= 240)) throw Error('making.fps is the number of pictures per second'); o.fps = m.fps; }
  if (m.first != null) { if (!Number.isInteger(m.first) || m.first < 0) throw Error('making.first is the number of the first picture'); o.first = m.first; }
  o.dur = r3((c.in || 0) + c.dur); o.start = r3(c.start - (c.in || 0)); if (since) o.since = Math.round(since);
  o.key = crypto.createHash('sha1').update(JSON.stringify([o.frames, o.file, o.fps, o.first, o.since, o.frames.length || o.file ? 0 : c.id])).digest('hex').slice(0, 12);
  return o;
}

/* which pictures belong to it: %04d or #### is the picture's number, * is anything, a folder means every picture in it */
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), tailNum = n => { const m = /(\d+)\D*$/.exec(n.replace(/\.\w+$/, '')); return m ? +m[1] : NaN; };
function pattern(p) {
  const base = path.basename(p), m = /%0?\d*d|#+/.exec(base);
  if (m) { const re = new RegExp(`^${esc(base.slice(0, m.index))}(\\d+)${esc(base.slice(m.index + m[0].length))}$`); return { dir: path.dirname(p), num: n => { const x = re.exec(n); return x ? +x[1] : NaN; } }; }
  if (base.includes('*')) { const re = new RegExp(`^${base.split('*').map(esc).join('.*')}$`); return { dir: path.dirname(p), num: n => re.test(n) && PIC.test(n) ? tailNum(n) : NaN }; }
  if (PIC.test(base)) return { dir: path.dirname(p), num: n => n === base ? 0 : NaN };
  return { dir: p, num: n => PIC.test(n) && !n.startsWith('.') ? tailNum(n) : NaN };
}
// The number the first picture has. Renderers count from 0 or from 1, or go on counting from the scene before.
function zero(lo, hi, total, start) {
  if (start > 0 && (lo === start || lo === start + 1 || hi > total && lo >= start && hi <= start + total + 1)) return lo === start + 1 ? lo : start;
  return hi > total && lo > total ? lo : lo === 1 ? 1 : 0;
}

/* small copies for the page, two at a time and politely: the renderer needs the computer more */
let busy = 0; const line = [];
const pump = () => { while (busy < 2 && line.length) { busy++; line.shift()().finally(() => { busy--; pump(); }); } };
const turn = fn => new Promise((ok, no) => { line.push(() => fn().then(ok, no)); pump(); });
const run = (cmd, args) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }), out = []; let err = ''; try { os.setPriority(p.pid, 10); } catch {}
  p.stdout.on('data', b => out.push(b)); p.stderr.on('data', b => err = (err + b).slice(-400)); p.on('error', no); p.on('close', code => code ? no(Error(err || `${cmd} failed`)) : ok(Buffer.concat(out)));
});
const raw = src => [...(/\.exr$/i.test(src) ? ['-apply_trc', 'iec61966_2_1'] : []), '-i', src];
const mayBeClear = src => { if (!/\.png$/i.test(src)) return !/\.jpe?g$/i.test(src); const b = Buffer.alloc(26), f = fs.openSync(src, 'r'); try { fs.readSync(f, b, 0, 26, 0); } finally { fs.closeSync(f); } return b[25] >= 3; };
const isClear = async src => (await run('ffmpeg', ['-v', 'error', ...raw(src), '-vf', 'format=rgba,alphaextract,scale=48:48:flags=area', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])).some(v => v < 250);

const alike = (a, b) => { // the same file? by size, start and end
  try { const x = fs.statSync(a), y = fs.statSync(b); if (x.size !== y.size) return false; const n = Math.min(65536, x.size);
    return [0, x.size - n].every(at => { const [p, q] = [a, b].map(f => { const h = fs.openSync(f, 'r'), d = Buffer.alloc(n); try { fs.readSync(h, d, 0, n, at); } finally { fs.closeSync(h); } return d; }); return p.equals(q); }); } catch { return false; }
};

// o: MEDIA, CACHE, project() -> the timeline, media (Map), scan(), hand(key, media, name), send(type)
function follow(o) {
  const W = new Map(), MADE = path.join(o.CACHE, 'made.json'); let made = {}, told = null; try { made = JSON.parse(fs.readFileSync(MADE)); } catch {}
  const tell = () => { told ??= setTimeout(() => { told = null; o.send('making'); }, 250); }, small = (k, s = '') => path.join(o.CACHE, `mk-${k}${s}`), clips = () => o.project().clips.filter(c => c.making?.key);
  const wipe = k => { if (W.has(k)) return; for (const f of fs.readdirSync(o.CACHE)) if (f.startsWith(`mk-${k}`)) fs.rmSync(path.join(o.CACHE, f), { force: true }); };
  const keep = w => { w.saving ??= setTimeout(() => { w.saving = null; if (W.get(w.key) === w) try { fs.writeFileSync(small(w.key, '.json'), JSON.stringify([...w.have])); } catch {} }, 1000); };
  function begin(m, old) { // old: the same scene, now longer than planned
    const fps = m.fps || o.project().fps, w = { key: m.key, m, fps, total: Math.max(1, Math.round(m.dur * fps)), per: Math.max(1, Math.round(fps * Math.max(1 / 12, m.dur / 240))), from: m.frames.map(pattern), have: new Map(), doing: new Set(), tries: new Map(), clear: [], zero: [], marks: [], done: 0, all: 0, stage: 'wait', since: Date.now(), at: 0 };
    try { for (const [, x] of old ? old.have : JSON.parse(fs.readFileSync(small(m.key, '.json')))) if (fs.existsSync(path.join(o.CACHE, x.file))) w.have.set(Math.floor(Math.round(x.t * fps) / w.per), x); } catch {} // or from before a restart
    if (w.have.size) w.stage = 'test'; return w;
  }
  /* the pictures: about 12 for each second of video, the newest one wins */
  function look(w) {
    const now = Date.now(), best = new Map(), count = [], end = w.from.length - 1; let step = 1, sure = w.total < 6;
    w.from.forEach((p, r) => {
      let names; try { names = fs.readdirSync(p.dir); } catch { return; }
      let l = []; for (const n of names) { const i = p.num(n); if (Number.isFinite(i)) l.push({ i, src: path.join(p.dir, n) }); }
      const time = x => { if (x.mt === undefined) try { const s = fs.statSync(x.src); x.mt = s.size ? s.mtimeMs : 0; } catch { x.mt = 0; } return x.mt; };
      if (w.m.since) l = l.filter(x => time(x) > w.m.since); // made again: what is left of the first version does not count
      if (!l.length) return; l.sort((a, b) => a.i - b.i);
      const z = w.m.first ?? zero(l[0].i, l.at(-1).i, w.total, Math.round(w.m.start * w.fps)); if (w.zero[r] !== undefined && w.zero[r] !== z) for (const [s, h] of w.have) if (h.r === r) w.have.delete(s); w.zero[r] = z; l = l.filter(x => (x.i -= z) >= 0 && x.i < w.total + w.per); count[r] = l.length; if (!l.length) return;
      if (r === end) { const d = l.length > 1 ? l[1].i - l[0].i : 0; if (d > 1 && (l.length > 5 || d < 7 && l.at(-1).i + d >= w.total) && l.every((x, k) => !k || x.i - l[k - 1].i === d)) step = d; sure ||= l.length > 5 || step > 1; } // every third picture, for example. The first few do not tell yet how many there will be
      if (r === end && l.length > 1 && l.length < 13 && l.length * 4 <= w.total && l[0].i < 2 && l.at(-1).i > w.total - 3) count[r] = 0; // a few from the first to the last moment: test pictures, although no other place is named
      let last = -1; for (const x of l) { const s = Math.floor(x.i / w.per); if (s === last) continue; last = s; const b = best.get(s); if (!time(x) || b && b.mt >= x.mt) continue; best.set(s, { ...x, r }); }
    });
    const todo = [...best].filter(([s, x]) => { const h = w.have.get(s), age = now - x.mt; return !w.doing.has(s) && !(h && h.mt >= x.mt) && !(age >= 0 && age < 300) && !(w.tries.get(x.src)?.mt === x.mt && w.tries.get(x.src).n > 2); });
    // the newest one first, for "Watch live", then spread out, so that the clip fills evenly
    const order = s => s % 8 ? s % 4 ? s % 2 ? 3 : 2 : 1 : 0, top = todo.reduce((a, b) => a && a[1].mt >= b[1].mt ? a : b, null); todo.sort((a, b) => (b === top) - (a === top) || order(a[0]) - order(b[0]) || a[0] - b[0]);
    for (const [s, x] of todo.slice(0, Math.max(0, 6 - w.doing.size))) { w.doing.add(s); turn(() => shrink(w, s, x)).catch(() => { const t = w.tries.get(x.src); w.tries.set(x.src, { mt: x.mt, n: t?.mt === x.mt ? t.n + 1 : 1 }); }).finally(() => w.doing.delete(s)); }
    // how far it is: the last place in the list holds the final pictures, the ones before it are tests
    const n = count[end] || 0, all = Math.max(n, Math.ceil(w.total / step)), was = [w.stage, w.done, w.all].join();
    if (w.stage === 'in') return; // the finished file is being put in
    if (n) {
      if (n !== w.done || !['draw', 'join'].includes(w.stage)) { if (n < w.done || w.stage !== 'draw') w.marks = []; w.marks.push([now, n]); w.at = now; w.stage = 'draw'; }
      while (w.marks.length > 2 && now - w.marks[0][0] > 240e3) w.marks.shift(); w.done = n; w.all = sure ? all : 0; if (n >= all && now - w.at > 1500) w.stage = 'join';
    } else if (w.stage === 'draw') { w.stage = w.all && w.done >= w.all * .9 ? 'join' : w.have.size ? 'test' : 'wait'; w.marks = []; if (w.stage !== 'join') w.done = 0; } // all there and tidied away, or started over
    else if (w.stage === 'wait' && w.have.size) w.stage = 'test';
    if ([w.stage, w.done, w.all].join() !== was) tell();
  }
  async function shrink(w, s, x) {
    if (W.get(w.key) !== w) return; let see = false;
    if (mayBeClear(x.src)) { const c = w.clear[x.r] ??= { yes: false, n: 0 }; if (!c.yes && (c.n < 3 || c.n % 10 === 0)) c.yes = await isClear(x.src); c.n++; see = c.yes; } // see-through graphics stay see-through
    const file = `mk-${w.key}-${x.i}.${see ? 'png' : 'jpg'}`, out = path.join(o.CACHE, file), tmp = small(w.key, `-${x.i}.tmp.${see ? 'png' : 'jpg'}`);
    await run('ffmpeg', ['-v', 'error', '-xerror', '-y', ...raw(x.src), '-vf', `scale=w='min(640,iw)':h='min(640,ih)':force_original_aspect_ratio=decrease:flags=area${see ? ',format=rgba' : ''}`, '-frames:v', '1', ...(see ? [] : ['-pix_fmt', 'yuvj420p', '-q:v', '4']), tmp]);
    if (W.get(w.key) !== w) return fs.rmSync(tmp, { force: true });
    const old = w.have.get(s); fs.renameSync(tmp, out); if (old && old.file !== file) fs.rmSync(path.join(o.CACHE, old.file), { force: true });
    w.have.set(s, { t: r3(x.i / w.fps), r: x.r, mt: x.mt, file, v: Math.round(x.mt) % 1e8 }); w.at = Date.now(); if (w.stage === 'wait') w.stage = 'test'; keep(w); tell();
  }
  /* the finished file */
  async function finish(w, c) {
    let st; try { st = fs.statSync(w.m.file); } catch { w.f = w.error = ''; return; }
    const sig = `${st.size}:${st.mtimeMs}`; if (!st.isFile() || !st.size || w.bad === sig || w.m.since && st.mtimeMs <= w.m.since) return;
    if (w.f !== sig) { w.f = sig; w.fAt = Date.now(); w.error = ''; return; } // an error belongs to the file as it was
    if (Date.now() - w.fAt < (/\.(mp4|mov|m4v)$/i.test(w.m.file) ? 1200 : 3000)) return; // still being written
    const img = /\.(png|jpe?g|webp)$/i.test(w.m.file), cur = c.media && path.join(o.MEDIA, c.media); if (cur && alike(cur, w.m.file)) { w.bad = sig; return; } // the version that is already in place
    let tmp; w.busy = true; w.error = ''; try {
      if (img) await run('ffmpeg', ['-v', 'error', '-xerror', '-i', w.m.file, '-frames:v', '1', '-f', 'null', '-']);
      else if (!(+JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', w.m.file])).format?.duration > 0)) throw Error('it has no length');
      const ext = path.extname(w.m.file).toLowerCase(), stem = cleanName(c.label) || path.basename(w.m.file, path.extname(w.m.file)); let name = stem + ext;
      for (let i = 2; fs.existsSync(path.join(o.MEDIA, name)) && !alike(path.join(o.MEDIA, name), w.m.file); i++) name = `${stem} ${i}${ext}`;
      const to = path.join(o.MEDIA, name), had = fs.existsSync(to);
      if (!had) { tmp = path.join(o.CACHE, 'up-' + crypto.randomUUID()); await fs.promises.copyFile(w.m.file, tmp, fs.constants.COPYFILE_FICLONE); const z = fs.statSync(w.m.file); if (`${z.size}:${z.mtimeMs}` !== sig) return; fs.renameSync(tmp, to); }
      w.stage = 'in'; tell(); o.scan();
      let m; for (let i = 0; i < 6000; i++) { m = o.media.get(name); if (m && m.status !== 'preparing') break; await new Promise(r => setTimeout(r, 100)); }
      if (m?.status !== 'ready') { if (!had) fs.rmSync(to, { force: true }); throw Error('it could not be read'); }
      if (W.get(w.key) !== w) return; // taken off the timeline in the meantime
      for (const x of clips()) if (x.making.key === w.key && x.media && x.media !== name && Object.values(made).flat().includes(x.media)) made.old = [...new Set([...(made.old || []), x.media])]; // an earlier version of this scene
      made[w.key] = name; try { fs.writeFileSync(MADE, JSON.stringify(made)); } catch {} o.hand(w.key, m);
    } catch (e) { w.bad = sig; if (w.stage === 'in') w.stage = 'join'; w.error = String(e.message).split('\n')[0].slice(0, 160); console.error('scene file not used yet:', w.m.file, w.error); }
    finally { w.busy = false; if (tmp) fs.rmSync(tmp, { force: true }); }
  }
  function tick() {
    const l = clips(), keys = new Set(l.map(c => c.making.key)); let new1 = false;
    for (const k of [...W.keys()]) if (!keys.has(k)) { W.delete(k); setTimeout(() => { try { wipe(k); } catch {} }, 600e3).unref(); new1 = true; } // Undo may bring it back
    for (const c of l) { const w = W.get(c.making.key); if (!w || w.m.dur < c.making.dur) { W.set(c.making.key, begin(c.making, w)); new1 = true; } }
    if (new1) tell();
    for (const w of W.values()) { try { look(w); } catch (e) { console.error('scene pictures:', e.message); } if (w.m.file && !w.busy) finish(w, l.find(c => c.making.key === w.key)); const e = fault(w); if (e !== (w.told || '')) { w.told = e; tell(); } }
  }
  // pictures are still coming: the last one is not older than five times the usual pace
  const coming = w => { const a = w.marks[0], b = w.marks.at(-1); return w.stage === 'draw' && !!b && Date.now() - b[0] <= Math.max(30e3, (b[0] - a[0]) / Math.max(1, b[1] - a[1]) * 5); };
  // why the finished file is not used. While pictures go on arriving after it was written, it is no fault: the renderer is still busy with it
  const fault = w => w.error && !(coming(w) && w.marks.at(-1)[0] > w.fAt) ? w.error : '';
  const left = w => { const a = w.marks[0], b = w.marks.at(-1); if (!w.all || !coming(w) || b[1] - a[1] < 3 || b[0] - a[0] < 6000) return null; return Math.round((w.all - w.done) * (b[0] - a[0]) / (b[1] - a[1]) / 1000); };
  for (const f of fs.readdirSync(o.CACHE)) { const k = /^mk-([0-9a-f]{12})/.exec(f)?.[1]; if (k && !clips().some(c => c.making.key === k)) fs.rmSync(path.join(o.CACHE, f), { force: true }); }
  return {
    tick,
    again: k => { delete made[k]; }, // the same scene was put on the timeline once more
    // a scene that was finished stays finished: Undo does not bring its stand-in back
    done: k => { const m = made[k] && o.media.get(made[k]); return m?.status === 'ready' ? m : null; },
    old: name => !!made.old?.includes(name),
    // the scenes that have no picture at all after `ms`
    empty: ms => [...W.values()].filter(w => w.from.length && !w.have.size && !w.doing.size && Date.now() - w.since > ms),
    list: () => Object.fromEntries([...W].map(([k, w]) => [k, { stage: w.stage, done: w.done, all: w.all, left: left(w), at: w.at, gap: r3(w.per / w.fps), ...(fault(w) ? { error: fault(w) } : {}), pics: [...w.have].sort((a, b) => a[0] - b[0]).map(([, x]) => [x.t, x.file, x.v]) }])),
  };
}
module.exports = { clean, follow, pattern, zero };
