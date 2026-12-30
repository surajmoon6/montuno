#!/usr/bin/env node
// timeline.js open "Video name" [footage files or folders...]
// timeline.js captions "Video name" ["spoken clip.mp4"] [--lang hi]   (re)writes the Captions track from speech
// timeline.js words "Video name" ["spoken clip.mp4"]                  prints words with source times
// timeline.js show "Video name"                                      the timeline as text, with what the user has selected
// timeline.js edit "Video name" changes.json | - [--note "why"]      a list of small changes, applied together (see SKILL.md)
// timeline.js look "Video name" 1,4.5,9 [out.jpg]                    a picture of the timeline at those seconds
// timeline.js listen ["Video name"]                                  waits for a prompt typed in the editor (any video if no name), prints it and ends
// timeline.js say "Video name" "text" [--busy]                       answers in the editor's Claude panel
// timeline.js suggest "Video name" ideas.json | -                     up to 6 ideas shown as cards: [{title, why, prompt, uses?}]
// timeline.js tools list.json | -                                     the skills and connectors this chat can use for video: [{name, what}]
// timeline.js brand                                                   the user's saved colours, font and logo
// timeline.js update                                                  installs the newest version, when the user asks for it
// timeline.js list | stop | doctor | demo
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), { isVoice, cleanName } = require('./shared.js');
const U = require('./update.js'), { PORT, VERSION, ping } = U, now = U.newest().dir;
if (now !== __dirname) try { return require(path.join(now, 'timeline.js')); } catch (e) { console.error(`note: the newer version could not be used (${e.message})`); } // this chat started before an update
const base = `http://127.0.0.1:${PORT}`; // not "localhost": older Node versions look for that at another address first
const OURS = ['montuno'];
const OK = /\.(mp4|mov|m4v|webm|mkv|mp3|wav|m4a|aac|ogg|flac|png|jpe?g|webp)$/i;
async function up() {
  let p = await ping();
  if (p?.version && !p.busy && U.newer(VERSION, p.version)) p = await U.swap(p); // an editor from before an update is still open
  if (!p) { U.launch(__dirname); p = await U.answer(PORT); if (!p) throw Error(`The server did not start. Log: ${U.LOG}`); }
  if (!OURS.includes(p.app)) throw Error(`Port ${PORT} is used by another program. Set TIMELINE_PORT to another number`);
  return p;
}
const J = async (u, o) => { const r = await fetch(u, o), d = await r.json(); if (!r.ok) throw Error(d.error || `Request failed (${r.status})`); return d; };
const apiOf = d => base + new URL(d.url).pathname + 'api';
async function ready(url) { for (;;) { const m = await J(url + '/media'); if (!m.some(x => x.status === 'preparing')) return m; await new Promise(r => setTimeout(r, 500)); } }
async function speech(name, args) {
  let lang = 'en'; const i = args.indexOf('--lang'); if (i >= 0) lang = args.splice(i, 2)[1] || 'en';
  const found = (await J(base + '/projects')).find(p => p.name.toLowerCase() === cleanName(name).toLowerCase()); if (!found) throw Error(`No video called "${name}"`);
  const url = `${base}/v/${encodeURIComponent(found.name)}/api`, p = await J(url + '/project'), media = await ready(url);
  const has = n => media.find(m => m.name === n)?.hasAudio, off = new Set(p.tracks.filter(t => t.off || t.kind === 'text').map(t => t.id));
  const live = p.clips.filter(c => !off.has(c.track) && has(c.media) && (c.volume ?? 1) > 0), kind = id => p.tracks.find(t => t.id === id), voice = live.filter(c => isVoice(kind(c.track)));
  // a voice track if there is one, otherwise the sound of the footage, otherwise any sound
  const from = voice.length ? voice : live.some(c => kind(c.track).kind === 'video') ? live.filter(c => kind(c.track).kind === 'video') : live;
  const picks = args[0] ? [args[0]] : [...new Set((from.length ? from : media.filter(m => m.hasAudio).map(m => ({ media: m.name })).slice(0, 1)).map(c => c.media))];
  const list = picks.map(n => { const m = media.find(m => m.name === n); if (!m?.hasAudio) throw Error('No clip with sound to listen to'); return { m, out: path.join(path.dirname(path.dirname(m.path)), '.cache', `${m.key}.${lang}.words.json`) }; });
  if (!list.length) throw Error('No clip with sound to listen to');
  const todo = list.filter(x => !fs.existsSync(x.out)).flatMap(x => [x.m.path, x.out]);
  if (todo.length) await new Promise((ok, no) => spawn('uv', ['run', '-q', '--no-project', '--python', '3.12', '--with', 'faster-whisper', path.join(__dirname, 'words.py'), lang, ...todo], { stdio: ['ignore', 'inherit', 'inherit'] }).on('error', () => no(Error('Captions need uv (https://docs.astral.sh/uv). Run: timeline.js doctor'))).on('close', c => c ? no(Error(c === 3 ? 'The speech model is not on this computer yet and could not be downloaded (about 480 MB). Check the internet connection and try again' : 'Could not transcribe the speech')) : ok()));
  return { p: await J(url + '/project'), url, words: new Map(list.map(x => [x.m.name, JSON.parse(fs.readFileSync(x.out))])), // read again: the human may have edited meanwhile
    off };
}
const at = async name => { const f = (await J(base + '/projects')).find(p => p.name.toLowerCase() === cleanName(name).toLowerCase()); if (!f) throw Error(`No video called "${name}"`); return `${base}/v/${encodeURIComponent(f.name)}/api`; };
async function show(name) {
  const url = await at(name), p = await J(url + '/project'), media = await J(url + '/media'), dir = path.join((await ping()).home, decodeURIComponent(url.split('/')[4])), f = x => +x.toFixed(3);
  let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'))); } catch {}
  console.log(`${p.name}  ${p.width}x${p.height}  ${p.fps} fps  ${f(Math.max(0, ...p.clips.map(c => c.start + c.dur)))} s  red line at ${s.playhead ?? 0} s  selected: ${s.selectedClip || 'nothing'}`);
  for (const t of p.tracks) { console.log(`\n[${t.id}] ${t.name} (${t.kind}${t.off ? ', off' : ''}${t.lock ? ', LOCKED' : ''})`);
    for (const c of p.clips.filter(c => c.track === t.id).sort((a, b) => a.start - b.start)) { const { id, track, start, dur, times, ...rest } = c; console.log(`  ${id}${id === s.selectedClip ? ' *' : ''} ${f(start)}-${f(start + dur)} ${JSON.stringify(rest)}`); } }
  console.log('\nfiles: ' + media.map(m => `${m.name} (${m.kind}${m.duration ? ' ' + f(m.duration) + 's' : ''}${m.w ? ` ${m.w}x${m.h}` : ''}${m.status === 'ready' ? '' : ', ' + m.status})`).join(', '));
}
async function listen(name) {
  const url = name ? await at(name) : base; let again = '', lost = 0;
  for (;;) {
    let r; try { r = await J(url + '/listen' + again); lost = 0; } catch { if (++lost > 15) return console.log('The editor was closed. Nothing to do.'); await new Promise(r => setTimeout(r, 1000)); continue; }
    again = '?again'; if (r.replaced) return console.log('Another chat is listening now. Nothing to do.');
    if (r.messages.length) { console.log(`Typed by the user in the editor for "${r.video}":`); for (const m of r.messages) console.log(`\n${m.text}\n(red line at ${m.playhead} s${m.clip ? `, selected clip ${m.clip.id}: ${JSON.stringify(m.clip.shows)}` : ', nothing selected'})`); return; }
  }
}
async function look(name, [t, out = path.join(os.tmpdir(), 'montuno-look.jpg')]) {
  const p = await J(await at(name) + '/project'), len = Math.max(0, ...p.clips.map(c => c.start + c.dur)), late = String(t || '0').split(',').filter(x => +x >= len); if (late.length) console.log(`note: the video is ${len.toFixed(2)} s long, so ${late.join(', ')} is past the end`);
  const { pics } = await J(`${await at(name)}/look?t=${encodeURIComponent(t || '0')}`), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'montuno-'));
  pics.forEach((p, i) => fs.writeFileSync(path.join(dir, i + '.jpg'), Buffer.from(p.split(',')[1], 'base64')));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, '%d.jpg'), '-vf', `tile=${Math.min(4, pics.length)}x${Math.ceil(pics.length / 4)}:padding=6`, '-frames:v', '1', out], { encoding: 'utf8' }); fs.rmSync(dir, { recursive: true, force: true });
  if (r.status) throw Error(r.stderr || 'could not make the picture'); console.log(out);
}
async function captions(name, args) {
  const { p, url, off, words } = await speech(name, args), groups = [];
  for (const c of p.clips.filter(c => words.has(c.media) && !off.has(c.track) && (c.volume ?? 1) > 0).sort((a, b) => a.start - b.start)) {
    let g = null; const a = c.in || 0, b = a + c.dur;
    for (const w of words.get(c.media)) {
      const mid = (w.start + w.end) / 2; if (mid < a || mid >= b) continue;
      const s = c.start + Math.max(0, w.start - a), e = c.start + Math.min(c.dur, w.end - a);
      if (!g || g.words.length >= 4 || (g.words.join(' ') + ' ' + w.word).length > 22 || s - g.e > .45 || /[.?!,]$/.test(g.words.at(-1))) groups.push(g = { s, e, words: [], times: [], limit: c.start + c.dur });
      g.words.push(w.word); g.times.push(s); g.e = e;
    }
  }
  if (!groups.length) throw Error(`No speech is on the timeline`);
  let t = p.tracks.find(t => t.id === 'captions'); if (!t) p.tracks.unshift(t = { id: 'captions', name: 'Captions', kind: 'text' });
  const old = p.clips.find(c => c.track === t.id), f = x => Math.round(x * p.fps) / p.fps; // keep the look of existing captions
  const look = { size: old?.size ?? Math.round(Math.min(p.width, p.height) * .058), color: old?.color ?? '#ffffff', bg: old?.bg ?? true, x: old?.x ?? 0, y: old?.y ?? Math.round(p.height * (p.width > p.height ? .38 : .2)), anim: old ? old.anim : 'highlight', ...Object.fromEntries(['font', 'weight', 'italic', 'accent', 'align', 'shadow'].filter(k => old?.[k] !== undefined).map(k => [k, old[k]])) };
  p.clips = p.clips.filter(c => c.track !== t.id);
  groups.forEach((g, i) => { const s = f(g.s), next = groups[i + 1] ? f(groups[i + 1].s) : Infinity, e = Math.min(next, f(Math.min(g.e + .25, g.limit)));
    if (e > s) p.clips.push({ id: 'cap' + (i + 1), track: t.id, start: s, dur: e - s, text: g.words.join(' '), times: g.times.map(t => +(t - s).toFixed(3)), ...look }); });
  await J(url + '/project', { method: 'PUT', body: JSON.stringify({ base: p.rev, by: 'file', note: 'Captions from the voice', project: p }) });
  console.log(`${groups.length} captions written from ${words.size} sound file${words.size > 1 ? 's' : ''}`);
}
// Says what is missing and how to get it. Installs nothing.
function doctor() {
  const run = (c, a) => { const r = spawnSync(c, a, { encoding: 'utf8' }); return r.error ? null : r.stdout + r.stderr; }, sys = process.platform;
  const how = { ffmpeg: { darwin: 'brew install ffmpeg', win32: 'winget install Gyan.FFmpeg' }[sys] || 'sudo apt install ffmpeg', uv: { darwin: 'brew install uv', win32: 'winget install astral-sh.uv' }[sys] || 'see https://docs.astral.sh/uv' };
  let bad = 0; const say = (ok, t, fix, need = true) => { if (!ok && need) bad++; console.log(`${ok ? 'ok      ' : need ? 'MISSING ' : 'optional'} ${t}${ok ? '' : '  ->  ' + fix}`); };
  say(+process.versions.node.split('.')[0] >= 18, `Node ${process.versions.node}`, 'version 18 or newer is needed: https://nodejs.org');
  if (VERSION) say(true, `Montuno ${VERSION}`);
  const enc = run('ffmpeg', ['-hide_banner', '-encoders']); say(enc !== null, 'ffmpeg', how.ffmpeg); say(run('ffprobe', ['-version']) !== null, 'ffprobe', how.ffmpeg);
  if (enc) for (const e of ['libx264', 'libvpx-vp9', 'libopus', 'aac']) say(enc.includes(e), 'ffmpeg with ' + e, 'install a full build: ' + how.ffmpeg);
  say(run('uv', ['--version']) !== null, 'uv, for automatic captions', how.uv, false);
  if (run('uv', ['--version']) !== null) console.log('note     the first captions also download a speech model once, about 480 MB');
  console.log(bad ? '\nInstall what is missing, then run this again.' : '\nReady.'); process.exitCode = bad ? 1 : 0;
}
(async () => {
  const [cmd, name, ...src] = process.argv.slice(2);
  if (cmd === 'doctor') return doctor();
  if (cmd === 'demo') { await up(); const d = await J(base + '/projects', { method: 'POST', body: JSON.stringify({ name: 'Demo reel' }) }), from = path.join(__dirname, 'demo');
    if (d.created) { for (const f of fs.readdirSync(from).filter(f => OK.test(f) && f !== 'poster.jpg')) fs.copyFileSync(path.join(from, f), path.join(d.folder, 'media', f)); fs.copyFileSync(path.join(from, 'poster.jpg'), path.join(d.folder, '.cache', 'poster.jpg')); await new Promise(r => setTimeout(r, 700)); await ready(apiOf(d)); fs.copyFileSync(path.join(from, 'project.json'), path.join(d.folder, 'project.json')); }
    return console.log(`${d.created ? 'created' : 'opened'}: ${d.name}\nfolder: ${d.folder}\nurl: ${d.url}`); }
  if (cmd === 'stop') { const p = await ping(); if (OURS.includes(p?.app)) process.kill(p.pid); return console.log(p ? 'Stopped' : 'Not running'); }
  if (cmd === 'update') { const p = await up(), n = await U.install(path.join(p.home, '.update.json')); if (n.version === VERSION) return console.log(`You have the newest version, ${VERSION}.`);
    const q = p.busy ? (U.handover(), p) : await U.swap(await ping()); // an export may finish first
    return console.log(`Montuno ${n.version} is installed (it was ${VERSION}). Videos, brand and keys are as they were.${q?.version === n.version ? '' : ' The open editor changes to it as soon as it is free.'}\n${n.news.length ? 'What is new:\n' + n.news.map(l => '- ' + l).join('\n') + '\n' : ''}This chat keeps working. A new chat also gets the newest instructions.`); }
  const input = f => JSON.parse(fs.readFileSync(!f || f === '-' ? 0 : f, 'utf8'));
  if (cmd === 'brand') { await up(); return console.log(JSON.stringify(await J(base + '/brand'))); }
  if (cmd === 'tools') { await up(); await J(base + '/tools', { method: 'PUT', body: JSON.stringify({ tools: input(name) }) }); return console.log('done'); }
  if (cmd === 'suggest' && name) { await up(); await J(await at(name) + '/ideas', { method: 'PUT', body: JSON.stringify({ ideas: input(src[0]) }) }); return console.log('done'); }
  if (cmd === 'list') { await up(); for (const p of await (await fetch(base + '/projects')).json()) console.log(p.name); return; }
  if (cmd === 'listen' && !name) { await up(); return listen(); }
  if (['show', 'edit', 'look', 'listen', 'say'].includes(cmd) && name) { await up();
    if (cmd === 'show') return show(name); if (cmd === 'look') return look(name, src); if (cmd === 'listen') return listen(name);
    const post = async (u, b) => J(await at(name) + u, { method: 'POST', body: JSON.stringify(b) });
    if (cmd === 'say') { const busy = src.includes('--busy'); return post('/say', { text: src.filter(s => s !== '--busy').join(' '), busy }); }
    const ni = src.indexOf('--note'), note = ni >= 0 ? src.splice(ni, 2)[1] : undefined;
    const r = await post('/edit', { note, ops: JSON.parse(fs.readFileSync(!src[0] || src[0] === '-' ? 0 : src[0], 'utf8')) }); return console.log(`done, changed: ${r.touched.join(', ') || 'tracks or frame'}${(r.notes || []).map(n => '\nnote: ' + n).join('')}`); }
  if (cmd === 'captions' && name) { await up(); return captions(name, src); }
  if (cmd === 'words' && name) { await up(); for (const [file, l] of (await speech(name, src)).words) { console.log('# ' + file); for (const w of l) console.log(w.start.toFixed(2), w.end.toFixed(2), w.word); } return; }
  if (cmd !== 'open' || !name) { console.log('usage: timeline.js open|show|edit|look|listen|say|suggest|captions|words "Video name" [files...] | tools | brand | list | stop | doctor | demo | update'); process.exit(1); }
  await up();
  const fi = src.indexOf('--from'), from = fi >= 0 ? src.splice(fi, 2)[1] : ''; // start as a copy of another video
  const r = await fetch(base + '/projects', { method: 'POST', body: JSON.stringify({ name, ...(from ? { from } : {}) }) }), d = await r.json();
  if (!r.ok) throw Error(d.error); if (d.name !== name && d.created) console.log(`note: the name is saved as "${d.name}"`);
  const media = path.join(d.folder, 'media');
  for (const s of src.filter(s => fs.existsSync(s) || console.log('not found:', s)).flatMap(s => fs.statSync(s).isDirectory() ? fs.readdirSync(s).filter(f => OK.test(f) && !f.startsWith('.')).map(f => path.join(s, f)) : [s])) {
    const to = path.join(media, path.basename(s)), tmp = path.join(d.folder, '.cache', 'copy-' + path.basename(s));
    if (!OK.test(s)) { console.log('not supported:', s); continue; }
    if (fs.existsSync(to)) { console.log('already there:', path.basename(s)); continue; }
    fs.copyFileSync(s, tmp, fs.constants.COPYFILE_FICLONE); fs.renameSync(tmp, to); // takes no extra space where the disk supports it
    console.log('added:', path.basename(s));
  }
  await new Promise(r => setTimeout(r, 700)); // let the server notice new files
  for (const m of await ready(apiOf(d))) console.log(`media: ${m.name} | ${m.kind}${m.duration ? ' ' + m.duration.toFixed(2) + 's' : ''}${m.hasAudio ? ' sound' : ''}${m.error ? ' | COULD NOT READ: ' + m.error : ''}`);
  console.log(`${d.created ? 'created' : 'opened'}: ${d.name}\nfolder: ${d.folder}\nurl: ${d.url}`);
  const u = await J(base + '/update?known').catch(() => null); if (u?.latest) console.log(`note: Montuno ${u.latest} is out, this is ${u.version}. Tell the user once: the Update button at the top of the editor installs it.`);
})().catch(e => { console.error(e.message); process.exit(1); });
