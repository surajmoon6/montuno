// The browser version: what happens to a file that is added. The browser itself reads it, with Mediabunny (https://mediabunny.dev, MPL-2.0): it is not sent to a server of ours
(W => {
  const { rand } = W, NET = 'Montuno could not load its video part. Check the internet connection and try again'; let MB;
  W.bunny = () => MB ||= import('mediabunny').catch(e => { console.error(e); MB = null; throw Error(NET); });
  const TYPE = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
  const extOf = n => /\.(\w+)$/.exec(n)?.[1].toLowerCase(), kindOf = W.kindOf = n => { const t = TYPE[extOf(n)]; return t ? t.split('/')[0] : undefined; };
  W.canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }); const jpeg = (c, q = .8) => new Promise(ok => c.toBlob(ok, 'image/jpeg', q));

  /* ---------- reading ---------- */
  // little pictures in one row, 80 pixels high: one from the middle of each part of the video
  W.STRIP = 80; const count = d => Math.min(60, Math.max(1, Math.ceil(d)));
  async function strip(B, track, m) { const n = m.thumbs, w = Math.max(8, Math.round(W.STRIP * m.w / m.h)), c = W.canvas(w * n, W.STRIP), g = c.getContext('2d'), first = Math.max(0, await track.getFirstTimestamp()); let i = 0; for await (const p of new B.CanvasSink(track, { width: w, height: W.STRIP, fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(Array.from({ length: n }, (_, i) => Math.max(first, (i + .5) * m.duration / n)))) { if (p) g.drawImage(p.canvas, i * w, 0); i++; } return jpeg(c); }
  // how loud it is, 25 times a second, from 0 to 100
  async function levels(B, track, seconds) { const n = Math.max(1, Math.ceil(seconds * 25)), top = new Float32Array(n); for await (const { buffer: b, timestamp } of new B.AudioBufferSink(track).buffers()) W.level(b, timestamp, top); return [...top].map(x => Math.min(100, Math.round(x * 100))); }
  W.level = (b, from, top) => { const L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L, step = 25 / b.sampleRate; let x = from * 25; for (let i = 0; i < L.length; i++, x += step) { const k = x | 0, a = Math.abs(L[i] + R[i]) / 2; if (k >= 0 && k < top.length && a > top[k]) top[k] = a; } };
  // the encoder for sound is not built into every browser
  W.aac = async (B, bitrates = [256e3, 192e3, 128e3]) => { for (const bitrate of bitrates) if (await B.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate })) return bitrate; (await import('@mediabunny/aac-encoder').catch(() => { throw Error(NET); })).registerAacEncoder(); return 192e3; };
  // the same pictures and sound in an MP4, for kinds of files a browser does not play or an account does not keep
  async function toMp4(B, blob) {
    const input = new B.Input({ source: new B.BlobSource(blob), formats: B.ALL_FORMATS }), target = new B.BufferTarget(), sound = await input.getPrimaryAudioTrack(), again = sound && !['aac', 'opus'].includes(sound.codec), bitrate = again && await W.aac(B, [192e3, 128e3]);
    const c = await B.Conversion.init({ input, output: new B.Output({ format: new B.Mp4OutputFormat({ fastStart: 'in-memory' }), target }), tracks: 'primary', showWarnings: false, ...(again ? { audio: { codec: 'aac', bitrate, numberOfChannels: 2, sampleRate: 48000 } } : {}) }); if (!c.isValid) throw Error('It could not be made into an MP4'); await c.execute(); input.dispose(); return new Blob([target.buffer], { type: 'video/mp4' });
  }
  async function read(m, blob) {
    const ext = extOf(m.name), type = TYPE[ext]; let b = blob.type === type ? blob : blob.slice(0, blob.size, type), pic;
    if (m.kind === 'image') { let i; try { i = await createImageBitmap(b); } catch { throw Error('This picture could not be opened'); } m.w = i.width; m.h = i.height; i.close(); return { b }; }
    const B = await W.bunny(); let input = new B.Input({ source: new B.BlobSource(b), formats: B.ALL_FORMATS });
    try {
      let video, sound; try { video = m.kind === 'video' ? await input.getPrimaryVideoTrack() : null; sound = await input.getPrimaryAudioTrack(); } catch { throw Error('This file is damaged, or not what its name says'); }
      if (m.kind === 'video' && !video) throw Error('There is no picture in this file'); if (video && !await video.canDecode()) throw Error(`This browser cannot open this kind of video${video.codec ? ` (${video.codec})` : ''}. Try this page in Chrome or Safari, or save the video as an MP4 first`);
      if (sound && !await sound.canDecode()) { if (!video) throw Error('This browser cannot open this kind of sound. Save it as an MP3 or WAV first'); sound = null; } if (!video && !sound) throw Error('There is no sound in this file');
      m.duration = +(await (video || sound).computeDuration()).toFixed(3); m.hasAudio = !!sound; if (!(m.duration > 0)) throw Error('This file is empty');
      if (video) { m.w = video.displayWidth; m.h = video.displayHeight; m.thumbs = count(m.duration); pic = await strip(B, video, m); } if (sound) m.peaks = await levels(B, sound, m.duration);
      if (ext === 'mkv' || ext === 'mov' && (b.size < 2e8 || sound && !['aac', 'mp3'].includes(sound.codec))) b = await toMp4(B, b); return { b, pic };
    } finally { input.dispose(); }
  }

  /* ---------- adding ---------- */
  // one after another, so that ten videos dropped at once do not fill the memory
  let line = Promise.resolve(); const queue = fn => line = line.then(fn, fn).catch(e => console.error(e));
  W.addFile = async (v, name, blob, more = {}) => {
    name = String(name || '').replace(/^.*[\\/]/, '').replace(/^\.+/, '').replace(/[\u0000-\u001f]/g, ''); const kind = kindOf(name); if (!kind) throw Object.assign(Error(''), { status: 400, data: { error: `${name}: this file type is not supported` } });
    let m = v.media.get(name); if (m?.lost && m.kind === kind) { delete m.lost; delete m.why; m.status = 'preparing'; } else { name = W.freeName(v, name); m = { name, kind, key: rand(16), added: Date.now(), placed: Date.now(), status: 'preparing', duration: 0, hasAudio: false, ...more }; v.media.set(name, m); }
    W.tell(v, 'media'); m.wait = queue(async () => {
      try { const { b, pic } = await read(m, blob); await place(v, m, b, pic); m.status = 'ready'; W.tell(v, 'media'); await W.keepMedia(v, saved(m)); share(v, m, b, pic); }
      catch (e) { console.error(name, e); m.status = 'error'; m.why = e.message; W.tell(v, 'media'); W.keepMedia(v, saved(m)); }
    }); return name;
  };
  const saved = m => { const { wait, ...o } = m; return o; };
  const place = W.place = async (v, m, b, pic) => { const id = m.key; if (b) { await W.files.drop(id); m.here = await W.files.keep(id, b); await W.files.url(id); m.bytes = b.size; } if (pic) { await W.files.drop(id + '.jpg'); await W.files.keep(id + '.jpg', pic); await W.files.url(id + '.jpg'); } };
  // the account gets a copy, so that the file is there on every computer. It takes pictures, MP4 and WebM up to 32 MB
  let going = Promise.resolve(); const share = W.shareFile = (v, m, b, pic) => { if (W.where !== 'account') return; going = going.then(async () => {
    try { let x = b; if (b && m.kind === 'audio') x = await toMp4(await W.bunny(), b); if (x) { const r = await W.files.share(x, m.kind === 'audio' ? 'video/mp4' : x.type); if (r.asset) { m.asset = r.asset; delete m.only; } else m.only = r.why; } if (pic) { const r = await W.files.share(pic, 'image/jpeg'); if (r.asset) m.strip = r.asset; }
      await W.keepMedia(v, saved(m)); if (m.only) W.notice?.(m.only, m); } catch (e) { console.error(m.name, e); } }); };
  // the row of pictures of a file that came from another computer, or of a scene
  W.strips = (v, m) => queue(async () => { let pic; if (m.code) pic = await W.sceneStrip(v, m); else { const b = await W.files.blob(m.key, m.asset); if (!b) return; const B = await W.bunny(), input = new B.Input({ source: new B.BlobSource(b), formats: B.ALL_FORMATS }); try { pic = await strip(B, await input.getPrimaryVideoTrack(), m); } finally { input.dispose(); } } await place(v, m, null, pic); W.tell(v, 'media'); share(v, m, null, pic); });
})(window.Web ??= {});
