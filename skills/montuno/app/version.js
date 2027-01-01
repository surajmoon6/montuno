/* The Update button and its window, for the home page and the editor. The work itself is in update.js, on the server. */
(() => {
  const make = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; }, wait = ms => new Promise(r => setTimeout(r, ms));
  document.head.append(make('style', { textContent: `
#upd{display:inline-flex;align-items:center;gap:7px;margin-left:auto;padding:9px 14px;border:0;border-radius:7px;background:#f3f0ec;color:#17131a;font:700 13px/1.25 Figtree,-apple-system,system-ui,sans-serif;white-space:nowrap;cursor:pointer;animation:updIn .5s cubic-bezier(.2,.8,.2,1)}#upd:hover{background:#fff}#upd:focus-visible{outline:2px solid #ff8a3d;outline-offset:3px}#upd svg{flex:none;width:16px;height:16px}
@keyframes updIn{from{opacity:0;transform:translateY(-8px)}}
#updW{box-sizing:border-box;width:min(480px,92vw);max-height:86vh;overflow:auto;padding:28px;border:1px solid #ffffff1f;border-radius:12px;background:#212024;color:#f3f0ec;font:500 15px/1.5 Figtree,-apple-system,system-ui,sans-serif;text-align:left;box-shadow:0 30px 90px #000d}#updW::backdrop{background:#000a}
#updW h1{margin:0 0 10px;font:800 24px/1.15 "Archivo Wide",Figtree,sans-serif;font-stretch:118%;letter-spacing:-.01em}#updW h2{margin:20px 0 8px;font:700 15px/1.3 Figtree,-apple-system,system-ui,sans-serif;letter-spacing:0}#updW p{margin:0;color:#c9c3cc}#updW ul,#updW ol{margin:0;padding:0 0 0 20px}#updW a{color:#ffb07a}#updW li b{color:#fff}#updW li{margin:0 0 6px}#updW li::marker{color:#ff8a3d}
#updW .bad{margin-top:14px;padding:11px 13px;border-radius:8px;background:#ff5a4a24;color:#ffc9c1}
#updW .row{position:sticky;bottom:-28px;display:flex;flex-wrap:wrap;gap:8px;margin:10px -28px -28px;padding:12px 28px 28px;background:#212024}#updW button{padding:11px 18px;border:0;border-radius:7px;background:#3a383f;color:#f3f0ec;font:700 14px/1.25 Figtree,-apple-system,system-ui,sans-serif;cursor:pointer}#updW button:hover{background:#48454e}#updW .main{background:#ff8a3d;color:#17131a}#updW .main:hover{background:#ffa768}#updW :focus-visible{outline:2px solid #fff;outline-offset:2px}
#updW .bar{height:6px;margin-top:22px;border-radius:3px;background:#ffffff1c;overflow:hidden}#updW .bar::after{content:"";display:block;width:34%;height:100%;border-radius:3px;background:#ff8a3d;animation:updBar 1.1s ease-in-out infinite alternate}@keyframes updBar{to{transform:translateX(194%)}}
@media(max-width:1500px){header .r #upd i{display:none}}header:has(.r)>#upd{grid-column:1/-1;justify-content:center;margin:0}@media(prefers-reduced-motion:reduce){#upd,#updW .bar::after{animation:none}}` }));
  const again = () => (window.renew || (() => location.reload()))(); // the editor saves first
  const ask = async b => { const r = await fetch('/update', { method: 'POST', body: JSON.stringify(b || {}) }), a = await r.json(); if (!r.ok) throw Error(a.error); return a; };
  const bar = document.querySelector('header .r'), slim = matchMedia('(max-width:1100px)'); // in a narrow editor the button gets a line of its own
  const place = b => { if (!b) return; const on = document.activeElement === b; if (bar && !slim.matches) bar.prepend(b); else document.querySelector('header').append(b); if (on) b.focus(); }; slim.addEventListener('change', () => place(document.getElementById('upd')));
  const win = make('dialog', { id: 'updW' }); win.setAttribute('aria-labelledby', 'updT');
  let d, had, state = '';
  const gone = e => e instanceof TypeError ? 'The editor has stopped. Ask Claude to open it again' : `${e.message.replace(/\.$/, '')}. Nothing was changed, and you can keep working. You can also type "Update Montuno" in your Claude chat`;
  win.addEventListener('cancel', e => state === 'work' && e.preventDefault());
  win.addEventListener('close', () => { if (state === 'done') ask({ seen: true }).catch(() => {}); state = ''; });
  win.addEventListener('keydown', e => e.stopPropagation()); // the editor's shortcuts stay quiet

  function show(now, error) {
    state = now; const done = now === 'done', work = now === 'work', later = now === 'later', news = done ? d.since : later ? [] : d.news, row = make('div', { className: 'row' }), own = d.account && now === 'ready', step = (...k) => make('li', {}, ...k.map((t, i) => i % 2 ? make('b', { textContent: t }) : t)), btn = (t, f, main) => row.append(make('button', { type: 'button', textContent: t, className: main ? 'main' : '', onclick: f })), close = () => win.close();
    if (done || later || own) btn(own ? 'Got it' : 'Continue', close, true); else if (!work) { btn(error ? 'Try again' : 'Update now', go, true); btn('Later', close); }
    win.replaceChildren(
      make('h1', { id: 'updT', textContent: done ? `You now have Montuno ${d.version}` : later ? `Montuno ${d.latest} is installed` : work ? `Updating to ${d.latest}` : `Montuno ${d.latest} is ready` }),
      make('p', { textContent: done ? 'Your videos, brand and shortcut keys are as you left them. Start a new Claude chat when you can, so Claude knows what is new too.' : later ? 'It starts the next time you open Montuno. Until then you can keep working here.' : work ? 'Claude Code is getting the new version. This usually takes less than a minute, then the page opens again by itself.' : `You have ${d.version}. Your videos, brand and shortcut keys stay as they are.` }),
      ...(error ? [make('p', { className: 'bad', role: 'alert', textContent: error + '.' })] : []),
      ...(news.length && !work && !error ? [make('h2', { textContent: "What's new" }), make('ul', {}, ...news.map(t => make('li', { textContent: t })))] : []),
      ...(own ? [make('h2', { textContent: 'How to get it' }), make('ol', {}, // added on the Claude account: the new version comes from there
        make('li', {}, 'In Claude, open ', make('b', { textContent: 'Customize' }), ', then ', make('b', { textContent: 'Plugins' }), '. In a browser that is ', make('a', { href: 'https://claude.ai/customize/plugins', target: '_blank', rel: 'noopener', textContent: 'claude.ai/customize/plugins' }), '.'),
        step('Choose ', 'Check for updates', '. With ', 'Sync automatically', ' the next ones come by themselves.'),
        step('Start a new chat and say: ', 'Open my Montuno editor', '.'))] : []),
      work ? make('div', { className: 'bar', role: 'progressbar', ariaLabel: 'Updating' }) : row);
    if (!win.isConnected) document.body.append(win); if (!win.open) win.showModal();
  }
  async function go() {
    show('work');
    try {
      try { await flush(); } catch {} // the editor's last changes
      const { version } = await ask();
      if (version === d.version) { win.close(); return look(); }
      for (let i = 0; i < 75; i++) { await wait(400); const p = await fetch('/ping').then(r => r.json()).catch(() => null); if (p && p.version !== d.version) return again(); }
      show('later');
    } catch (e) { show('failed', gone(e)); }
  }
  async function look() {
    if (document.hidden || state) return; let n; try { n = await (await fetch('/update')).json(); } catch { return; }
    if (had && n.version !== had) return again(); had = n.version; d = n;
    const old = document.getElementById('upd'); if (!d.latest) old?.remove();
    else if (old) old.querySelector('i').textContent = ' to ' + d.latest;
    else { const b = make('button', { id: 'upd', type: 'button', title: 'A new version of Montuno is ready', onclick: () => show('ready') }); b.setAttribute('aria-label', 'Update to Montuno ' + d.latest);
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 20h14"/></svg>'; b.append(make('span', {}, 'Update', make('i', { textContent: ' to ' + d.latest, style: 'font-style:normal' })));
      place(b); }
    if (d.from) show('done');
  }
  setTimeout(look, 600); setInterval(look, 36e5); document.addEventListener('visibilitychange', look);
})();
