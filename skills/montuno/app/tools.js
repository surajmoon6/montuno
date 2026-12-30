// The skills and plugins installed for Claude Code on this computer: only their names and descriptions are read.
const fs = require('fs'), path = require('path'), os = require('os');
const VIDEO = /\b(video|reels?|shorts|clips?|captions?|subtitles?|footage|voiceover|voice|music|audio|sound|animat\w*|motion|3d|images?|photos?|scripts?|hooks?|storyboard|instagram|youtube|tiktok|thumbnail|humani[sz]e|brand)\b/gi;
function read(file, plugin) {
  let t; try { t = fs.readFileSync(file, 'utf8').slice(0, 8000); } catch { return null; }
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(t)?.[1]; if (!head) return null;
  const get = k => { const m = new RegExp(`^${k}:[ \\t]*(.*(?:\\r?\\n[ \\t]+.*)*)`, 'm').exec(head); return m ? m[1].replace(/^[>|][-+]?\s*/, '').replace(/\s+/g, ' ').trim().replace(/^(["'])([\s\S]*)\1$/, '$2') : ''; };
  const name = get('name') || path.basename(path.dirname(file)), what = get('description');
  return { name: plugin ? `${plugin}:${name}` : name, what: what.slice(0, 400), video: new Set((what.match(VIDEO) || []).map(x => x.toLowerCase())).size >= 2 };
}
const dirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory() || e.isSymbolicLink()).map(e => path.join(d, e.name)); } catch { return []; } };
const skillsIn = (d, plugin) => dirs(d).map(x => read(path.join(x, 'SKILL.md'), plugin)).filter(Boolean);
function installed(root = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) {
  const out = [...skillsIn(path.join(root, 'skills'))], plugin = d => { let n = path.basename(d); try { n = JSON.parse(fs.readFileSync(path.join(d, '.claude-plugin', 'plugin.json'))).name || n; } catch { return; } out.push(...skillsIn(path.join(d, 'skills'), n)); };
  for (const d of dirs(path.join(root, 'skills', 'synced'))) out.push(...skillsIn(d));
  for (const d of dirs(path.join(root, 'plugins', 'synced'))) dirs(d).forEach(plugin);
  try { const l = JSON.parse(fs.readFileSync(path.join(root, 'plugins', 'installed_plugins.json'))).plugins; for (const v of Object.values(l)) for (const x of [].concat(v)) if (x.installPath) plugin(x.installPath); } catch {}
  return out;
}
module.exports = { installed };
