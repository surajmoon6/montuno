// Local timeline editor server: one server, one folder per video. Needs only node and ffmpeg.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const PORT = +process.env.TIMELINE_PORT || 4777;
const os = require('os'), Shared = require('./shared.js'), { apply } = require('./ops.js'), { installed } = require('./tools.js'), U = require('./update.js'), Making = require('./making.js'), Templates = require('./templates.js'), { keyOf, copyFiles } = Templates;
// Videos live in Movies (Mac) or Videos (Windows, Linux). A folder from the first version of this editor is kept.
const VIDEOS = path.join(os.homedir(), process.platform === 'darwin' ? 'Movies' : 'Videos'), OLD = path.join(VIDEOS, 'Claude Timeline');
const HOME = process.env.TIMELINE_HOME || (fs.existsSync(OLD) ? OLD : path.join(VIDEOS, 'Montuno'));
fs.mkdirSync(HOME, { recursive: true }); const shelf = Templates(HOME); // the user's templates
const cleanName = n => Shared.cleanName(n);
// file names for exports: the video's name in any alphabet, and the time on the user's clock
const fileName = (n, extra = '') => { const d = new Date(), z = x => String(x).padStart(2, '0'); return `${(n || '').replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').trim() || 'video'}${extra}-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.mp4`; };
const timeOf = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const newestFilm = v => { const dir = path.join(HOME, v, 'exports'); try { return fs.readdirSync(dir).filter(f => /\.mp4$/i.test(f) && !f.includes(' - how it was built-')).map(f => ({ name: f, at: timeOf(path.join(dir, f)) })).sort((a, b) => b.at - a.at)[0]; } catch {} };
const listProjects = () => fs.readdirSync(HOME, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(HOME, d.name, 'project.json')))
  .map(d => { const f = path.join(HOME, d.name, 'project.json'), o = { name: d.name, changed: fs.statSync(f).mtimeMs, poster: timeOf(path.join(HOME, d.name, '.cache', 'poster.jpg')), film: newestFilm(d.name) };
    try { const p = JSON.parse(fs.readFileSync(f)); Object.assign(o, { width: p.width, height: p.height, clips: p.clips.length, making: p.clips.filter(c => c.making).length, length: Math.max(0, ...p.clips.map(c => c.start + c.dur)) }); } catch {} return o; }).sort((a, b) => b.changed - a.changed);

const KINDS = { video: /\.(mp4|mov|m4v|webm|mkv)$/i, audio: /\.(mp3|wav|m4a|aac|ogg|flac)$/i, image: /\.(png|jpe?g|webp)$/i };
const kindOf = n => Object.keys(KINDS).find(k => KINDS[k].test(n));
const MIME = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', html: 'text/html; charset=utf-8' };

const BLANK = { rev: 1, name: 'My video', width: 1080, height: 1920, fps: 30,
  tracks: [{ id: 't1', name: 'Text', kind: 'text' }, { id: 'v2', name: 'V2', kind: 'video' }, { id: 'v1', name: 'V1', kind: 'video' }, { id: 'a1', name: 'A1', kind: 'audio' }, { id: 'a2', name: 'A2', kind: 'audio' }],
  clips: [] };
function check(p) {
  const num = (v, min = -Infinity) => Number.isFinite(v) && v >= min;
  if (!p || !Array.isArray(p.tracks) || !Array.isArray(p.clips)) throw Error('tracks and clips must be lists');
  if (!num(p.width, 16) || !num(p.height, 16) || !num(p.fps, 1) || p.width % 2 || p.height % 2) throw Error('width and height must be even numbers, and fps a number');
  const tracks = new Map(p.tracks.map(t => [t.id, t])), ids = new Set();
  for (const c of p.clips) {
    const t = tracks.get(c.track);
    if (!c.id || ids.has(c.id)) throw Error(`missing or repeated clip id "${c.id}"`);
    ids.add(c.id);
    if (!t) throw Error(`clip ${c.id}: no track "${c.track}"`);
    if (!num(c.start, 0) || !num(c.dur, 0.001)) throw Error(`clip ${c.id}: bad start or dur`);
    for (const k of ['in', 'volume', 'fadeIn', 'fadeOut', 'scale', 'motionDur', 'transDur']) if (c[k] !== undefined && !num(c[k], 0)) throw Error(`clip ${c.id}: bad ${k}`);
    for (const k of ['x', 'y']) if (c[k] !== undefined && !num(c[k])) throw Error(`clip ${c.id}: bad ${k}`);
    if (t.kind === 'text') { if (typeof c.text !== 'string') throw Error(`clip ${c.id}: text missing`); if (c.size !== undefined && !num(c.size, 1)) throw Error(`clip ${c.id}: size must be a number`); if (c.times !== undefined && !(Array.isArray(c.times) && c.times.every(x => num(x)))) throw Error(`clip ${c.id}: times must be a list of seconds`); }
    else if (c.making && !c.making.key) { c.making = Making.clean(c.making, c, t.kind); c.media ??= ''; } // written straight into the file
    else if (c.making && !(typeof c.making.key === 'string' && Array.isArray(c.making.frames) && Number.isFinite(c.making.dur))) throw Error(`clip ${c.id}: bad making`);
    if (t.kind === 'text') delete c.making; else if (typeof c.media !== 'string') throw Error(`clip ${c.id}: media missing`);
  }
  return p;
}
const QUIET = +process.env.TIMELINE_QUIET || 150e3; // how long a user looks at a black picture before the chat hears about it
const run = (cmd, args, opt = {}) => new Promise((ok, no) => execFile(cmd, args, { maxBuffer: 1 << 28, ...opt }, (e, out, err) => e ? no(Error(String(err).slice(-600) || e.message)) : ok(out)));
/* ---------- http ---------- */
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const body = async req => { const b = []; for await (const c of req) b.push(c); return JSON.parse(Buffer.concat(b) || '{}'); };
function file(req, res, folder, name) {
  const full = path.join(folder, path.basename(name));
  let st; try { st = fs.statSync(full); } catch { res.writeHead(404); return res.end(); }
  const head = { 'content-type': MIME[path.extname(full).slice(1).toLowerCase()] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let a = 0, b = st.size - 1;
  if (r && (r[1] || r[2])) {
    if (r[1]) { a = +r[1]; if (r[2]) b = Math.min(b, +r[2]); } else a = Math.max(0, st.size - r[2]);
    if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    head['content-range'] = `bytes ${a}-${b}/${st.size}`;
  }
  res.writeHead(head['content-range'] ? 206 : 200, { ...head, 'content-length': b - a + 1 });
  const s = fs.createReadStream(full, { start: a, end: Math.max(a, b) }); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res);
}
/* ---------- shared by all videos: brand kit and the tools Claude can use ---------- */
const own = f => path.join(HOME, f), readOwn = (f, d) => { try { return JSON.parse(fs.readFileSync(own(f))); } catch { return d; } };
const writeOwn = (f, v) => { fs.writeFileSync(own(f) + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(own(f) + '.tmp', own(f)); };
const brandLogo = () => { try { return fs.readdirSync(own('.brand')).find(n => /^logo\.(png|jpe?g|webp)$/.test(n)); } catch { return; } };
const brand = () => ({ ...readOwn('.brand.json', {}), logo: brandLogo() || null });
function tools() { // what the chat says it has comes first: it also knows connectors, which are not files
  const said = readOwn('.tools.json', []), names = new Set(said.map(t => t.name.split(':').pop())), out = said.map(t => ({ ...t, video: true }));
  for (const t of installed()) { const n = t.name.split(':').pop(); if (names.has(n) || ['montuno', 'timeline'].includes(n)) continue; names.add(n); out.push(t); }
  return out;
}
const everyone = { res: null, heard: 0 }; // a chat that listens to all videos at once; a chat on one video goes first
/* ---------- one open video project ---------- */
const open = new Map();
function openProject(NAME) {
if (open.has(NAME)) return open.get(NAME);
const dir = n => path.join(HOME, NAME, n);
const MEDIA = dir('media'), CACHE = dir('.cache'), EXPORTS = dir('exports'), PROJECT = dir('project.json');
for (const d of [MEDIA, CACHE, EXPORTS]) fs.mkdirSync(d, { recursive: true });

/* ---------- live updates ---------- */
const clients = new Set();
const send = (type, data = {}) => { for (const r of clients) r.write(`data: ${JSON.stringify({ type, ...data })}\n\n`); };

/* ---------- project: project.json is the single source of truth ---------- */
let project, lastText = '', hist = null;
// Puts finished files in place of their stand-ins; gives the same object back when there is nothing to do.
function finished(p) {
  const got = c => c.making && making.done(c.making.key); if (!p.clips.some(got)) return p;
  return { ...p, clips: p.clips.map(c => { const m = got(c); if (!m) return c; const { making: _, ...o } = c, len = m.duration ?? Infinity; o.media = m.name; if (len - (o.in || 0) < 0.1) o.in = 0;
    if (len - (o.in || 0) < o.dur - 0.05) o.dur = Math.max(1, Math.floor((len - (o.in || 0)) * p.fps + 1e-6)) / p.fps; return o; }) };
}
const write = () => { lastText = JSON.stringify(project, null, 2); fs.writeFileSync(PROJECT + '.tmp', lastText); fs.renameSync(PROJECT + '.tmp', PROJECT); };
function readDisk() { // picks up edits made to the file outside the browser (by Claude)
  let text; try { text = fs.readFileSync(PROJECT, 'utf8'); } catch { return; }
  if (text === lastText) return;
  const first = !project; lastText = text;
  try { const p = check(JSON.parse(text));
    if (first) { p.rev = Math.max((+p.rev || 0) + 1, Math.floor(Date.now() / 1000)); project = p; return; } // opening is not an edit: the file keeps its time, and pages from before a restart notice the new number
    p.rev = project.rev + 1; project = finished(p); write(); if (hist) record('claude'); send('project', { rev: p.rev, by: 'file' }); console.log('project.json changed on disk, now rev', p.rev); }
  catch (e) { console.error('project.json rejected:', e.message); send('bad', { message: e.message }); }
}
readDisk();
if (!project) { if (fs.existsSync(PROJECT)) fs.copyFileSync(PROJECT, PROJECT + '.broken'); project = { ...structuredClone(BLANK), name: NAME }; write(); }

/* ---------- steps: every change in the order it was made, so the editor can play back how the video was built ---------- */
const STEPS = dir('steps.json'), same = (a, b) => JSON.stringify(a) === JSON.stringify(b), frameOf = p => ({ width: p.width, height: p.height, fps: p.fps }), shape = p => ({ ...frameOf(p), tracks: p.tracks, clips: p.clips });
let known = shape(project), histT = null; hist = { base: known, steps: [] };
try { const h = JSON.parse(fs.readFileSync(STEPS)), s = h.steps.reduce(Shared.after, h.base); if (Array.isArray(s.clips) && Array.isArray(s.tracks)) { hist = h; known = s; } } catch {}
function saveSteps() { clearTimeout(histT); histT = null; if (!fs.existsSync(MEDIA)) return; fs.writeFileSync(STEPS + '.tmp', JSON.stringify(hist)); fs.renameSync(STEPS + '.tmp', STEPS); }
function addStep(st) { hist.steps.push(st); if (hist.steps.length > 600) hist = { off: (hist.off || 0) + 200, base: hist.steps.slice(0, 200).reduce(Shared.after, hist.base), steps: hist.steps.slice(200) }; histT ??= setTimeout(saveSteps, 800); }
function record(by, note) { // compares with what the history already knows, so nothing is missed or counted twice
  const now = shape(project), was = new Map(known.clips.map(c => [c.id, JSON.stringify(c)])), ids = new Set(now.clips.map(c => c.id)), st = { at: Date.now(), by, put: now.clips.filter(c => JSON.stringify(c) !== was.get(c.id)) };
  const gone = known.clips.filter(c => !ids.has(c.id)).map(c => c.id); if (gone.length) st.gone = gone;
  if (!same(known.tracks, now.tracks)) st.tracks = now.tracks; if (!same(frameOf(known), frameOf(now))) st.frame = frameOf(now); if (note) st.note = String(note).slice(0, 200);
  if (!st.put.length && !st.gone && !st.tracks && !st.frame) return;
  const last = hist.steps.at(-1), key = s => s.put.map(c => c.id).sort().join(); known = now;
  // typing or dragging saves many times: one step while it is the same clips
  if (last && !last.ask && by === 'you' && last.by === 'you' && st.at - last.at < 8000 && !note && !last.note && !st.gone && !last.gone && st.put.length && key(st) === key(last)) { Object.assign(last, st, last.tracks && !st.tracks ? { tracks: last.tracks } : {}); histT ??= setTimeout(saveSteps, 800); return; }
  addStep(st);
}
if (fs.existsSync(STEPS)) record('claude'); // changed while the editor was closed

/* ---------- media: preview copies, thumbnails, waveforms ---------- */
const media = new Map();
let queue = Promise.resolve();
function scan() {
  const seen = new Set(); let changed = false;
  for (const name of fs.readdirSync(MEDIA)) {
    const kind = kindOf(name); if (!kind || name.startsWith('.')) continue;
    let st; try { st = fs.statSync(path.join(MEDIA, name)); } catch { continue; }
    seen.add(name);
    const key = keyOf(name, st);
    if (media.get(name)?.key === key) continue;
    const m = { name, kind, key, added: Math.round(st.birthtimeMs), placed: Math.round(st.ctimeMs), status: 'preparing' };
    media.set(name, m); changed = true;
    queue = queue.then(() => prepare(m)).catch(e => { m.status = 'error'; m.error = e.message; console.error(name, e.message); }).then(() => send('media'));
  }
  for (const n of media.keys()) if (!seen.has(n)) { media.delete(n); changed = true; }
  if (changed) send('media');
}
async function prepare(m) {
  const src = path.join(MEDIA, m.name), base = path.join(CACHE, m.key), saved = base + '.json';
  if (fs.existsSync(saved)) return Object.assign(m, JSON.parse(fs.readFileSync(saved)));
  const info = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', src]));
  const v = info.streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (m.kind === 'image') await run('ffmpeg', ['-v', 'error', '-xerror', '-i', src, '-frames:v', '1', '-f', 'null', '-']); // a damaged picture fails here, not in the finished video
  const r = { status: 'ready', duration: m.kind === 'image' ? null : +info.format.duration, hasAudio: m.kind !== 'image' && info.streams.some(s => s.codec_type === 'audio') };
  if (m.kind !== 'audio' && v) { r.w = v.width; r.h = v.height; if (Math.abs(v.side_data_list?.find(x => x.rotation)?.rotation || 0) % 180 === 90) [r.w, r.h] = [r.h, r.w]; }
  if (m.kind === 'video') {
    if (!v) throw Error('no video in this file');
    r.duration = Math.min(r.duration, +v.duration || Infinity);
    // Clips with a see-through background (rendered graphics) keep it: VP9 alpha in the preview, original in the export.
    const vpAlpha = v.tags?.alpha_mode === '1' || v.tags?.ALPHA_MODE === '1', alpha = vpAlpha || /yuva|rgba|argb|bgra|abgr|gbrap/.test(v.pix_fmt);
    if (vpAlpha) r.decoder = v.codec_name === 'vp8' ? 'libvpx' : 'libvpx-vp9';
    r.proxy = m.key + (alpha ? '.webm' : '.mp4');
    const proxy = path.join(CACHE, r.proxy);
    if (alpha) await run('ffmpeg', ['-v', 'error', '-y', ...(r.decoder ? ['-c:v', r.decoder] : []), '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',format=yuva420p", '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-b:v', '0', '-crf', '32', '-g', '15', '-auto-alt-ref', '0', '-c:a', 'libopus', proxy]);
    else await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-g', '12', '-c:a', 'aac', '-ac', '2', '-movflags', '+faststart', proxy]);
    r.thumbs = Math.max(1, Math.min(60, Math.ceil(r.duration)));
    await run('ffmpeg', ['-v', 'error', '-y', '-i', proxy, '-vf', `fps=${r.thumbs / r.duration},scale=-2:80,tile=${r.thumbs}x1`, '-frames:v', '1', base + '.jpg']);
  }
  if (r.hasAudio) {
    const pcm = await run('ffmpeg', ['-v', 'error', '-i', src, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { encoding: 'buffer' });
    r.peaks = [];
    for (let i = 0; i + 1 < pcm.length; i += 640) { let hi = 0; for (let j = i; j < Math.min(i + 640, pcm.length - 1); j += 2) hi = Math.max(hi, Math.abs(pcm.readInt16LE(j))); r.peaks.push(Math.round(hi / 327.68)); } // 25 per second, 0-100
  }
  fs.writeFileSync(saved, JSON.stringify(r)); Object.assign(m, r);
}
scan();
for (const f of fs.readdirSync(CACHE)) if (/^[0-9a-f]{16}\./.test(f) && ![...media.values()].some(m => f.startsWith(m.key))) fs.rmSync(path.join(CACHE, f)); // previews of files that are gone
/* ---------- scenes that are still being made: their pictures are followed, and the finished file takes the place of the stand-in ---------- */
const making = Making.follow({ MEDIA, CACHE, media, scan, project: () => project, send, hand: key => {
  const l = project.clips.filter(c => c.making?.key === key); if (!l.length) return; const names = [...new Set(l.map(c => c.label || 'a scene'))], plan = l[0].dur; project = { ...finished(project), rev: project.rev + 1 }; write();
  const cut = plan - project.clips.find(c => c.id === l[0].id).dur; record('claude', `Finished "${names[0]}"${cut > 0.05 ? `, ${cut.toFixed(1)} s shorter than planned` : ''}`); send('project', { rev: project.rev, by: 'making', names }); if (l.some(c => c.media)) send('media'); } });
let beat = 0;
const poll = setInterval(() => {
  if (!fs.existsSync(MEDIA)) { clearInterval(poll); for (const r of clients) r.end(); open.delete(NAME); return; } // folder was moved or deleted
  readDisk(); scan(); if (++beat % 2) making.tick();
}, 500);

/* ---------- export: always from the original files ---------- */
let exporting = null;
function exportVideo(texts, how) { // how: for the build reel, which needs the finished video as a file first
  const p = { ...project, clips: project.clips.filter(c => c.media || !c.making) }, on = p.tracks.filter(t => !t.off), W = p.width, H = p.height;
  const byTrack = id => p.clips.filter(c => c.track === id).sort((a, b) => a.start - b.start); // a clip covers the tail of the one before it
  const joins = Shared.joins(p), talk = p.clips.some(c => c.dip) ? Shared.speech(p, n => media.get(n)) : [];
  const all = on.flatMap(t => byTrack(t.id));
  if (!all.length) throw Error(p.clips.length < project.clips.length ? 'No scene is finished yet' : 'The timeline is empty');
  const total = Math.max(...project.clips.filter(c => on.some(t => t.id === c.track)).map(c => c.start + c.dur)); // scenes that are not finished keep their place
  const work = fs.mkdtempSync(path.join(CACHE, 'export-'));
  const args = ['-y', '-v', 'error', '-progress', 'pipe:1', '-f', 'lavfi', '-i', `color=black:s=${W}x${H}:r=${p.fps}:d=${total},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`, '-f', 'lavfi', '-t', String(total), '-i', 'anullsrc=r=48000:cl=stereo'];
  const f = [], aud = ['[1:a]']; let n = 2, last = '0:v';
  const input = (...a) => { args.push(...a); return n++; };
  for (const t of [...on].reverse()) for (const c0 of byTrack(t.id)) {
    const j = joins.get(c0.id), c = Shared.seen(c0, j), tail = Shared.tail(j), d = c.dur, s = c.start, md = Math.min(c.motionDur || 0.6, d / 2), vis = t.kind !== 'audio', fi = Math.min(Math.max(c.fadeIn || 0, vis && c.motionIn ? md * 0.6 : 0), d), fo = Math.min(Math.max(c.fadeOut || 0, vis && c.motionOut ? md * 0.6 : 0), d);
    let i, m, tx, kind = 'text';
    if (t.kind === 'text') {
      // The page draws the text: one cropped picture per change, so word animations are kept.
      tx = texts[c.id]; if (!tx?.frames?.length) throw Error('Text was not drawn; export from the editor window');
      const list = path.join(work, n + '.txt'), lines = ['ffconcat version 1.0'];
      tx.frames.forEach((fr, k) => { const f = `${n}-${k}.png`; fs.writeFileSync(path.join(work, f), Buffer.from(fr.png.split(',')[1], 'base64')); lines.push(`file '${f}'`, `duration ${Math.max(0.001, (tx.frames[k + 1]?.t ?? d + 0.5) - fr.t).toFixed(5)}`); });
      lines.push(`file '${n}-${tx.frames.length - 1}.png'`); fs.writeFileSync(list, lines.join('\n'));
      i = input('-f', 'concat', '-safe', '0', '-i', list);
    } else {
      m = media.get(c.media); if (m?.status !== 'ready') throw Error(!m ? `the file "${c.media}" is missing` : m.status === 'error' ? `"${c.media}" could not be read. Remove it from the timeline or add the file again` : `"${c.media}" is still being prepared. Try again in a moment`);
      kind = m.kind; const file = path.join(MEDIA, m.name);
      i = kind === 'image' ? input('-loop', '1', '-framerate', String(p.fps), '-t', String(d + tail), '-i', file) : input(...(m.decoder ? ['-c:v', m.decoder] : []), '-ss', String(c.in || 0), '-t', String(d + tail), '-i', file);
    }
    if (t.kind !== 'audio') {
      const k = c.scale ?? 1, mode = c.fit === 'contain' ? 'decrease' : 'increase', px = v => Math.max(2, Math.round(v * k / 2) * 2);
      // Motion: the same curves as move() in index.html. E runs 1 to 0 as the clip comes in, X runs 0 to 1 as it leaves.
      const DIR = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }, mi = DIR[c.motionIn] || [0, 0], mo = DIR[c.motionOut] || [0, 0];
      const pr = `clip((t-${s})/${md},0,1)`, E = `pow(1-${pr},3)`, X = `pow(1-clip((${s + d}-t)/${md},0,1),3)`;
      const slide = (n, a, b) => (a ? `+${n * 0.12 * a}*${E}` : '') + (b ? `+${-n * 0.12 * b}*${X}` : '');
      const ti = j?.in, to = j?.out, TE = ti && `pow(1-clip((t-${s})/${ti.d},0,1),3)`;
      const dx = slide(W, mi[0], mo[0]) + (['left', 'push'].includes(ti?.type) ? `+${W}*${TE}` : '') + (to?.type === 'push' ? `-${W}*(1-pow(1-clip((t-${s + d})/${to.d},0,1),3))` : ''), dy = slide(H, mi[1], mo[1]) + (ti?.type === 'up' ? `+${H}*${TE}` : '');
      const K = [c.motionIn === 'zoom' ? `(1-.25*${E})` : c.motionIn === 'pop' ? `(.6+.4*(1+2.70158*pow(${pr}-1,3)+1.70158*pow(${pr}-1,2)))` : '', ['zoom', 'pop'].includes(c.motionOut) ? `(1-.25*${X})` : '', ti?.type === 'zoom' ? `(1+.3*${TE})` : ''].filter(Boolean).join('*');
      const grow = K ? `,scale=w='2*round(iw*${K}/2)':h='2*round(ih*${K}/2)':eval=frame` : '';
      const F = !tx && c.drift === 'in' ? `(1+.12*min(in/${d * p.fps},1))` : !tx && c.drift === 'out' ? `(1.12-.12*min(in/${d * p.fps},1))` : '';
      const l = `W/2-W/2/${F}`, r = `W/2+W/2/${F}`, u = `H/2-H/2/${F}`, b = `H/2+H/2/${F}`;
      const drift = F ? `,perspective=x0='${l}':y0='${u}':x1='${r}':y1='${u}':x2='${l}':y2='${b}':x3='${r}':y3='${b}':interpolation=cubic:eval=frame` : '';
      const pos = tx ? `x='${K ? `${tx.bx}-${tx.bx - tx.x}*${K}` : tx.x}${dx}':y='${K ? `${tx.by}-${tx.by - tx.y}*${K}` : tx.y}${dy}'` : `x='(W-w)/2+${c.x || 0}${dx}':y='(H-h)/2+${c.y || 0}${dy}'`;
      const size = tx ? 'scale=iw:ih' : c.fit === 'original' ? `scale=${px(m.w)}:${px(m.h)}` : `scale=${px(W)}:${px(H)}:force_original_aspect_ratio=${mode}:force_divisible_by=2`;
      f.push(`[${i}:v]fps=${p.fps},${tx ? `trim=duration=${d},` : tail && kind === 'video' ? `tpad=stop_mode=clone:stop_duration=${tail + 0.1},trim=duration=${d + tail},` : ''}${size}:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuva420p${drift}${fi ? `,fade=in:st=0:d=${fi}:alpha=1` : ''}${fo ? `,fade=out:st=${d - fo}:d=${fo}:alpha=1` : ''},setpts=PTS-STARTPTS+${s}/TB${grow}[c${i}]`);
      f.push(`[${last}][c${i}]overlay=${pos}:eof_action=pass:enable='gte(t,${s - 0.001})*lt(t,${s + d + tail - 0.001})'[o${i}]`);
      last = `o${i}`;
    }
    if (m?.hasAudio && t.kind !== 'text') {
      const ai = Math.min(c0.fadeIn || 0, d), ao = Math.min(c0.fadeOut || 0, d); // sound uses the plain fades
      f.push(`[${i}:a:0]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS${tail ? `,atrim=duration=${d}` : ''},volume=${c.volume ?? 1}${c.dip && talk.length ? `,volume='${Shared.dipExpr(talk, s)}':eval=frame` : ''}${ai ? `,afade=in:st=0:d=${ai}` : ''}${ao ? `,afade=out:st=${d - ao}:d=${ao}` : ''},adelay=${Math.round(s * 1000)}:all=1[a${i}]`);
      aud.push(`[a${i}]`);
    }
  }
  f.push(`[${last}]format=yuv420p[vout]`, `${aud.join('')}amix=inputs=${aud.length}:duration=first:normalize=0,alimiter=limit=0.86:level=0[aout]`);
  const name = fileName(p.name), out = how?.out || path.join(EXPORTS, name);
  args.push('-filter_complex_threads', '4', '-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '256k', '-t', String(total), '-movflags', '+faststart', out);
  let err = '';
  const ff = exporting = spawn('ffmpeg', args);
  ff.stdout.on('data', b => { const x = /out_time_us=(\d+)/.exec(b); if (x) { const pct = Math.min(99, Math.round(x[1] / 1e4 / total)); how ? how.pct(pct) : send('export', { pct }); } });
  ff.stderr.on('data', b => err = (err + b).slice(-2000));
  ff.on('error', e => err += e.message);
  ff.on('close', code => {
    exporting = null; fs.rmSync(work, { recursive: true, force: true });
    if (how) return how.done(code ? err || 'ffmpeg failed' : '', total);
    if (code) { fs.rmSync(out, { force: true }); console.error('export failed', err); send('export', { error: err || 'ffmpeg failed' }); }
    else { console.log('exported', name); send('export', { done: name }); }
  });
}

/* ---------- "Watch it build" as a video: the page sends the drawn frames, the finished video follows in the same picture ---------- */
let reel = null;
for (const f of fs.readdirSync(CACHE)) if (f.startsWith('build-')) fs.rmSync(path.join(CACHE, f), { recursive: true, force: true });
const BT = 'out_color_matrix=bt709:out_range=tv', X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
function dropReel(error) { const r = reel; if (!r) return; reel = null; r.ff?.kill('SIGKILL'); if (exporting === r) exporting = null; else if (r.inner) exporting?.kill('SIGKILL'); fs.rmSync(r.dir, { recursive: true, force: true }); if (error) { console.error('build reel failed', error); send('build', { error }); } }
function startReel({ W, H }) {
  if (![W, H].every(v => Number.isInteger(v) && v % 2 === 0 && v >= 320 && v <= 3840)) throw Error('Bad picture size');
  const r = reel = exporting = { id: crypto.randomUUID(), dir: fs.mkdtempSync(path.join(CACHE, 'build-')), W, H, n: 0, err: '', seen: Date.now() };
  r.ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', 'pipe:0', '-vf', `scale=in_color_matrix=bt601:in_range=full:${BT},format=yuv420p,setsar=1`, ...X264, path.join(r.dir, 'a.mp4')], { stdio: ['pipe', 'ignore', 'pipe'] });
  r.ff.stderr.on('data', b => r.err = (r.err + b).slice(-2000)); r.ff.stdin.on('error', () => {}); r.ff.on('error', e => r.err += e.message);
  r.ended = new Promise(ok => r.ff.on('close', code => ok(code)));
  const t = setInterval(() => { if (reel !== r) return clearInterval(t); if (!r.finishing && Date.now() - r.seen > 60e3) dropReel('The editor window was closed'); }, 5000); // the page went away
  return r.id;
}
async function finishReel(r, b) {
  r.finishing = true; r.ff.stdin.end(); const code = await r.ended; if (reel !== r) return; if (code) return dropReel(r.err || 'ffmpeg failed');
  const f = n => path.join(r.dir, n), lead = r.n / 30, name = fileName(project.name, ' - how it was built'), out = path.join(EXPORTS, name);
  fs.writeFileSync(f('sound.wav'), Buffer.from(b.sound, 'base64'));
  const encode = (args, total, from) => { let err = ''; const ff = r.ff = spawn('ffmpeg', ['-y', '-v', 'error', '-progress', 'pipe:1', ...args, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', f('out.mp4')]); ff.stderr.on('data', x => err = (err + x).slice(-2000)); ff.on('error', e => err += e.message);
    ff.stdout.on('data', x => { const m = /out_time_us=(\d+)/.exec(x); if (m) send('build', { pct: Math.min(99, Math.round(from + (100 - from) * m[1] / 1e6 / total)) }); });
    ff.on('close', code => { if (reel !== r) return; if (code) return dropReel(err || 'ffmpeg failed'); fs.renameSync(f('out.mp4'), out); dropReel(); console.log('exported', name); send('build', { done: name }); }); };
  if (!b.full) return encode(['-i', f('a.mp4'), '-i', f('sound.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-t', String(lead)], lead, 60);
  fs.writeFileSync(f('still.png'), Buffer.from(b.still.split(',')[1], 'base64'));
  const [s, l] = [b.stage, b.bar]; if (![s.x, s.y, s.w, s.h, l.x, l.y, l.w, l.h].every(Number.isInteger)) return dropReel('Bad picture layout');
  exporting = null; r.inner = true;
  exportVideo(b.texts || {}, { out: f('full.mp4'), pct: p => send('build', { pct: Math.round(45 + p * .35) }), done: (err, total) => {
    r.inner = false; if (reel !== r) return; if (err) return dropReel(err); exporting = r; const len = total.toFixed(3);
    encode(['-i', f('a.mp4'), '-i', f('full.mp4'), '-loop', '1', '-framerate', '30', '-t', len, '-i', f('still.png'), '-i', f('sound.wav'), '-filter_complex', [
      `[1:v]scale=${s.w}:${s.h}:flags=lanczos,fps=30,setsar=1[v]`, `color=c=black:s=${r.W}x${r.H}:r=30:d=${len},scale=${BT},format=yuv420p[bg]`, `[bg][v]overlay=${s.x}:${s.y}[b]`, `[2:v]scale=${BT},format=yuva420p[st]`, '[b][st]overlay=0:0[c]',
      `color=c=0xffffff:s=4x${l.h}:r=30:d=${len},scale=${BT},format=yuv420p[ph]`, `[c][ph]overlay=x='${l.x}+${l.w - 4}*t/${len}':y=${l.y},trim=duration=${len},format=yuv420p,setsar=1[p]`, '[0:v]fps=30,format=yuv420p,setsar=1[a]', '[a][p]concat=n=2:v=1[vout]',
      `[3:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${lead.toFixed(4)}[s]`, '[1:a]aresample=48000,aformat=channel_layouts=stereo[m]', '[s][m]concat=n=2:v=0:a=1[aout]'].join(';'), '-map', '[vout]', '-map', '[aout]', ...X264], lead + total, 80);
  } });
}

/* ---------- prompts typed in the editor, answered by the Claude chat that is listening ---------- */
const CHAT = dir('chat.json'); let chat = []; try { chat = JSON.parse(fs.readFileSync(CHAT)); } catch {}
let heard = 0, working = false, waiter = null;
const linked = () => !!waiter || !!everyone.res || Date.now() - Math.max(heard, everyone.heard) < 4000;
const status = () => ({ linked: linked(), working, queued: chat.filter(m => m.who === 'you' && !m.sent).length });
const saveChat = () => { chat = chat.slice(-200); fs.writeFileSync(CHAT + '.tmp', JSON.stringify(chat, null, 1)); fs.renameSync(CHAT + '.tmp', CHAT); };
const tellChat = () => send('chat', { chat, ...status() });
let wasLinked = false; const watch = setInterval(() => { if (!fs.existsSync(MEDIA)) return clearInterval(watch); if (linked() !== wasLinked) { wasLinked = linked(); tellChat(); } nudge(); }, 1000);
function deliver() {
  const l = chat.filter(m => m.who === 'you' && !m.sent); if (!(waiter || everyone.res) || !l.length) return false;
  readDisk(); keepVersion('Before: ' + l[0].text.slice(0, 60), true);
  for (const m of l) addStep({ at: Date.now(), by: 'you', ask: m.text.slice(0, 300) });
  const r = waiter || everyone.res; if (waiter) waiter = null; else everyone.res = null; for (const m of l) m.sent = true; working = true; saveChat(); json(r, 200, { video: NAME, messages: l.map(({ text, playhead, clip, how }) => ({ text, playhead, clip, ...(how ? { how } : {}) })) }); tellChat();
}
// The user has the page open and sees no picture: tells the listening chat, once, how to show its work. `messages` stays for older chats.
const nudged = new Set(); function nudge() {
  if (!clients.size || !(waiter || everyone.res)) return; const s = hist.steps.at(-1), calm = s ? Date.now() - s.at : 0, shows = project.tracks.filter(t => t.kind === 'video' && !t.off).map(t => t.id), slow = making.empty(QUIET * 1.6);
  const note = !project.clips.some(c => shows.includes(c.track)) && s?.by === 'claude' && calm > QUIET && calm < 3600e3 ? 'empty' : slow.length ? 'nopictures' : ''; if (!note || nudged.has(note)) return; nudged.add(note);
  const r = waiter || everyone.res; if (waiter) waiter = null; else everyone.res = null; json(r, 200, { video: NAME, messages: [], note, places: slow.flatMap(w => w.m.frames).slice(0, 12) });
}
const IDEAS = path.join(CACHE, 'ideas.json'); let ideas = []; try { ideas = JSON.parse(fs.readFileSync(IDEAS)); } catch {}
/* ---------- versions: whole copies of project.json; the newest 30 automatic ones are kept ---------- */
const VERS = dir('versions');
const versions = () => { try { return fs.readdirSync(VERS).filter(f => /^\d+\.json$/.test(f)).map(f => { const { name, auto, clips } = JSON.parse(fs.readFileSync(path.join(VERS, f))); return { id: f.slice(0, -5), name, auto, clips: clips.length }; }).sort((a, b) => b.id - a.id); } catch { return []; } };
function keepVersion(name, auto) {
  fs.mkdirSync(VERS, { recursive: true }); const { rev, ...p } = project; let id = Date.now(); while (fs.existsSync(path.join(VERS, id + '.json'))) id++;
  fs.writeFileSync(path.join(VERS, id + '.json'), JSON.stringify({ name, auto: !!auto, clips: p.clips, project: p }));
  for (const v of versions().filter(v => v.auto).slice(30)) fs.rmSync(path.join(VERS, v.id + '.json'));
}
let styled = null; const looks = new Map(); // pictures of the timeline, drawn by the open editor page

/* ---------- requests for this project ---------- */
async function handle(req, res, u, p) {
    const is = (m, x) => req.method === m && p === x;
    if (is('GET', '/api/events')) { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(`data: ${JSON.stringify({ type: 'hello', v: Math.max(...['index.html', 'shared.js', 'build.js', 'studio.js', 'scenes.js', 'shelf.js', 'version.js', 'look.css'].map(f => fs.statSync(path.join(__dirname, f)).mtimeMs)) })}\n\n`); clients.add(res); return req.on('close', () => clients.delete(res)); }
    if (is('GET', '/api/project')) { readDisk(); return json(res, 200, project); }
    if (is('GET', '/api/media')) return json(res, 200, [...media.values()].map(m => ({ ...m, path: path.join(MEDIA, m.name), ...(making.old(m.name) ? { old: true } : {}) })));
    if (is('PUT', '/api/project')) {
      const b = await body(req); readDisk();
      if (b.base !== project.rev) return json(res, 409, { rev: project.rev });
      try { check(b.project); } catch (e) { return json(res, 400, { error: e.message }); }
      const p = finished(b.project); project = { ...p, rev: project.rev + 1 }; write(); record(b.by === 'file' ? 'claude' : 'you', b.note); send('project', { rev: project.rev, by: b.by }); json(res, 200, { rev: project.rev });
      if (p !== b.project) { project.rev++; write(); send('project', { rev: project.rev, by: 'making' }); } // Undo went back to a stand-in whose scene is finished
      return;
    }
    if (is('POST', '/api/edit')) {
      readDisk(); const b = await body(req); let r;
      try { r = apply(project, b.ops, n => media.get(n)); check(r.project); } catch (e) { return json(res, 400, { error: e.message }); }
      for (const id of r.touched) { const c = r.project.clips.find(c => c.id === id); if (c?.making && project.clips.find(c => c.id === id)?.making?.key !== c.making.key) making.again(c.making.key); }
      if (!b.dryRun) { project = { ...r.project, rev: project.rev + 1 }; write(); record(b.by === 'fix' ? 'you' : 'claude', b.note); send('project', { rev: project.rev, by: b.by === 'fix' ? 'fix' : 'claude', touched: r.touched }); }
      return json(res, 200, { rev: project.rev, touched: r.touched, notes: r.notes });
    }
    if (is('POST', '/api/style')) { // the style of a template, or of another video, on this one: one step, so one Undo takes it back
      const b = await body(req), t = styleOf(b.template); if (!t) return json(res, 404, { error: `No template called "${b.template}"` });
      readDisk(); const page = b.by === 'page', base = styled?.rev === project.rev ? styled.was : project, { project: p } = Shared.restyle(base, t.project), now = new Map(project.clips.map(c => [c.id, JSON.stringify(c)])), touched = p.clips.filter(c => JSON.stringify(c) !== now.get(c.id)).map(c => c.id);
      // trying one style after another starts from the video as it was before the first
      if (touched.length) { check(p); project = { ...p, rev: project.rev + 1 }; styled = { rev: project.rev, was: base }; write(); record(page ? 'you' : 'claude', `Used the style of "${t.name}"`); send('project', { rev: project.rev, by: page ? 'style' : 'claude', touched, name: t.name }); }
      return json(res, 200, { rev: project.rev, touched, name: t.name });
    }
    if (is('POST', '/api/bring')) { // one scene or sound of a template joins this video's files; the page puts it on the timeline
      const b = await body(req), n = shelf.find(b.template), c = n && shelf.project(n).clips.find(c => c.id === b.clip); if (!c?.media) return json(res, 404, { error: 'That is not in the template any more' });
      const name = shelf.give(n, c.media, dir('')); scan(); return json(res, 200, { name, clip: c });
    }
    if (is('GET', '/api/making')) return json(res, 200, making.list());
    if (is('GET', '/api/ideas')) return json(res, 200, ideas);
    if (is('PUT', '/api/ideas')) { const l = (await body(req)).ideas; if (!Array.isArray(l) || l.some(i => typeof i?.title !== 'string' || typeof i?.prompt !== 'string')) return json(res, 400, { error: 'ideas must be a list with title and prompt' });
      ideas = l.slice(0, 6).map(i => ({ title: i.title.slice(0, 80), why: String(i.why || '').slice(0, 200), prompt: i.prompt.slice(0, 1000), ...(i.uses ? { uses: String(i.uses).slice(0, 60) } : {}) })); fs.writeFileSync(IDEAS, JSON.stringify(ideas)); send('ideas', { ideas }); return json(res, 200, {}); }
    if (is('GET', '/api/steps')) { readDisk(); const off = hist.off || 0, total = off + hist.steps.length, since = u.searchParams.get('since'); return json(res, 200, since != null && +since >= off && +since <= total ? { total, steps: hist.steps.slice(+since - off) } : { ...hist, total }); }
    if (is('GET', '/api/exports')) return json(res, 200, { folder: EXPORTS.replace(os.homedir(), '~'), files: fs.readdirSync(EXPORTS).filter(f => /\.mp4$/i.test(f)).map(name => { const s = fs.statSync(path.join(EXPORTS, name)); return { name, at: s.mtimeMs, size: s.size }; }).sort((a, b) => b.at - a.at).slice(0, 5) });
    if (is('GET', '/api/versions')) return json(res, 200, versions());
    if (is('POST', '/api/versions')) { readDisk(); keepVersion(cleanName((await body(req)).name) || 'Saved version'); return json(res, 200, versions()); }
    if (is('POST', '/api/versions/restore')) {
      const id = String((await body(req)).id), f = path.join(VERS, id + '.json'); if (!/^\d+$/.test(id) || !fs.existsSync(f)) return json(res, 404, { error: 'That version is gone' });
      readDisk(); const old = JSON.parse(fs.readFileSync(f)), p = check(old.project); keepVersion('Before going back', true);
      project = { ...finished(p), name: project.name, rev: project.rev + 1 }; write(); record('you', `Went back to "${old.name}"`); send('project', { rev: project.rev, by: 'version' }); return json(res, 200, versions());
    }
    if (is('POST', '/api/logo')) { // puts the brand logo among this video's files
      const l = brandLogo(); if (!l) return json(res, 404, { error: 'No logo saved yet' });
      const src = path.join(own('.brand'), l), name = 'Brand logo' + path.extname(l), to = path.join(MEDIA, name);
      if (!fs.existsSync(to) || !fs.readFileSync(to).equals(fs.readFileSync(src))) fs.copyFileSync(src, to); scan(); return json(res, 200, { name });
    }
    if (is('GET', '/api/chat')) return json(res, 200, { chat, ...status() });
    if (is('POST', '/api/chat')) {
      const b = await body(req), text = String(b.text || '').trim().slice(0, 8000); if (!text) return json(res, 400, { error: 'Type something first' });
      const c = project.clips.find(c => c.id === b.clip);
      chat.push({ who: 'you', text, at: Date.now(), playhead: b.playhead, ...(b.how ? { how: b.how === 'template' ? 'template' : true } : {}), ...(c ? { clip: { id: c.id, shows: c.text ?? c.label ?? c.media } } : {}) }); saveChat(); tellChat(); deliver(); return json(res, 200, status());
    }
    if (is('POST', '/api/say')) { // Claude's side: a short progress line, or the finished answer
      const b = await body(req); chat = chat.filter(m => !m.busy); chat.push({ who: 'claude', text: String(b.text || '').slice(0, 8000), at: Date.now(), ...(b.busy ? { busy: true } : {}) }); working = !!b.busy; saveChat(); tellChat(); return json(res, 200, {});
    }
    if (is('GET', '/api/listen')) { // held open for up to 20 seconds; the listening command asks again
      if (waiter) json(waiter, 200, { replaced: true });
      heard = Date.now(); waiter = res; if (working && !u.searchParams.has('again')) { working = false; chat = chat.filter(m => !m.busy); }
      const t = setTimeout(() => { if (waiter === res) { waiter = null; heard = Date.now(); json(res, 200, { messages: [] }); } }, 20e3); res.on('close', () => { clearTimeout(t); if (waiter === res) waiter = null; });
      if (!wasLinked) { wasLinked = true; tellChat(); } return deliver();
    }
    if (is('GET', '/api/look')) {
      if (!clients.size) return json(res, 409, { error: 'Open the editor page first: it draws the picture' });
      const id = crypto.randomUUID(), at = u.searchParams.get('t').split(',').map(Number).filter(Number.isFinite).slice(0, 12);
      const t = setTimeout(() => { looks.delete(id); json(res, 504, { error: 'The editor page did not answer. Is it open and not playing?' }); }, 30e3); looks.set(id, r => { clearTimeout(t); looks.delete(id); json(res, 200, r); });
      return send('look', { id, at });
    }
    if (is('POST', '/api/look')) { const b = await body(req); looks.get(b.id)?.({ pics: b.pics }); return json(res, 200, {}); }
    if (is('PUT', '/api/poster')) { const b = []; let n = 0; for await (const c of req) { n += c.length; if (n > 2e6) return json(res, 413, {}); b.push(c); } fs.writeFileSync(path.join(CACHE, 'poster.jpg'), Buffer.concat(b)); return json(res, 200, {}); }
    if (is('PUT', '/api/state')) { fs.writeFileSync(dir('state.json'), JSON.stringify(await body(req), null, 2)); return json(res, 200, {}); }
    if (is('POST', '/api/upload')) {
      let name = path.basename(u.searchParams.get('name') || '').replace(/^\.+/, '');
      if (!kindOf(name)) return json(res, 400, { error: `${name}: this file type is not supported` });
      const ext = path.extname(name), stem = name.slice(0, -ext.length);
      for (let i = 2; fs.existsSync(path.join(MEDIA, name)); i++) name = `${stem} ${i}${ext}`;
      const tmp = path.join(CACHE, 'up-' + crypto.randomUUID());
      try { await require('stream/promises').pipeline(req, fs.createWriteStream(tmp)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
      fs.renameSync(tmp, path.join(MEDIA, name)); scan(); return json(res, 200, { name });
    }
    if (is('POST', '/api/export')) {
      const b = await body(req);
      if (exporting) return json(res, 409, { error: 'An export is already running' });
      const open = project.clips.filter(c => c.making && !c.media); if (open.length && !b.without) return json(res, 400, { error: `Not finished yet: ${open.map(c => c.label || 'a scene').join(', ')}` });
      try { exportVideo(b.texts || {}); } catch (e) { return json(res, 400, { error: e.message }); }
      return json(res, 200, {});
    }
    if (is('POST', '/api/build/start')) { const b = await body(req); if (exporting || reel) return json(res, 409, { error: 'An export is already running' }); return json(res, 200, { id: startReel(b) }); }
    if (p.startsWith('/api/build/')) {
      const r = reel; if (!r || u.searchParams.get('id') !== r.id) return json(res, 410, { error: 'This export was stopped' }); r.seen = Date.now();
      if (is('PUT', '/api/build/frame')) { const b = []; let n = 0; for await (const c of req) { n += c.length; if (n > 1.5e7) return json(res, 413, { error: 'Picture too large' }); b.push(c); } if (reel !== r || r.finishing) return json(res, 410, { error: 'This export was stopped' });
        if (!r.ff.stdin.write(Buffer.concat(b))) await new Promise(ok => { const go = () => { r.ff.stdin.off('drain', go); r.ff.off('close', go); ok(); }; r.ff.stdin.on('drain', go); r.ff.on('close', go); }); r.n++; if (r.err) { const e = r.err; dropReel(e); return json(res, 500, { error: e }); } return json(res, 200, {}); }
      if (is('POST', '/api/build/finish')) { const b = await body(req); if (reel !== r || !r.n) return json(res, 410, { error: 'This export was stopped' }); finishReel(r, b).catch(e => dropReel(e.message)); return json(res, 200, {}); }
      if (is('POST', '/api/build/cancel')) { dropReel(); return json(res, 200, {}); }
    }
    for (const [pre, folder] of [['/media/', MEDIA], ['/cache/', CACHE], ['/exports/', EXPORTS]]) if (req.method === 'GET' && p.startsWith(pre)) return file(req, res, folder, p.slice(pre.length));
    res.writeHead(404); res.end();
}
const ctx = { tell: send, now: () => { readDisk(); return project; }, exporting: () => !!exporting || !!reel, flush: () => histT && saveSteps(), handle, deliver, tellChat, idle: () => { if (working) { working = false; chat = chat.filter(m => !m.busy); tellChat(); } }, busy: () => clients.size > 0 || !!exporting || [...media.values()].some(m => m.status === 'preparing') };
open.set(NAME, ctx); return ctx;
}

/* ---------- server ---------- */
const videoOf = n => { const x = cleanName(n).toLowerCase(); return listProjects().find(v => v.name.toLowerCase() === x); }, tellAll = type => { for (const o of open.values()) o.tell(type); };
const styleOf = n => { const t = shelf.find(n), v = !t && videoOf(n); return t ? { name: t, project: shelf.project(t) } : v && { name: v.name, project: openProject(v.name).now() }; };
let lastUse = Date.now(), updating = false, moved = false; const exportsRun = () => [...open.values()].some(o => o.exporting());
http.createServer(async (req, res) => {
  try {
    // Only this computer's own editor page may talk to the server.
    const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
    if (!hosts.includes(req.headers.host) || (req.headers.origin && !hosts.includes(req.headers.origin.replace(/^http:\/\//, '')))) { res.writeHead(403); return res.end(); }
    const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
    const from = req.headers['sec-fetch-site']; // another website may link to an editor page, but not embed one or call anything
    if (from && from !== 'same-origin' && from !== 'none' && !(req.headers['sec-fetch-dest'] === 'document' && /^\/(v\/[^/]+\/?)?$/.test(p))) { res.writeHead(403); return res.end(); }
    if (!p.endsWith('/listen')) lastUse = Date.now(); // a listening chat alone does not keep the server running
    if (p === '/' && req.method === 'GET') return file(req, res, __dirname, 'home.html');
    if (p.startsWith('/fonts/') && req.method === 'GET') return file(req, res, path.join(__dirname, 'fonts'), p.slice(7));
    if (['/shared.js', '/build.js', '/studio.js', '/scenes.js', '/shelf.js', '/version.js', '/look.css'].includes(p) && req.method === 'GET') return file(req, res, __dirname, p.slice(1));
    if (p === '/ping') return json(res, 200, { app: 'montuno', version: U.VERSION, home: HOME, pid: process.pid, dir: __dirname, busy: exportsRun() });
    if (p === '/update' && req.method === 'GET' && !moved && U.replaced()) { moved = true; U.handover(); } // Claude has put a newer version in this folder: change over to it
    if (p === '/update' && req.method === 'GET') return json(res, 200, await U.check(own('.update.json'), u.searchParams.has('known') ? false : undefined));
    if (p === '/update' && req.method === 'POST') { // the Update button in the editor, or its "what is new" was read
      if ((await body(req)).seen) { U.seen(own('.update.json')); return json(res, 200, {}); }
      if (updating || exportsRun()) return json(res, 409, { error: updating ? 'It is already updating' : 'A video is being exported. Update when it is finished' });
      updating = true; try { const { version } = await U.install(own('.update.json')); json(res, 200, { version }); if (version !== U.VERSION) U.handover(); } catch (e) { console.error('update:', e.message); json(res, 409, { error: e.message }); } finally { updating = false; }
      return;
    }
    if (p === '/listen' && req.method === 'GET') { // like api/listen, for every video
      if (everyone.res) json(everyone.res, 200, { replaced: true });
      everyone.res = res; everyone.heard = Date.now(); if (!u.searchParams.has('again')) for (const o of open.values()) o.idle();
      const t = setTimeout(() => { if (everyone.res === res) { everyone.res = null; everyone.heard = Date.now(); json(res, 200, { messages: [] }); } }, 20e3); res.on('close', () => { clearTimeout(t); if (everyone.res === res) everyone.res = null; });
      for (const { name } of listProjects()) { // also prompts that were typed while no chat was connected
        if (!open.has(name)) { let l = []; try { l = JSON.parse(fs.readFileSync(path.join(HOME, name, 'chat.json'))); } catch {} if (!l.some(m => m.who === 'you' && !m.sent)) continue; }
        if (openProject(name).deliver() !== false) return;
      }
      return;
    }
    if (p === '/tools' && req.method === 'GET') return json(res, 200, tools());
    if (p === '/tools' && req.method === 'PUT') { const l = (await body(req)).tools; if (!Array.isArray(l) || l.some(t => typeof t?.name !== 'string')) return json(res, 400, { error: 'tools must be a list with name and what' }); writeOwn('.tools.json', l.slice(0, 40).map(t => ({ name: t.name.slice(0, 80), what: String(t.what || '').slice(0, 400) }))); return json(res, 200, {}); }
    if (p === '/keys' && req.method === 'GET') return json(res, 200, readOwn('.keys.json', {}));
    if (p === '/keys' && req.method === 'PUT') { // {set, own: {set: {action: key}}}: only what differs from the built-in keys
      const b = await body(req), own = {}; for (const [s, m] of Object.entries(b.own || {}).slice(0, 10)) if (/^\w{1,20}$/.test(s) && m && typeof m === 'object') own[s] = Object.fromEntries(Object.entries(m).filter(([a, k]) => /^\w{1,20}$/.test(a) && typeof k === 'string' && k.length < 40).slice(0, 60));
      writeOwn('.keys.json', { set: /^\w{1,20}$/.test(b.set) ? b.set : 'montuno', own }); return json(res, 200, readOwn('.keys.json', {}));
    }
    if (p === '/brand' && req.method === 'GET') return json(res, 200, brand());
    if (p === '/brand' && req.method === 'PUT') { const b = await body(req), o = {}; for (const k of ['color', 'accent', 'box']) if (/^#[0-9a-f]{6}$/i.test(b[k])) o[k] = b[k]; for (const k of ['font', 'weight']) if (typeof b[k] === 'string') o[k] = b[k].slice(0, 40); writeOwn('.brand.json', o); return json(res, 200, brand()); }
    if (p === '/brand/logo' && req.method === 'GET') return brandLogo() ? file(req, res, own('.brand'), brandLogo()) : json(res, 404, {});
    if (p === '/brand/logo' && req.method === 'PUT') {
      const x = /\.(png|jpe?g|webp)$/i.exec(u.searchParams.get('name') || '')?.[1].toLowerCase(); if (!x) return json(res, 400, { error: 'Use a PNG, JPG or WebP picture for the logo' });
      const b = []; let n = 0; for await (const c of req) { n += c.length; if (n > 2e7) return json(res, 413, { error: 'That logo is larger than 20 MB' }); b.push(c); }
      fs.mkdirSync(own('.brand'), { recursive: true }); const old = brandLogo(); if (old) fs.rmSync(path.join(own('.brand'), old)); fs.writeFileSync(path.join(own('.brand'), 'logo.' + x), Buffer.concat(b)); return json(res, 200, brand());
    }
    if (p === '/templates' && req.method === 'GET') return json(res, 200, shelf.list());
    if (p === '/templates' && req.method === 'POST') { // keeps a video as a template, or puts a removed one back
      const b = await body(req); try {
        if (b.restore) { const t = shelf.restore(b.restore); tellAll('templates'); return json(res, 200, t); }
        const v = videoOf(b.video); if (!v) return json(res, 404, { error: `No video called "${b.video}"` }); const now = openProject(v.name).now(), film = v.film && v.film.at >= v.changed && path.join(HOME, v.name, 'exports', v.film.name);
        const t = shelf.save({ from: path.join(HOME, v.name), project: now, name: b.name || v.name, replace: b.replace, film }); tellAll('templates'); return json(res, 200, t);
      } catch (e) { return json(res, 409, { error: e.message, had: e.had }); }
    }
    const tm = /^\/templates\/([^/]+)(?:\/(.+))?$/.exec(p);
    if (tm) {
      const n = shelf.find(tm[1]), at = (...a) => path.join(shelf.dir(n), ...a), x = tm[2]; if (!n) return json(res, 404, { error: 'That template is gone' });
      if (req.method === 'POST' && x === 'remove') { const id = shelf.remove(n); tellAll('templates'); return json(res, 200, { id }); }
      if (req.method === 'GET') { if (!x) return json(res, 200, shelf.detail(n)); if (x === 'film.mp4') return file(req, res, at(), x); if (x === 'poster.jpg') return file(req, res, at('.cache'), x); const m = /^(media|cache)\/([^/]+)$/.exec(x); if (m) return file(req, res, at(m[1] === 'cache' ? '.cache' : 'media'), m[2]); }
    }
    if (p === '/projects' && req.method === 'GET') return json(res, 200, listProjects());
    if (p === '/projects' && req.method === 'POST') {
      const b = await body(req), name = cleanName(b.name);
      if (!name) return json(res, 400, { error: 'Give the video a name' });
      if (name.toLowerCase() === Templates.FOLDER.toLowerCase()) return json(res, 400, { error: 'Your templates are kept in a folder with that name. Choose another one' });
      const same = videoOf(name), use = same?.name || name, want = b.template || b.from;
      if (want) { // a new video that starts as a copy of a template or of another video
        const v = !b.template && videoOf(want), t = !v && shelf.find(want), from = t ? shelf.dir(t) : v && path.join(HOME, v.name); if (!from) return json(res, 404, { error: `No ${b.template ? 'template' : 'video'} called "${want}"` }); if (same) return json(res, 409, { error: 'There already is a video with that name' });
        const tmp = path.join(HOME, '.copy-' + crypto.randomUUID()); fs.mkdirSync(tmp); // hidden until it is complete
        try { copyFiles(from, tmp); const { saved, template, ...o } = JSON.parse(fs.readFileSync(path.join(from, 'project.json')));
          fs.writeFileSync(path.join(tmp, 'project.json'), JSON.stringify({ ...o, name: use, ...(t ? { template: t } : {}) }, null, 2)); fs.renameSync(tmp, path.join(HOME, use)); } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
      }
      openProject(use); return json(res, 200, { name: use, created: !same, folder: path.join(HOME, use), url: `http://localhost:${PORT}/v/${encodeURIComponent(use)}/` });
    }
    const v = /^\/v\/([^/]+)(\/.*)?$/.exec(p);
    if (v && v[1] !== '.' && v[1] !== '..' && fs.existsSync(path.join(HOME, v[1], 'project.json'))) {
      if (!v[2]) { res.writeHead(302, { location: `/v/${encodeURIComponent(v[1])}/` }); return res.end(); }
      if (v[2] === '/') return file(req, res, __dirname, 'index.html');
      return await openProject(v[1]).handle(req, res, u, v[2]);
    }
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found. Your videos are listed at http://localhost:' + PORT);
  } catch (e) { console.error(e); if (!res.headersSent) json(res, 500, { error: e.message }); else res.destroy(); }
}).listen(PORT, '127.0.0.1', () => console.log(`Timeline editor: http://localhost:${PORT}`));
process.on('exit', () => { for (const o of open.values()) try { o.flush(); } catch {} }); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
// Stops by itself after an hour with no editor open.
setInterval(() => { if ([...open.values()].some(o => o.busy())) lastUse = Date.now(); else if (Date.now() - lastUse > 3600e3) process.exit(0); }, 30e3);
