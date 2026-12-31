// Small updates inside the app. A release holds update.json (what is new) and its signature; only the app's own code is fetched, under 1 MB. The engines and voices stay as they are.
// When a version needs newer engines ("engine" in package.json goes up), the person is sent to the full download instead.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const HOME = 'https://github.com/sagarsaikollaai-alt/voice-flow/releases/latest', FROM = () => process.env.VF_UPDATES || HOME + '/download/', KEY = require('./update-key.json').key;
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const place = data => path.join(data, 'app'), note = data => path.join(place(data), 'current.json');
const LINKS = ['node_modules', 'voice', 'build'];
// The links lead into the installed app, so they go first and by themselves: deleting must never follow them.
function wipe(dir) { for (const l of LINKS) { const p = path.join(dir, l); let s; try { s = fs.lstatSync(p); } catch { continue; } if (!s.isSymbolicLink()) throw new Error('unexpected folder in an update'); fs.unlinkSync(p); } fs.rmSync(dir, { recursive: true, force: true }); }
// The folder for updates has to be our own: never a link to somewhere else.
function real(data) { const p = place(data); let s; try { s = fs.lstatSync(p); } catch { return; } if (s.isSymbolicLink()) fs.unlinkSync(p); }
function drop(data) { real(data); const c = json(note(data)); fs.rmSync(note(data), { force: true }); if (c && /^\d+\.\d+\.\d+$/.test(c.version)) for (const x of ['', '.gz', '.json']) try { wipe(path.join(place(data), c.version + x)); } catch {} }
const signed = (text, sig) => crypto.verify('sha256', text, crypto.createPublicKey({ key: Buffer.from(KEY, 'base64'), format: 'der', type: 'spki' }), Buffer.from(sig, 'base64'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), open = z => JSON.parse(zlib.gunzipSync(z, { maxOutputLength: 5e7 }));
// At every start: is the fetched version still exactly what Voice Flow signed? Another program could have changed or added files.
function intact(data, c, dir) {
  const p = json(dir + '.json'); if (!p || !signed(Buffer.from(p.text, 'base64'), p.sig)) return false; const m = JSON.parse(Buffer.from(p.text, 'base64')); if (m.version !== c.version || m.engine.desktop !== c.engine) return false;
  const z = fs.readFileSync(dir + '.gz'); if (sha(z) !== m.desktop.sha) return false; const files = open(z), here = d => fs.readdirSync(path.join(dir, d), { withFileTypes: true }).flatMap(e => { const n = d ? d + '/' + e.name : e.name; return !d && LINKS.includes(e.name) ? [] : e.isDirectory() ? here(n) : [n]; });
  const found = here(''); return found.length === Object.keys(files).length && found.every(f => files[f] && fs.readFileSync(path.join(dir, f)).equals(Buffer.from(files[f], 'base64')));
}
// Which folder to start from. Two failed starts in a row, or an installer with the same or a newer version, end a fetched one.
function choose(base, data, on) {
  const c = on && json(note(data)); if (!c) return base; const own = json(path.join(base, 'package.json')), dir = path.join(place(data), String(c.version));
  if (!/^\d+\.\d+\.\d+$/.test(c.version) || c.engine !== own.engine || !newer(c.version, own.version) || c.tries >= 2 || !fs.existsSync(path.join(dir, 'main.js')) || !intact(data, c, dir)) { drop(data); return base; }
  for (const l of LINKS) { const p = path.join(dir, l), to = path.join(base, l); let at = ''; try { at = fs.readlinkSync(p); } catch {} if (path.resolve(at || '.') !== path.resolve(to)) { try { fs.unlinkSync(p); } catch {} fs.symlinkSync(to, p, 'junction'); } }
  fs.writeFileSync(note(data), JSON.stringify({ ...c, tries: (c.tries || 0) + 1 })); return dir;
}
const started = data => { const c = json(note(data)); if (c?.tries) fs.writeFileSync(note(data), JSON.stringify({ ...c, tries: 0 })); };
async function read(get, url, most, onBytes) {
  const r = await get(url, { cache: 'no-store' }); if (!r.ok) throw new Error('The download server answered ' + r.status); const out = []; let n = 0;
  for (const s = r.body.getReader(); ;) { const { done, value } = await s.read(); if (done) return Buffer.concat(out); n += value.length; if (n > most) throw new Error('The update is larger than expected'); out.push(value); onBytes?.(n); }
}
// What is new, or null. Nothing about the person is sent.
async function check(own, get = fetch, part = 'desktop') {
  const [text, sig] = await Promise.all([read(get, FROM() + 'update.json', 1e5), read(get, FROM() + 'update.json.sig', 1e4)]);
  if (!signed(text, sig.toString())) throw new Error('The update is not signed by Voice Flow');
  const m = JSON.parse(text); if (!newer(m.version, own.version)) return null; const p = m[part]; return { version: m.version, notes: String(m.notes || '').slice(0, 600), full: m.engine[part] !== own.engine, size: p.size, sha: p.sha, file: p.file, engine: m.engine[part], proof: { text: text.toString('base64'), sig: sig.toString() } };
}
async function fetchUpdate(u, data, get = fetch, onBytes) {
  const z = await read(get, FROM() + u.file, u.size, onBytes); if (z.length !== u.size || sha(z) !== u.sha) throw new Error('The update arrived damaged. Try again.');
  real(data); const files = open(z), dir = path.join(place(data), u.version), tmp = dir + '.tmp'; if (!/^\d+\.\d+\.\d+$/.test(u.version)) throw new Error('bad version');
  for (const d of [tmp, dir]) if (fs.existsSync(d)) wipe(d);
  for (const f in files) { const to = path.join(tmp, f); if (!to.startsWith(tmp + path.sep) || LINKS.includes(f.split('/')[0])) throw new Error('bad file in the update'); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, Buffer.from(files[f], 'base64')); }
  fs.renameSync(tmp, dir); fs.writeFileSync(dir + '.gz', z); fs.writeFileSync(dir + '.json', JSON.stringify(u.proof || {})); fs.writeFileSync(note(data), JSON.stringify({ version: u.version, engine: u.engine, tries: 0 }));
  for (const d of fs.readdirSync(place(data))) if (/^\d+\.\d+\.\d+(\.tmp|\.gz|\.json)?$/.test(d) && !(d + '.').startsWith(u.version + '.') && path.join(place(data), d) !== path.join(__dirname, '..')) try { wipe(path.join(place(data), d)); } catch {}
}
module.exports = { HOME, newer, choose, started, drop, check, fetchUpdate, wipe };
