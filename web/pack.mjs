// Makes the browser version: one page with the editor of the skill and the files in this folder. Nothing is minified, so everybody can read it.
//   node web/pack.mjs [output.html] [--original <slug of the public page>]   without an output: docs/montuno-editor.html, the file that people get for an update
//   node web/pack.mjs --check   is that file the same as what would be made now?   (--app <folder> takes the app from another place)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE), SKILL = path.join(ROOT, 'skills/montuno'), args = process.argv.slice(2), FILE = path.join(ROOT, 'docs/montuno-editor.html'), check = args[0] === '--check', out = !args[0] || args[0].startsWith('--') ? FILE : args[0], before = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '', opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; }, app = opt('app', path.join(SKILL, 'app')), original = opt('original', /id="web-original"[^>]*>([^<]*)</.exec(before)?.[1].trim() || ''), { version } = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin/plugin.json'), 'utf8'));
const text = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
// a text that must be there exactly n times, or the page has changed and this file must be changed too
const swap = (s, a, b, n = 1) => { const c = s.split(a).length - 1; if (c !== n) throw Error(`found ${c} times instead of ${n}: ${a.slice(0, 90)}`); return s.split(a).join(b); }, inside = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw Error(`missing: ${a} … ${b}`); return s.slice(i + a.length, j); };
const js = (d, f) => { const s = text(d, f); if (/<\/script|<!--/i.test(s)) throw Error(f + ' must not contain a script end or a comment start'); return run(f, s); }, run = (name, s) => `<script type="text/plain" data-web data-run="${name}">\n${s.trim()}\n</script>`, inner = (d, f) => { const s = text(d, f); if (/<\/script|<!--/i.test(s)) throw Error(f + ' must not contain a script end or a comment start'); return `<script>\n${s.trim()}\n</script>`; };

/* the two pages of the app, without what comes only once: letters and shared.js */
let ed = text(app, 'index.html'), home = text(app, 'home.html'); const css = s => s.replace(/@font-face\{[^}]*\}\n?/g, '');
ed = swap(ed, '<script src="/shared.js"></script>', ''); ed = swap(ed, '<script src="/version.js"></script>', ''); for (const f of ['build', 'studio', 'scenes', 'shelf']) ed = swap(ed, `<script src="/${f}.js"></script>`, inner(app, f + '.js')); ed = swap(ed, 'href="/" title="All videos"', 'href="#" title="All videos"');
home = swap(home, '<script src="/shared.js"></script>', ''); home = swap(home, '<script src="/version.js"></script>', '');
const page = (s, extra = '') => `<style>${css(inside(s, '<style>', '</style>'))}</style>${extra}${inside(s, '<body' + (s.includes('<body class="boot">') ? ' class="boot">' : ' class="first">'), '</body>')}`, sky = inside(home, '<script>const skyAt', '</script>');
const fonts = [...new Set([ed, home].flatMap(s => /family=([^"]+)&display/.exec(s)[1].split('&family=')))].filter((f, i, l) => !/^Figtree:wght/.test(f)), family = l => l.map(f => f.startsWith('Figtree') ? 'Figtree:ital,wght@0,400;0,500;0,600;0,700;0,800;1,700' : f);

/* what Claude has to know, from the instructions of the skill */
const web = text(SKILL, 'WEB.md'), guide = web.slice(web.indexOf('-->', web.indexOf('<!--')) + 3).trim(), chat = web.slice(web.indexOf('## Read, then change'), web.indexOf('<!--')).trim(); if (guide.length < 4000 || chat.length < 1500 || /<\/script|<!--/i.test(guide + chat)) throw Error('WEB.md: the parts for the page are missing'); if (!web.includes(`version ${version}`)) throw Error(`WEB.md must say that this is version ${version}`);
const MB = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs', AAC = 'https://cdn.jsdelivr.net/npm/@mediabunny/aac-encoder@1.66.8/dist/bundles/mediabunny-aac-encoder.min.mjs';
const map = { imports: { mediabunny: MB, '@mediabunny/aac-encoder': AAC }, integrity: { [MB]: 'sha256-43kr21j26o3j10ows4AFdmGnYhRHpU3yEJCgs8jajYs=', [AAC]: 'sha256-o5xmBT/6ASjO9uDWghhH+BMnYRYukbNd4glSuHEZOMQ=' } };
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Montuno editor</title><meta name="viewport" content="width=device-width">
<meta name="claude:search" content="Montuno editor is a video editor with a real timeline that runs in the browser: cut clips, add titles, music, motion and transitions, and export an MP4. Type what you want and Claude changes the timeline while you watch, draws animated scenes and makes sounds. Claude in a chat can edit the videos through this page's database: read the record editor/guide first, it says how.">
<!-- Montuno ${version}, MIT licence, https://github.com/surajmoon6/montuno. Made by web/pack.mjs from the files in that project. Reads and writes video with Mediabunny (MPL-2.0). Letters: Archivo (OFL) -->
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%23ff8a3d'/><path d='M10.7 7.3v17.4l14.6-8.7z' fill='%2317131a'/></svg>">
<link data-web rel="stylesheet" crossorigin="anonymous" href="https://fonts.googleapis.com/css2?family=${family(fonts).join('&family=')}&display=block">
<script type="importmap">${JSON.stringify(map)}</script>
${run('sky.js', 'const skyAt' + sky)}
<style data-web>
${text(HERE, 'web.css').trim()}
</style></head><body>
<script type="text/plain" id="web-version" data-web>${version}</script>
<script type="text/plain" id="web-original" data-web>${original}</script>
<script type="text/plain" id="web-guide" data-web>
${guide}
</script>
<script type="text/plain" id="web-chat" data-web>
${chat}
</script>
<script type="text/plain" id="web-font" data-web>${fs.readFileSync(path.join(app, 'fonts/archivo.woff2')).toString('base64')}</script>
<template id="web-logo" data-web><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10.7 7.3v17.4l14.6-8.7z"/></svg></template>
<template id="web-home" data-web>${page(home)}</template>
<template id="web-editor" data-web>${page(ed, `<style>${text(app, 'look.css')}</style>`)}</template>
${js(app, 'shared.js')}
${js(HERE, 'store.js')}
${js(HERE, 'desk.js')}
${run('ops.js', `(() => { const module = {}, require = () => ({ clean: (...a) => Web.clean(...a) });
${text(app, 'ops.js').trim()}
Web.apply = module.exports.apply; })();`)}
${['media', 'scene', 'film', 'ask', 'web'].map(f => js(HERE, f + '.js')).join('\n')}
<script>
${text(HERE, 'begin.js').trim()}
</script>
</body></html>
`;
if ((check || out === FILE) && !(text(ROOT, 'docs/index.html').includes(`The newest version is ${version}.`) && text(ROOT, 'docs/index.html').includes(`Get version ${version}<`))) throw Error(`docs/index.html must say that the newest version is ${version} (#update)`);
if (check) { if (before !== html) throw Error('docs/montuno-editor.html is not up to date: run node web/pack.mjs'); console.log('up to date: version', version); }
else { fs.writeFileSync(out, html); console.log(out, (html.length / 1024).toFixed(0) + ' KB', original ? 'copies of ' + original : 'without the address of the page that people copy'); }
