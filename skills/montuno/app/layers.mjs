// Renders an animated HTML page into separate clips for the timeline.
//   node layers.mjs page.html layers.json outdir [workers]        (run in the page's folder)
// The page needs window.seek(seconds), which may be async (to load a frame of footage), and may have a window.READY promise. layers.json: { fps, width, height, setup?: "js run once",
//   perFrame?: "js run after each seek, with t and layer", layers: [{ file, from, to, show: [css selectors], hide?: [css selectors],
//   solid?: true (opaque .mp4, else see-through .webm; a .png file is one still at `from`), pad?: 60 }] }
// Prints a JSON line per layer with x,y: the offset from the frame's centre, to use with fit "original".
import { createRequire } from 'module'; import { pathToFileURL } from 'url'; import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process';
const need = d => createRequire(path.resolve(d) + '/')('playwright-core');
let pw; for (const d of ['tool', '.', process.env.PLAYWRIGHT_DIR || '.']) try { pw = need(d); break; } catch {}
if (!pw) throw Error('playwright-core not found: put it in ./tool/node_modules or set PLAYWRIGHT_DIR');
const [page, specFile, out, workers = 5] = process.argv.slice(2), spec = JSON.parse(fs.readFileSync(specFile)), { fps, width: W, height: H } = spec;
fs.mkdirSync(out, { recursive: true }); const todo = [...spec.layers].sort((a, b) => (b.to - b.from) - (a.to - a.from)); let failed = 0;
const b = await pw.chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files', '--force-color-profile=srgb'] });
async function render(p, l) {
  const box = await p.evaluate(async ({ l, W, H }) => {
    document.querySelectorAll('.lon,.loff').forEach(e => e.classList.remove('lon', 'loff')); document.documentElement.classList.toggle('see', !l.solid);
    const all = [...document.body.querySelectorAll('*')], kids = s => s.flatMap(q => [...document.querySelectorAll(q)]).flatMap(e => [e, ...e.querySelectorAll('*')]);
    const hide = new Set(kids(l.hide || [])), on = new Set(kids(l.show).filter(e => !hide.has(e)));
    if (l.back) document.querySelector(l.back).classList.add('lon');
    for (const e of all) if (!e.classList.contains('lon')) e.classList.add(on.has(e) ? 'lon' : 'loff');
    if (l.solid || l.full) return { x: 0, y: 0, width: W, height: H };
    let a = [1e9, 1e9, -1e9, -1e9]; const n = Math.min(60, Math.ceil((l.to - l.from) * 6));
    for (let i = 0; i <= n; i++) { await window.seek(l.from + (l.to - l.from) * i / n); for (const e of on) { if (e.tagName === 'svg' || e.querySelector(':scope>svg')&&!e.textContent.trim()) continue; const r = e.getBoundingClientRect(); if (r.width || r.height) a = [Math.min(a[0], r.left), Math.min(a[1], r.top), Math.max(a[2], r.right), Math.max(a[3], r.bottom)]; } }
    const m = l.pad ?? 60, ev = v => Math.round(v / 2) * 2, x = ev(Math.max(0, a[0] - m)), y = ev(Math.max(0, a[1] - m));
    return { x, y, width: ev(Math.min(W, a[2] + m) - x), height: ev(Math.min(H, a[3] + m) - y) };
  }, { l, W, H });
  const shot = async (i, o = {}) => { const t = l.from + i / fps; await p.evaluate(async ([t, l, js]) => { await window.seek(t); if (js) new Function('t', 'layer', js)(t, l); }, [t, l, spec.perFrame]); return p.screenshot({ clip: box, omitBackground: !l.solid, type: l.solid ? 'jpeg' : 'png', ...(l.solid ? { quality: 96 } : {}), ...o }); };
  const file = path.join(out, l.file), n = Math.round((l.to - l.from) * fps);
  if (/\.png$/.test(l.file)) await shot(0, { path: file });
  else {
    const color = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'], vf = f => ['-vf', `scale=out_color_matrix=bt709:out_range=tv,format=${f}`];
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', l.solid ? 'mjpeg' : 'png', '-i', '-', ...(l.solid ? [...vf('yuv420p'), '-c:v', 'libx264', '-preset', 'fast', '-crf', '15'] : [...vf('yuva420p'), '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '18', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1', '-g', '30', '-auto-alt-ref', '0']), ...color, file], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok, no) => ff.on('close', c => c ? no(Error(l.file + ' failed to encode')) : ok()).on('error', no)); done.catch(() => {}); ff.stdin.on('error', () => {});
    for (let i = 0; i < n; i++) if (!ff.stdin.write(await shot(i))) await Promise.race([done, new Promise(r => ff.stdin.once('drain', r))]);
    ff.stdin.end(); await done;
  }
  console.log(JSON.stringify({ file: l.file, from: l.from, to: l.to, x: box.x + box.width / 2 - W / 2, y: box.y + box.height / 2 - H / 2, w: box.width, h: box.height }));
}
await Promise.all(Array.from({ length: Math.min(+workers, todo.length) }, async () => {
  const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', e => console.error('PAGE', e.message));
  await p.goto(pathToFileURL(path.resolve(page)).href); await p.evaluate(() => window.READY); await p.evaluate(() => document.fonts.ready);
  await p.addStyleTag({ content: '.lon{visibility:visible!important}.loff{visibility:hidden!important}html.see,html.see body{background:transparent!important}' });
  if (spec.setup) await p.evaluate(spec.setup);
  for (let l; (l = todo.shift());) try { await render(p, l); } catch (e) { failed++; console.error(l.file, e.message); }
}));
await b.close(); process.exit(failed ? 1 : 0);
