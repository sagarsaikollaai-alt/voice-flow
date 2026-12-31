// Translation process: Telugu, Hindi and other Indian languages to English (AI4Bharat IndicTrans2). Nothing leaves this computer.
const ort = require('onnxruntime-node'), fs = require('fs'), path = require('path'), os = require('os'), { Tokenizer, tidyEnglish, oneByOne } = require('./nmt-text');
const D = process.argv[2], read = f => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8')), big = a => new ort.Tensor('int64', BigInt64Array.from(a, BigInt), [1, a.length]);
const ready = (async () => {
  const o = { intraOpNumThreads: Math.max(2, Math.min(4, os.cpus().length >> 1)) }, tok = new Tokenizer(read('tokenizer_src.json'), read('tokenizer_tgt.json'));
  const [enc, dec, past] = await Promise.all(['encoder_model', 'decoder_model', 'decoder_with_past_model'].map(f => ort.InferenceSession.create(path.join(D, f + '.onnx'), o))); return { tok, enc, dec, past };
})();
const PART = ['decoder.key', 'decoder.value', 'encoder.key', 'encoder.value'];
async function translate(text, lang) {
  const { tok, enc, dec, past } = await ready, ids = tok.encode(text, lang), mask = big(ids.map(() => 1)), h = (await enc.run({ input_ids: big(ids), attention_mask: mask }))[enc.outputNames[0]], out = []; let kv, id = 2;
  for (let k = 0; k < Math.min(240, ids.length * 3 + 12); k++) {
    const s = kv ? past : dec, feed = { input_ids: big([id]), encoder_attention_mask: mask }; if (kv) kv.forEach((t, i) => { feed[`past_key_values.${i >> 2}.${PART[i & 3]}`] = t; }); else feed.encoder_hidden_states = h;
    const r = await s.run(feed), lg = r[s.outputNames[0]], V = lg.dims[2], d = lg.data; kv = s.outputNames.slice(1).map(n => r[n]);
    let b = -Infinity; for (let i = d.length - V, j = 0; j < V; i++, j++) if (d[i] > b) { b = d[i]; id = j; } if (id === 2) break; out.push(id);
  }
  return tidyEnglish(tok.decode(out));
}
let chain = Promise.resolve();
process.on('message', m => { chain = chain.then(async () => { const out = []; for (const p of m.parts || []) { if (p.lang === 'en') { out.push(p.text); continue; } const said = []; for (const s of oneByOne(p.text, p.lang)) said.push(await translate(s, p.lang)); out.push(said.join(' ')); } if (!m.parts) await ready; return out; }).then(r => process.send({ id: m.id, result: r }), e => process.send({ id: m.id, error: String(e.message || e) })); });
process.on('disconnect', () => process.exit(0));
