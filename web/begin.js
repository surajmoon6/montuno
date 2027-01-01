// Starts the editor: runs the parts of this page in their order. When the person has added a newer version ("Update" on the start page, web.js), its parts are put in their place first.
// Keep this file as it is: old copies of the page start newer versions with it. A part is everything marked data-web, and the ones marked data-run are run.
// The list of outside code (importmap) stays the one of the old copy, so a newer version that needs another Mediabunny must import it by its full address
(() => {
  let other = false; const W = window.Web = {}, all = (d, q) => [...d.querySelectorAll(q)], later = W.isLater = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)), i = [0, 1, 2].find(i => x[i] !== y[i]); return i !== undefined && x[i] > y[i]; };
  try {
    const own = document.getElementById('web-version').textContent.trim(), newer = localStorage['montuno:newer'], tries = +localStorage['montuno:tries'] || 0;
    if (newer && !later(newer, own)) for (const k of ['newer', 'page', 'tries']) delete localStorage['montuno:' + k]; // the page itself has caught up
    else if (newer && tries > 2) W.failed = newer;
    else if (newer) { localStorage['montuno:tries'] = tries + 1; const d = new DOMParser().parseFromString(localStorage['montuno:page'], 'text/html'), parts = all(d, '[data-web]'); if (all(d, '[data-run]').length) { other = true; for (const n of all(document, '[data-web]')) n.remove(); for (const n of parts) (d.head.contains(n) ? document.head : document.body).append(document.importNode(n, true)); } }
  } catch (e) { console.warn(e); }
  for (const s of all(document, 'script[data-run]')) { const e = document.createElement('script'); e.textContent = s.textContent + '\n//# sourceURL=montuno/' + s.dataset.run; document.body.append(e); e.remove(); }
  if (other && !W.started) { try { localStorage['montuno:tries'] = 9; location.reload(); } catch {} } // web.js says W.started when everything has run
})();
