// The browser version: what the local server does, done inside the page. The editor asks the same addresses as always and gets the same answers
(W => {
  const { setTimeout, clearTimeout } = W.clock;
  const { copy, wait, rand } = W, J = JSON.stringify, tidy = n => Shared.cleanName(n || '').replace(/\s+/g, ' '), same = n => tidy(n).normalize('NFC').toLowerCase(), pad = (x, n = 2) => String(x).padStart(n, '0');
  const no = (status, error, more) => { throw Object.assign(Error(error || 'No'), { status, data: { error, ...more } }); };
  // A record that cannot be saved is tried again until it works. W.trouble shows a line about it on the page
  const newest = new Map(), bad = new Set(); W.trouble = () => {};
  const put = W.keep = async (path, data) => { const n = {}; newest.set(path, n); while (newest.get(path) === n) { try { await W.put(path, data); if (newest.get(path) === n) newest.delete(path); if (bad.delete(path) && !bad.size) W.trouble(null); return true; } catch (e) { console.error(path, e); bad.add(path); W.trouble(e); await wait(8000); } } return false; };
  const later = (v, k, ms, fn) => { clearTimeout(v.t[k]); v.jobs[k] = fn; v.t[k] = setTimeout(() => { v.t[k] = 0; fn(v); }, ms); };
  W.busy = () => W.saving() || newest.size > 0 || [...open.values()].some(v => Object.values(v.t).some(Boolean)); // something is not saved yet

  /* ---------- the videos and templates there are ---------- */
  const videos = W.videos = new Map(), shelf = W.shelf = new Map(), open = new Map(), alive = x => !x.gone; let brand = {}, keys = {};
  W.here = ''; W.findVideo = k => videos.get(k) && alive(videos.get(k)) ? k : [...videos].find(([, x]) => alive(x) && same(x.name) === same(k))?.[0];
  const findTpl = k => [...shelf].find(([id, x]) => alive(x) && (id === k || same(x.name) === same(k)))?.[0];
  const newId = n => { const s = n.normalize('NFKD').replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, ''); return `${!s || /^comment/.test(s) ? 'video' + (s && '-') + s : s}-${rand(4)}`; };
  // The cover picture of a video or template is a record of its own, so that a chat can read the list of videos without reading pictures
  const covers = W.covers = new Map(), seen = W.seen = (kind, id, d) => { const poster = covers.get(`${kind}-${id}`) || d.poster; return poster ? { ...d, poster } : d; };
  const putEntry = W.putEntry = (kind, id, { poster, ...x }) => { const k = `${kind}-${id}`; if (poster && covers.get(k) !== poster) { covers.set(k, poster); put('covers/' + k, { src: poster }); } return put(`${kind}/${id}`, x); };
  W.load = async () => {
    const [v, t, b, k, c] = await Promise.all([W.list('videos'), W.list('templates'), W.get('brand/kit'), W.get('keys/set'), W.list('covers')]); for (const [id, d] of c) covers.set(id, d.src); for (const [id, d] of v) videos.set(id, seen('videos', id, d)); for (const [id, d] of t) shelf.set(id, seen('templates', id, d)); brand = b || {}; keys = k || {};
    if (brand.logo) await W.files.url('brand-logo'); await Promise.all(v.filter(([, d]) => d.film).map(([id]) => W.files.url('film-' + id)));
  };
  W.fileName = (name, extra = '', ext = 'mp4') => { const d = new Date(); return `${(name || '').replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').trim() || 'video'}${extra}-${d.getFullYear()}-${[d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].map(x => pad(x)).join('-')}.${ext}`; };

  /* ---------- one video ---------- */
  const BLANK = { name: 'My video', width: 1080, height: 1920, fps: 30, tracks: [{ id: 't1', name: 'Text', kind: 'text' }, { id: 'v2', name: 'V2', kind: 'video' }, { id: 'v1', name: 'V1', kind: 'video' }, { id: 'a1', name: 'A1', kind: 'audio' }, { id: 'a2', name: 'A2', kind: 'audio' }], clips: [] };
  const frameOf = p => ({ width: p.width, height: p.height, fps: p.fps }), shape = p => ({ ...frameOf(p), tracks: p.tracks, clips: p.clips }), total = p => Math.max(0, ...p.clips.map(c => c.start + c.dur));
  // a file as it is saved: the sound levels as text, without what only counts in this page
  const packed = ({ key, status, why, wait, lost, here, ...m }) => ({ ...m, ...(why ? { why } : {}), ...(m.peaks ? { peaks: btoa(String.fromCharCode(...m.peaks.slice(0, 6e4))) + (m.peaks.length > 6e4 ? btoa(String.fromCharCode(...m.peaks.slice(6e4, 1.2e5))) : '') } : {}) }), peaksOf = s => typeof s === 'string' ? [...atob(s)].map(c => c.charCodeAt(0)) : s;
  const filePath = (v, m) => v.at('files/' + m.key), keepMedia = W.keepMedia = (v, m) => put(filePath(v, m), packed(m));
  // Every saved state has a key and the keys of the states before it. So an old copy, which can arrive late, is not taken for a change made somewhere else, and two pages that change something at the same moment both keep their work
  const joined = (a = [], b = []) => [...new Set([...a, ...b])].slice(-40);
  const keyOf = d => d.key || 'at' + d.at, unsaved = v => v.tip !== keyOf(v.saved), canon = o => Array.isArray(o) ? o.map(canon) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map(k => [k, canon(o[k])])) : o, alike = (a, b) => { const s = ({ rev, clips, ...p }) => J(canon({ ...p, clips: [...clips].sort((x, y) => x.id < y.id ? -1 : 1) })); return s(a) === s(b); };
  const learn = (v, d) => { v.tip = keyOf(d); v.line = [...new Set([...v.line, ...(d.from || []), v.tip])].slice(-80); v.states.set(v.tip, d.project); for (const k of v.states.keys()) { if (v.states.size <= 20) break; v.states.delete(k); } };
  W.open = async id => {
    if (open.has(id)) return open.get(id); const at = x => `videos/${id}/${x}`, one = (x, k) => W.get(at('now/' + x)).then(d => d?.[k]);
    const [now, chat, ideas, versions, files, scenes, steps] = await Promise.all([W.get(at('now/project')), one('chat', 'list'), one('ideas', 'list'), one('versions', 'list'), W.list(at('files')), W.list(at('scenes')), W.list(at('steps'))]); if (!now) return null;
    const v = { id, at, project: now.project, saved: now, chat: (chat || []).filter(m => !m.busy), ideas: ideas || [], versions: versions || [], scenes: new Map(scenes), media: new Map(), working: false, t: {}, jobs: {}, did: now.did || [], state: {}, styled: null, line: [], states: new Map() }; learn(v, now);
    const d = W.draft.take(id); if (d) { W.draft.clear(id); if (d.project && !v.line.includes(d.key)) { v.did = joined(v.did, d.did); const p = keyOf(now) === d.from ? d.project : Shared.merge(canon(d.was), canon(d.project), canon(now.project)); v.project = { ...p, rev: Math.max(p.rev, now.project.rev) + 1 }; } } // changes from the moment the page closed
    readSteps(v, steps); open.set(id, v); if (v.project !== now.project) { record(v, 'you'); keepProject(v); }
    await Promise.all(files.map(([key, m]) => ready(v, key, m))); return v;
  };
  async function ready(v, key, d) { const m = { ...d, key, status: d.why ? 'error' : 'ready', ...(d.peaks ? { peaks: peaksOf(d.peaks) } : {}) }; v.media.set(m.name, m); if (m.why) return m; if (m.code === true) { if (!await W.files.url(key + '.jpg') && !m.strip) W.strips(v, m); return m; }
    const [a, b] = await Promise.all([W.files.url(key), m.kind === 'video' ? W.files.url(key + '.jpg') : '']); if (!a && !m.asset) { m.status = 'error'; m.lost = true; m.why = W.where === 'account' ? 'This file is in the browser where you added it. Add it here again to use it' : 'This file is gone from this browser. Add it again to use it'; } else if (m.kind === 'video' && !b && !m.strip) W.strips?.(v, m); return m; }
  const tell = W.tell = (v, type, data = {}) => { if (v.id === W.here) send(type, data); };
  const ears = new Set(), send = W.send = (type, data = {}) => { const s = J({ type, ...data }); setTimeout(() => { for (const e of ears) e.onmessage?.({ data: s }); }); };
  window.EventSource = class { constructor() { ears.add(this); W.ready.then(() => setTimeout(() => { this.onopen?.(); this.onmessage?.({ data: J({ type: 'hello', v: 1 }) }); })); } close() { ears.delete(this); } };

  /* ---------- checks, history and saving: as on the server ---------- */
  W.clean = (m, c, kind) => { if (kind === 'text') throw Error('words cannot be "making": add them as a text clip'); if (m !== true && (typeof m !== 'object' || m.file || m.frames?.length)) throw Error('here, use "making": true, and send the scene itself with "do": "scene"'); return { frames: [], dur: +((c.in || 0) + c.dur).toFixed(3), start: +(c.start - (c.in || 0)).toFixed(3), key: 'm' + c.id }; };
  function check(p) {
    const num = (v, min = -Infinity) => Number.isFinite(v) && v >= min; if (!p || !Array.isArray(p.tracks) || !Array.isArray(p.clips)) throw Error('tracks and clips must be lists');
    if (!num(p.width, 16) || !num(p.height, 16) || !num(p.fps, 1) || p.width % 2 || p.height % 2) throw Error('width and height must be even numbers, and fps a number');
    const tracks = new Map(p.tracks.map(t => [t.id, t])), ids = new Set();
    for (const c of p.clips) {
      const t = tracks.get(c.track); if (!c.id || ids.has(c.id)) throw Error(`missing or repeated clip id "${c.id}"`); ids.add(c.id); if (!t) throw Error(`clip ${c.id}: no track "${c.track}"`); if (!num(c.start, 0) || !num(c.dur, .001)) throw Error(`clip ${c.id}: bad start or dur`);
      for (const k of ['in', 'volume', 'fadeIn', 'fadeOut', 'scale', 'motionDur', 'transDur']) if (c[k] !== undefined && !num(c[k], 0)) throw Error(`clip ${c.id}: bad ${k}`); for (const k of ['x', 'y']) if (c[k] !== undefined && !num(c[k])) throw Error(`clip ${c.id}: bad ${k}`);
      if (t.kind === 'text') { if (typeof c.text !== 'string') throw Error(`clip ${c.id}: text missing`); if (c.size !== undefined && !num(c.size, 1)) throw Error(`clip ${c.id}: size must be a number`); if (c.times !== undefined && !(Array.isArray(c.times) && c.times.every(x => num(x)))) throw Error(`clip ${c.id}: times must be a list of seconds`); delete c.making; }
      else { if (c.making && !c.making.key) { c.making = W.clean(c.making, c, t.kind); c.media ??= ''; } if (typeof c.media !== 'string') throw Error(`clip ${c.id}: media missing`); }
    }
    return p;
  }
  // The steps of a video: 25 in a record, so that a change writes little
  const N = 25; function readSteps(v, l) { const st = new Map(l), b = st.get('base'); st.delete('base'); v.hist = b ? { off: b.off || 0, base: b.base, steps: [...st].filter(([k]) => +k * N >= (b.off || 0)).sort(([a], [c]) => a - c).flatMap(([, d]) => d.steps) } : { off: 0, base: copy(shape(v.project)), steps: [] }; v.from = b ? Infinity : 0; v.all = !b; v.known = copy(shape(v.project)); if (!b) later(v, 'steps', 800, saveSteps); }
  async function saveSteps(v) {
    const { off, base, steps } = v.hist, n = off + steps.length, from = Math.floor(Math.max(off, v.from) / N); v.from = Infinity; if (v.all) { v.all = false; put(v.at('steps/base'), copy({ base, off })); for (let i = off / N - 8; i < off / N; i++) if (i >= 0) W.del(v.at('steps/' + pad(i, 6))).catch(() => {}); }
    for (let i = from; i * N < n; i++) put(v.at('steps/' + pad(i, 6)), copy({ steps: steps.slice(i * N - off, (i + 1) * N - off) }));
  }
  function addStep(v, st) { const h = v.hist; h.steps.push(st); touch(v); if (h.steps.length > 600) { v.hist = { off: h.off + 200, base: h.steps.slice(0, 200).reduce(Shared.after, h.base), steps: h.steps.slice(200) }; v.all = true; } }
  const touch = v => { v.from = Math.min(v.from, v.hist.off + v.hist.steps.length - 1); later(v, 'steps', 800, saveSteps); };
  function record(v, by, note) {
    const now = copy(shape(v.project)), was = new Map(v.known.clips.map(c => [c.id, J(c)])), ids = new Set(now.clips.map(c => c.id)), st = { at: Date.now(), by, put: now.clips.filter(c => J(c) !== was.get(c.id)) }, gone = v.known.clips.filter(c => !ids.has(c.id)).map(c => c.id);
    if (gone.length) st.gone = gone; if (J(v.known.tracks) !== J(now.tracks)) st.tracks = now.tracks; if (J(frameOf(v.known)) !== J(frameOf(now))) st.frame = frameOf(now); if (note) st.note = String(note).slice(0, 200); if (!st.put.length && !st.gone && !st.tracks && !st.frame) return;
    const last = v.hist.steps.at(-1), key = s => s.put.map(c => c.id).sort().join(); v.known = now;
    if (last && !last.ask && by === 'you' && last.by === 'you' && st.at - last.at < 8000 && !note && !last.note && !st.gone && !last.gone && st.put.length && key(st) === key(last)) { Object.assign(last, st, last.tracks && !st.tracks ? { tracks: last.tracks } : {}); return touch(v); }
    addStep(v, st);
  }
  async function keepProject(v, who) {
    const now = { project: copy(v.project), page: W.me, at: Date.now(), key: rand(6), from: v.line.slice(-40), ...(v.did.length ? { did: v.did } : {}), ...(who ? { who } : {}) }; learn(v, now); later(v, 'entry', 1500, saveEntry); if (W.where === 'account') later(v, 'brief', 4000, W.brief || (() => {}));
    if (await put(v.at('now/project'), now)) { v.saved = now; W.draft.clear(v.id); }
  }
  // the line in the list of videos
  const saveEntry = v => { const p = v.project, x = { ...videos.get(v.id), name: p.name, changed: Date.now(), width: p.width, height: p.height, length: +total(p).toFixed(3), clips: p.clips.length, making: p.clips.filter(c => c.making && !c.media).length }; if (p.template) x.template = p.template; videos.set(v.id, x); putEntry('videos', v.id, x); };
  function commit(v, p, who, note, by, more) { v.project = { ...copy(p), rev: v.project.rev + 1 }; record(v, who, note); keepProject(v, who); tell(v, 'project', { rev: v.project.rev, by, ...more }); return v.project.rev; }
  function keepVersion(v, name, auto, of = v.project) { const { rev, ...p } = of; let id = Date.now(); while (v.versions.some(x => +x.id === id)) id++; put(v.at('versions/' + id), { project: copy(p) }); v.versions = [{ id: String(id), name, auto: !!auto, clips: p.clips.length }, ...v.versions]; for (const x of v.versions.filter(x => x.auto).slice(30)) { W.del(v.at('versions/' + x.id)).catch(() => {}); v.versions = v.versions.filter(y => y !== x); } put(v.at('now/versions'), { list: copy(v.versions) }); }
  addEventListener('pagehide', () => { for (const v of open.values()) draft(v); }); const draft = v => { if (unsaved(v)) W.draft.save(v.id, { key: v.tip, from: keyOf(v.saved), was: v.saved.project, project: v.project, did: v.did }); };

  /* ---------- the same video in another tab, on another computer, or changed by Claude ---------- */
  const theirs = (v, d) => { if (!d?.project || v.line.includes(keyOf(d))) return; const base = [...(d.from || [])].reverse().map(k => v.states.get(k)).find(Boolean);
      if (!base) keepVersion(v, 'From another window', true, d.project); // it grew from a state this page has never seen: mine stays, and that one is kept as a version
      const p = base ? Shared.merge(canon(base), canon(v.project), canon(d.project)) : v.project, same = alike(p, d.project), rev = Math.max(v.project.rev, d.project.rev) + 1; learn(v, d); v.did = joined(v.did, d.did); v.saved = d; v.project = { ...copy(p), rev }; v.known = copy(shape(v.project)); if (!same) keepProject(v); later(v, 'theirs', 2500, async v => { try { readSteps(v, await W.list(v.at('steps'))); } catch {} }); tell(v, 'project', { rev: v.project.rev, by: d.who === 'claude' ? 'claude' : 'other' }); };
  // a video that is not on this screen: as it is saved now, because somebody may have changed it since this page read it
  const until = async (ok, ms) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await wait(40); return ok(); }, clean = v => !unsaved(v) && ![...newest.keys()].some(p => p.startsWith(v.at('')));
  W.reopen = async id => { const v = open.get(id); if (v) { for (const [k, t] of Object.entries(v.t)) if (t) { clearTimeout(t); v.t[k] = 0; await v.jobs[k](v); } if (await until(() => clean(v), 1e4)) open.delete(id); } return W.open(id); };
  // Until a change is saved. Not on this screen: then also until no other page has written over it at the same moment
  W.settled = async v => { await until(() => !unsaved(v), 12e3); if (v.id === W.here || W.where !== 'account') return; await wait(900); theirs(v, await W.get(v.at('now/project')).catch(() => null)); await until(() => !unsaved(v), 6e3); };
  W.follow = v => {
    W.watch(v.at('now/project'), d => theirs(v, d));
    W.watch(v.at('files'), async l => { let n = 0; for (const [key, d] of l) if (![...v.media.values()].some(m => m.key === key && !(m.lost && d.asset))) { if (d.code) v.scenes.set(key, await W.get(v.at('scenes/' + key))); await ready(v, key, d); n++; } if (n) tell(v, 'media'); }, true);
    W.watch(v.at('now/chat'), d => { if (!d?.list || d.page === W.me) return; const id = m => m.at + m.who + m.text, l = new Map(d.list.map(m => [id(m), m])), there = new Set(l.keys()); for (const m of v.chat) l.set(id(m), { ...m, ...(m.sent || l.get(id(m))?.sent ? { sent: true } : {}) }); const all = [...l.values()].sort((a, b) => a.at - b.at || b.who.localeCompare(a.who) || a.text.localeCompare(b.text)); // the same order in every page, also for two lines of the same moment
      if (all.filter(m => !m.busy).slice(-200).some(m => !there.has(id(m)))) later(v, 'chat', 700, keepChat); if (all.length === v.chat.length) return; v.chat = all; tellChat(v); }); // a line that the record lacks is written again, so that no page loses it
  };

  /* ---------- the talk with Claude ---------- */
  const status = v => ({ linked: !!W.canAsk?.(), working: v.working, queued: v.chat.filter(m => m.who === 'you' && !m.sent).length }), tellChat = v => tell(v, 'chat', { chat: v.chat, ...status(v) }), keepChat = v => { v.chat = v.chat.slice(-200); put(v.at('now/chat'), { page: W.me, list: copy(v.chat.filter(m => !m.busy)) }); };
  W.say = (v, text, busy) => { v.chat = v.chat.filter(m => !m.busy); if (text) v.chat.push({ who: 'claude', text: String(text).slice(0, 8000), at: Date.now(), ...(busy ? { busy: true } : {}) }); v.working = !!busy; if (!busy) keepChat(v); tellChat(v); };
  W.heard = (v, m) => { keepVersion(v, 'Before: ' + m.text.slice(0, 60), true); addStep(v, { at: Date.now(), by: 'you', ask: m.text.slice(0, 300) }); m.sent = true; v.working = true; keepChat(v); tellChat(v); };
  W.setIdeas = (v, l) => { if (!Array.isArray(l) || l.some(i => typeof i?.title !== 'string' || typeof i?.prompt !== 'string')) no(400, 'ideas must be a list with title and prompt'); v.ideas = l.slice(0, 6).map(i => ({ title: i.title.slice(0, 80), why: String(i.why || '').slice(0, 200), prompt: i.prompt.slice(0, 1000), ...(i.uses ? { uses: String(i.uses).slice(0, 60) } : {}) })); put(v.at('now/ideas'), { list: v.ideas }); tell(v, 'ideas', { ideas: v.ideas }); return {}; };
  // a list of changes, checked and used together. Scenes and sounds written as code are tried first (scene.js)
  W.edit = async (v, b) => {
    if (b.mark && v.did.includes(b.mark)) return { rev: v.project.rev, touched: [], notes: ['This change was on the timeline already'] };
    let r, x; try { x = W.before ? await W.before(v, b.ops) : { ops: b.ops }; r = W.apply(v.project, x.ops, n => x.media?.get(n) || v.media.get(n)); check(r.project); } catch (e) { no(400, e.message); }
    if (!b.dryRun) { await x.keep?.(); if (b.mark) v.did = joined(v.did, [b.mark]); commit(v, r.project, b.by === 'fix' ? 'you' : 'claude', b.note, b.by === 'fix' ? 'fix' : 'claude', { touched: r.touched }); } return { rev: v.project.rev, touched: r.touched, notes: [...r.notes, ...(x.notes || [])] };
  };

  /* ---------- new videos, copies and templates ---------- */
  const filesOf = (v, used) => [...v.media.values()].filter(m => m.status !== 'preparing' && !(m.why && !m.lost) && (!used || used.has(m.name))).map(m => { const { why, ...o } = m; return [m.key, packed(o)]; });
  W.create = async (name, from, size) => {
    const id = newId(name), at = x => `videos/${id}/${x}`, { rev, saved, template, ...p } = copy(from?.project || { ...BLANK, ...size }), project = { rev: 1, ...p, name, ...(from?.template ? { template: from.template } : {}) };
    await Promise.all([...[...from?.files || []].map(([k, m]) => W.put(at('files/' + k), m)), ...(from?.scenes || []).map(([k, s]) => W.put(at('scenes/' + k), s)), W.put(at('now/project'), { project, page: W.me, at: Date.now() })]);
    const x = { name, changed: Date.now(), width: p.width, height: p.height, length: +total(p).toFixed(3), clips: p.clips.length, making: p.clips.filter(c => c.making && !c.media).length, ...(from?.poster ? { poster: from.poster } : {}), ...(project.template ? { template: project.template } : {}) }; await putEntry('videos', id, x); videos.set(id, x); return id;
  };
  const source = async k => { const id = W.findVideo(k), v = id && await W.open(id); return v && { name: v.project.name, project: v.project, files: filesOf(v), scenes: [...v.scenes], poster: videos.get(id).poster }; };
  const inside = new Map(), template = async k => { const id = findTpl(k), x = id && shelf.get(id); if (!x) return; if (!inside.has(id)) { const d = await W.get(`templates/${id}/now/project`); if (!d) return; inside.set(id, { id, ...d, files: new Map(d.files) }); } return { ...inside.get(id), name: x.name, poster: x.poster, template: x.name }; };
  W.fromTemplate = async k => await template(k) || no(404, `No template called "${k}"`);
  const tplInfo = (p, x) => ({ width: p.width, height: p.height, fps: p.fps, length: +total(p).toFixed(3), scenes: p.clips.filter(c => c.track === p.tracks.filter(t => t.kind === 'video').pop()?.id).length, clips: p.clips.length, looks: Shared.looks(p), ...x }), tplCard = x => { const { poster, gone, ...o } = x; return { ...o, poster: poster ? x.at : 0, film: 0, style: true, source: false, folder: '' }; };
  async function saveTpl(b) {
    const id = W.findVideo(b.video); if (!id) no(404, `No video called "${b.video}"`); const v = await W.open(id), had = findTpl(b.name || v.project.name), use = had ? shelf.get(had).name : tidy(b.name || v.project.name) || 'Template'; if (had && !b.replace) no(409, `There already is a template called "${use}"`, { had: use }); if (!v.project.clips.length) no(409, 'Put something on the timeline first');
    const { rev, saved, template: t, ...p } = copy(v.project), at = Date.now(), tid = newId(use); p.clips = p.clips.map(({ making, ...c }) => making && !c.media ? { ...c, making: true } : c); const used = new Set(p.clips.map(c => c.media)), files = filesOf(v, used), keep = new Set(files.map(f => f[0]));
    await W.put(`templates/${tid}/now/project`, copy({ project: { ...p, name: use }, files, scenes: [...v.scenes].filter(([k]) => keep.has(k)) })); const x = copy(tplInfo(p, { name: use, from: v.project.name, at, ...(videos.get(id).poster ? { poster: videos.get(id).poster } : {}) })); await putEntry('templates', tid, x); if (had) goneTpl(had); shelf.set(tid, x); send('templates'); return tplCard(x);
  }
  const goneTpl = id => { const x = { ...shelf.get(id), gone: Date.now() }; shelf.set(id, x); putEntry('templates', id, x); };
  async function detail(k) {
    const t = await template(k), p = t.project, l = new Map(), kind = id => p.tracks.find(t => t.id === id)?.kind, by = new Map([...t.files].map(([key, m]) => [m.name, { ...m, key }]));
    for (const c of [...p.clips].sort((a, b) => a.start - b.start)) { if (l.has(c.media)) { l.get(c.media).n++; continue; } const m = kind(c.track) !== 'text' && by.get(c.media); if (!m) continue; l.set(c.media, { id: c.id, n: 1, label: c.label || c.media.replace(/\.\w+$/, ''), media: c.media, kind: kind(c.track), dur: c.dur, key: m.key, thumbs: m.thumbs || 0, w: m.w, h: m.h, picture: m.kind === 'image' }); }
    await Promise.all([...l.values()].map(i => i.kind === 'video' && !i.picture ? W.files.url(i.key + '.jpg') : W.files.url(i.key)));
    return { ...tplCard(shelf.get(t.id)), note: '', items: [...l.values()], flow: p.tracks.map(t => ({ hue: Shared.hue(t, p.tracks), at: p.clips.filter(c => c.track === t.id).map(c => [c.start, c.dur]) })).filter(t => t.at.length) };
  }
  const freeName = W.freeName = (v, name) => { const i = name.lastIndexOf('.'), ext = i > 0 ? name.slice(i) : '', stem = i > 0 ? name.slice(0, i) : name; let n = name; for (let k = 2; v.media.has(n); k++) n = `${stem} ${k}${ext}`; return n; };
  async function bring(v, b) {
    const t = await template(b.template), c = t?.project.clips.find(c => c.id === b.clip), f = c?.media && [...t.files].find(([, m]) => m.name === c.media); if (!f) no(404, 'That is not in the template any more'); const [key, m] = f, have = [...v.media.values()].find(x => x.key === key); if (have) return { name: have.name, clip: c };
    const name = freeName(v, m.name), s = m.code && t.scenes.find(([k]) => k === key)?.[1]; if (s) { v.scenes.set(key, s); put(v.at('scenes/' + key), s); } const d = { ...copy(m), name, placed: Date.now() }; put(v.at('files/' + key), d); await ready(v, key, d); tell(v, 'media'); return { name, clip: c };
  }

  /* ---------- removing a video, with a way back ---------- */
  W.removeVideo = id => { const x = { ...videos.get(id), gone: Date.now() }; videos.set(id, x); return putEntry('videos', id, x); };
  W.returnVideo = id => { const { gone, ...x } = videos.get(id); if (W.findVideo(x.name)) x.name = `${x.name} (back)`; videos.set(id, x); return putEntry('videos', id, x); };
  // three days later their records go, and the files that nothing else uses
  W.sweep = async () => {
    if (W.where === 'account') for (const c of ['answers', 'edits']) for (const [k, d] of await W.list(c)) if ((d.done || d.error) && Date.now() - (d.at || 0) > 864e5) await W.del(`${c}/${k}`); // answered long ago
    const old = m => [...m].filter(([, x]) => x.gone && Date.now() - x.gone > 3 * 864e5).map(([id]) => id), dead = old(videos), deadT = old(shelf); if (!dead.length && !deadT.length) return 0; const used = new Set(), mine = new Map();
    for (const [id] of videos) for (const [k, m] of await W.list(`videos/${id}/files`)) dead.includes(id) ? mine.set(k, m) : used.add(k); for (const [id] of shelf) for (const [k, m] of (await W.get(`templates/${id}/now/project`))?.files || []) deadT.includes(id) ? mine.set(k, m) : used.add(k);
    for (const [k, m] of mine) if (!used.has(k)) { await W.files.drop(k, m.asset); await W.files.drop(k + '.jpg', m.strip); }
    for (const id of dead) { for (const c of ['files', 'scenes', 'steps', 'versions', 'now']) for (const [k] of await W.list(`videos/${id}/${c}`)) await W.del(`videos/${id}/${c}/${k}`); await W.files.drop('film-' + id); await W.del('covers/videos-' + id); await W.del('videos/' + id); videos.delete(id); W.draft.clear(id); } for (const id of deadT) { await W.del(`templates/${id}/now/project`); await W.del('covers/templates-' + id); await W.del('templates/' + id); shelf.delete(id); } return dead.length + deadT.length;
  };

  /* ---------- the addresses ---------- */
  const small = async (b, w = 320) => { const i = await createImageBitmap(b), c = document.createElement('canvas'); c.width = Math.round(Math.min(w, w * i.width / Math.max(i.width, i.height) * 1.2)); c.height = Math.round(c.width * i.height / i.width); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); let u; for (let q = .72; q > .2 && (!u || u.length > 34e3); q -= .12) u = c.toDataURL('image/jpeg', q); return u; };
  const ONE = { // for the open video
    'GET project': v => v.project,
    'GET media': v => [...v.media.values()].map(({ wait, ...m }) => ({ ...m, path: '', ...(m.kind === 'video' ? { proxy: m.key + '.mp4' } : {}) })),
    'PUT project'(v, b, q, o) { if (b.base !== v.project.rev) no(409, '', { rev: v.project.rev }); try { check(b.project); } catch (e) { no(400, e.message); } const rev = commit(v, b.project, 'you', b.note, b.by); if (o.keepalive) draft(v); return { rev }; },
    'POST edit': (v, b) => W.edit(v, b),
    async 'POST style'(v, b) {
      const t = await template(b.template) || await source(b.template); if (!t) no(404, `No template called "${b.template}"`); const page = b.by === 'page', base = v.styled?.rev === v.project.rev ? v.styled.was : v.project, { project: p } = Shared.restyle(base, t.project), now = new Map(v.project.clips.map(c => [c.id, J(c)])), touched = p.clips.filter(c => J(c) !== now.get(c.id)).map(c => c.id);
      if (touched.length) { check(p); commit(v, p, page ? 'you' : 'claude', `Used the style of "${t.name}"`, page ? 'style' : 'claude', { touched, name: t.name }); v.styled = { rev: v.project.rev, was: base }; } return { rev: v.project.rev, touched, name: t.name }; },
    'POST bring': bring, 'GET making': () => ({}), 'GET ideas': v => v.ideas, 'PUT ideas': (v, b) => W.setIdeas(v, b.ideas),
    'GET steps'(v, b, q) { const off = v.hist.off, total = off + v.hist.steps.length, s = q.get('since'); return s != null && +s >= off && +s <= total ? { total, steps: v.hist.steps.slice(+s - off) } : { ...v.hist, total }; },
    'GET exports': v => { const f = videos.get(v.id)?.film; return { folder: '', note: W.filmNote?.() || '', files: f && W.files.now('film-' + v.id) ? [f] : [] }; },
    'GET versions': v => v.versions, 'POST versions': (v, b) => { keepVersion(v, tidy(b.name) || 'Saved version'); return v.versions; },
    async 'POST versions/restore'(v, b) { const x = v.versions.find(x => x.id === String(b.id)), d = x && await W.get(v.at('versions/' + x.id)); if (!d) no(404, 'That version is gone'); const p = check(d.project); keepVersion(v, 'Before going back', true); commit(v, { ...p, name: v.project.name }, 'you', `Went back to "${x.name}"`, 'version'); return v.versions; },
    async 'POST logo'(v) { const b = brand.logo && await W.files.blob('brand-logo', brand.logoAsset); if (!b) no(404, 'No logo saved yet'); const had = [...v.media.values()].find(m => m.logo === brand.logoAt); if (had) return { name: had.name }; return { name: await W.addFile(v, 'Brand logo' + brand.logo.slice(brand.logo.lastIndexOf('.')), b, { logo: brand.logoAt }) }; },
    'GET chat': v => ({ chat: v.chat, ...status(v) }),
    'POST chat'(v, b) { const text = String(b.text || '').trim().slice(0, 8000); if (!text) no(400, 'Type something first'); const c = v.project.clips.find(c => c.id === b.clip), m = { who: 'you', text, at: Date.now(), playhead: b.playhead, ...(b.how ? { how: b.how === 'template' ? 'template' : true } : {}), ...(c ? { clip: { id: c.id, shows: c.text ?? c.label ?? c.media } } : {}) }; v.chat.push(m); keepChat(v); tellChat(v); W.ask?.(v, m); return status(v); },
    'POST say': (v, b) => { W.say(v, b.text, b.busy); return {}; }, 'PUT state': (v, b) => { v.state = b; return {}; },
    async 'PUT poster'(v, b) { try { const x = videos.get(v.id), p = await small(b); if (p !== x.poster) { videos.set(v.id, { ...x, poster: p }); later(v, 'entry', 1500, saveEntry); } } catch {} return {}; },
    'POST upload': async (v, b, q) => ({ name: await W.addFile(v, q.get('name') || b.name || '', b) }),
    'POST export': () => no(400, 'Use the Export button'),
  };
  const card = ([id, x]) => ({ id, name: x.name, changed: x.changed, poster: x.poster ? x.changed : 0, film: x.film && W.files.now('film-' + id) ? x.film : null, width: x.width, height: x.height, clips: x.clips, making: x.making || 0, length: x.length });
  const kit = W.kit = () => { const { logoAsset, logoAt, ...o } = brand; return { ...o, logo: brand.logo || null }; };
  async function route(m, path, q, b, o) {
    const is = (a, p) => m === a && path === p; let x;
    if ((x = /^\/(?:v\/([^/]+)\/)?api\/(.+)$/.exec(path))) { const id = x[1] ? W.findVideo(x[1]) : W.here, v = id && await W.open(id); if (!v) no(404, 'That video is gone'); if (x[2].startsWith('build/')) return W.reel(v, x[2].slice(6), q, b); const f = ONE[`${m} ${x[2]}`]; if (!f) no(404, 'Not here'); return f(v, b, q, o); }
    if (is('GET', '/projects')) return [...videos].filter(([, x]) => alive(x)).map(card).sort((a, b) => b.changed - a.changed);
    if (is('POST', '/projects')) { const name = tidy(b.name), had = W.findVideo(name), want = b.template || b.from; if (!name) no(400, 'Give the video a name'); if (!want) return { name: had ? videos.get(had).name : name, created: !had, id: had || await W.create(name) }; const from = b.template ? await template(want) : await source(want) || await template(want); if (!from) no(404, `No ${b.template ? 'template' : 'video'} called "${want}"`); if (had) no(409, 'There already is a video with that name'); return { name, created: true, id: await W.create(name, from) }; }
    if (is('GET', '/templates')) return [...shelf.values()].filter(alive).map(tplCard).sort((a, b) => b.at - a.at);
    if (is('POST', '/templates')) { if (!b.restore) return saveTpl(b); const t = shelf.get(b.restore); if (!t) no(409, 'That template is gone'); if (findTpl(t.name)) no(409, `There already is a template called "${t.name}"`); const { gone, ...n } = t; shelf.set(b.restore, n); putEntry('templates', b.restore, n); send('templates'); return tplCard(n); }
    if ((x = /^\/templates\/([^/]+)(\/remove)?$/.exec(path))) { const id = findTpl(x[1]); if (!id) no(404, 'That template is gone'); if (!x[2]) return detail(x[1]); goneTpl(id); send('templates'); return { id }; }
    if (is('GET', '/brand')) return kit();
    if (is('PUT', '/brand')) { const o = { ...(brand.logo ? { logo: brand.logo, logoAt: brand.logoAt, ...(brand.logoAsset ? { logoAsset: brand.logoAsset } : {}) } : {}) }; for (const k of ['color', 'accent', 'box']) if (/^#[0-9a-f]{6}$/i.test(b[k])) o[k] = b[k]; for (const k of ['font', 'weight']) if (typeof b[k] === 'string') o[k] = b[k].slice(0, 40); brand = o; put('brand/kit', o); return kit(); }
    if (is('PUT', '/brand/logo')) { const e = /\.(png|jpe?g|webp)$/i.exec(q.get('name') || '')?.[1].toLowerCase(); if (!e) no(400, 'Use a PNG, JPG or WebP picture for the logo'); if (b.size > 2e7) no(413, 'That logo is larger than 20 MB'); await W.files.drop('brand-logo', brand.logoAsset); await W.files.keep('brand-logo', b); await W.files.url('brand-logo'); const s = await W.files.share(b, 'image/' + (e === 'jpg' ? 'jpeg' : e)); brand = { ...brand, logo: 'logo.' + e, logoAt: Date.now() }; delete brand.logoAsset; if (s.asset) brand.logoAsset = s.asset; put('brand/kit', brand); return kit(); }
    if (is('GET', '/keys')) return keys;
    if (is('PUT', '/keys')) { const own = {}; for (const [s, l] of Object.entries(b.own || {})) if (/^\w{1,20}$/.test(s) && l && typeof l === 'object') own[s] = Object.fromEntries(Object.entries(l).filter(([a, k]) => /^\w{1,30}$/.test(a) && typeof k === 'string' && k.length <= 30)); keys = { set: /^\w{1,20}$/.test(b.set) ? b.set : 'montuno', own }; put('keys/set', keys); return keys; }
    if (is('GET', '/tools')) return []; if (is('GET', '/ping')) return { app: 'timeline', version: W.version, home: '', where: W.whereText?.() || '' }; no(404, 'Not here');
  }
  const OURS = /^\/?(api\/|brand(\/|$)|keys$|tools$|projects$|templates(\/|$)|ping$|update(\?|$)|v\/)/;
  window.fetch = async (u, o = {}) => {
    const s = typeof u === 'string' ? u : u?.url || String(u); if (!OURS.test(s)) return W.net(u, o); const x = new URL(s.replace(/^\/?/, '/'), 'http://x'), b = typeof o.body === 'string' ? JSON.parse(o.body || '{}') : o.body; let status = 200, data;
    try { data = await route((o.method || 'GET').toUpperCase(), decodeURIComponent(x.pathname), x.searchParams, b, o); } catch (e) { status = e.status || 500; data = e.data || { error: e.message }; if (!e.status) console.error(e); } const t = J(data ?? {}); return { ok: status < 400, status, json: async () => JSON.parse(t), text: async () => t };
  };
  // where a picture, film or sound really is, for the addresses the page builds
  W.addr = u => {
    const l = String(u).split('?')[0].replace(/^\//, '').split('/').map(decodeURIComponent), v = open.get(W.here), at = (k, a) => W.files.now(k) || (a ? '/_blob/' + a : ''), of = m => m ? at(m.key, m.asset) : '', strip = m => m ? at(m.key + '.jpg', m.strip) : '';
    if (l[0] === 'media') return of(v?.media.get(l[1])); if (l[0] === 'cache') { const [k, e] = l[1].split('.'), m = [...v?.media.values() || []].find(m => m.key === k); return e === 'jpg' ? strip(m) : of(m); } if (l[0] === 'exports') return at(l[1]?.includes(' - how it was built') ? 'reel' : 'film-' + W.here); if (l[0] === 'brand') return at('brand-logo', brand.logoAsset);
    if (l[0] === 'v') { const id = W.findVideo(l[1]); return l[2] === 'exports' ? at('film-' + id) : videos.get(id)?.poster || ''; }
    if (l[0] === 'templates') { const id = findTpl(l[1]), t = inside.get(id); if (l[2] === 'poster.jpg') return shelf.get(id)?.poster || ''; if (l[2] === 'cache') { const k = l[3].split('.')[0]; return at(k + '.jpg', t?.files.get(k)?.strip); } const f = t && [...t.files].find(([, m]) => m.name === l[3]); return f ? at(f[0], f[1].asset) : ''; } return '';
  };
})(window.Web ??= {});
