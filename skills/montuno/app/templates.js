// Templates: a video the user likes, kept as the start of new ones. A template is a folder like a video's own, inside "Montuno Templates" in the videos folder:
//   project.json  the timeline, with saved: { from, at }     media/  the files it uses     .cache/  their previews and poster.jpg
//   film.mp4  the finished video, if there was one           STYLE.md and source/  what Claude adds: how it looks and moves, and what draws its scenes
const fs = require('fs'), path = require('path'), crypto = require('crypto'), Shared = require('./shared.js'), cleanName = n => Shared.cleanName(n).replace(/\s+/g, ' ');
const FOLDER = 'Montuno Templates', CLONE = fs.constants.COPYFILE_FICLONE; // a clone takes no extra space where the disk supports it
const keyOf = (name, st) => crypto.createHash('sha1').update('2' + name + st.size + st.mtimeMs).digest('hex').slice(0, 16); // names the previews of a file
const read = f => { try { return JSON.parse(fs.readFileSync(f)); } catch { return null; } }, time = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

// Copies the media of a video and their previews into another folder. only: the names that are wanted; everything when left out
function copyFiles(from, to, only) {
  const at = (...n) => path.join(from, ...n), keys = only && new Set([...only].filter(n => fs.existsSync(at('media', n))).map(n => keyOf(n, fs.statSync(at('media', n))))), name = f => path.basename(f);
  const want = { media: f => !only || only.has(name(f)), '.cache': f => only ? name(f) === 'poster.jpg' || keys.has(name(f).slice(0, 16)) : !/^(export-|build-|up-|copy-)|^ideas\.json$/.test(name(f)) };
  for (const d of ['media', '.cache']) { fs.mkdirSync(path.join(to, d), { recursive: true }); if (fs.existsSync(at(d))) fs.cpSync(at(d), path.join(to, d), { recursive: true, preserveTimestamps: true, mode: CLONE, filter: f => f === at(d) || want[d](f) }); }
  for (const n of fs.readdirSync(path.join(to, 'media'))) { // the copy has its own file time, so its previews need the matching names
    const a = keyOf(n, fs.statSync(at('media', n))), z = keyOf(n, fs.statSync(path.join(to, 'media', n))), c = path.join(to, '.cache'); if (a === z) continue;
    for (const f of fs.readdirSync(c).filter(f => f.startsWith(a + '.'))) fs.renameSync(path.join(c, f), path.join(c, z + f.slice(16)));
    const j = path.join(c, z + '.json'); if (fs.existsSync(j)) fs.writeFileSync(j, fs.readFileSync(j, 'utf8').replaceAll(a, z)); }
}

module.exports = HOME => {
  const ROOT = path.join(HOME, FOLDER), GONE = path.join(ROOT, '.removed'), dir = n => path.join(ROOT, n), file = (n, f) => path.join(ROOT, n, f);
  const names = () => { try { return fs.readdirSync(ROOT, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.') && fs.existsSync(file(d.name, 'project.json'))).map(d => d.name); } catch { return []; } };
  const same = n => cleanName(n).normalize('NFC').toLowerCase(), find = n => { const x = same(n); return names().find(t => same(t) === x); };
  const project = n => read(file(n, 'project.json'));
  function info(n) {
    const p = project(n); if (!Array.isArray(p?.clips) || !Array.isArray(p.tracks)) return null; const main = p.tracks.filter(t => t.kind === 'video').pop()?.id;
    return { name: n, from: p.saved?.from || '', at: p.saved?.at || time(file(n, 'project.json')), width: p.width, height: p.height, fps: p.fps, length: Math.max(0, ...p.clips.map(c => c.start + c.dur)), scenes: p.clips.filter(c => c.track === main).length, clips: p.clips.length,
      looks: Shared.looks(p), poster: time(file(n, '.cache/poster.jpg')), film: time(file(n, 'film.mp4')), style: fs.existsSync(file(n, 'STYLE.md')), source: fs.existsSync(file(n, 'source')), folder: dir(n) };
  }
  // what is inside, for the opened card: every scene and sound once, with its preview
  function detail(n) {
    const p = project(n), l = new Map(), kind = id => p.tracks.find(t => t.id === id)?.kind; let note = ''; try { note = fs.readFileSync(file(n, 'STYLE.md'), 'utf8').slice(0, 6000); } catch {}
    for (const c of [...p.clips].sort((a, b) => a.start - b.start)) { if (kind(c.track) === 'text' || !c.media || l.has(c.media)) { if (l.has(c.media)) l.get(c.media).n++; continue; }
      let key; try { key = keyOf(c.media, fs.statSync(file(n, path.join('media', c.media)))); } catch { continue; } const d = read(file(n, `.cache/${key}.json`)) || {};
      l.set(c.media, { id: c.id, n: 1, label: c.label || c.media.replace(/\.\w+$/, ''), media: c.media, kind: kind(c.track), dur: c.dur, key, thumbs: d.thumbs || 0, w: d.w, h: d.h, picture: /\.(png|jpe?g|webp)$/i.test(c.media) }); }
    return { ...info(n), note, items: [...l.values()], flow: p.tracks.map(t => ({ hue: Shared.hue(t, p.tracks), at: p.clips.filter(c => c.track === t.id).map(c => [c.start, c.dur]) })).filter(t => t.at.length) };
  }
  // puts one file of a template, with its previews, among the files of the video in the folder "to". Gives the name it got there
  function give(n, f, to) {
    const from = file(n, path.join('media', path.basename(f))), st = fs.statSync(from), ext = path.extname(f), stem = path.basename(f, ext), free = name => path.join(to, 'media', name); let name = stem + ext;
    for (let i = 2; fs.existsSync(free(name)); i++) { const o = fs.statSync(free(name)); if (o.size === st.size && Math.abs(o.mtimeMs - st.mtimeMs) < 2) return name; name = `${stem} ${i}${ext}`; }
    const tmp = path.join(to, '.cache', 'up-' + crypto.randomUUID()); fs.cpSync(from, tmp, { preserveTimestamps: true, mode: CLONE }); const a = keyOf(path.basename(from), st), z = keyOf(name, fs.statSync(tmp)), old = file(n, '.cache');
    for (const x of fs.existsSync(old) ? fs.readdirSync(old).filter(x => x.startsWith(a + '.')) : []) { const t = path.join(to, '.cache', z + x.slice(16)); if (x.endsWith('.json')) fs.writeFileSync(t, fs.readFileSync(path.join(old, x), 'utf8').replaceAll(a, z)); else fs.copyFileSync(path.join(old, x), t, CLONE); }
    fs.renameSync(tmp, free(name)); return name;
  }
  const list = () => names().map(info).filter(Boolean).sort((a, b) => b.at - a.at);
  // keeps a video as a template. The one it replaces is put aside, and what Claude wrote about it stays
  function save({ from, project: p0, name, replace, film }) {
    const had = find(name), use = had || cleanName(name) || 'Template'; if (had && !replace) throw Object.assign(Error(`There already is a template called "${had}"`), { had });
    if (!p0.clips.length) throw Error('Put something on the timeline first'); const { rev, saved, template, ...p } = p0, tmp = dir('.new-' + crypto.randomUUID()); fs.mkdirSync(tmp, { recursive: true });
    p.clips = p.clips.map(({ making, ...c }) => making && !c.media ? { ...c, making: true } : c); // a scene that is not finished keeps its place and its name
    try { copyFiles(from, tmp, new Set(p.clips.map(c => c.media).filter(Boolean))); if (film) fs.copyFileSync(film, path.join(tmp, 'film.mp4'), CLONE);
      if (had) for (const f of ['STYLE.md', 'source']) if (fs.existsSync(file(had, f))) fs.cpSync(file(had, f), path.join(tmp, f), { recursive: true, preserveTimestamps: true, mode: CLONE });
      fs.writeFileSync(path.join(tmp, 'project.json'), JSON.stringify({ ...p, name: use, saved: { from: p.name, at: Date.now() } }, null, 2)); if (had) remove(had); fs.renameSync(tmp, dir(use));
    } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
    return info(use);
  }
  // removed templates are put aside for 30 days, so that taking one away can be undone
  function remove(n) { fs.mkdirSync(GONE, { recursive: true }); sweep(); const id = Date.now() + ' ' + n; fs.renameSync(dir(n), path.join(GONE, id)); return id; }
  function restore(id) { const n = String(id).replace(/^\d+ /, ''), from = path.join(GONE, path.basename(String(id))); if (!/^\d+ ./.test(id) || !fs.existsSync(from)) throw Error('That template is gone'); if (find(n)) throw Error(`There already is a template called "${n}"`); fs.renameSync(from, dir(n)); return info(n); }
  function sweep() { try { for (const f of fs.readdirSync(GONE)) if (Date.now() - parseInt(f) > 30 * 864e5) fs.rmSync(path.join(GONE, f), { recursive: true, force: true }); } catch {} }
  sweep(); return { list, find, info, detail, project, dir, save, give, remove, restore };
};
Object.assign(module.exports, { keyOf, copyFiles, FOLDER });
