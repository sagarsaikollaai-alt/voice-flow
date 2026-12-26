// The voices and extras. English travels inside the app, so it works right after installing. Everything else is optional and downloaded only when asked for; every file is pinned and checksummed.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), zlib = require('zlib'), { pipeline } = require('stream/promises');
const HF = (repo, rev) => f => `https://huggingface.co/${repo}/resolve/${rev}/${f}`, llm = HF('unsloth/Qwen3.5-2B-GGUF', 'f6d5376be1edb4d416d56da11e5397a961aca8ae'), en = HF('csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8', 'c71fb9dd741f3f98f5149db796c59affd29341f3');
// size: what is downloaded. raw: what it becomes on disk, when it arrives packed.
const FILES = [
  ...require('./packs.json').map(f => ({ ...f, to: ['te', 'hi'].includes(f.pack) ? 'small/' + f.to : f.to, url: process.env.VF_PACKS ? f.url.replace(/^.*\/voices-1\//, process.env.VF_PACKS) : f.url })), // VF_PACKS: tests fetch from their own server
  { pack: 'edit', to: 'llm/qwen3.5-2b-q4_k_m.gguf', url: llm('Qwen3.5-2B-Q4_K_M.gguf'), size: 1280835840, sha: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223' },
  { pack: 'better', to: 'en/encoder.int8.onnx', url: en('encoder.int8.onnx'), size: 652282309, sha: '928beda4b0aeebed5f577a60d7047a798228073fc3d32782ed3e7526f5760353' },
  { pack: 'better', to: 'en/decoder.int8.onnx', url: en('decoder.int8.onnx'), size: 7257753, sha: '4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41' },
  { pack: 'better', to: 'en/joiner.int8.onnx', url: en('joiner.int8.onnx'), size: 1739080, sha: '77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428' },
  { pack: 'better', to: 'en/tokens.txt', url: en('tokens.txt'), size: 9384, sha: 'ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d' },
];
const PACKS = [...new Set(FILES.map(f => f.pack))], of = p => FILES.filter(f => f.pack === p), sum = (l, k) => l.reduce((s, f) => s + (f[k] || f.size), 0);
const plain = s => /^[\x20-\x7e]*$/.test(s);
function dir() {
  if (process.env.VF_MODELS) return process.env.VF_MODELS;
  // The speech engine cannot open paths with non-English letters, so such user names use a shared folder.
  if (process.platform === 'darwin' || plain(os.homedir())) return path.join(require('./home').data(), 'models');
  const shared = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Voice Flow'), old = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Vaani'); try { if (!fs.existsSync(shared) && fs.existsSync(old)) fs.renameSync(old, shared); } catch { return path.join(old, 'models'); } return path.join(shared, 'models');
}
const size = f => { try { return fs.statSync(f).size; } catch { return -1; } };
const has = (d, f) => size(path.join(d, f.to)) === (f.raw || f.size), missing = (d, list = FILES) => list.filter(f => !has(d, f)), have = (d, pack) => !missing(d, of(pack)).length;
// Versions before 2.4 downloaded one large model for Telugu and Hindi together. Whoever has it keeps using it.
const old = d => size(path.join(d, 'indic/model.int8.onnx')) > 6e8 && size(path.join(d, 'tokens-indic.txt')) > 0;
const speaks = d => old(d) ? ['te', 'hi'] : ['te', 'hi'].filter(l => have(d, l));
const writer = d => ['edit', 'write'].find(p => have(d, p)) || '';
// Where the English voice is: the more accurate one if the person got it, otherwise the one inside the app.
function english(d) {
  if (have(d, 'better')) return { dir: path.join(d, 'en'), big: true }; const own = path.join(__dirname, '../voice/en'); if (process.platform === 'darwin' || plain(own)) return { dir: own, big: false };
  const to = path.join(d, 'small/en'); fs.mkdirSync(to, { recursive: true }); for (const f of fs.readdirSync(own)) if (size(path.join(to, f)) !== size(path.join(own, f))) { fs.copyFileSync(path.join(own, f), path.join(to, f + '.tmp')); fs.renameSync(path.join(to, f + '.tmp'), path.join(to, f)); } return { dir: to, big: false };
}
async function hash(file) { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) h.update(c); return h.digest('hex'); }
async function fetchFile(f, part, onBytes, signal, get) {
  let have = Math.max(0, size(part)); if (have > f.size) { fs.rmSync(part); have = 0; }
  if (have < f.size) {
    const r = await get(f.url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal }); if (!r.ok) throw new Error('The download server answered ' + r.status);
    if (have && r.status !== 206) have = 0; onBytes(have);
    const out = await fs.promises.open(part, have ? 'a' : 'w'); let idle; const reader = r.body.getReader();
    try { for (;;) { const got = await Promise.race([reader.read(), new Promise((_, no) => { idle = setTimeout(() => no(new Error('The connection stopped')), 30000); })]); clearTimeout(idle); if (got.done) break; await out.write(got.value); have += got.value.length; onBytes(have); } }
    finally { clearTimeout(idle); reader.cancel().catch(() => {}); await out.close(); }
    if (have !== f.size) throw new Error('The connection dropped');
  } else onBytes(have);
}
// onState({done, total, step}); safe to stop and call again, it resumes.
async function download(d, pack, onState, { signal, get = fetch } = {}) {
  fs.mkdirSync(d, { recursive: true }); const files = of(pack), total = sum(files, 'size'), todo = missing(d, files); let done = total - sum(todo, 'size');
  const left = todo.reduce((s, f) => s + f.size + (f.raw || 0) - Math.max(0, size(path.join(d, f.to + '.part'))), 0), st = fs.statfsSync(d), free = st.bavail * st.bsize, need = left + 2e8;
  if (free < need) throw new Error(`Not enough disk space. Free up ${Math.ceil((need - free) / 1e8) / 10} GB and try again.`);
  for (const f of todo) {
    const out = path.join(d, f.to), part = out + '.part'; fs.mkdirSync(path.dirname(out), { recursive: true });
    for (let tries = 0; ; tries++) {
      try { await fetchFile(f, part, n => onState({ done: done + n, total, step: 'Downloading' }), signal, get); break; }
      catch (e) { if (signal?.aborted || tries >= 5) throw e; onState({ done, total, step: 'Reconnecting' }); await new Promise(r => setTimeout(r, 1500 * (tries + 1))); }
    }
    onState({ done: done + f.size, total, step: 'Checking' });
    if (await hash(part) !== f.sha) { fs.rmSync(part); throw new Error('A file arrived damaged. Try again.'); }
    if (f.raw) { await pipeline(fs.createReadStream(part), zlib.createGunzip(), fs.createWriteStream(out + '.tmp')); fs.renameSync(out + '.tmp', out); fs.rmSync(part); } else fs.renameSync(part, out);
    done += f.size; onState({ done, total, step: 'Downloading' });
  }
}
const remove = (d, pack) => { for (const f of of(pack)) for (const x of ['', '.part', '.tmp']) fs.rmSync(path.join(d, f.to + x), { force: true, maxRetries: 10, retryDelay: 200 }); };
// Half-finished downloads of files that newer versions no longer use.
function tidy(d) { for (const f of ['indic/model.int8.onnx', 'tokens-indic.txt']) for (const x of ['.part', '.tmp']) fs.rmSync(path.join(d, f + x), { force: true }); }
module.exports = { FILES, PACKS, of, size: p => sum(of(p), 'size'), dir, have, old, speaks, writer, english, missing, download, remove, tidy, hash };
