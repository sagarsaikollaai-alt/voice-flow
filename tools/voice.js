// node tools/voice.js [packs <folder>]
// Without arguments: puts the English voice into voice/en, which travels inside every app, so nobody has to download anything to start.
// With "packs": also builds the small optional downloads and writes src/packs.json. Their .gz files belong in the release named in BASE.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), { slim, positions } = require('./slim');
const R = path.join(__dirname, '..'), BASE = 'https://github.com/sagarsaikollaai-alt/voice-flow/releases/download/voices-1/', KEEP = 3, src = require('./sources.json'), sha = b => crypto.createHash('sha256').update(b).digest('hex');
async function get(f) {
  const local = process.env.VF_SOURCES && path.join(process.env.VF_SOURCES, f.to); let b = local && fs.existsSync(local) ? fs.readFileSync(local) : null;
  for (let i = 0; !b; i++) try { const r = await fetch(f.url); if (!r.ok) throw new Error(r.status); b = Buffer.from(await r.arrayBuffer()); } catch (e) { if (i > 4) throw e; await new Promise(r => setTimeout(r, 3000 * (i + 1))); }
  if (sha(b) !== f.sha) throw new Error(f.to + ' is not the expected file'); return b;
}
const speech = b => { slim(b, KEEP); if (!positions(b)) throw new Error('no table of positions'); return b; };
async function english() {
  const out = path.join(R, 'voice/en'); fs.mkdirSync(out, { recursive: true });
  for (const f of src.filter(f => f.pack === 'en')) { const to = path.join(out, path.basename(f.to)); if (f.slim && fs.existsSync(to) && sha(fs.readFileSync(to)) === f.slim) continue; let b = await get(f); if (/encoder/.test(f.to)) { speech(b); if (f.slim && sha(b) !== f.slim) throw new Error('The English voice came out different: ' + sha(b)); if (!f.slim) console.log('slim sha', sha(b)); } fs.writeFileSync(to, b); }
  console.log('English voice ready');
}
async function packs(dir) {
  fs.mkdirSync(dir, { recursive: true }); const list = [];
  const add = (f, b, name) => { const z = zlib.gzipSync(b, { level: 9 }); fs.writeFileSync(path.join(dir, name + '.gz'), z); list.push({ pack: f.pack, to: f.to, url: BASE + name + '.gz', size: z.length, sha: sha(z), raw: b.length, ...(f.only ? { only: f.only } : {}) }); console.log(name, (b.length / 1e6).toFixed(1), '->', (z.length / 1e6).toFixed(1)); };
  for (const f of src.filter(f => f.pack === 'te' || f.pack === 'hi')) { const b = await get(f); add(f, /model/.test(f.to) ? speech(b) : b, f.pack + '-' + path.basename(f.to)); }
  const T = Object.fromEntries(await Promise.all(src.filter(f => f.pack === 'translate').map(async f => [f.to, { f, b: await get(f) }]))), at = n => T['translate/' + n];
  slim(at('encoder_model.onnx').b, KEEP, at('encoder_model.onnx.data').b); slim(at('decoder_model.onnx').b, KEEP, at('decoder_shared.onnx.data').b);
  for (const k in T) add(T[k].f, T[k].b, 'translate-' + path.basename(k));
  for (const f of src.filter(f => f.pack === 'write')) list.push({ pack: f.pack, to: f.to, url: f.url, size: f.size, sha: f.sha });
  fs.writeFileSync(path.join(R, 'src/packs.json'), '[\n' + list.map(f => ' ' + JSON.stringify(f)).join(',\n') + '\n]\n');
}
english().then(() => process.argv[2] === 'packs' && packs(path.resolve(process.argv[3]))).catch(e => { console.error(e); process.exit(1); });
