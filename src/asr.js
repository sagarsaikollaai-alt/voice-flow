// Speech recognition process. Role "en": English. Role "indic": Telugu and Hindi, whichever the person has.
const path = require('path'), sherpa = require('sherpa-onnx-node'), { words } = require('./words'), models = require('./models'), { which } = require('./languages');
const cores = require('os').cpus().length, M = models.dir(), role = process.argv[2], few = Math.max(2, Math.min(6, cores >> 1)), many = Math.max(2, Math.min(10, cores - 2));
const load = (numThreads, m) => new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { provider: 'cpu', debug: 0, numThreads, ...m } }), ctc = (model, tokens, n) => load(n, { nemoCtc: { model }, tokens });
const rec = {}; let scale = 1;
if (role === 'en') { const e = models.english(M); rec.en = load(few, { transducer: { encoder: `${e.dir}/encoder.int8.onnx`, decoder: `${e.dir}/decoder.int8.onnx`, joiner: `${e.dir}/joiner.int8.onnx` }, tokens: `${e.dir}/tokens.txt`, modelType: 'nemo_transducer' }); scale = e.big ? 1 : .65; } // the small English model sounds less sure of itself
else if (models.old(M)) rec.both = ctc(`${M}/indic/model.int8.onnx`, `${M}/tokens-indic.txt`, many);
else for (const l of models.speaks(M)) rec[l] = ctc(`${M}/small/${l}/model.int8.onnx`, `${M}/small/${l}/tokens.txt`, few);
const feed = (s, x) => { s.acceptWaveform({ sampleRate: 16000, samples: x }); return s; };
function run(r, samples) {
  // Trailing silence: without it the models drop the last syllable of a phrase cut close to the end.
  const lead = role === 'en' && samples.length < 16000 ? 3200 : 0, x = new Float32Array(samples.length + lead + 4800); x.set(samples, lead); // very short words need room around them
  const s = feed(r.createStream(), x); r.decode(s); return words(r.getResult(s), role === 'en', lead / 16000, scale);
}
// Telugu and Hindi have a voice each. Until it is clear which one is spoken both listen; after that only one, which saves half the work.
let lang = '', sure = 0;
function decode(samples, at, last) {
  const all = Object.values(rec); if (all.length < 2) return run(all[0], samples); if (at === 0) { lang = ''; sure = 0; } if (lang) return run(rec[lang], samples);
  const te = run(rec.te, samples), hi = run(rec.hi, samples), w = which(te.text, hi.text, last === 'te' ? .12 : last === 'hi' ? -.12 : 0), r = w.lang === 'te' ? te : hi;
  sure += w.score; if (Math.abs(sure) > .45 && r.text.split(' ').length >= 5) lang = sure > 0 ? 'te' : 'hi'; return r;
}
for (const r of Object.values(rec)) run(r, new Float32Array(16000)); // warm up
process.on('message', ({ id, samples, at, last }) => { try { process.send({ id, result: samples ? decode(samples, at, last) : {} }); } catch (e) { process.send({ id, error: String(e.message || e) }); } });
process.on('disconnect', () => process.exit(0));
