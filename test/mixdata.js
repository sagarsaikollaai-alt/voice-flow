// node test/mixdata.js <part> <parts>  Decodes test speech once with both models and saves the words, so merging can be tuned quickly.
const { en, ind, run, load, cat, words, wavs, R } = require('./mixprobe'), fs = require('fs'), path = require('path'); const [, , part, parts] = process.argv;
const jobs = []; for (let i = 0; i < 26; i++) { jobs.push(['te', i], ['hi', i], ['en', i], ['mixend', i], ['mixin', i]); }
const out = [], pack = r => words(r).map(w => [w.w, +w.t.toFixed(2), +(w.p.reduce((a, b) => a + b, 0) / w.p.length).toFixed(3)]);
jobs.forEach(([k, i], n) => {
  if (n % parts != part) return; const ld = i % 2 ? 'fleurs/te_in' : 'fleurs/hi_in'; let x, want = '';
  try {
    if (k === 'te' || k === 'hi') x = load(`fleurs/${k}_in`, i).slice(0, 16000 * 10); else if (k === 'en') x = load(i % 2 ? 'in_en' : 'fleurs/en_us', i).slice(0, 16000 * 10);
    else {
      const a = load(ld, i).slice(0, 16000 * 8), b = load('in_en', i + 10).slice(0, 16000 * 6), W = words(run(ind, a)), E = words(run(en, b));
      const near = (ws, t) => ws.reduce((p, q) => Math.abs(q.t - t) < Math.abs(p.t - t) ? q : p).t, cutA = near(W, 4), s0 = E[1].t, count = k === 'mixend' ? 99 : 1 + i % 4, e1 = E[1 + count]?.t ?? b.length / 16000;
      want = E.slice(1, 1 + count).map(w => w.w).join(' '); const at = t => Math.max(0, Math.round((t - .04) * 16000)), sil = new Float32Array(1600);
      x = k === 'mixend' ? cat(a.slice(0, at(cutA)), sil, b.slice(at(s0))) : cat(a.slice(0, at(cutA)), sil, b.slice(at(s0), at(e1)), sil, a.slice(at(cutA)));
    }
  } catch (e) { return; }
  out.push({ k, i, want, en: pack(run(en, x)), ind: pack(run(ind, x)) });
});
fs.writeFileSync(path.join(R, `mix${part}.json`), JSON.stringify(out)); console.log(part, out.length);
