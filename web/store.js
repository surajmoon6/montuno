// The browser version: where it keeps everything. Three places, tried in this order:
//   account   the person's own copy of this page on claude.ai: its database, and its files as assets. Never the page that everybody copies (web-original)
//   browser   this browser (IndexedDB): a page somebody else shares, or a website
//   nowhere   only this open tab, when the browser keeps nothing. The page says so
(W => {
  // Behind another tab the browser lets a page do something once a second, and after some minutes once a minute. A clock in a helper keeps going there, so Claude's changes still arrive.
  // The files of this folder use it instead of the page's own setTimeout and clearTimeout
  const { setTimeout, clearTimeout } = W.clock = (() => {
    const due = new Map(); let n = 0, w = null; const ring = i => { const d = due.get(i); due.delete(i); d?.fn(...d.args); };
    try { w = new Worker(URL.createObjectURL(new Blob(['const t = {}; onmessage = e => { const [i, ms] = e.data; clearTimeout(t[i]); delete t[i]; if (ms >= 0) t[i] = setTimeout(() => { delete t[i]; postMessage(i); }, ms); }'], { type: 'text/javascript' }))); w.onmessage = e => ring(e.data); w.onerror = () => { w = null; for (const [i, d] of due) window.setTimeout(ring, Math.max(0, d.at - performance.now()), i); }; } catch {}
    return { setTimeout(fn, ms = 0, ...args) { const i = ++n; due.set(i, { fn, args, at: performance.now() + ms }); w ? w.postMessage([i, ms]) : window.setTimeout(ring, ms, i); return i; }, clearTimeout(i) { if (due.delete(i)) w?.postMessage([i, -1]); } };
  })();
  const net = W.net = window.fetch.bind(window), wait = W.wait = ms => new Promise(r => setTimeout(r, ms)), copy = W.copy = o => o === undefined ? o : JSON.parse(JSON.stringify(o));
  const within = W.within = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(Object.assign(Error('No answer'), { slow: true })), ms); Promise.resolve(p).then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });
  const rand = W.rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  W.me = rand(8); try { W.me = sessionStorage['montuno:me'] || W.me; delete sessionStorage['montuno:me']; } catch {} // this open page. It keeps its name when it goes from one video to another (web.js)
  let db = null, assets = null, idb = null, chan = null; const mem = new Map(), held = new Map(), urls = new Map(), eyes = new Set();
  try { chan = new BroadcastChannel('montuno'); chan.onmessage = e => { for (const w of eyes) if (e.data === w.at || W.under(e.data, w.at)) w.read(); }; } catch {}

  /* ---------- records: a path such as videos/<id>/now/chat holds one object ---------- */
  const openIdb = () => within(new Promise((ok, no) => { const r = indexedDB.open('montuno', 1); r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('files'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }), 6000);
  const tx = (store, mode, fn) => new Promise((ok, no) => { const t = idb.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onabort = t.onerror = () => no(t.error || Error('Not saved')); });
  W.under = (path, list) => path.startsWith(list + '/') && !path.slice(list.length + 1).includes('/');
  const range = c => IDBKeyRange.bound(c + '/', c + '/\uffff'), kinds = {
    account: { get: p => db.doc(p).get().then(s => { if (s.metadata?.fromCache) throw far(); return s.exists ? copy(s.data()) : undefined; }), put: (p, d) => db.doc(p).set(d), del: p => db.doc(p).delete(), list: (c, i) => db.collection(c).limit(1000).get().then(q => { if (q.metadata?.fromCache && !(i > 2 && q.docs.length)) throw far(); return q.docs.map(d => [d.id, copy(d.data())]); }) },
    browser: { get: p => tx('docs', 'readonly', s => s.get(p)), put: (p, d) => tx('docs', 'readwrite', s => s.put(d, p)), del: p => tx('docs', 'readwrite', s => s.delete(p)),
      list: async c => { const [k, v] = await Promise.all([tx('docs', 'readonly', s => s.getAllKeys(range(c))), tx('docs', 'readonly', s => s.getAll(range(c)))]); return k.map((x, i) => [x, v[i]]).filter(([x]) => W.under(x, c)).map(([x, d]) => [x.slice(c.length + 1), d]); } },
    nowhere: { get: async p => copy(mem.get(p)), put: async (p, d) => { mem.set(p, copy(d)); }, del: async p => { mem.delete(p); }, list: async c => [...mem.keys()].filter(k => W.under(k, c)).sort().map(k => [k.slice(c.length + 1), copy(mem.get(k))]) } };
  const far = () => Object.assign(Error('no connection to claude.ai'), { code: 'unavailable' }); // the answer came from an old copy in this browser
  const again = async fn => { for (let i = 0; ; i++) try { return await fn(i); } catch (e) { if (i > 4 || !['unavailable', 'resource_exhausted'].includes(e?.code)) throw e; await wait(400 * 2 ** i + Math.random() * 400); } };
  // one write at a time for each record, and only the newest one waits
  const lane = new Map(); W.saving = () => [...lane.values()].some(l => l.busy);
  function set(path, data) { let l = lane.get(path); if (!l) lane.set(path, l = { busy: false, next: null, done: [] }); l.next = { data }; return new Promise((ok, no) => { l.done.push([ok, no]); go(path, l); }); }
  async function go(path, l) {
    if (l.busy) return; l.busy = true;
    while (l.next) { const { data } = l.next, done = l.done; l.next = null; l.done = []; try { await again(() => data === undefined ? kinds[W.where].del(path) : kinds[W.where].put(path, data)); chan?.postMessage(path); for (const d of done) d[0](); } catch (e) { for (const d of done) d[1](e); } }
    l.busy = false; lane.delete(path);
  }
  // A record on claude.ai has room for 256 KB. A larger one is kept as text, in parts beside it
  const PART = 60e3, bytes = s => new TextEncoder().encode(s).length, parts = new Map(), at = (path, v, i) => `${path}/part/${v}-${i}`;
  W.put = async (path, data) => {
    const s = W.where === 'account' ? JSON.stringify(data) : '', old = parts.get(path);
    if (!s || s.length < PART || bytes(s) < 2e5) { await set(path, data); parts.delete(path); }
    else { const v = rand(6), l = []; for (let i = 0; i < s.length;) { let n = Math.min(s.length, i + PART); if (/[\ud800-\udbff]/.test(s[n - 1]) && n < s.length) n--; l.push(s.slice(i, n)); i = n; }
      await Promise.all(l.map((s, i) => set(at(path, v, i), { s }))); await set(path, { part: v, parts: l.length }); parts.set(path, { part: v, parts: l.length }); }
    if (old) for (let i = 0; i < old.parts; i++) set(at(path, old.part, i)).catch(() => {});
  };
  const whole = async (path, d) => { if (!d?.part) return d; parts.set(path, { part: d.part, parts: d.parts }); const l = await Promise.all(Array.from({ length: d.parts }, (_, i) => again(() => kinds[W.where].get(at(path, d.part, i))))); if (l.some(x => !x)) throw Error('Part of a saved record is missing'); return JSON.parse(l.map(x => x.s).join('')); };
  W.get = async path => whole(path, await again(() => kinds[W.where].get(path)));
  W.list = async c => Promise.all((await again(i => kinds[W.where].list(c, i))).map(async ([id, d]) => [id, await whole(`${c}/${id}`, d)]));
  W.del = async path => { const d = parts.get(path) || (W.where === 'account' && await kinds.account.get(path).catch(() => null)); await set(path); if (d?.part) for (let i = 0; i < d.parts; i++) set(at(path, d.part, i)).catch(() => {}); parts.delete(path); };
  // Tells about changes made by another tab, another computer or Claude. `list` watches the records directly under a path
  W.watch = (path, fn, list) => {
    if (W.where === 'account') { let stop, t; const use = async s => { try { list ? fn(s.docs.map(d => [d.id, copy(d.data())])) : fn(s.exists ? await whole(path, copy(s.data())) : undefined); } catch (e) { console.warn(path, e); } }, go = () => { try { stop = (list ? db.collection(path).limit(200) : db.doc(path)).onSnapshot(s => { clearTimeout(t); if (!s.metadata?.fromCache) use(s); else if (list) t = setTimeout(use, 6000, s); }, // from the cache: a copy of an earlier visit. The real one follows
      () => { stop?.(); setTimeout(go, 15e3); }); } catch { setTimeout(go, 15e3); } }; go(); return () => stop?.(); }
    const w = { at: path, read: async () => { try { fn(await (list ? W.list(path) : W.get(path))); } catch {} } }; eyes.add(w); if (list) w.read(); return () => eyes.delete(w);
  };
  // Only one open page may do a job, such as the changes that Claude has written: true for the page that has it now, for ms milliseconds
  const turns = new Map(); W.mine = async (path, ms = 3e4) => {
    if (W.where === 'account') try { return (await db.doc(path).acquire({ holder: W.me, ttlMs: ms })).acquired; } catch { return true; }
    if (ms < 2000) { turns.get(path)?.(); turns.delete(path); } if (turns.has(path) || ms < 2000 || !navigator.locks) return true; return new Promise(ok => { navigator.locks.request('montuno ' + path, { ifAvailable: true }, l => { ok(!!l); return l && new Promise(r => turns.set(path, r)); }).catch(() => ok(true)); });
  };

  /* ---------- files: in this browser, and in the account as well when there is one ---------- */
  // Safari keeps no files in a private window, but it does keep plain bytes there. So what comes back is looked at, and up to 300 MB are kept as bytes when it is not right
  const back = async id => { const x = await tx('files', 'readonly', s => s.get(id)); return x?.bytes ? new Blob([x.bytes], { type: x.type }) : x; }, right = async (b, size) => !!b && b.size === size && (!size || (await b.slice(size - 1).arrayBuffer()).byteLength === 1);
  const keepFile = async (id, blob) => {
    held.set(id, blob); if (!idb) return false; const put = async x => { await tx('files', 'readwrite', s => s.put(x, id)); const b = await back(id); if (!await right(b, blob.size)) throw Error('not kept'); held.set(id, b); return true; };
    try { return await put(blob); } catch { try { if (blob.size > 3e8) throw Error('too large'); return await put({ bytes: await blob.arrayBuffer(), type: blob.type }); } catch { await tx('files', 'readwrite', s => s.delete(id)).catch(() => {}); return false; } }
  };
  const files = W.files = {
    keep: keepFile,
    async blob(id, asset) {
      if (held.has(id)) return held.get(id); let b = null; if (idb) b = await back(id).catch(() => null);
      if (!b && asset) { try { const r = await net('/_blob/' + asset); if (r.ok) b = await r.blob(); } catch {} if (b) await keepFile(id, b); }
      if (b) held.set(id, b); return b || null;
    },
    // an address for <video>, <img> and pictures in style sheets. mp4: a name the browser believes, because it refuses some video types it can play
    async url(id, asset, type) { if (urls.has(id)) return urls.get(id); const b = await files.blob(id, asset); if (!b) return ''; const u = URL.createObjectURL(type && b.type !== type ? b.slice(0, b.size, type) : b); urls.set(id, u); return u; },
    now: id => urls.get(id) || '',
    async drop(id, asset) { held.delete(id); const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } if (idb) await tx('files', 'readwrite', s => s.delete(id)).catch(() => {}); if (asset && assets) await assets.delete(asset).catch(() => {}); },
    // also in the account, so that it is there on every computer. Gives the asset's id, or says why not
    async share(blob, type) { if (!assets) return { why: 'here' }; if (blob.size > 32 * 1048576) return { why: 'large' }; try { return { asset: (await again(() => assets.upload(blob.type === type ? blob : blob.slice(0, blob.size, type), { type }))).id }; } catch (e) { return { why: e?.code === 'too_large' ? 'large' : e?.code === 'quota_exceeded' ? 'full' : 'failed' }; } },
    async ids() { return idb ? tx('files', 'readonly', s => s.getAllKeys()).catch(() => []) : [...held.keys()]; },
  };

  /* ---------- the newest state of a video, at the moment the page closes ---------- */
  const DRAFT = 'montuno:draft:'; W.draft = { save: (id, d) => { try { localStorage[DRAFT + id] = JSON.stringify(d); } catch {} }, take: id => { try { return JSON.parse(localStorage[DRAFT + id] || 'null'); } catch { return null; } }, clear: id => { try { localStorage.removeItem(DRAFT + id); } catch {} } };

  /* ---------- which place is it? ---------- */
  W.start = async () => {
    const use = n => window.claude?.use ? within(window.claude.use(n), 15e3).catch(() => null) : null, [d, a, user, downloads, sample] = await Promise.all(['db', 'assets', 'user', 'downloads', 'sample'].map(use));
    const first = document.getElementById('web-original')?.textContent.trim(); Object.assign(W, { downloads, sample, inClaude: !!window.claude?.use, mayEdit: false, original: !!first && location.hostname.startsWith(first) }); try { idb = await openIdb(); } catch {}
    if (d && user && !W.original) W.mayEdit = await within(user.canEdit(), 8000).catch(() => false);
    if (d && W.mayEdit) { db = d; assets = a; W.where = 'account'; await within(again(() => db.collection('videos').limit(1).get()), 20e3); return W.where; } // an error here is shown with "Try again"
    return W.where = idb ? 'browser' : 'nowhere';
  };
})(window.Web ??= {});
