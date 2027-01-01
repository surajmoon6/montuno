// The browser version: Claude's side. The Ask box talks to Claude from the page itself; a Claude chat can also change a video, by writing a record in "edits"
(W => {
  const { setTimeout, clearTimeout } = W.clock;
  const { wait } = W, r2 = x => +x.toFixed(2);

  /* ---------- the timeline as text, for Claude ---------- */
  const SKIP = new Set(['id', 'track', 'start', 'dur', 'media', 'text', 'making', 'times']), short = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
  // where a clip is silent for half a second or more, so that Claude can tighten the pauses
  const quiet = (c, m) => { if (!m?.peaks || c.making) return ''; const l = [], from = c.in || 0, end = c.start + c.dur, n = Math.min(m.peaks.length, (from + c.dur) * 25); let a = c.start, any = false; for (let i = Math.floor(from * 25); i < n; i++) if (m.peaks[i] > 8) { const t = c.start + i / 25 - from; if (t - a > .45) l.push(`${r2(a)}-${r2(t)}`); a = t + .04; any = true; } if (end - a > .45) l.push(`${r2(a)}-${r2(end)}`); return any && l.length ? ` quiet=${l.slice(0, 40).join(',')}` : ''; };
  W.text = v => {
    const p = v.project, end = Math.max(0, ...p.clips.map(c => c.start + c.dur)), used = new Set(p.clips.map(c => c.media)), l = [`Video "${p.name}" (id ${v.id}), ${p.width}x${p.height}, ${p.fps} pictures a second, ${r2(end)} s, revision ${p.rev}`, 'Tracks, top layer first:'];
    for (const t of p.tracks) { l.push(`${t.id} "${t.name}" (${t.kind}${t.off ? ', switched off' : ''}${t.lock ? ', locked by the person: leave it alone' : ''})`); for (const c of p.clips.filter(c => c.track === t.id).sort((a, b) => a.start - b.start)) { const m = v.media.get(c.media); l.push(`  ${c.id} ${r2(c.start)}-${r2(c.start + c.dur)} ${t.kind === 'text' ? JSON.stringify(short(c.text, 160)) : c.making && !c.media ? 'stand-in: its scene is not made yet' : `${c.media}${m?.code ? ' (made with code)' : ''}`}${Object.entries(c).filter(([k, x]) => !SKIP.has(k) && x !== '' && x !== undefined).map(([k, x]) => ` ${k}=${typeof x === 'string' ? JSON.stringify(x) : x}`).join('')}${c.times?.length ? ` times=${c.times.length} words` : ''}${t.kind === 'video' || Shared.isVoice(t) ? quiet(c, m) : ''}`); } }
    const f = [...v.media.values()].filter(m => !(m.old && !used.has(m.name))); l.push(f.length ? 'Files:' : 'No files yet.'); for (const m of f.slice(0, 200)) l.push(`  ${m.name}: ${m.kind}${m.duration ? `, ${r2(m.duration)} s` : ''}${m.w ? `, ${m.w}x${m.h}` : ''}${m.kind === 'video' && !m.code ? m.hasAudio ? ', with sound' : ', no sound' : ''}${m.status === 'preparing' ? ', still being read' : m.status === 'error' ? ', cannot be used here' : ''}${used.has(m.name) ? '' : ', not on the timeline'}`);
    const s = v.state, c = p.clips.find(c => c.id === s.selectedClip); l.push(`Red line at ${r2(s.playhead || 0)} s.${c ? ` Selected clip: ${c.id}.` : ''}`); const b = W.kit(); if (b.font || b.color || b.accent) l.push(`Their brand: ${['font', 'weight', 'color', 'accent', 'box'].filter(k => b[k]).map(k => `${k} ${b[k]}`).join(', ')}.`); const n = [...W.shelf.values()].filter(x => !x.gone).map(x => `"${x.name}"`); if (n.length) l.push(`Their templates: ${n.slice(0, 20).join(', ')}.`); return short(l.join('\n'), 6e4);
  };
  W.brief = v => W.keep(v.at('now/brief'), { rev: v.project.rev, at: Date.now(), text: W.text(v) });

  /* ---------- the Ask box ---------- */
  const GONE = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']; let closed = '', stop = null;
  W.canAsk = () => !!W.sample && !closed; W.stopAsk = () => stop?.abort(); W.stop = () => { if (!stop || stop.signal.aborted) return []; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Stop'; b.className = 'wstop'; b.onclick = () => { b.disabled = true; W.stopAsk(); }; return [b]; };
  // a list of changes that was copied from a Claude chat
  const pasted = t => { const s = t.replace(/^```\w*\s*|\s*```$/g, '').trim(); if (!/^[[{]/.test(s)) return; try { const j = JSON.parse(s), o = Array.isArray(j) ? { ops: j } : j; return Array.isArray(o.ops) ? o : undefined; } catch { return /"(ops|do)"/.test(s) ? { broken: true } : undefined; } };
  const obj = (properties, required = []) => ({ type: 'object', properties, required }), str = description => ({ type: 'string', description }), nums = description => ({ type: 'array', items: { type: 'number' }, description });
  const TOOLS = (v, ctl) => [
    { name: 'change_timeline', description: 'Changes the timeline of the open video while the person watches. Used as a whole or refused with the reason. Send small steps: first the plan with stand-ins, then one call for each scene.', inputSchema: obj({ note: str('What this does, in a few words for the person, such as "Cut the slow start"'), ops: { type: 'array', items: { type: 'object' }, description: 'The changes, as explained in "The changes (ops)"' } }, ['ops', 'note']), execute: async ({ ops, note }) => { ctl.on(); W.say(v, note || 'Changing the timeline', true); const r = await W.edit(v, { ops, note }).catch(e => { throw Error(e.data?.error || e.message); }); ctl.did++; return JSON.stringify({ ok: true, changed: r.touched, ...(r.notes.length ? { notes: r.notes } : {}) }); } },
    { name: 'read_timeline', description: 'The timeline as it is now, as text. The person may have changed it since you last read it.', inputSchema: obj({}), execute: async () => W.text(v) },
    { name: 'read_code', description: 'The code of a scene or sound that is on the timeline, to make a better version of it.', inputSchema: obj({ id: str('The id of the clip') }, ['id']), execute: async ({ id }) => W.codeOf(v, id) },
    { name: 'look', description: 'Shows you up to 4 moments of the video as pictures. They come with the next message, so call this last, after the changes, and then stop.', inputSchema: obj({ at: nums('Up to 4 moments, in seconds') }, ['at']), execute: async ({ at }) => { ctl.look = at.filter(Number.isFinite).slice(0, 4); return 'The pictures come with the next message. Stop here and wait for them.'; } },
    { name: 'use_style', description: 'Puts the fonts, colours, text motion and transitions of one of their templates, or of another video, on this video.', inputSchema: obj({ name: str('The name of the template or video') }, ['name']), execute: async ({ name }) => { ctl.on(); const r = await (await fetch('api/style', { method: 'POST', body: JSON.stringify({ template: name }) })).json(); if (r.error) throw Error(r.error); return JSON.stringify({ changed: r.touched }); } },
    { name: 'suggest_ideas', description: 'Puts up to 4 idea cards in the Ideas tab. Only when the person asks for ideas.', inputSchema: obj({ ideas: { type: 'array', items: obj({ title: str(''), why: str('One sentence'), prompt: str('What you would then do') }, ['title', 'prompt']) } }, ['ideas']), execute: async ({ ideas }) => { W.setIdeas(v, ideas.slice(0, 4)); return 'They are in the Ideas tab.'; } },
  ];
  const prompt = (v, m, more) => `You are the video editor inside Montuno, a timeline editor in the browser. The person types to you in its Ask box and watches the timeline while you change it with your tools.
Do what they ask, with as many calls as it needs, then answer in one to three short sentences in their language: what you changed, and what they could try. No lists of ids and no code in the answer. If something cannot be done here, say so plainly.
When you make something new: first one call with the whole plan (titles as text clips, and a stand-in with "making": true for each scene), then the scenes, one call for each. After visual work, look at it once and correct what is wrong.

${W.guide}

# The video now
${W.text(v)}

# The talk so far
${v.chat.filter(x => !x.busy && x !== m).slice(-12).map(x => `${x.who === 'you' ? 'Person' : 'You'}: ${short(x.text, 600)}`).join('\n') || '(nothing yet)'}

# What the person asks now${m.clip ? ` (they had the clip ${m.clip.id} selected, so "this" and "here" may mean that one)` : ''}
${m.text}${more}`;
  const why = e => ({ rate_limited: e.reason === 'usage_limit' ? 'You have used up your Claude messages for now. The timeline still works by hand. Try again later.' : 'Claude is busy. Try again in a minute.', session_expired: 'You are signed out of claude.ai. Sign in again and reload this page.', refused: 'Claude did not want to do this. Try to say it in another way.' })[e.code] || `Claude could not finish this (${e.message || e.code}). What is already on the timeline stays. You can ask again.`;
  async function answer(v, m) {
    W.heard(v, m); W.say(v, 'Reading your video', true); stop = new AbortController(); const { signal } = stop, ctl = { did: 0, look: null, on() { if (signal.aborted) throw Error('The person has stopped this. Stop now.'); } }; let more = '', images, text = '', shown = 0;
    try {
      for (let round = 0; round < 5; round++) {
        ctl.look = null; const r = await W.sample(prompt(v, m, more), { tools: TOOLS(v, ctl), signal, ...(images ? { images } : {}), modelTier: 'default', onText: ({ text: t }) => { const n = Date.now(); if (n - shown > 400 && t.trim()) { shown = n; W.say(v, short(t.trim(), 500), true); } } });
        text = r.text.trim(); if (!ctl.look?.length || round === 4) break; const at = ctl.look; W.say(v, 'Looking at the result', true); try { images = await W.look(v, at); more += `\n\n# What you did for this so far\n${text || '(only changes, no words)'}\nThe pictures you asked for come with this message: the video at ${at.map(r2).join(', ')} s, in that order. Correct what is wrong, then give your answer.`; } catch (e) { images = undefined; more += `\n\n# What you did for this so far\n${text}\nThe pictures could not be drawn (${e.message}). Give your answer without them.`; }
      }
      W.say(v, text || (ctl.did ? 'Done. Have a look at the timeline.' : 'I have nothing to change here. Say it in another way?'));
    } catch (e) { if (GONE.includes(e.code)) { closed = e.code; m.sent = false; W.say(v, ''); W.tell(v, 'chat', { chat: v.chat, linked: false, working: false, queued: 1 }); } else { if (!e.code) console.error(e); W.say(v, e.code === 'cancelled' || signal.aborted ? ctl.did ? 'Stopped. What I had changed is on the timeline: Undo takes it back.' : 'Stopped.' : why(e)); } }
    finally { stop = null; }
  }
  W.ask = async (v, m) => {
    const j = pasted(m.text); if (j) { m.text = j.broken ? 'A list of changes, but part of it is missing' : `A list of changes${j.note ? `: ${j.note}` : ''}`; for (const x of v.chat) if (x.who === 'you') x.sent = true; if (j.broken) return W.say(v, 'I cannot read this list. Copy the whole block from the chat, from the first { to the last }, and paste it again.'); W.say(v, 'Using the list', true); try { const r = await W.edit(v, j); W.say(v, `Done: ${r.touched.length} clip${r.touched.length === 1 ? '' : 's'} changed.${r.notes.length ? ' ' + r.notes.join('. ') + '.' : ''} Undo takes it back.`); } catch (e) { W.say(v, `This list could not be used, and nothing was changed: ${e.data?.error || e.message}. Send that line to the chat it came from.`); } return; }
    if (!W.canAsk() || v.working) return; for (let n = m; n; n = v.chat.find(x => x.who === 'you' && !x.sent)) { await answer(v, n); if (!W.canAsk()) break; } // also what was typed in the meantime
  };
  // for a Claude chat without access to this page: everything it needs to write a list of changes
  W.handout = v => `I use Montuno, a video editor in my browser. Please make a list of changes for it and give me only a json code block {"ops": [...], "note": "..."}, which I paste into the editor.\n\nWhat I want: ${v.chat.filter(m => m.who === 'you' && !m.sent).map(m => m.text).join('\n') || '(write here what you want)'}\n\n---\n${W.guide}\n\n# My video now\n${W.text(v)}`;

  /* ---------- changes from a Claude chat ---------- */
  // Claude writes a record in "edits". One open page does them all, one after another in the order of their names, and answers in "answers" under the same name: two pages at work could write over each other.
  // The page that shows the video goes first, then one that the person is looking at. A page that is closed loses its turn after half a minute
  const todo = new Map(), TURN = 'now/page', order = ([a, x], [b, y]) => !!y.create - !!x.create || a.localeCompare(b, 'en', { numeric: true }), sum = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };
  let running = false, until = 0; const turn = async () => { if (Date.now() < until - 15e3) return true; if (!await W.mine(TURN)) return false; until = Date.now() + 3e4; return true; };
  W.listenEdits = () => W.watch('edits', l => { todo.clear(); for (const [id, d] of l) if (!d.done && !d.error) todo.set(id, d); run(); }, true);
  async function run() {
    if (running) return; running = true; let beat; const shown = d => !!W.here && !d.create && (!d.video || W.findVideo(d.video) === W.here), again = () => { beat = setTimeout(() => { until = 0; turn(); again(); }, 1e4); };
    while (todo.size && !W.leaving) {
      const [id, d] = [...todo].sort(order)[0]; if (!shown(d) || document.hidden) { await wait((shown(d) ? 0 : 700) + (document.hidden ? 900 : 0)); if (!todo.has(id)) continue; } if (!await turn()) { await wait(1500); continue; }
      again(); try { await use(id); todo.delete(id); } catch (e) { console.error(e); await wait(3000); } clearTimeout(beat);
    }
    running = false; if (until && !W.leaving) { until = 0; W.mine(TURN, 1000); } // the next change may go to another page
  }
  async function use(id) {
    const path = 'edits/' + id, d = await W.get(path); if (!d || d.done || d.error) return; let vid; const kept = o => Object.fromEntries(Object.entries({ note: d.note, video: vid, ...o }).filter(([, x]) => x !== undefined)), back = async o => { await W.keep('answers/' + id, { ...kept(o), at: Date.now() }); await W.del(path).catch(() => {}); };
    try {
      if (d.create) { const { name, width = 1080, height = 1920 } = d.create, n = Shared.cleanName(name || '').trim(); if (!n) throw Error('"create" needs a "name"'); if (![width, height].every(x => Number.isInteger(x) && x % 2 === 0 && x >= 64 && x <= 4096)) throw Error('width and height must be even numbers up to 4096'); vid = W.findVideo(n) || await W.create(n, d.create.template ? await W.fromTemplate(d.create.template) : null, { width, height }); }
      else vid = d.video ? W.findVideo(d.video) : W.here || (W.videos.size === 1 ? [...W.videos.keys()][0] : ''); if (!vid) throw Error(d.video ? `There is no video called "${d.video}". There are: ${[...W.videos.values()].filter(x => !x.gone).map(x => `"${x.name}"`).join(', ') || 'none yet. Use "create"'}` : 'Say which "video"');
      const v = await (vid === W.here ? W.open(vid) : W.reopen(vid)), out = { done: true, ...(d.touched ? { touched: d.touched } : {}), ...(d.notes ? { notes: d.notes } : {}) }; if (d.say) W.say(v, d.say, !!d.busy); if (d.style) { const r = await (await fetch(`/v/${vid}/api/style`, { method: 'POST', body: JSON.stringify({ template: d.style }) })).json(); if (r.error) throw Error(r.error); out.touched = r.touched; }
      if (d.ops) { const r = await W.edit(v, { ops: d.ops, note: d.note, mark: `${id}~${sum(JSON.stringify(d.ops))}` }); Object.assign(out, { touched: r.touched, ...(r.notes.length ? { notes: r.notes } : {}) }); } if (d.ideas) W.setIdeas(v, d.ideas); if (d.read) out.code = W.codeOf(v, d.read);
      if (d.ops || d.style) await W.settled(v); out.rev = v.project.rev; if (W.where === 'account') await W.brief(v);
      const at = Array.isArray(d.look) ? d.look.filter(Number.isFinite).slice(0, 8) : [], said = t => out.notes = [...(out.notes || []), t];
      if (at.length && !W.here) { await W.keep(path, kept({ look: at, touched: out.touched, notes: out.notes, code: undefined, read: d.read })); return W.show?.(vid, d.create); } // pictures need the open video: the page opens it now and goes on with this record
      if (at.length && vid !== W.here) said('No pictures: the person has another video on the screen');
      else if (at.length) try { const l = await W.look(v, at); out.look = []; for (const [i, b] of l.entries()) { const r = await W.files.share(b, 'image/jpeg'); if (!r.asset) throw Error('they could not be kept'); out.look.push({ at: at[i], asset: r.asset }); } W.tidyLooks?.(out.look.map(x => x.asset)); } catch (e) { console.warn(e); delete out.look; said(`What you changed is on the timeline, but the pictures could not be drawn: ${e.message}`); }
      await back(out); if (vid !== W.here) W.show?.(vid, d.create);
    } catch (e) { if (!e.status) console.warn(e); await back({ error: e.data?.error || e.message }); }
  }
})(window.Web ??= {});
