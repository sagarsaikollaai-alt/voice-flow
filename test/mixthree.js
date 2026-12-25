// node test/mixthree.js raw|full <count>  Hindi, Telugu and English one after another.
const P = require('./mixprobe'), { Stream } = require('../src/stream'), { settle, pair } = require('../src/language'), [, , how, count] = process.argv, avg = p => p.reduce((a, b) => a + b, 0) / p.length;
const pack = r => ({ text: r.text.trim(), tokens: r.tokens.length, conf: r.ys_log_probs?.length ? avg(r.ys_log_probs) : -9, words: P.words(r).map(w => ({ w: w.w, t: w.t, c: avg(w.p) })) });
(async () => { const gap = new Float32Array(16000 * .45); for (let i = 0; i < +count; i++) {
  const hi = P.load('fleurs/hi_in', i + 2).slice(0, 16000 * (2 + i % 3)), te = P.load('fleurs/te_in', i + 3).slice(0, 16000 * (3 + i % 2)), en = P.load('in_en', i + 14).slice(0, 16000 * 4), x = P.cat(...(i % 2 ? [te, gap, hi, gap, en] : [hi, gap, te, gap, en]));
  if (how === 'raw') { console.log(`\n#${i} ${i % 2 ? 'te hi en' : 'hi te en'}\n` + P.run(P.ind, x).text); continue; }
  const A = new Stream(async s => pack(P.run(P.en, s)), Stream.EN), B = new Stream(async s => pack(P.run(P.ind, s)), Stream.INDIC); pair(A, B, '', null, 0);
  for (let k = 0; k < x.length; k += 1280) { A.push(x.slice(k, k + 1280)); B.push(x.slice(k, k + 1280)); if (k % 12800 === 0) await new Promise(r => setTimeout(r, 1)); }
  const g = await settle(A, B, '', 0); console.log(`\n#${i} ${i % 2 ? 'te hi en' : 'hi te en'}\n` + g.raw); await g.alt; } process.exit(0); })();
