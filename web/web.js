// The browser version: the page around the editor. It finds the videos, shows the start page or the editor, and adds what only this version has.
// $, say, put, refresh, IDEAS, ACTS, Studio, list … belong to the pages (index.html, home.html), which are the same ones as in the local version
(W => {
  const E = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k.filter(Boolean)); return e; }, by = id => document.getElementById(id), read = id => by(id).textContent.trim();
  W.version = read('web-version'); W.guide = read('web-guide');
  const SITE = 'https://montuno-editor.vercel.app/';
  // the letters come with the page
  W.archivo = new Promise(ok => { const { buffer } = Uint8Array.from(atob(read('web-font')), c => c.charCodeAt(0)); for (const [n, stretch] of [['Archivo', '100%'], ['Archivo Wide', '62% 118%'], ['Archivo Narrow', '66% 125%']]) document.fonts.add(new FontFace(n, buffer, { weight: '100 900', stretch })); ok(buffer); });

  /* ---------- small messages ---------- */
  let toastT; W.toast = (text, label, fn, ms = 10e3) => { clearTimeout(toastT); by('wtoast')?.remove(); const t = E('div', { id: 'wtoast', role: 'status' }, E('span', { textContent: text }), label && E('button', { type: 'button', textContent: label, onclick: () => { t.remove(); fn(); } })); document.body.append(t); toastT = setTimeout(() => t.remove(), ms); };
  W.trouble = e => { by('wtrouble')?.remove(); if (e) document.body.append(E('div', { id: 'wtrouble', role: 'alert', textContent: e.code === 'quota_exceeded' ? 'Your Claude account has no more room for this page. New changes are not saved. Delete a video that you no longer need.' : ['revoked', 'not_granted', 'capability_disabled', 'capability_removed'].includes(e.code) ? 'This page may not save to your account any more. Reload the page.' : 'Not saved yet. Trying again every few seconds, so keep this page open.' })); };
  const KEEP = { large: 'is larger than 32 MB', full: 'does not fit: this page has used all its room in your account', failed: 'could not be copied to your account', here: 'was added' };
  W.notice = (kind, m, text) => { const tell = t => window.say ? say(t, kind === 'scene') : W.toast(t);
    if (kind === 'scene') tell(`The scene "${m.name.replace(/\.scene$/, '')}" could not be drawn: ${text}`); else if (!m.code) tell(`"${m.name}" ${KEEP[kind]}. ${m.here ? 'It is kept in this browser only: on another computer, add it again.' : 'It stays here until you close this page, so keep the original file and export before you leave.'}`); };

  /* ---------- from one page to the other ---------- */
  const hash = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } }; let moving = false, opened; W.ready = new Promise(ok => opened = ok);
  W.go = id => { W.leaving = true; hash() === id ? location.reload() : location.hash = id; }; addEventListener('hashchange', async () => { if (moving) return; moving = W.leaving = true; cover(hash() ? 'Opening the video' : 'Opening your videos'); const end = Date.now() + 4000; while (W.busy() && Date.now() < end) await W.wait(40); try { sessionStorage['montuno:me'] = W.me; } catch {} location.reload(); });
  const cover = (text, label, fn) => { let c = by('wcover'); if (!c) document.body.append(c = E('div', { id: 'wcover' })); c.replaceChildren(by('web-logo').content.cloneNode(true), E('p', { textContent: text, role: 'status' }), ...(label ? [E('button', { type: 'button', textContent: label, onclick: fn })] : [])); };
  // a change that Claude made in another video than the one on the screen
  W.show = (id, made) => { if (!W.here) return W.go(id); W.toast(`Claude ${made ? 'made' : 'changed'} "${W.videos.get(id).name}"`, 'Open it', () => W.go(id), 20e3); };
  // the pictures that Claude looked at: only the newest ones stay
  W.tidyLooks = async ids => { const l = [...((await W.get('keys/looks'))?.list || []), ...ids], old = l.splice(0, Math.max(0, l.length - 16)); await W.keep('keys/looks', { list: l }); for (const a of old) W.files.drop('look-' + a, a); };

  /* ---------- what is different in the editor ---------- */
  W.player = m => W.scene(W.video, m, () => refresh()); W.link = on => on ? 'Ready' : 'Copy and paste';
  const copied = async (b, text, done) => { try { await navigator.clipboard.writeText(text); b.textContent = done; } catch { const d = E('dialog', {}, E('h2', { textContent: 'Copy this text' }), E('textarea', { value: text, readOnly: true, rows: 12, style: 'width:100%' }), E('form', { method: 'dialog' }, E('button', { className: 'go', textContent: 'Close' }))); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); d.querySelector('textarea').select(); } };
  W.how = queued => [E('div', { className: 'how' }, queued ? 'Your message is ready. Claude does not answer on this page by itself, so take it to a chat:' : 'Claude does not answer on this page by itself. Type what you want below, then take it to a chat:', E('ol', {}, E('li', {}, E('button', { type: 'button', className: 'idea', textContent: 'Copy it for Claude', onclick: e => copied(e.target, W.handout(W.video), 'Copied') })), E('li', { textContent: 'Paste it in a chat on claude.ai.' }), E('li', { textContent: "Copy Claude's answer, paste it in the box below and send it. The timeline changes at once." })))];
  function editor() {
    const v = W.video; W.follow(v); IDEAS.splice(0, IDEAS.length, 'Make a 15 second reel about my morning coffee', 'Tighten the pauses', 'Give the titles a smoother entrance', 'Add transitions between the scenes'); if (!gone().includes('cap')) dismiss('cap'); if (W.inClaude) delete ACTS.screen;
    const ear = new EventSource('web'); ear.onmessage = e => { const { type } = JSON.parse(e.data); if (type === 'made') Studio.done(); if (type === 'media') clipEls.forEach(e => { e.sig = ''; }); }; // the row of pictures of a scene comes a moment later
    const typed = 'montuno:typed:' + W.here; try { if (sessionStorage[typed]) by('say').value = sessionStorage[typed]; } catch {} addEventListener('pagehide', () => { try { sessionStorage[typed] = by('say').value; } catch {} }); // what is typed and not sent yet stays when the page opens again
    try { const t = sessionStorage['montuno:say']; if (t) { delete sessionStorage['montuno:say']; setTab('claude'); setTimeout(() => put(t), 300); } } catch {}
  }
  // the films in Settings: a click saves the file
  addEventListener('click', e => { const a = e.target.closest?.('a[href^="blob:"]'); if (!a || a.dataset.plain) return; e.preventDefault(); W.noSave() ? W.toast(W.noSave()) : a.href === W.files.now('reel') ? W.saveReel() : W.saveFilm(); }, true);
  W.noSave = () => W.inClaude && !W.downloads ? 'To save the video as a file, press Duplicate on this page and export it in your own copy.' : '';

  /* ---------- what is different on the start page ---------- */
  const mine = () => W.where === 'account', COPY = 'Press Duplicate (or "Make your own") to get your own copy of this page. Your videos are then kept in your Claude account, and Claude can edit them from any chat.';
  W.whereText = () => `${mine() ? 'Saved in your Claude account. Only you can see your videos' : W.where === 'browser' ? 'Saved in this browser, on this computer. Your videos are not sent to a server' : 'Not saved: your videos are gone when you close this page'}. Montuno ${W.version}`;
  W.more = p => [E('button', { type: 'button', className: 'q wdel', textContent: 'Delete', onclick: () => { W.removeVideo(p.id); list(); back(); W.toast(`"${p.name}" is deleted`, 'Undo', () => { W.returnVideo(p.id); list(); back(); }); } })];
  const back = () => { const l = [...W.videos].filter(([, x]) => x.gone); by('wback')?.remove(); if (l.length) document.querySelector('footer').prepend(E('p', { id: 'wback' }, 'Deleted in the last three days: ', ...l.flatMap(([id, x], i) => [i ? ', ' : '', E('button', { type: 'button', textContent: x.name, title: 'Bring it back', onclick: () => { W.returnVideo(id); list(); back(); } })]), '. Click a name to bring it back.')); };
  const TRY = [['Morning coffee', 'Make a 15 second reel about my morning coffee'], ['Product launch', 'Make a 20 second launch video for a new water bottle, with bold titles'], ['Festival wishes', 'Make a festive greeting video with lights, warm colours and a short message']];
  function home() {
    const h = by('ask'); h.querySelector('h2').textContent = 'Or start with an idea'; h.lastElementChild.replaceChildren(...TRY.map(([name, t], i) => { const b = E('button', { type: 'button', onclick: async () => { const id = W.findVideo(name) || await W.create(name); try { sessionStorage['montuno:say'] = t; } catch {} W.go(id); } }, t, E('span', { textContent: 'Open it in the editor' })); b.style.setProperty('--c', COL[i]); return b; }));
    if (!mine() && W.inClaude) document.querySelector('main').prepend(E('p', { id: 'wown' }, E('b', { textContent: 'Make it yours. ' }), COPY)); back(); document.querySelector('footer').append(E('button', { type: 'button', id: 'wupdate', className: 'q', textContent: 'Update', title: 'Get the newest version of this editor', onclick: update })); if (!mine()) return;
    const fresh = () => { for (const [id, x] of W.videos) W.videos.set(id, W.seen('videos', id, x)); list(); }; W.watch('covers', l => { for (const [k, d] of l) W.covers.set(k, d.src); fresh(); }, true); W.watch('videos', l => { for (const [id, d] of l) W.videos.set(id, d); fresh(); }, true);
  }

  /* ---------- a newer version ---------- */
  // This page cannot fetch one by itself: claude.ai lets a page load code from a few places only. So the person brings the file, and it is kept next to the videos. The start script at the end of the page (pack.mjs) then runs it instead of the code in the page
  const keepNewer = async (version, html) => { try { localStorage['montuno:page'] = html; localStorage['montuno:newer'] = version; localStorage['montuno:tries'] = 0; return true; } catch { return false; } }, VERSION = /<script type="text\/plain" id="web-version"[^>]*>\s*(\d+\.\d+\.\d+)\s*</;
  W.useNewer = async file => {
    const html = file.size < 8e6 ? await file.text() : '', version = VERSION.exec(html)?.[1]; if (!version || !/data-run="web\.js"/.test(html)) return 'This is not the Montuno editor file. Get the newest one with the first button.'; if (!W.isLater(version, W.version)) return `This file is version ${version}, and you have ${W.version}. There is nothing to update.`;
    if (!await keepNewer(version, html)) return 'This browser has no room to keep the new version.'; if (W.where === 'account') { await W.put('editor/code', { version, html }); await W.put('editor/newest', { version, at: Date.now() }); } location.reload(); return '';
  };
  const update = () => {
    const said = E('p', { className: 'wsaid', role: 'status' }), pick = E('input', { type: 'file', accept: '.html,text/html', hidden: true }), choose = E('button', { type: 'button', className: 'go', textContent: 'Choose the file', onclick: () => pick.click() }), d = E('dialog', { id: 'wup' }, E('h2', { textContent: 'Update Montuno' }), E('p', { textContent: `You have version ${W.version}. Your videos, templates and shortcuts stay as they are.` }),
      E('ol', {}, E('li', {}, 'See if there is a newer one, and get its file.', E('a', { className: 'q', href: SITE + '#update', target: '_blank', rel: 'noopener', textContent: 'Get the newest version' })), E('li', {}, 'Then choose that file here.', choose, pick)), said, E('form', { method: 'dialog' }, E('button', { className: 'q', textContent: 'Close' })));
    pick.onchange = async () => { const f = pick.files[0]; pick.value = ''; if (!f) return; choose.disabled = true; said.textContent = 'Reading the file'; said.textContent = await W.useNewer(f).catch(e => `The new version could not be kept (${e.message || e.code}).`) || 'The new version starts now'; choose.disabled = false; }; d.onclose = () => d.remove(); document.body.append(d); d.showModal();
  };
  // The version that runs, for Claude in a chat, with the instructions for this version. And on another computer: the newer version that was added there
  async function versions() {
    if (!W.failed) try { localStorage['montuno:tries'] = 0; } catch {} else W.toast(`Version ${W.failed} did not start here, so this is ${W.version}.`, 'Try it again', () => { try { localStorage['montuno:tries'] = 0; } catch {} location.reload(); }, 20e3); if (W.where !== 'account') return;
    const was = await W.get('editor/page'); W.keep('editor/page', { version: W.version, opened: new Date().toISOString() }); if (was?.version !== W.version) W.keep('editor/guide', { version: W.version, text: `${read('web-chat')}\n\n${W.guide}` });
    const n = await W.get('editor/newest'); if (!n || W.failed || !W.isLater(n.version, W.version)) return; const c = await W.get('editor/code'); if (c?.version === n.version && await keepNewer(c.version, c.html)) { while (W.busy()) await W.wait(300); location.reload(); }
  }

  /* ---------- start ---------- */
  async function begin() {
    W.started = true;
    cover('Opening your videos'); try { await W.start(); await W.load(); const k = hash(), id = k && W.findVideo(k); if (id) { W.here = id; W.video = await W.open(id); if (!W.video) W.here = ''; } } catch (e) { console.error(e); return cover(`Your videos could not be opened (${e.message || e.code}). Nothing is lost.`, 'Try again', () => location.reload()); }
    if (!W.here) document.documentElement.dataset.page = 'home'; document.body.className = W.here ? 'boot' : 'first'; document.body.append(by(W.here ? 'web-editor' : 'web-home').content.cloneNode(true)); W.here ? editor() : home(); by('wcover').remove(); opened(); W.listenEdits(); versions().catch(e => console.warn(e)); setTimeout(() => W.sweep().catch(e => console.error(e)), 30e3);
  }
  begin();
})(window.Web ??= {});
