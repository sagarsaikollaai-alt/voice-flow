// Speech recognition process. Role "en": English model. Role "indic": Hindi and Telugu.
const path = require('path'), sherpa = require('sherpa-onnx-node');
const cores = require('os').cpus().length, M = process.env.VF_MODELS || path.join(__dirname, '../models'), role = process.argv[2], feat = { sampleRate: 16000, featureDim: 80 }, opt = { provider: 'cpu', debug: 0 };
const rec = role === 'en'
  ? new sherpa.OfflineRecognizer({ featConfig: feat, modelConfig: { ...opt, numThreads: Math.max(2, Math.min(6, cores >> 1)), transducer: { encoder: `${M}/en/encoder.int8.onnx`, decoder: `${M}/en/decoder.int8.onnx`, joiner: `${M}/en/joiner.int8.onnx` }, tokens: `${M}/en/tokens.txt`, modelType: 'nemo_transducer' } })
  : new sherpa.OfflineRecognizer({ featConfig: feat, modelConfig: { ...opt, numThreads: Math.max(2, Math.min(10, cores - 2)), nemoCtc: { model: `${M}/indic/model.int8.onnx` }, tokens: `${M}/tokens-indic.txt` } });
const feed = (s, x) => { s.acceptWaveform({ sampleRate: 16000, samples: x }); return s; };
function decode(samples) {
  // Trailing silence: without it the models drop the last syllable of a phrase cut close to the end.
  const lead = role === 'en' && samples.length < 16000 ? 3200 : 0, x = new Float32Array(samples.length + lead + 4800); x.set(samples, lead); // very short words need room around them
  const s = feed(rec.createStream(), x); rec.decode(s); const r = rec.getResult(s), text = r.text.trim();
  const p = r.ys_log_probs || [], words = [];
  (r.tokens || []).forEach((t, i) => { const c = p[i] ?? 0; if (/^[ ▁]/.test(t) || !words.length) words.push({ w: t.replace(/[ ▁]/g, ''), t: r.timestamps[i] - lead / 16000, c, n: 1 }); else { const x = words.at(-1); x.w += t.replace(/[ ▁]/g, ''); x.c = (x.c * x.n + c) / ++x.n; } });
  if (role !== 'en') return { text, words };
  return { text, words, tokens: p.length, conf: p.length ? p.reduce((a, b) => a + b, 0) / p.length : -9 };
}
decode(new Float32Array(16000)); // warm up
process.on('message', ({ id, samples }) => { try { process.send({ id, result: samples ? decode(samples) : {} }); } catch (e) { process.send({ id, error: String(e.message || e) }); } });
process.on('disconnect', () => process.exit(0));
