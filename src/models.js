// Where the speech models live, and the one-time download that fetches them. Every file is pinned and checksummed.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), zlib = require('zlib');
const HF = (repo, rev) => f => `https://huggingface.co/${repo}/resolve/${rev}/${f}`;
const indic = HF('Gowtham-Docglasses-AI/indic-conformer-600m-sherpa-onnx-int8', '9fa6d9a76a863c4449935086f56155d3bc3994c1'), en = HF('csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8', 'c71fb9dd741f3f98f5149db796c59affd29341f3'), tr = HF('hari31416/indictrans2-indic-en-dist-200M-ONNX-int8', 'a7ecdc0ba73148c6e1d051ca372332471d8aff4f'), llm = HF('unsloth/Qwen3.5-2B-GGUF', 'f6d5376be1edb4d416d56da11e5397a961aca8ae');
const FILES = [
  { to: 'indic/model.int8.onnx', url: indic('indicconformer-hi.int8.onnx'), size: 658569148, sha: 'e7d10ea05377022004fb548c3d59bc0c114bd62276f0190410c0da64e16d4930', patch: 'indic.patch', final: '3f4a65ff59a2f71b93e90bc52410ac62e685d408597734f9d1c2a0f818027a64' },
  { to: 'tokens-indic.txt', url: indic('indicconformer-tokens.txt'), size: 68875, sha: 'd4130fcac3d8300b5c225070b01a23487087835465b6898ea5ebf7023e7e55b4' },
  { to: 'en/encoder.int8.onnx', url: en('encoder.int8.onnx'), size: 652282309, sha: '928beda4b0aeebed5f577a60d7047a798228073fc3d32782ed3e7526f5760353' },
  { to: 'en/decoder.int8.onnx', url: en('decoder.int8.onnx'), size: 7257753, sha: '4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41' },
  { to: 'en/joiner.int8.onnx', url: en('joiner.int8.onnx'), size: 1739080, sha: '77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428' },
  { to: 'en/tokens.txt', url: en('tokens.txt'), size: 9384, sha: 'ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d' },
  { to: 'llm/qwen3.5-2b-q4_k_m.gguf', url: llm('Qwen3.5-2B-Q4_K_M.gguf'), size: 1280835840, sha: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223' },
  // later: people who already have the rest keep dictating while these arrive
  { to: 'translate/encoder_model.onnx', url: tr('encoder_model.onnx'), size: 831436, sha: '79dd1c3d9f90f8bbd48effcc2d150616ac3a97525c8081481f14cd5095567ca6', later: true },
  { to: 'translate/encoder_model.onnx.data', url: tr('encoder_model.onnx.data'), size: 120068096, sha: '6c402df00dfc45a69607e0231e1e5fd884508b19ca664836c94dd61bfa1ba137', later: true },
  { to: 'translate/decoder_model.onnx', url: tr('decoder_model.onnx'), size: 1585382, sha: '845cdbaf0ee97d3c8ddff249a2e2d6e475d7ae1781157fcc6d0d651405bb8dd6', later: true },
  { to: 'translate/decoder_with_past_model.onnx', url: tr('decoder_with_past_model.onnx'), size: 1398395, sha: 'bcc818db56bc681fab2d50ca31b99dbcb5f82abbce4dccc92946edf5906fa86e', later: true },
  { to: 'translate/decoder_shared.onnx.data', url: tr('decoder_shared.onnx.data'), size: 110052040, sha: 'abe939ce4d60bcbb9744790640188686c8af084083eb50d63bdbb7266a325d9a', later: true },
  { to: 'translate/tokenizer_src.json', url: tr('tokenizer_src.json'), size: 23876630, sha: 'd15ba1265a61b3b66122aab74e888442093a2c711f51b0f9896108661e1d346c', later: true },
  { to: 'translate/tokenizer_tgt.json', url: tr('tokenizer_tgt.json'), size: 3899748, sha: '053e948b03403ad9adc43a08e7e5c5d83854fffeddf1aae85e3ca82258698575', later: true },
];
const plain = s => /^[\x20-\x7e]*$/.test(s);
function dir() {
  if (process.env.VF_MODELS) return process.env.VF_MODELS;
  const local = path.join(__dirname, '../models'); if (fs.existsSync(path.join(local, 'indic'))) return local;
  // The speech engine cannot open paths with non-English letters, so such user names use a shared folder.
  if (process.platform === 'darwin' || plain(os.homedir())) return path.join(require('./home').data(), 'models');
  const shared = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Voice Flow'), old = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Vaani'); try { if (!fs.existsSync(shared) && fs.existsSync(old)) fs.renameSync(old, shared); } catch { return path.join(old, 'models'); } return path.join(shared, 'models');
}
const has = (d, f) => { try { return f.patch ? fs.statSync(path.join(d, f.to)).size > 6e8 : fs.statSync(path.join(d, f.to)).size === f.size; } catch { return false; } };
const missing = (d, list = FILES) => list.filter(f => !has(d, f));
async function hash(file) { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) h.update(c); return h.digest('hex'); }
// A patch is a list of "copy from source" and "new bytes" steps.
async function applyPatch(src, patch, out) {
  const p = zlib.brotliDecompressSync(fs.readFileSync(patch)), n = p.readUInt32LE(0), ops = JSON.parse(p.toString('utf8', 4, 4 + n)); let lit = 4 + n;
  const a = await fs.promises.open(src), b = await fs.promises.open(out, 'w'), buf = Buffer.alloc(1 << 22);
  try { for (const [at, len] of ops) { if (at < 0) { await b.write(p, lit, len); lit += len; } else for (let k = 0; k < len;) { const r = await a.read(buf, 0, Math.min(buf.length, len - k), at + k); if (!r.bytesRead) throw new Error('Patch failed'); await b.write(buf, 0, r.bytesRead); k += r.bytesRead; } } }
  finally { await a.close(); await b.close(); }
}
async function fetchFile(f, part, onBytes, signal, get) {
  let have = 0; try { have = fs.statSync(part).size; } catch {} if (have > f.size) { fs.rmSync(part); have = 0; }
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
async function download(d, onState, { signal, get = fetch, patches = path.join(__dirname, '../build'), files = FILES } = {}) {
  fs.mkdirSync(d, { recursive: true });
  const total = files.reduce((s, f) => s + f.size, 0); let done = files.filter(f => has(d, f)).reduce((s, f) => s + f.size, 0);
  const todo = missing(d, files), left = todo.reduce((s, f) => { let p = 0; try { p = fs.statSync(path.join(d, f.to + '.part')).size; } catch {} return s + f.size - p; }, 0), st = fs.statfsSync(d), free = st.bavail * st.bsize, need = left + (todo.some(f => f.patch) ? 7e8 : 0) + 2e8;
  if (free < need) throw new Error(`Not enough disk space. Free up ${Math.ceil((need - free) / 1e8) / 10} GB and try again.`);
  for (const f of todo) {
    const out = path.join(d, f.to), part = out + '.part'; fs.mkdirSync(path.dirname(out), { recursive: true });
    for (let tries = 0; ; tries++) {
      try { await fetchFile(f, part, n => onState({ done: done + n, total, step: 'Downloading' }), signal, get); break; }
      catch (e) { if (signal?.aborted || tries >= 5) throw e; onState({ done, total, step: 'Reconnecting' }); await new Promise(r => setTimeout(r, 1500 * (tries + 1))); }
    }
    onState({ done: done + f.size, total, step: 'Checking' });
    if (await hash(part) !== f.sha) { fs.rmSync(part); throw new Error('A file arrived damaged. Press Try again.'); }
    if (f.patch) { const tmp = out + '.tmp'; await applyPatch(part, path.join(patches, f.patch), tmp); if (await hash(tmp) !== f.final) { fs.rmSync(tmp); throw new Error('Could not prepare the Hindi and Telugu model'); } fs.renameSync(tmp, out); fs.rmSync(part); }
    else fs.renameSync(part, out);
    done += f.size; onState({ done, total, step: 'Downloading' });
  }
}
module.exports = { LATER: FILES.filter(f => f.later), NEEDED: FILES.filter(f => !f.later), FILES, dir, missing, download, applyPatch, hash };
