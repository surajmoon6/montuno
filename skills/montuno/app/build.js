// "Watch it build": plays back how a video was put together, and makes a reel of that.
// It borrows the editor's own drawing (draw, sync, paint) on a temporary copy of the timeline. It never edits or saves the video.
const Build = (() => {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), lerp = (a, b, k) => a + (b - a) * k, out3 = p => 1 - (1 - p) ** 3, lenOf = p => Math.max(0, ...p.clips.map(end)), wait = ms => new Promise(r => setTimeout(r, ms));
  const CAP = 80, LEAD = .7, TAIL = 1.3;
  let plan = null, tau = 0, running = false, open = false, phase = '', speed = 1, last = 0, stuck = 0, hits = [], chips = new Map(), making = null, ac = null, ticked = -1, opened = 0;

  /* ---------- words ---------- */
  const plain = c => String(c.text ?? c.label ?? c.media ?? '').replace(/[*\n]+/g, ' ').replace(/\.\w{2,4}$/, '').trim(), short = (s, n = 42) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s, nm = c => `"${short(plain(c))}"`;
  function family(c, p) {
    const t = p.tracks.find(t => t.id === c.track) || {};
    if (t.kind === 'text') return c.times || /caption|subtitle/i.test(t.name) ? 'caption' : /label/i.test(t.name) ? 'label' : 'title';
    if (t.kind === 'audio') return Shared.isVoice(t) ? 'voice clip' : /music|song/i.test(t.name) || c.dur > 15 ? 'music clip' : 'sound';
    return c.making && !c.media ? 'scene' : M.get(c.media)?.kind === 'image' ? 'picture' : 'video clip';
  }
  const list = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1);
  function diff(a, b) { const A = new Map(a.clips.map(c => [c.id, c])), B = new Set(b.clips.map(c => c.id)); return { add: b.clips.filter(c => !A.has(c.id)), mod: b.clips.filter(c => A.has(c.id) && !same(A.get(c.id), c)), gone: a.clips.filter(c => !B.has(c.id)), A }; }
  function describe(a, b) {
    const { add, mod, gone, A } = diff(a, b), r = [];
    if (add.length === 1 && mod.length === 1 && add[0].media && add[0].media === mod[0].media && add[0].track === mod[0].track && mod[0].dur < A.get(mod[0].id).dur) return `Split ${nm(mod[0])}`;
    if (add.length && add.every(c => c.making && !c.media)) r.push(add.length > 1 ? `Planned ${add.length} scenes` : `Planned the scene ${nm(add[0])}`);
    else if (add.length === 1) r.push(`Added the ${family(add[0], b)} ${nm(add[0])}`);
    else if (add.length) { const n = new Map(); for (const c of add) { const f = family(c, b); n.set(f, (n.get(f) || 0) + 1); } r.push('Added ' + list([...n].map(([f, k]) => k > 1 ? `${k} ${f}s` : `a ${f}`))); }
    if (mod.length === 1) { const c = mod[0], o = A.get(c.id), d = k => !same(c[k], o[k]);
      r.push(d('text') ? `Changed the words to ${nm(c)}` : d('media') ? `${o.media ? 'Swapped in' : 'Finished'} ${nm(c)}` : c.making && !o.making ? `Started ${nm(c)} again` : d('dur') || d('in') ? `Trimmed ${nm(c)}` : d('start') || d('track') ? `Moved ${nm(c)}` : d('volume') || d('dip') ? `Set the volume of ${nm(c)}` : d('trans') || d('motionIn') || d('motionOut') || d('drift') || d('anim') ? `Changed the motion of ${nm(c)}` : `Changed the look of ${nm(c)}`); }
    else if (mod.length) r.push(`Changed ${mod.length} pieces`);
    if (gone.length) r.push(gone.length === 1 ? `Removed ${nm(gone[0])}` : `Removed ${gone.length} pieces`);
    if (!r.length) { const t = b.tracks.find(t => { const o = a.tracks.find(o => o.id === t.id); return o && !same(o, t); }), o = t && a.tracks.find(o => o.id === t.id);
      if (same(a.tracks, b.tracks) && a.width === b.width && a.height === b.height) return 'Tried a change and took it back';
      if (t && a.tracks.length === b.tracks.length) return o.name !== t.name ? `Renamed the track "${o.name}" to "${t.name}"` : !!o.off !== !!t.off ? `Turned the track "${t.name}" ${t.off ? 'off' : 'on'}` : !!o.lock !== !!t.lock ? `${t.lock ? 'Locked' : 'Unlocked'} the track "${t.name}"` : `Changed the track "${t.name}"`; }
    if (!r.length) r.push(a.width !== b.width || a.height !== b.height ? `Changed the shape to ${b.width} x ${b.height}` : b.tracks.length > a.tracks.length ? `Added the track "${b.tracks.find(t => !a.tracks.some(o => o.id === t.id))?.name}"` : 'Arranged the tracks');
    return r.map((s, i) => i ? s[0].toLowerCase() + s.slice(1) : s).join(', ');
  }

  /* ---------- the plan: one beat for each thing that happened ---------- */
  const ORDER = ['voice clip', 'music clip', 'video clip', 'scene', 'picture', 'title', 'label', 'caption', 'sound'];
  // Many pieces at once: section by section through the video, and by kind inside each section.
  function sections(a, b, clips) {
    const L = Math.max(1, lenOf(b)), n = Math.min(12, Math.max(1, Math.round(L / 5))), g = new Map();
    for (const c of clips) { const s = Math.min(n - 1, Math.floor(c.start / L * n)), k = s * 10 + ORDER.indexOf(family(c, b)); g.set(k, [...(g.get(k) || []), c]); }
    const r = [], later = new Set(clips.map(c => c.id)); let prev = a;
    for (const [, l] of [...g].sort((x, y) => x[0] - y[0])) { for (const c of l) later.delete(c.id); const S = { ...b, clips: b.clips.filter(c => !later.has(c.id)) }; r.push({ a: prev, b: S }); prev = S; }
    return r;
  }
  function makePlan(h, name) {
    const empty = { ...h.base, name, clips: [] }; let beats = [], cur = empty;
    if (h.base.clips.length) { beats = sections(empty, h.base, h.base.clips); cur = h.base; }
    const old = beats.length;
    for (const st of h.steps) {
      if (st.ask) { beats.push({ a: cur, b: cur, who: 'you', ask: st.ask }); continue; }
      const next = Shared.after(cur, st), add = diff(cur, next).add;
      beats.push(...(add.length > 5 ? sections(cur, next, add) : [{ a: cur, b: next }]).map((x, i) => ({ ...x, who: st.by, note: i ? '' : st.note }))); cur = next;
    }
    while (beats.length > CAP) { const l = []; for (let i = 0; i < beats.length; i += 2) { const x = beats[i], y = beats[i + 1]; l.push(!y ? x : { a: x.a, b: y.b, who: x.who === y.who ? x.who : '', ask: same(x.b.clips, y.a.clips) && same(x.a, x.b) && same(y.a, y.b) ? x.ask : undefined }); } beats = l; }
    let at = 0, focus = 0; const tracks = [...cur.tracks];
    for (const x of beats) {
      const d = diff(x.a, x.b); Object.assign(x, { put: [...d.add, ...d.mod].sort((p, q) => p.start - q.start), was: d.A, gone: d.gone, said: !!x.note, note: x.ask ? `“${short(x.ask, 110)}”` : x.note || describe(x.a, x.b) });
      const see = x.put.filter(c => x.b.tracks.find(t => t.id === c.track)?.kind !== 'audio' && !x.b.tracks.find(t => t.id === c.track)?.off), c = see.find(c => x.b.tracks.find(t => t.id === c.track).kind === 'text') || see[0] || x.put[0] || x.gone[0];
      if (c) focus = c.start + Math.min(c.dur * .6, 1.4); x.focus = Math.min(focus, Math.max(0, lenOf(x.b) - .04));
      x.blank = !x.b.clips.some(c => x.b.tracks.some(t => t.id === c.track && t.kind !== 'audio' && !t.off));
      x.b.tracks.forEach((t, i) => { if (!tracks.some(o => o.id === t.id)) tracks.splice(Math.min(i, tracks.length), 0, t); });
      x.nat = x.ask ? 1.8 : .62 + .05 * Math.min(8, x.put.length + x.gone.length);
    }
    return { beats, end: cur, empty, tracks, old, pics: [], count: cur.clips.length };
  }
  function pace(p, max) { const sum = p.beats.reduce((s, x) => s + x.nat, 0), k = max ? Math.min(1, max / sum) : 1; let at = LEAD, g = null; p.notes = []; const groups = [];
    for (const x of p.beats) { x.at = at; x.d = x.nat * k; at += x.d; if (!g || x.ask || g[0].ask && x.at - g[0].at >= 1.2 || !g[0].ask && x.at - g[0].at >= 1.1 || !g[0].ask && g[0].who !== x.who) groups.push(g = [x]); else g.push(x); }
    // a note stays long enough to read, and covers everything that lands while it shows
    for (const g of groups) { const w = g.filter(x => !x.ask), said = g.find(x => x.ask || x.said); p.notes.push([g[0].at, { who: g[0].who, note: said ? said.note : w.length > 1 ? describe(w[0].a, w.at(-1).b) : g[0].note }]); }
    p.done = at; p.D = at + TAIL; return p; }
  const beatAt = t => { let i = -1; while (i + 1 < plan.beats.length && plan.beats[i + 1].at <= t + 1e-6) i++; return i; };

  /* ---------- pictures of the video at each beat ---------- */
  function using(p, t, fn) { // the editor's functions, on another timeline, for one synchronous moment
    const k = [P, T, sel, guides, J, talk, pop, pps], w = [cv.width, cv.height]; P = p; T = t; sel = null; guides = false; J = Shared.joins(p); talk = []; pop = null;
    try { return fn(); } finally { [P, T, sel, guides, J, talk, pop, pps] = k; if (cv.width !== w[0] || cv.height !== w[1]) [cv.width, cv.height] = w; }
  }
  let lock = Promise.resolve(); const alone = fn => { const r = lock.then(fn); lock = r.catch(() => {}); return r; };
  const snap = (p, t, big) => alone(async () => {
    await using(p, t, fonts);
    for (let i = 0; i < 50; i++) { if (using(p, t, () => { sync(); return Scenes.ready(T) && [...players].every(([k, x]) => { const c = get(k), e = x.e; return !c || T < c.start || T >= end(c) || e.complete || e.error || (e.readyState >= 2 && !e.seeking); }); }) && i) break; await wait(25); }
    const k = Math.min(1, big / Math.max(p.width, p.height)), o = el('canvas', { width: Math.round(p.width * k), height: Math.round(p.height * k) });
    using(p, t, () => { if (cv.width !== p.width || cv.height !== p.height) { cv.width = p.width; cv.height = p.height; } draw(); o.getContext('2d').drawImage(cv, 0, 0, o.width, o.height); }); return o;
  });
  let filling = 0; async function fill() { // keeps going ahead of the replay
    const p = plan, me = ++filling;
    while (open && plan === p && me === filling && !making) { const n = p.beats.length, from = Math.max(0, beatAt(tau)); let i = -1; for (let k = 0; k < n; k++) { const j = (from + k) % n; if (!p.pics[j]) { i = j; break; } }
      if (phase === 'play') { await wait(200); continue; } if (i < 0) return; const x = p.beats[i], pic = await snap(x.b, x.focus, 900); if (plan === p) { p.pics[i] = pic; paintSoon(); } }
  }

  /* ---------- drawing: the same for the screen and the reel ---------- */
  const F = (w, s, f = 'Archivo') => `${w} ${s}px "${f}",-apple-system,"Helvetica Neue",Arial,sans-serif`;
  function boxes(W, H, m, o) {
    const tall = H > W * 1.1, u = tall ? W / 1080 : Math.min(W, H * 1.6) / 1080 * .5, pad = (o.reel ? 64 : 10) * u, top = o.reel ? (tall ? H * .095 : 44 * u) : 6 * u, bot = H - (o.reel ? (tall ? H * .15 : 34 * u) : 8 * u), ev = v => Math.round(v / 2) * 2;
    const head = o.head ? 108 * u : 0, made = o.made ? 58 * u : 0, note = (tall ? 116 : 92) * u, need = plan.tracks.reduce((a, t) => a + 58 * u * WT[t.kind] + 4 * u, 0), tlh = Math.min(need, lerp(H * (tall ? .165 : .36), H * (tall ? .1 : .22), m));
    const tl = { x: ev(pad), y: ev(bot - made - tlh), w: ev(W - pad * 2), h: ev(tlh) }, ny = tl.y - note, sh = ny - top - head - 14 * u, ar = plan.end.width / plan.end.height, w = Math.min(W - pad * 2, sh * ar), h = w / ar;
    return { u, tall, pad, top, bot, head, tl, note: { x: pad, y: ny, w: W - pad * 2, h: note }, stage: { x: ev((W - w) / 2), y: ev(top + head + (sh - h) / 2), w: ev(w), h: ev(h) } };
  }
  const WT = { text: 1, video: 1.7, audio: 1.2 }, MONO = (w, s) => `${w} ${s}px ui-monospace,"SF Mono",Menlo,Consolas,monospace`;
  function chip(c, kind, w, h, p, k, tint) { // one clip, drawn once and kept
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); const id = [c.id, w, h, c.media, c.in, c.volume, c.text, c.label, c.accent, tint].join('|'); let o = chips.get(id); if (o) return o;
    o = el('canvas', { width: w, height: h }); const g = o.getContext('2d'), m = M.get(c.media); g.fillStyle = '#1b1a1e'; g.fillRect(0, 0, w, h); g.globalAlpha = kind === 'audio' ? .14 : .3; g.fillStyle = tint; g.fillRect(0, 0, w, h); g.globalAlpha = 1; let whole = true;
    if (m?.status === 'ready' && kind !== 'text') { const t = el('canvas'); using(p, 0, () => { pps = k; paint(t, { ...c, dip: false }, m, w, h); }); g.drawImage(t, 0, 0, w, h); if (kind === 'video' && !sprite(m)) whole = false; }
    if (h > 13 && w > h * 1.6 && kind !== 'audio') { g.font = F(600, Math.min(h * .55, 26)); g.textBaseline = 'middle'; if (kind === 'video') { g.shadowColor = '#000'; g.shadowBlur = 6; } g.fillStyle = '#fff'; g.fillText(plain(c), h * .3, h * .54); }
    if (whole) { if (chips.size > 1500) chips.clear(); chips.set(id, o); } return o;
  }
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); };
  function wrap(g, s, w, max) { const r = ['']; for (const x of s.split(/\s+/)) { const t = r.at(-1) ? r.at(-1) + ' ' + x : x; if (g.measureText(t).width <= w || !r.at(-1)) r[r.length - 1] = t; else r.push(x); } if (r.length > max) { r.length = max; r[max - 1] += '…'; } for (let i = 0; i < r.length; i++) while (r[i].length > 2 && g.measureText(r[i]).width > w) r[i] = r[i].slice(0, -2) + '…'; return r; }
  function scene(g, W, H, t, o = {}) {
    const p = plan, i = Math.min(beatAt(t), p.beats.length - 1), x = p.beats[i], lt = x ? t - x.at : 0, m = out3(cl((t - p.done - .15) / .7)), B = boxes(W, H, m, o), { u, stage: s, tl } = B, spots = [];
    g.globalAlpha = 1; g.clearRect(0, 0, W, H);
    if (o.reel) { g.fillStyle = '#111013'; g.fillRect(0, 0, W, H); const q = 22 * u, card = (x, y, w, h) => { g.fillStyle = '#212024'; rr(g, x, y, w, h, 16 * u); g.fill(); g.strokeStyle = '#ffffff17'; g.lineWidth = 1.5 * u; g.stroke(); }; card(B.pad - q, B.note.y, W - B.pad * 2 + q * 2, tl.y + tl.h + q - B.note.y); }
    g.textBaseline = 'middle'; g.textAlign = 'left';
    if (o.head) { let z = 66 * u; g.textAlign = 'center'; do g.font = `800 expanded ${z}px "Archivo Wide",-apple-system,Arial,sans-serif`; while (g.measureText(o.head).width > W - B.pad * 2 && (z -= 2 * u) > 20 * u); g.fillStyle = '#f5f2ef'; g.fillText(o.head, W / 2, B.top + B.head * .42); g.textAlign = 'left'; }
    // the video so far
    g.save(); rr(g, s.x, s.y, s.w, s.h, 18 * u); g.clip(); g.fillStyle = '#000'; g.fillRect(s.x, s.y, s.w, s.h); let have = false;
    if (o.live) { g.drawImage(cv, s.x, s.y, s.w, s.h); have = true; }
    else { const pic = k => { for (; k >= 0; k--) if (p.pics[k]) return p.beats[k].blank ? null : p.pics[k]; }, now = pic(i), old = pic(i - 1), show = (c, a) => { if (!c) return; g.globalAlpha = a; g.drawImage(c, s.x, s.y, s.w, s.h); g.globalAlpha = 1; have = true; }; show(old, 1); if (now !== old) show(now, cl(lt / .16)); if (p.first && m > 0) show(p.first, cl((t - p.done - .3) / .6)); }
    g.restore();
    if (!have) { g.strokeStyle = '#ffffff2e'; g.lineWidth = 2.5 * u; g.setLineDash([14 * u, 12 * u]); rr(g, s.x, s.y, s.w, s.h, 18 * u); g.stroke(); g.setLineDash([]); g.fillStyle = '#a49da6'; g.textAlign = 'center'; g.font = F(600, 34 * u); g.fillText('Empty timeline', s.x + s.w / 2, s.y + s.h / 2); g.textAlign = 'left'; }
    else { g.strokeStyle = '#ffffff24'; g.lineWidth = 1.5 * u; rr(g, s.x, s.y, s.w, s.h, 18 * u); g.stroke(); }
    // timeline
    const span = i < 0 ? lenOf(p.end) : lerp(Math.max(lenOf(x.a), i ? 0 : lenOf(p.end)) || lenOf(p.end), Math.max(lenOf(x.b), lenOf(p.end)), out3(cl(lt / Math.min(.4, x.d)))), k = tl.w / Math.max(.5, span), wt = WT, gap = Math.min(4 * u, tl.h / p.tracks.length * .16), sum = p.tracks.reduce((a, t) => a + wt[t.kind], 0), unit = Math.min(58 * u, (tl.h - gap * (p.tracks.length - 1)) / sum), row = new Map(); let y = tl.y + (tl.h - unit * sum - gap * (p.tracks.length - 1)) / 2;
    for (const t of p.tracks) { const h = unit * wt[t.kind]; row.set(t.id, { y, h, kind: t.kind, off: t.off, tint: hue(t, p.tracks) }); g.fillStyle = '#ffffff0c'; rr(g, tl.x, y, tl.w, h, 6 * u); g.fill(); y += h + gap; }
    const block = (c, S, a, dy, hot) => { const r = row.get(c.track); if (!r || a <= 0) return; const X = tl.x + c.start * k, w = Math.max(3 * u, c.dur * k - Math.min(2 * u, c.dur * k * .1)), rad = Math.min(8 * u, r.h * .3); g.save(); g.globalAlpha = a * (r.off ? .35 : 1); g.translate(0, dy);
      if (hot > 0) { g.shadowColor = '#ff8a3d'; g.shadowBlur = 34 * u * hot; g.fillStyle = '#ff8a3d'; rr(g, X, r.y, w, r.h, rad); g.fill(); g.shadowBlur = 0; }
      const im = chip(c, r.kind, w, r.h, S, k, r.tint); g.save(); rr(g, X, r.y, w, r.h, rad); g.clip(); g.drawImage(im, X, r.y, w, r.h); if (hot > 0) { g.fillStyle = `rgba(255,214,180,${.45 * hot})`; g.fillRect(X, r.y, w, r.h); } g.restore();
      { g.strokeStyle = r.tint; g.lineWidth = Math.max(1, 1.6 * u); rr(g, X, r.y, w, r.h, rad); g.stroke(); }
      if (hot > 0) { g.strokeStyle = `rgba(255,190,140,${hot})`; g.lineWidth = 3 * u; rr(g, X, r.y, w, r.h, rad); g.stroke(); } g.restore(); spots.push({ id: c.id, x: X, y: r.y, w, h: r.h }); };
    let count = 0;
    if (x) { const n = x.put.length, stag = n > 1 ? Math.min(.08, x.d * .55 / n) : 0, rank = new Map(x.put.map((c, j) => [c.id, j])), dur = Math.min(.38, Math.max(.12, x.d * .7));
      for (const c of x.gone) { const q = cl(lt / dur); block(c, x.a, 1 - q, 26 * u * q, 0); }
      for (const c of x.b.clips) { const j = rank.get(c.id); if (j == null) { block(c, x.b, 1, 0, 0); count++; continue; }
        const q = cl((lt - j * stag) / dur), e = out3(q), hot = q <= 0 ? 0 : cl(1 - (lt - j * stag - dur * .5) / .7), o0 = x.was.get(c.id);
        if (o0) { count++; block({ ...c, start: lerp(o0.start, c.start, e), dur: lerp(o0.dur, c.dur, e) }, x.b, 1, 0, hot); } else if (q > 0) { count++; block(c, x.b, Math.min(1, q * 2.5), -36 * u * (1 - e), hot); } } }
    // red line
    if (!o.hole && (x || o.live)) { const at = o.live ? T : lerp(p.beats[i - 1]?.focus ?? 0, x.focus, out3(cl(lt / .25))) * (1 - m), X = tl.x + cl(at / span) * (tl.w - 4 * u); g.fillStyle = o.live ? '#fff' : '#ff5148'; g.fillRect(X, tl.y, 4 * u, tl.h); }
    // note
    const fin = t >= p.done, now = fin ? null : p.notes.filter(z => z[0] <= t + 1e-6).at(-1), b = now?.[1], who = b?.who === 'you' ? 'You' : b?.who === 'claude' ? 'Claude' : '', N = B.note, cnt = `${count} of ${p.count}`; g.font = MONO(600, 27 * u); const cw = g.measureText(`${p.count} of ${p.count}`).width; g.fillStyle = '#a49da6'; g.textAlign = 'right'; const my = N.y + N.h * .5; g.fillText(fin ? `${p.count} pieces` : count > p.count ? `${count} pieces` : cnt, N.x + N.w, my); g.textAlign = 'left';
    let nx = N.x; const a = b ? cl((t - now[0]) / .18) : 1; g.globalAlpha = a; if (who) { g.font = F(700, 27 * u); const w = g.measureText(who).width + 32 * u; g.fillStyle = who === 'You' ? '#ffffff26' : '#ff8a3d'; rr(g, nx, my - 23 * u, w, 46 * u, 23 * u); g.fill(); g.fillStyle = who === 'You' ? '#fff' : '#1c0e04'; g.fillText(who, nx + 16 * u, my + 1.5 * u); nx += w + 16 * u; }
    g.font = F(600, 38 * u); g.fillStyle = '#f5f2ef'; const ls = wrap(g, fin ? 'Finished' : b ? b.note : 'It starts empty', N.x + N.w - cw - 30 * u - nx, 2); ls.forEach((l, j) => g.fillText(l, nx, my + (j - (ls.length - 1) / 2) * 44 * u + (b ? (1 - a) * 10 * u : 0))); g.globalAlpha = 1;
    if (o.made) { g.font = F(600, 30 * u); g.textAlign = 'center'; const w = g.measureText('Made with Montuno').width, my2 = tl.y + tl.h + 41 * u, z = 34 * u, X = W / 2 - (w + z + 12 * u) / 2; g.fillStyle = '#ff8a3d'; rr(g, X, my2 - z / 2, z, z, z * .25); g.fill(); g.fillStyle = '#17131a'; g.beginPath(); g.moveTo(X + z * .333, my2 - z * .271); g.lineTo(X + z * .333, my2 + z * .271); g.lineTo(X + z * .792, my2); g.fill(); g.textAlign = 'left'; g.fillStyle = '#d8d2d6'; g.fillText('Made with Montuno', X + z + 12 * u, my2 + 1.5 * u); }
    if (o.hole) { g.save(); g.globalCompositeOperation = 'destination-out'; rr(g, s.x, s.y, s.w, s.h, 18 * u); g.fill(); g.restore(); }
    return { ...B, spots };
  }

  /* ---------- small sounds as pieces land ---------- */
  function blip(ctx, dest, at, kind, vol) { if (!(vol > 0)) return; const o = ctx.createOscillator(), g = ctx.createGain(), f = { text: 740, video: 392, audio: 560 }[kind] || 480; o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.5, at); o.frequency.exponentialRampToValueAtTime(f, at + .05); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + .006); g.gain.exponentialRampToValueAtTime(.0001, at + .16); o.connect(g).connect(dest); o.start(at); o.stop(at + .18); }
  const kindOf = x => x.b.tracks.find(t => t.id === x.put[0]?.track)?.kind;
  async function soundtrack() { const rate = 48000, n = Math.ceil(plan.D * rate), c = new OfflineAudioContext(2, n, rate); let l = -1; for (const x of plan.beats) { if (x.ask || x.at - l < .09) continue; l = x.at; blip(c, c.destination, x.at + .1, kindOf(x), .16); } for (const [i, f] of [523, 659, 784].entries()) { const at = plan.done + .15 + i * .09; blip(c, c.destination, Math.min(at, plan.D - .2), '', .1); const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.05, at + .03); g.gain.exponentialRampToValueAtTime(.0001, plan.D - .02); o.connect(g).connect(c.destination); o.start(at); }
    const b = await c.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), v = new DataView(new ArrayBuffer(44 + n * 4)), w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, cl(L[i], -1, 1) * 32767, true); v.setInt16(46 + i * 4, cl(R[i], -1, 1) * 32767, true); } let s = ''; const u8 = new Uint8Array(v.buffer); for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); }

  /* ---------- the window ---------- */
  Object.assign(ICON, { prev: '<path class="s" d="M18 6v12l-9-6z"/><path d="M6 6v12"/>', nextS: '<path class="s" d="M6 6v12l9-6z"/><path d="M18 6v12"/>' });
  document.head.append(el('style', { textContent: `
#bBuild{white-space:nowrap;flex:none;background:#ff8a3d1c;color:#ffbe93}#bBuild:hover{background:#ff8a3d38;color:#fff}
#build{width:min(1500px,97vw);height:min(980px,95vh);max-width:none;max-height:none;padding:16px;overflow:hidden}#build[open]{display:grid;grid-template:auto minmax(0,1fr) auto/minmax(0,1fr) clamp(250px,24vw,340px);gap:12px 16px}
.bh{grid-column:1/-1;display:flex;align-items:center;gap:14px}.bh h1{margin:0;font-size:20px;white-space:nowrap}.bh .hint{flex:1;min-width:0;font-size:12.5px;line-height:1.35}
#bScene{position:relative;min-height:0;min-width:0;border-radius:14px;background:#17161a;overflow:hidden}#bScene canvas{position:absolute;inset:0;width:100%;height:100%}#bScene canvas.on{cursor:pointer}
#bSide{display:flex;flex-direction:column;min-height:0;grid-row:2/4;grid-column:2}#bList{flex:1;overflow:auto;min-height:0;display:flex;flex-direction:column;gap:3px;padding-right:4px}
.bs{display:flex;gap:4px;border-radius:10px;flex:none}.bs:hover,.bs.now{background:#ffffff0d}.bs>button:first-child{flex:1;min-width:0;justify-content:flex-start;align-items:baseline;text-align:left;background:none;padding:7px 9px;gap:9px;font-size:12.5px;line-height:1.4;white-space:normal;color:var(--dim)}.bs.past>button:first-child{color:var(--text)}.bs.now>button:first-child{color:#ffc7a1}.bs i{font-style:normal;font-size:11px;color:var(--dim);min-width:16px;text-align:right;font-variant-numeric:tabular-nums}.bs b{font-weight:600;color:#ffbe93}.bs>.ch{align-self:center;padding:4px 9px;font-size:11.5px;opacity:0;margin-right:5px;flex:none}.bs:hover .ch,.bs.now .ch,.ch:focus-visible{opacity:1}
#bBar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#bBar #bGo{width:42px;height:38px;padding:0;border-radius:7px;background:var(--accent);color:var(--ink)}#bPos{flex:1;min-width:90px}#bBar .t{background:none;padding:8px}#bBar .t:hover{background:var(--raise)}
#bReel{margin-top:12px;padding:14px;border:1px solid #ff8a3d44;border-radius:14px;background:#ff8a3d0f;display:grid;gap:9px;flex:none}#bReel h2{font:600 11px/1.3 var(--mono);letter-spacing:.09em;text-transform:uppercase}#bReel label{display:flex;align-items:center;gap:9px;font-size:12.5px}#bReel label.c{display:grid;gap:4px;color:var(--dim)}#bReel input:not([type=checkbox]),#bReel select{width:100%;color:var(--text);font-size:13px;user-select:text;-webkit-user-select:text}#bMake{position:relative;overflow:hidden;background:#fff;color:#16120f;font-weight:700;padding:10px;font-size:13px}#bMake:hover{background:#ffe9da}#bMake::before{content:"";position:absolute;inset:0;background:var(--accent);transform-origin:left;transform:scaleX(var(--p,0))}#bMake span{position:relative}#bMake:disabled{opacity:1}#bOut:empty{display:none}#bOut a{color:#ffb37a}
@media(max-width:900px){#build[open]{grid-template:auto minmax(0,1.5fr) auto minmax(0,1fr)/minmax(0,1fr)}#bSide{grid-row:4;grid-column:1;overflow:auto}#bList{flex:none;max-height:150px}.bh .hint{display:none}.bh h1{flex:1}}@media(max-width:780px){#bBuild .ws{display:none}}@media(max-width:700px){#bBuild{display:none}}@media(max-height:640px){#bSide{overflow:auto}#bList{flex:1 0 110px}}` }));
  const B = $('bBuild'), c0 = el('canvas'), box = el('div', { id: 'bScene' }, c0), listEl = el('div', { id: 'bList' }), sub = el('p', { className: 'hint' }), go = el('button', { id: 'bGo' }), pos = el('input', { id: 'bPos', type: 'range', min: 0, max: 1000, value: 0 }), rate = el('select', { id: 'bRate' }, ...[1, 2, 4].map(v => el('option', { value: v, textContent: v === 1 ? 'Normal speed' : `${v}x faster` })));
  const btn = (ic, label, fn) => { const b = el('button', { type: 'button', className: 't', title: label, onclick: fn }, icon(ic)); b.setAttribute('aria-label', label); return b; };
  pos.setAttribute('aria-label', 'Place in the replay'); rate.setAttribute('aria-label', 'Replay speed'); c0.setAttribute('role', 'img');
  const headIn = el('input', { id: 'bHead', maxLength: 40, value: 'How this video was built' }), shape = el('select', { id: 'bShape' }, el('option', { value: '1080x1920', textContent: '9:16 Reel' }), el('option', { value: '1920x1080', textContent: '16:9 Wide' })), full = el('input', { id: 'bFull', type: 'checkbox', checked: true }), made = el('input', { id: 'bMade', type: 'checkbox', checked: true }), make = el('button', { id: 'bMake', type: 'button' }, el('span', { textContent: 'Make the reel' })), out = el('p', { id: 'bOut', className: 'hint' }), fullT = el('span'); out.setAttribute('role', 'status');
  const D = el('dialog', { id: 'build' }, el('div', { className: 'bh' }, el('h1', { id: 'buildT', textContent: 'Watch it build' }), sub, btn('x', 'Close', () => D.close())), box,
    el('div', { id: 'bBar' }, btn('prev', 'One step back', () => jump(-1)), go, btn('nextS', 'One step forward', () => jump(1)), pos, rate),
    el('div', { id: 'bSide' }, listEl, el('div', { id: 'bReel' }, el('h2', { textContent: 'Post it as a reel' }), el('label', { className: 'c' }, 'Words at the top', headIn), el('label', { className: 'c' }, 'Shape', shape), el('label', {}, full, fullT), el('label', {}, made, 'Show “Made with Montuno”'), make, out)));
  D.setAttribute('aria-labelledby', 'buildT'); document.body.append(D);

  let soon = 0; function paintSoon() { if (!soon) soon = requestAnimationFrame(() => { soon = 0; paintNow(); }); }
  function paintNow() { if (!open || !plan || making) return; const r = box.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * d), H = Math.round(r.height * d); if (W < 40 || H < 40) return; if (c0.width !== W || c0.height !== H) { c0.width = W; c0.height = H; chips.clear(); }
    const s = scene(c0.getContext('2d'), W, H, tau, { live: phase === 'play' }); hits = s; hits.d = d; marks(); }
  function marks() { const i = tau >= plan.done ? plan.beats.length : beatAt(tau); pos.value = phase === 'play' ? 1000 : tau / plan.D * 1000; fillRange(pos); if (marks.i === i) return; marks.i = i; [...listEl.children].forEach((e, j) => { e.classList.toggle('past', j <= i); e.classList.toggle('now', j === i); }); const e = listEl.children[Math.min(i, listEl.children.length - 1)]; if (e) { const a = e.offsetTop - listEl.offsetTop; if (a < listEl.scrollTop || a + e.offsetHeight > listEl.scrollTop + listEl.clientHeight) listEl.scrollTop = a - listEl.clientHeight / 2; } c0.setAttribute('aria-label', plan.beats[i]?.note || (i < 0 ? 'Empty timeline' : 'The finished video')); }
  function setGo() { const on = running || phase === 'play' && playing; go.replaceChildren(icon(on ? 'pause' : 'play')); go.setAttribute('aria-label', on ? 'Pause' : 'Play'); go.title = (on ? 'Pause' : 'Play') + ' (Space)'; }
  function quiet() { if (playing) stop(); running = false; if (phase === 'play') { phase = ''; tau = plan.D; } setGo(); }
  function toggleB() { if (making) return; if (phase === 'play') { if (playing) stop(); else if (T >= total() - .05) { phase = ''; tau = 0; run(); return; } else toggle(); setGo(); if (playing) loop(); return; } if (running) { running = false; setGo(); return; } if (tau >= plan.D - .01) tau = 0; run(); }
  function run() { running = true; last = performance.now(); stuck = 0; ticked = beatAt(tau); try { ac ??= new AudioContext(); ac.resume(); } catch {} setGo(); fill(); loop(); }
  let looping = 0; function loop() { if (looping) return; looping = requestAnimationFrame(step1); }
  function step1(now) { looping = 0; if (!open || making) return;
    if (phase === 'play') { paintNow(); if (playing) return loop(); setGo(); return; }
    if (!running) return; const dt = Math.min(.1, (now - last) / 1000); last = now; const nxt = beatAt(tau + dt * speed);
    if (nxt >= 0 && !plan.pics[nxt] && stuck < 2) stuck += dt; else { tau += dt * speed; if (nxt > ticked) { stuck = 0; ticked = nxt; const x = plan.beats[nxt]; if (ac && x && !x.ask) blip(ac, ac.destination, ac.currentTime, kindOf(x), .07 * $('vol').value / 100); } }
    if (tau >= plan.D) { running = false; tau = plan.D; if (total() && lenOf(plan.end)) { alone(async () => { if (!open || running || making) return; phase = 'play'; T = 0; toggle(); setGo(); loop(); }); return; } setGo(); }
    paintNow(); loop(); }
  function jump(n) { if (making) return; const was = phase === 'play' ? plan.beats.length : tau >= plan.done ? plan.beats.length : beatAt(tau); quiet(); goTo(was + n); }
  function goTo(i) { i = Math.max(-1, Math.min(plan.beats.length, i)); const x = plan.beats[i]; tau = i < 0 ? 0 : x ? x.at + x.d - .001 : plan.D; marks.i = null; fill(); paintNow(); }
  function change(id) { if (making) return; const c = get(id); if (!c) return note('That piece was changed or removed later, so there is nothing to edit now.'); D.close(); sel = id; if (T < c.start || T >= end(c)) T = q(c.start + Math.min(c.dur / 2, .8)); render(); reveal(id); const e = clipEls.get(id); if (e) { e.classList.remove('by'); void e.offsetWidth; e.classList.add('by'); } if (trackOf(c).kind === 'text' && !trackOf(c).lock) editText(id); else say('Selected. Change it here, or tell Claude what to do with it'); }
  const note = t => { sub.textContent = t; };
  function at(e) { const r = c0.getBoundingClientRect(), d = hits.d || 1, x = (e.clientX - r.left) * d, y = (e.clientY - r.top) * d, z = hits.spots?.findLast(s => x >= s.x - 2 && x <= s.x + s.w + 2 && y >= s.y && y <= s.y + s.h); if (z) return z.id;
    const s = hits.stage; if (!s || x < s.x || y < s.y || x > s.x + s.w || y > s.y + s.h) return null; if (phase === 'play') return 'stage'; const b = plan.beats[Math.min(beatAt(tau), plan.beats.length - 1)]; if (!b) return null; const vis = b.b.tracks.filter(t => t.kind !== 'audio' && !t.off).flatMap(t => b.b.clips.filter(c => c.track === t.id && b.focus >= c.start && b.focus < end(c))), px = (x - s.x) / s.w * b.b.width, py = (y - s.y) / s.h * b.b.height;
    const on = vis.find(c => using(b.b, b.focus, () => { if (trackOf(c).kind === 'text') { const q = boxOf(c); return px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h; } const m = M.get(c.media); if (!m?.w) return false; const q = mediaBox(c, m.w, m.h); return px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h; })); return on?.id ?? null; }
  c0.onpointermove = e => { const id = at(e), c = id && id !== 'stage' && (get(id) || plan.beats.at(-1)?.b.clips.find(c => c.id === id)); c0.classList.toggle('on', !!id); c0.title = c ? `Change "${short(plain(c), 30)}"` : id ? 'Play or pause' : ''; };
  c0.onclick = e => { const id = at(e); if (id === 'stage') toggleB(); else if (id) change(id); };
  go.onclick = toggleB; pos.oninput = () => { const v = pos.value / 1000 * plan.D; quiet(); tau = v; fill(); paintNow(); }; rate.onchange = () => { speed = +rate.value; };
  D.addEventListener('keydown', e => { if (e.target.matches('input:not([type=range]):not([type=checkbox]),select') || e.metaKey || e.ctrlKey || e.altKey) return; const btnT = e.target.matches('button,input[type=checkbox]') && e.target !== go; if (e.key === ' ' && !btnT) { e.preventDefault(); if (!e.repeat) toggleB(); } else if (e.target !== pos && e.key === 'ArrowRight') { e.preventDefault(); jump(1); } else if (e.target !== pos && e.key === 'ArrowLeft') { e.preventDefault(); jump(-1); } });
  new ResizeObserver(paintSoon).observe(box);

  async function read() { await flush(); const r = await api('GET', 'api/steps'); if (!r.ok) throw Error(r.data.error || 'Could not read the steps'); return makePlan(r.data, P.name); }
  async function show() {
    if (!P || open) return; if (!P.clips.length) return say('Add something to the timeline first, then watch it build'); if (playing) stop(); audioEl?.pause();
    try { plan = pace(await read()); } catch (e) { return say(e.message, true); }
    if (open) return; opened++; open = true; tau = 0; phase = ''; marks.i = null; chips.clear(); out.textContent = making ? out.textContent : ''; const rec = plan.beats.length - plan.old;
    note(!rec ? 'Steps were not saved when this video was made, so the pieces appear in timeline order. New changes are saved from now on. Click any piece to change it.' : plan.old ? 'The first pieces appear in timeline order. After that you see the real steps. Click any piece to change it.' : 'These are the real steps, in the order they happened. Click any piece to change it.');
    const L = total(); full.checked = L <= 90; fullT.textContent = `Play the finished video after it (${Math.floor(L / 60)}:${String(Math.round(L % 60)).padStart(2, '0')})`;
    listEl.replaceChildren(...plan.beats.map((x, i) => { const w = x.who === 'you' ? 'You' : x.who === 'claude' ? 'Claude' : '', d = el('div', { className: 'bs' }, el('button', { type: 'button', onclick: () => { if (making) return; quiet(); goTo(i); } }, el('i', { textContent: i + 1 }), el('span', {}, ...(w ? [el('b', { textContent: w + ' ' })] : []), x.note))), c = x.put.find(c => get(c.id)); if (c) { const b = el('button', { type: 'button', className: 'ch', textContent: 'Change', onclick: () => change(c.id) }); b.setAttribute('aria-label', 'Change ' + short(plain(c), 40)); d.append(b); } return d; }));
    D.showModal(); go.focus({ preventScroll: true }); await document.fonts.load(F(600, 30), 'a').catch(() => {}); if (matchMedia('(prefers-reduced-motion:reduce)').matches) { tau = plan.D; setGo(); fill(); paintNow(); } else run();
    const p = plan; snap(p.end, 0, 900).then(c => { p.first = c; });
  }
  D.addEventListener('close', () => { if (playing) stop(); running = false; phase = ''; filling++; if (making?.id && !making.sent) { cancel('The reel was stopped because the window was closed'); } open = false; plan && (plan.pics = []); chips.clear(); if (cv.width !== P.width || cv.height !== P.height) { cv.width = P.width; cv.height = P.height; } render(); });

  /* ---------- the reel ---------- */
  const bar = (p, t) => { make.style.setProperty('--p', p / 100); make.firstChild.textContent = t; };
  function idle(t = '') { making = null; make.disabled = false; bar(0, 'Make the reel'); out.textContent = t; for (const e of [headIn, shape, full, made]) e.disabled = false; if (open) { marks.i = null; paintNow(); fill(); } }
  function cancel(t) { const m = making; if (!m) return; m.stop = true; if (m.id) fetch('api/build/cancel?id=' + m.id, { method: 'POST' }).catch(() => {}); idle(t); if (t) say(t); }
  async function reel() {
    if (making) return; quiet(); const m = making = {}; make.disabled = true; for (const e of [headIn, shape, full, made]) e.disabled = true; out.textContent = 'Keep this window open until the drawing is done.'; bar(1, 'Getting ready'); const before = plan, [W, H] = shape.value.split('x').map(Number), o = { reel: true, head: headIn.value.trim(), made: made.checked }, dead = () => m.stop || making !== m;
    try {
      await alone(() => {}); const p = await read(), rev = P.rev; if (dead()) return; plan = pace(p, 15); chips.clear(); const withFull = full.checked;
      const r = await api('POST', 'api/build/start', { W, H }); if (!r.ok) throw Error(r.data.error); m.id = r.data.id; if (m.stop) return fetch('api/build/cancel?id=' + m.id, { method: 'POST' });
      p.first = await snap(p.end, 0, 1000); const c = el('canvas', { width: W, height: H }), g = c.getContext('2d'), N = Math.round(plan.D * 30); let have = -1;
      await document.fonts.load('800 expanded 40px "Archivo Wide"', o.head || 'a').catch(() => {});
      for (let f = 0; f < N; f++) { const i = Math.min(beatAt(f / 30), p.beats.length - 1); while (have < i) { have++; p.pics[have] = await snap(p.beats[have].b, p.beats[have].focus, 1000); p.pics[have - 2] = null; if (dead()) return; }
        scene(g, W, H, f / 30, o); if (f % 15 === 0) { const s = c0.getContext('2d'), k = Math.min(c0.width / W, c0.height / H); s.clearRect(0, 0, c0.width, c0.height); s.drawImage(c, (c0.width - W * k) / 2, (c0.height - H * k) / 2, W * k, H * k); }
        const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .93)); if (dead()) return; const q = await fetch('api/build/frame?id=' + m.id, { method: 'PUT', body: b }); if (!q.ok) throw Error((await q.json()).error); bar(1 + 44 * f / N, `Drawing ${Math.round(45 * f / N)}%`); }
      const s = scene(g, W, H, plan.D, { ...o, hole: true }), still = c.toDataURL('image/png'), texts = {}; if (P.rev !== rev || dirty) throw Error('The video changed while the reel was being made. Please try again.');
      if (withFull) { await fonts(); let n = 0; for (const c of P.clips) if (trackOf(c).kind === 'text' && !trackOf(c).off) { texts[c.id] = drawnText(c); if (++n % 5 === 0) await wait(0); } }
      const z = await api('POST', 'api/build/finish?id=' + m.id, { sound: await soundtrack(), full: withFull, texts, still, stage: s.stage, bar: s.tl }); if (!z.ok) throw Error(z.data.error); m.sent = true; if (making === m) out.textContent = 'You can close this window. The reel keeps going.';
    } catch (e) { if (!m.stop && making === m) { cancel(''); out.textContent = e.message; if (!open) say(e.message, true); } }
    finally { if (open && before) { plan = before; marks.i = null; if (!making) { paintNow(); fill(); } } }
  }
  make.onclick = reel;
  function told(d) { // progress from the server
    if (d.pct != null) { if (making) bar(d.pct, `Making it ${d.pct}%`); return; } if (d.error) { if (making) idle('The reel could not be made: ' + d.error); return say('The reel could not be made: ' + d.error, true); }
    if (d.done) { const a = () => el('a', { href: addr('exports/' + encodeURIComponent(d.done)), target: '_blank', textContent: 'open it' }); if (making) idle(); out.replaceChildren('Your reel is ready: ', a(), window.Web ? '. Press it to save the file.' : '. It is in the exports folder of this video.'); if (!open) { say('Your reel is ready: ', false, true); $('msg').append(a()); sayT = setTimeout(() => $('msg').className = '', 30000); } }
  }
  B.onclick = show;
  return { show, told, describe, alone, get open() { return open; }, get plan() { return plan; }, get tau() { return tau; }, get phase() { return phase; }, makePlan, pace };
})();
