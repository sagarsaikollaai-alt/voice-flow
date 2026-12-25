// node test/mixprobe.js [n]  Telugu/Hindi + English spliced together: prints each English word with its confidence, and the indic words with times.
const s = require('sherpa-onnx-node'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '../../speech-test'), M = path.join(__dirname, '../models');
const feat = { sampleRate: 16000, featureDim: 80 }, opt = { provider: 'cpu', debug: 0, numThreads: 5 };
const en = new s.OfflineRecognizer({ featConfig: feat, modelConfig: { ...opt, transducer: { encoder: `${M}/en/encoder.int8.onnx`, decoder: `${M}/en/decoder.int8.onnx`, joiner: `${M}/en/joiner.int8.onnx` }, tokens: `${M}/en/tokens.txt`, modelType: 'nemo_transducer' } });
const ind = new s.OfflineRecognizer({ featConfig: feat, modelConfig: { ...opt, nemoCtc: { model: `${M}/indic/model.int8.onnx` }, tokens: `${M}/tokens-indic.txt` } });
const run = (r, x) => { const y = new Float32Array(x.length + 4800); y.set(x); const q = r.createStream(); q.acceptWaveform({ sampleRate: 16000, samples: y }); r.decode(q); return r.getResult(q); };
const wavs = d => fs.readdirSync(path.join(R, d)).filter(f => f.endsWith('.wav')).sort();
const trim = x => { const t = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) * .06; let a = 0, b = x.length; while (Math.abs(x[a]) < t) a++; while (Math.abs(x[b - 1]) < t) b--; return x.slice(Math.max(0, a - 800), b + 800).map(v => v / t * .03); };
const load = (d, i) => trim(s.readWave(path.join(R, d, wavs(d)[i])).samples), cat = (...a) => { const o = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const words = r => { const o = []; r.tokens.forEach((t, i) => { const p = r.ys_log_probs?.[i] ?? 0, st = /^[ ▁]/.test(t) || !o.length; if (st) o.push({ w: t.replace(/[ ▁]/g, ''), t: r.timestamps[i], p: [p] }); else { o.at(-1).w += t; o.at(-1).p.push(p); } }); return o; };
module.exports = { en, ind, run, load, cat, words, wavs, R };
if (require.main === module) for (let i = 0; i < +(process.argv[2] || 3); i++) {
  const d = i % 3 === 2 ? 'fleurs/hi_in' : 'fleurs/te_in', a = load(d, i + 3).slice(0, 16000 * 5), b = load('in_en', i + 2).slice(0, 16000 * 4), x = cat(a, b), E = run(en, x), I = run(ind, x);
  console.log(`\n== ${d} until ${(a.length / 16000).toFixed(1)}s then English`); if (!i) console.log(Object.keys(I), I.tokens?.slice(0, 6), I.timestamps?.slice(0, 6), E.tokens.slice(0, 6), E.durations?.length);
  console.log('EN ', words(E).map(w => `${w.w}@${w.t.toFixed(1)}(${(w.p.reduce((a, b) => a + b, 0) / w.p.length).toFixed(2)})`).join(' ')); console.log('IND', words(I).map(w => `${w.w}@${w.t?.toFixed(1)}`).join(' '));
}
