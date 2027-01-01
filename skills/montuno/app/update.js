// Which version this is, whether a newer one is out, and how to change to it.
// Once a day the newest version number is read from Montuno's public project on GitHub. Nothing about the user or the videos is sent.
// Claude Code does the installing, with the same two commands a person would type. A new version is tried out before it takes over.
const fs = require('fs'), os = require('os'), net = require('net'), path = require('path'), { spawn, execFile } = require('child_process');
const PORT = +process.env.TIMELINE_PORT || 4777, LOG = path.join(os.tmpdir(), 'montuno.log'), set = process.env.TIMELINE_UPDATES;
const OFF = set === 'off' || !!process.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, SOURCE = set && set !== 'off' ? set : 'https://raw.githubusercontent.com/surajmoon6/montuno/main';
const wait = ms => new Promise(r => setTimeout(r, ms));
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, data = f => { try { return JSON.parse(read(f)) || {}; } catch { return {}; } };
const save = (f, v) => { fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const newer = (a, b) => { const n = v => String(v || 0).split('.').map(x => parseInt(x) || 0), x = n(a), y = n(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

/* ---------- this copy, and the one Claude Code has now ---------- */
const ROOT = path.join(__dirname, '..', '..', '..'), versionOf = root => data(path.join(root, '.claude-plugin', 'plugin.json')).version || null, VERSION = versionOf(ROOT);
// Claude Code keeps an installed plugin in <plugins>/cache/<marketplace>/<plugin>/<version>. Any other copy, except the next kind, is left alone: it cannot be updated from here.
const at = /^(.+)[\\/]cache[\\/](\w[\w.-]*)[\\/](\w[\w.-]*)[\\/][^\\/]+$/.exec(ROOT), note = f => data(path.join(at[1], f));
const MARKET = at?.[2], ID = at && VERSION && ['installed_plugins.json', 'known_marketplaces.json'].some(f => fs.existsSync(path.join(at[1], f))) ? `${at[3]}@${MARKET}` : null;
// A plugin that was added on the Claude account lies in one of these two places, and Claude puts a new version over it. The editor then says where to ask for one.
const ACCOUNT = !ID && !!VERSION && /[\\/](rpm[\\/]plugin_\w+|synced[\\/][^\\/]+[\\/][^\\/]+)$/.test(ROOT), KNOWN = !!ID || ACCOUNT, replaced = () => ACCOUNT && newer(versionOf(ROOT), VERSION);
const appIn = root => path.join(root, 'skills', 'montuno', 'app');
function newest() { // after an update, a chat that was already open still calls the old copy. The versions are folders side by side; a removed one is marked
  let r = { dir: __dirname, version: VERSION }; if (!ID) return r;
  for (const n of fs.readdirSync(path.dirname(ROOT))) { const root = path.join(ROOT, '..', n), v = versionOf(root); if (newer(v, r.version) && !fs.existsSync(path.join(root, '.orphaned_at')) && fs.existsSync(path.join(appIn(root), 'timeline.js'))) r = { dir: appIn(root), version: v }; }
  return r;
}

/* ---------- is there something newer? ---------- */
// The "- " lines of CHANGELOG.md for every version after a, up to and including b.
const lines = (log, a, b) => String(log || '').split(/^## /m).slice(1).filter(s => { const v = s.split(/\s/)[0]; return newer(v, a) && !newer(v, b); }).flatMap(s => s.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2, 220).trim())).slice(0, 8);
async function check(file, now) { // file remembers the answer until tomorrow. now: true = the user asked, false = only what is known
  const c = data(file); let reached = true;
  if (KNOWN && (now || now !== false && !OFF && !(Date.now() - c.at < 864e5))) {
    const get = async f => { const r = await fetch(SOURCE + f, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw Error(r.status); return r.text(); };
    c.at = Date.now(); save(file, c);
    try { const v = JSON.parse(await get('/.claude-plugin/plugin.json')).version; c.latest = /^\d+\.\d+\.\d+$/.test(v) ? v : null; c.log = newer(c.latest, VERSION) ? (await get('/CHANGELOG.md').catch(() => '')).slice(0, 2e4) : ''; save(file, c); } catch { reached = false; c.at -= 828e5; save(file, c); } // no internet just now: again in an hour
  }
  if (KNOWN && !c.seen) { c.seen = VERSION; save(file, c); }
  const latest = KNOWN && newer(c.latest, VERSION) ? c.latest : null, from = KNOWN && newer(VERSION, c.seen) ? c.seen : null;
  return { version: VERSION, account: ACCOUNT, latest, news: latest ? lines(c.log, VERSION, latest) : [], from, since: from ? lines(read(path.join(ROOT, 'CHANGELOG.md')), from, VERSION) : [], reached };
}
const seen = file => KNOWN && save(file, { ...data(file), seen: VERSION });

/* ---------- starting, trying out and changing the running editor ---------- */
const ping = (port = PORT, ms) => fetch(`http://127.0.0.1:${port}/ping`, ms ? { signal: AbortSignal.timeout(ms) } : {}).then(r => r.json()).catch(() => null);
function launch(dir, env) {
  const fd = fs.openSync(LOG, 'a'), c = spawn(process.execPath, [path.join(dir, 'server.js')], { detached: true, windowsHide: true, stdio: ['ignore', fd, fd], cwd: os.homedir(), env: { ...process.env, ...env } });
  fs.closeSync(fd); c.on('error', () => {}).unref(); return c;
}
const answer = async port => { for (let i = 0; i < 40; i++) { await wait(150); const p = await ping(port, 2000); if (p) return p; } return null; };
async function works(dir) { // starts that copy on a spare port with an empty folder, and stops it again
  const port = await new Promise((ok, no) => { const s = net.createServer().on('error', no).listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => ok(n)); }); });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'montuno-try-')), c = launch(dir, { TIMELINE_PORT: port, TIMELINE_HOME: home, TIMELINE_UPDATES: 'off' });
  try { return (await answer(port))?.app === 'montuno' && (await fetch(`http://127.0.0.1:${port}/`)).ok; } catch { return false; } finally { c.kill(); fs.rmSync(home, { recursive: true, force: true }); }
}
async function swap(old) { // from the running editor to the newest copy; the old one comes back if the new one does not start after all
  const to = newest(); if (!newer(to.version, old.version) || !await works(to.dir)) return old;
  try { process.kill(old.pid); } catch {} for (let i = 0; i < 50 && await ping(PORT, 1000); i++) await wait(100);
  launch(to.dir); let p = await answer(PORT); if (!p && old.dir) { launch(old.dir); p = await answer(PORT); }
  return p;
}

/* ---------- installing ---------- */
async function install(file) { // every error is a sentence for the user, and means the version they have keeps running
  if (!KNOWN) throw Error('This copy of Montuno was not installed as a Claude Code plugin, so it cannot update itself');
  const c = await check(file, true); if (!c.reached) throw Error('GitHub cannot be reached. Check the internet connection and try again'); if (!c.latest) return { version: VERSION };
  if (ACCOUNT) throw Error(`Montuno ${c.latest} is out. This one was added on the Claude account, so Claude brings the new version: open Customize, then Plugins, choose Check for updates, and start a new chat`);
  const home = os.homedir(), win = process.platform === 'win32';
  const run = (cmd, args, cwd = home) => new Promise((ok, no) => execFile(cmd, args, { cwd, timeout: 240e3, windowsHide: true, shell: win && cmd === 'claude' }, (e, out, err) => e ? no(Error(`${out}\n${err}`.trim().split('\n').pop().replace(/^\W+/, '') || e.message)) : ok(out)).stdin?.end()); // a question gets no answer, so nothing waits for ever
  let claude; for (const x of [process.env.CLAUDE_CODE_EXECPATH, 'claude', path.join(home, '.local', 'bin', 'claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude']) if (x && /Claude Code/.test(await run(x, ['--version']).catch(() => ''))) { claude = x; break; }
  if (!claude) throw Error('Claude Code was not found on this computer');
  const no = v => Error(`Version ${v} does not start on this computer, so ${VERSION} keeps running`);
  await run(claude, ['plugin', 'marketplace', 'update', MARKET]);
  const shelf = note('known_marketplaces.json')[MARKET]?.installLocation, next = shelf && versionOf(shelf); // the new version is already here, but not installed yet
  if (newer(next, VERSION) && fs.existsSync(path.join(appIn(shelf), 'server.js')) && !await works(appIn(shelf))) throw no(next);
  const places = note('installed_plugins.json').plugins?.[ID]; let said = ''; // for the whole computer, or for some project folders
  for (const e of Array.isArray(places) && places.length ? places : [{}]) await run(claude, ['plugin', 'update', ID, ...(e.scope ? ['--scope', e.scope] : [])], e.projectPath || home).catch(e => said = e.message);
  const n = newest(); if (!newer(n.version, VERSION)) throw Error(said || `Claude Code does not offer version ${c.latest} yet. Try again tomorrow`);
  return { ...n, news: c.news };
}
const handover = () => spawn(process.execPath, [__filename], { detached: true, windowsHide: true, stdio: 'ignore', cwd: os.homedir() }).on('error', () => {}).unref();
module.exports = { VERSION, LOG, PORT, newer, newest, check, seen, ping, launch, answer, swap, install, handover, replaced };

// What handover() runs: it has to outlive the server it replaces. A running export is allowed to finish.
if (require.main === module) (async () => { let p = await ping(); for (let i = 0; i < 1800 && p?.busy; i++) { await wait(2000); p = await ping(); } if (p?.app === 'montuno') await swap(p); })();
