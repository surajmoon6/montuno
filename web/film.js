// The browser version: makes the finished MP4 inside the page. Every picture is drawn by the editor's own draw(), from the exact pictures of the original files, so the film looks like the preview.
// P, T, J, sel, guides, players, cv, draw, trackOf, end, tailOf … belong to the editor's page (index.html)
(W => {
  const { setTimeout, clearTimeout } = W.clock;
  const RATE = 48000, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)); let going = null; class Stopped extends Error {} const ok = () => { if (!going || going.stop) throw new Stopped('Stopped'); };

  /* ---------- writing an MP4 ---------- */
  async function writer(canvas, fps, seconds) {
    const B = await W.bunny(), { width, height } = canvas, bitrate = Math.round(clamp(width * height * fps * .2, 4e6, 60e6)), size = { width, height, bitrate }; let kind = await B.canEncodeVideo('avc', size) ? 'mp4' : await B.canEncodeVideo('vp9', size) ? 'webm' : ''; if (!kind) throw Error('This browser cannot make a video of this size. Open this page in Chrome, Edge or Safari on a computer');
    let parts = []; const put = (at, data) => { const end = at + data.byteLength, l = []; for (const p of parts) { const e = p.at + p.blob.size; if (e <= at || p.at >= end) l.push(p); else { if (p.at < at) l.push({ at: p.at, blob: p.blob.slice(0, at - p.at) }); if (e > end) l.push({ at: end, blob: p.blob.slice(end - p.at) }); } } l.push({ at, blob: new Blob([data]) }); parts = l.sort((a, b) => a.at - b.at); };
    const big = seconds * (bitrate + 256e3) / 8 > 3e8, target = big ? new B.StreamTarget(new WritableStream({ write: c => put(c.position, c.data) }), { chunked: true }) : new B.BufferTarget(), type = 'video/' + kind; // a long film goes to Blobs, which the browser may keep on the disk
    const out = new B.Output({ format: kind === 'mp4' ? new B.Mp4OutputFormat({ fastStart: big ? false : 'in-memory' }) : new B.WebMOutputFormat(), target }), video = new B.CanvasSource(canvas, { codec: kind === 'mp4' ? 'avc' : 'vp9', bitrate, keyFrameInterval: 2, latencyMode: 'quality' }), audio = new B.AudioBufferSource(kind === 'mp4' ? { codec: 'aac', bitrate: await W.aac(B) } : { codec: 'opus', bitrate: 192e3 });
    out.addVideoTrack(video, { frameRate: fps }); out.addAudioTrack(audio); await out.start();
    return { kind, picture: (t, d) => video.add(t, d), sound: b => audio.add(b), async end() { await out.finalize(); return big ? new Blob(parts.map(p => p.blob), { type }) : new Blob([target.buffer], { type }); }, async stop() { try { await out.cancel(); } catch {} parts = []; } };
  }

  /* ---------- pictures ---------- */
  const input = async (B, m) => { const b = await W.files.blob(m.key, m.asset); if (!b) throw Error(`The file "${m.name}" is not in this browser. Add it again, then export`); return new B.Input({ source: new B.BlobSource(b), formats: B.ALL_FORMATS }); };
  const sized = (e, w = e.width, h = e.height) => { e.videoWidth = w; e.videoHeight = h; return e; };
  // the clip's own picture for each moment, one after another
  async function source(v, c, m, times, p) {
    const k = c.fit === 'original' ? (c.scale ?? 1) : Math[c.fit === 'contain' ? 'min' : 'max'](p.width / m.w, p.height / m.h) * (c.scale ?? 1), s = Math.min(1, k * 1.35), w = Math.max(2, Math.round(m.w * s)), h = Math.max(2, Math.round(m.h * s)); // not larger than it is shown
    if (m.kind === 'image') { const b = await createImageBitmap(await W.files.blob(m.key, m.asset)), e = W.canvas(w, h), g = e.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, w, h); b.close(); sized(e); return { next: async () => e, close() {} }; }
    if (m.code === true) { const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 2)), ahead = []; let i = 0, old; const more = () => { while (ahead.length < n + 1 && i < times.length) { const j = W.scenePicture(v, m, times[i], w, h, 1 + i % n); j.catch(() => {}); ahead.push(j); i++; } }; return { async next() { more(); const b = await ahead.shift(); more(); old?.close(); return sized(old = b); }, close() { old?.close(); for (const j of ahead) j.then(b => b.close(), () => {}); } }; }
    const B = await W.bunny(), f = await input(B, m), track = await f.getPrimaryVideoTrack(), first = Math.max(0, await track.getFirstTimestamp()), it = new B.CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 3 }).canvasesAtTimestamps(times.map(t => Math.max(first, Math.min(t, m.duration) + 5e-4))); let last;
    return { async next() { const r = await it.next(); if (r.value) last = sized(r.value.canvas); return last; }, close() { it.return?.().catch(() => {}); f.dispose(); } };
  }
  // draws every picture of the video on the editor's canvas and hands over after each one. fps: of the film that is made
  async function pictures(v, p, joins, total, fps, each) {
    const n = Math.max(1, Math.round(total * fps)), on = new Map(p.tracks.map(t => [t.id, t])), tail = c => Shared.tail(joins.get(c.id)), open = new Map(), clips = p.clips.filter(c => c.media && !on.get(c.track).off && on.get(c.track).kind === 'video'), at = f => Math.min(f / fps, total - 1e-3), sees = (c, t) => t >= c.start - 1e-4 && t < c.start + c.dur + tail(c) - 1e-4;
    try { for (let f = 0; f < n; f++) { const t = at(f);
      for (const c of clips) { if (!sees(c, t)) { if (open.has(c.id) && t > c.start) { open.get(c.id).close(); open.delete(c.id); } continue; }
        if (!open.has(c.id)) { const l = []; for (let j = f; j < n && sees(c, at(j)); j++) l.push((c.in || 0) + Math.max(0, at(j) - c.start)); open.set(c.id, await source(v, c, v.media.get(c.media), l, p)); } const s = open.get(c.id); s.e = await s.next(); }
      ok(); const was = [P, T, J, sel, guides, playing]; for (const [id, s] of open) if (s.e) players.set(id, { e: s.e, url: '' }); P = p; T = t; J = joins; sel = null; guides = false; playing = false; try { draw(); } finally { [P, T, J, sel, guides, playing] = was; } await each(f, n); } } finally { for (const s of open.values()) s.close(); }
  }

  // Pictures of some moments for Claude, as the film would show them. The page may be hidden or playing: the person's own picture is put back before the screen shows it
  W.look = async (v, at) => {
    if (going) throw Error('a film is being made right now'); const p = W.copy(v.project), joins = Shared.joins(p), on = new Map(p.tracks.map(t => [t.id, t])), total = Math.max(1 / p.fps, ...p.clips.filter(c => !on.get(c.track).off).map(c => c.start + c.dur)), k = Math.min(1, (at.length > 3 ? 640 : at.length > 1 ? 960 : 1280) / Math.max(p.width, p.height)), out = [];
    { const was = P; P = p; let f; try { f = fonts(); } finally { P = was; } await f; }
    for (const a of at) { const t = clamp(a, 0, total - 1e-3), open = new Map();
      try {
        for (const c of p.clips) { const m = v.media.get(c.media), r = on.get(c.track); if (m?.status !== 'ready' || r.off || r.kind !== 'video' || t < c.start - 1e-4 || t >= c.start + c.dur + Shared.tail(joins.get(c.id)) - 1e-4) continue; const s = await source(v, c, m, [(c.in || 0) + Math.max(0, t - c.start)], p); open.set(c.id, s); s.e = await s.next(); }
        const small = W.canvas(Math.round(p.width * k), Math.round(p.height * k)), seen = W.canvas(cv.width, cv.height), size = [cv.width, cv.height], was = [P, T, J, sel, guides, playing], mine = [...players]; seen.getContext('2d').drawImage(cv, 0, 0); players.clear();
        try { for (const [id, s] of open) if (s.e) players.set(id, { e: s.e, url: '' }); if (cv.width !== p.width || cv.height !== p.height) [cv.width, cv.height] = [p.width, p.height]; P = p; T = t; J = joins; sel = null; guides = false; playing = false; draw(); small.getContext('2d').drawImage(cv, 0, 0, small.width, small.height); }
        finally { players.clear(); for (const [id, x] of mine) players.set(id, x); [P, T, J, sel, guides, playing] = was; if (cv.width !== size[0] || cv.height !== size[1]) [cv.width, cv.height] = size; const g = cv.getContext('2d'); g.globalAlpha = 1; g.drawImage(seen, 0, 0); }
        out.push(await new Promise(r => small.toBlob(r, 'image/jpeg', .85)));
      } finally { for (const s of open.values()) s.close(); } }
    return out;
  };

  /* ---------- sound ---------- */
  // from the file's own rate to 48,000 a second, without the dullness of simple mixing between two values
  const tables = new Map(); function table(rate) { if (tables.has(rate)) return tables.get(rate); let a = rate, b = RATE; while (b) [a, b] = [b, a % b]; const L = RATE / a, M = rate / a, cut = Math.min(1, RATE / rate) * (rate === RATE ? 1 : .96), half = Math.ceil(16 / Math.min(1, RATE / rate)), n = half * 2, w = new Float32Array(L * n); for (let p = 0; p < L; p++) { let s = 0; for (let i = 0; i < n; i++) { const x = i - half + 1 - p / L, v = Math.abs(x) >= half ? 0 : (x ? Math.sin(Math.PI * x * cut) / (Math.PI * x) : cut) * (.42 + .5 * Math.cos(Math.PI * x / half) + .08 * Math.cos(2 * Math.PI * x / half)); w[p * n + i] = v; s += v; } for (let i = 0; i < n; i++) w[p * n + i] /= s; } const t = { L, M, n, half, w }; tables.set(rate, t); return t; }
  function mix(src, rate, base, from, out, at, count, gain) { // gain: one value for each 48 samples
    const { L, M, n, half, w } = table(rate), pos = (from - base) * rate; let i0 = Math.floor(pos + 1e-6), ph = Math.min(L - 1, Math.round((pos - i0) * L)); if (ph < 0) ph = 0;
    for (let i = 0; i < count; i++) { let s = 0; const a = i0 - half + 1; if (a >= 0 && a + n <= src.length) for (let j = 0, q = ph * n; j < n; j++, q++) s += src[a + j] * w[q]; else for (let j = 0, q = ph * n; j < n; j++, q++) s += (src[a + j] || 0) * w[q]; const g = i / 48, k = g | 0; out[at + i] += s * (gain[k] + (gain[k + 1] - gain[k]) * (g - k)); ph += M; while (ph >= L) { ph -= L; i0++; } }
  }
  // the whole sound of the video in pieces of 20 seconds: volumes, fades, music that dips under a voice, and never louder than 0.86
  async function* sounds(v, p, total, piece = 20) {
    const on = new Map(p.tracks.map(t => [t.id, t])), clips = p.clips.filter(c => { const m = v.media.get(c.media); return m?.hasAudio && !on.get(c.track).off && on.get(c.track).kind !== 'text' && (c.volume ?? 1) > 0; }), talk = p.clips.some(c => c.dip) ? Shared.speech(p, n => v.media.get(n)) : [], B = clips.length ? await W.bunny() : null, open = new Map(), LOOK = 720, K = 16; let was = { need: new Float32Array(K).fill(1), hold: new Float32Array(K).fill(1) };
    try { for (let a = 0; a < total - 1e-6; a += piece) {
      const n = Math.round(Math.min(piece, total - a) * RATE), L = new Float32Array(n + LOOK), R = new Float32Array(n + LOOK), b = a + (n + LOOK) / RATE;
      for (const c of clips) { const x0 = Math.max(a, c.start), x1 = Math.min(b, c.start + c.dur); if (x1 - x0 < 1e-4) continue; const m = v.media.get(c.media); ok();
        if (!open.has(m.key)) { const f = await input(B, m); open.set(m.key, { f, sink: new B.AudioBufferSink(await f.getPrimaryAudioTrack()) }); } const s0 = (c.in || 0) + x0 - c.start, s1 = s0 + x1 - x0, l = []; for await (const q of open.get(m.key).sink.buffers(Math.max(0, s0 - .06), s1 + .06)) l.push(q); if (!l.length) continue;
        const rate = l[0].buffer.sampleRate, base = l[0].timestamp, len = Math.ceil((l.at(-1).timestamp + l.at(-1).duration - base) * rate) + 2, S = [new Float32Array(len), new Float32Array(len)]; for (const { buffer: q, timestamp } of l) { const o = Math.round((timestamp - base) * rate), ch = i => q.getChannelData(i), N = q.numberOfChannels; if (N <= 2) { S[0].set(ch(0).subarray(0, len - o), o); S[1].set(ch(N - 1).subarray(0, len - o), o); } else { const d = Array.from({ length: N }, (_, i) => ch(i)); for (let i = 0; i < q.length && o + i < len; i++) { const mid = N === 4 ? 0 : d[2][i] * .7, k = N === 4 ? 2 : 4; S[0][o + i] = (d[0][i] + mid + (d[k]?.[i] || 0) * .7) / 2.1; S[1][o + i] = (d[1][i] + mid + (d[k + 1]?.[i] || 0) * .7) / 2.1; } } }
        const count = Math.round((x1 - x0) * RATE), at = Math.round((x0 - a) * RATE), fi = Math.min(c.fadeIn || 0, c.dur), fo = Math.min(c.fadeOut || 0, c.dur), gain = Float32Array.from({ length: Math.ceil(count / 48) + 2 }, (_, i) => { const t = x0 + i / 1000, x = t - c.start; return (c.volume ?? 1) * (fi ? clamp(x / fi) : 1) * (fo ? clamp((c.dur - x) / fo) : 1) * (c.dip && talk.length ? Shared.dipAt(talk, t) : 1); });
        for (const [o, s] of [[L, S[0]], [R, S[1]]]) mix(s, rate, base, s0, o, at, Math.min(count, o.length - at), gain); }
      // The limiter works in steps of 1 ms and looks 12 ms ahead, so that a loud moment is turned down softly before it comes. `was`: the last steps of the piece before
      const N = Math.ceil((n + LOOK) / 48), need = new Float32Array(K + N + 1).fill(1), hold = new Float32Array(K + N + 1).fill(1), g = new Float32Array(N + 1); need.set(was.need); hold.set(was.hold);
      for (let i = 0; i < N; i++) { let top = 0; for (let j = i * 48; j < i * 48 + 48 && j < L.length; j++) top = Math.max(top, Math.abs(L[j]), Math.abs(R[j])); if (top > .86) need[K + i] = .86 / top; }
      for (let i = K; i <= K + N; i++) { let x = 1; for (let j = i - 7; j <= Math.min(K + N, i + 7); j++) x = Math.min(x, need[j]); hold[i] = Math.min(x, hold[i - 1] + .012); }
      for (let i = 0; i <= N; i++) { let s = 0, q = 0; for (let j = K + i - 5; j <= Math.min(K + N, K + i + 5); j++) { s += hold[j]; q++; } g[i] = s / q; } const e = Math.round(n / 48); was = { need: need.slice(e, e + K), hold: hold.slice(e, e + K) };
      const out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE }); for (const [i, s] of [[0, L], [1, R]]) { const d = out.getChannelData(i); for (let j = 0; j < n; j++) { const x = j / 48, q = x | 0; d[j] = clamp(s[j] * (g[q] + (g[q + 1] - g[q]) * (x - q)), -1, 1); } } yield out;
    } } finally { for (const o of open.values()) o.f.dispose(); }
  }

  /* ---------- the video as it is now ---------- */
  function take(v) {
    const live = W.copy(P), on = new Set(live.tracks.filter(t => !t.off).map(t => t.id)), p = { ...live, clips: live.clips.filter(c => !c.making || c.media).map(({ making, ...c }) => c) }, used = p.clips.filter(c => on.has(c.track)); if (!used.length) throw Error(live.clips.length ? 'No scene is finished yet' : 'The timeline is empty. Put something on it first');
    for (const c of used) if (c.media !== undefined && p.tracks.find(t => t.id === c.track).kind !== 'text') { const m = v.media.get(c.media); if (m?.status !== 'ready') throw Error(!m ? `The file "${c.media}" is missing` : m.status === 'error' ? `"${c.media}" could not be read. Remove it from the timeline or add the file again` : `"${c.media}" is still being prepared. Try again in a moment`); }
    return { p, joins: Shared.joins(p), total: Math.max(...live.clips.filter(c => on.has(c.track)).map(c => c.start + c.dur)) };
  }
  // while a film is made the page does not draw or play by itself
  async function alone(fn) { const was = window.Build0; going = { stop: false }; if (playing) stop(); if (raf) { eye().cancelAnimationFrame(raf); raf = 0; } window.Build0 = () => true; for (const id of [...players.keys()]) drop(id); let lock; try { lock = await navigator.wakeLock?.request('screen').catch(() => null); } catch {} try { return await fn(); } finally { lock?.release?.().catch(() => {}); going = null; window.Build0 = was; players.clear(); refresh(); } }

  /* ---------- the Export button ---------- */
  const box = document.createElement('dialog'); box.id = 'film'; let made = null; const E = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };
  const show = (...k) => { if (!box.isConnected) document.body.append(box); box.replaceChildren(...k); if (!box.open) box.showModal(); }; box.addEventListener('cancel', e => { e.preventDefault(); going ? going.stop = true : close(); }); const close = () => { box.close(); box.querySelector('video')?.pause(); };
  W.film = async () => {
    const v = await W.open(W.here); let t; try { t = take(v); } catch (e) { return say(e.message, true); } const { p, joins, total } = t, name = W.fileName(p.name), bar = E('i'), note = E('p', { textContent: 'Getting ready' }), head = E('h2', { textContent: 'Making your video' });
    show(head, E('div', { className: 'bar' }, bar), note, E('div', { className: 'row' }, E('button', { textContent: 'Cancel', onclick: () => { if (going) going.stop = true; } }))); $('export').disabled = true; let w;
    try { const b = await alone(async () => { await fonts(); await document.fonts.ready; w = await writer(cv, p.fps, total); const from = performance.now(), s = sounds(v, p, total); let heard = 0;
        await pictures(v, p, joins, total, p.fps, async (f, n) => { if (f / p.fps >= heard) { const x = await s.next(); if (!x.done) { await w.sound(x.value); heard += x.value.duration; } } await w.picture(f / p.fps, 1 / p.fps); if (f % 5 === 0) { const q = (f + 1) / n, left = (performance.now() - from) / 1000 / q * (1 - q); bar.style.width = q * 100 + '%'; note.textContent = f < 20 ? 'Drawing every picture' : left > 90 ? `About ${Math.round(left / 60)} minutes left` : left > 5 ? `About ${Math.ceil(left / 5) * 5} seconds left` : 'Almost done'; await new Promise(r => setTimeout(r)); } });
        for await (const x of s) await w.sound(x); ok(); head.textContent = 'Putting it together'; return w.end(); });
      await done(v, b, w.kind === 'mp4' ? name : name.replace(/mp4$/, 'webm')); }
    catch (e) { await w?.stop(); if (e instanceof Stopped) close(); else { console.error(e); show(E('h2', { textContent: 'The video could not be made' }), E('p', { textContent: e.message }), E('div', { className: 'row' }, E('button', { textContent: 'Close', onclick: close }))); } } finally { exportIdle(); }
  };
  const mb = n => n < 1e6 ? Math.round(n / 1e3) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';
  async function done(v, blob, name) {
    const id = 'film-' + v.id, at = Date.now(); await W.files.drop(id); const kept = await W.files.keep(id, blob), url = await W.files.url(id); made = { blob, name }; W.videos.set(v.id, { ...W.videos.get(v.id), film: { name, at, size: blob.size } }); if (kept) W.putEntry('videos', v.id, W.videos.get(v.id)); W.send('made');
    const film = E('video', { src: url, controls: true, playsInline: true }), note = E('p', { className: 'hint' }), save = E('button', { className: 'go', textContent: 'Save the video', onclick: () => W.saveFilm(note) }); film.style.setProperty('--a', v.project.width / v.project.height); if (W.noSave?.()) { save.hidden = true; note.textContent = W.noSave(); } else note.textContent = `${name}, ${mb(blob.size)}`; show(E('h2', { textContent: 'Your video is ready' }), film, note, E('div', { className: 'row' }, save, E('button', { textContent: 'Close', onclick: close }))); save.focus();
  }
  W.save = async (blob, name) => { if (W.downloads) return W.downloads.save({ filename: name, data: blob }); const a = E('a', { href: URL.createObjectURL(blob), download: name }); a.dataset.plain = 1; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); return { status: 'saved' }; };
  W.saveFilm = async note => { const v = await W.open(W.here), f = made || { blob: await W.files.blob('film-' + v.id), name: W.videos.get(v.id).film?.name }; try { if (!f.blob) throw Error('Export the video again first'); await W.save(f.blob, f.name); if (note) note.textContent = `Saved as ${f.name}. Look in your Downloads folder`; else say(`Saved as ${f.name}`); } catch (e) { const t = e.code === 'declined' ? 'Not saved. Press the button again when you want it' : 'It could not be saved: ' + (e.message || e.code); note ? note.textContent = t : say(t, true); } };
  W.filmNote = () => W.videos.get(W.here)?.film ? 'The newest one is kept in this browser' : '';

  /* ---------- "Watch it build" as a video ---------- */
  let reel = null; W.reel = async (v, what, q, b) => {
    const no = (s, e) => { throw Object.assign(Error(e), { status: s, data: { error: e } }); };
    if (what === 'start') { if (reel || going) no(409, 'An export is already running'); if (![b.W, b.H].every(x => Number.isInteger(x) && x % 2 === 0 && x >= 320 && x <= 3840)) no(400, 'Bad picture size'); const c = W.canvas(b.W, b.H), r = reel = { id: W.rand(8), c, g: c.getContext('2d'), n: 0 }; try { r.w = await writer(c, 30, 240); } catch (e) { reel = null; no(400, e.message); } return { id: r.id }; }
    const r = reel; if (!r || q.get('id') !== r.id) no(410, 'This export was stopped');
    if (what === 'cancel') { reel = null; if (going && r.last) going.stop = true; r.w.stop(); return {}; }
    if (what === 'frame') { const i = await createImageBitmap(b); r.g.drawImage(i, 0, 0, r.c.width, r.c.height); i.close(); await r.w.picture(r.n++ / 30, 1 / 30); return {}; }
    if (what === 'finish') { finish(v, r, b).catch(e => { if (reel === r) reel = null; r.w.stop(); if (!(e instanceof Stopped)) { console.error(e); W.send('build', { error: e.message }); } }); return {}; } no(404, 'Not here');
  };
  async function finish(v, r, b) {
    const lead = r.n / 30, n = Math.round(lead * RATE), wav = Uint8Array.from(atob(b.sound), c => c.charCodeAt(0)), s = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(wav.buffer), first = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE }); for (const i of [0, 1]) first.copyToChannel(s.getChannelData(Math.min(i, s.numberOfChannels - 1)).subarray(0, n), i); await r.w.sound(first);
    if (b.full) { const { p, joins, total } = take(v), i = await createImageBitmap(await (await W.net(b.still)).blob()), { stage: a, bar: l } = b; r.last = true; await alone(async () => { await fonts(); const s = sounds(v, p, total); let heard = 0; await pictures(v, p, joins, total, 30, async (f, n) => { if (f / 30 >= heard) { const x = await s.next(); if (!x.done) { await r.w.sound(x.value); heard += x.value.duration; } } const g = r.g; g.fillStyle = '#000'; g.fillRect(0, 0, r.c.width, r.c.height); g.imageSmoothingQuality = 'high'; g.drawImage(cv, a.x, a.y, a.w, a.h); g.drawImage(i, 0, 0, r.c.width, r.c.height); g.fillStyle = '#fff'; g.fillRect(l.x + (l.w - 4) * f / n, l.y, 4, l.h); await r.w.picture(lead + f / 30, 1 / 30); if (f % 6 === 0) { W.send('build', { pct: Math.min(99, 45 + Math.round(f / n * 54)) }); await new Promise(r => setTimeout(r)); } }); for await (const x of s) await r.w.sound(x); }); i.close(); }
    const blob = await r.w.end(), name = W.fileName(v.project.name, ' - how it was built', r.w.kind); reel = null; W.saveReel = async () => { try { await W.save(blob, name); say(`Saved as ${name}`); } catch (e) { say(e.code === 'declined' ? 'Not saved. Click it again when you want it' : 'It could not be saved: ' + (e.message || e.code), true); } }; await W.files.drop('reel'); await W.files.keep('reel', blob); await W.files.url('reel'); W.send('build', { done: name });
  }
})(window.Web ??= {});
