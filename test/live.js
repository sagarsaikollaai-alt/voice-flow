// node test/live.js <realtime|fast> <first> <count> <seconds budget>   Whole pipeline (streaming + language choice) on recordings.
const { fork } = require('child_process'), fs = require('fs'), path = require('path'), s = require('sherpa-onnx-node'), T = require('../src/text'), { Stream } = require('../src/stream'), { settle, pair } = require('../src/language');
const [, , speed, first, count, budget] = process.argv, R = path.join(__dirname, '../../speech-test'), sleep = ms => new Promise(r => setTimeout(r, ms));
const eng = r => { const c = fork(path.join(__dirname, '../src/asr.js'), [r], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }), w = new Map(); let n = 0; c.on('message', m => { w.get(m.id)(m.result || {}); }); return { c, ask: (samples, vote) => new Promise(ok => { w.set(++n, ok); c.send({ id: n, samples, vote }); }) }; };
(async () => {
  const en = eng('en'), ind = eng('indic'); await Promise.all([en.ask(), ind.ask()]); const T0 = Date.now(), all = {};
  outer: for (let i = +first; i < +first + +count; i++) for (const [d, want] of [['fleurs/te_in', 'te'], ['fleurs/hi_in', 'hi'], ['fleurs/en_us', 'en'], ['in_en', 'en']].filter(q => !process.env.ONLY || process.env.ONLY.includes(q[1]))) {
    if (Date.now() - T0 > budget * 1000) break outer;
    const f = fs.readdirSync(path.join(R, d)).filter(x => x.endsWith('.wav')).sort()[i]; if (!f) continue; let w; try { w = s.readWave(path.join(R, d, f)); } catch { continue; }
    const top = w.samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0); let end = w.samples.length; while (end && Math.abs(w.samples[end - 1]) < top * .06) end--; const x = w.samples.slice(0, Math.min(w.samples.length, end + 2400)); // released right after the last word
    const A = new Stream(en.ask, Stream.EN), B = new Stream(ind.ask, Stream.INDIC); pair(A, B); const t = Date.now();
    for (let k = 0; k < x.length; k += 1280) { const c = x.slice(k, k + 1280); A.push(c); B.push(c); if (speed === 'realtime') await sleep(Math.max(0, t + (k + 1280) / 16 - Date.now())); else if (k % 12800 === 0) await Promise.all([A, B].filter(z => !z.gate).flatMap(z => [...z.pieces.map(p => p.p), z.early?.p])); }
    const r0 = Date.now(), g = await settle(A, B), wait = Date.now() - r0, text = g.raw; await g.alt;
    const o = all[d] ||= { n: 0, ok: 0, e: 0, c: 0, waits: [] }; o.n++; o.waits.push(wait); if (g.lang === want) o.ok++; else console.log('WRONG', want, '->', g.lang, g.margin.toFixed(2), text.slice(0, 90));
    const row = d.startsWith('fleurs') && fs.readFileSync(path.join(R, d, 'test.tsv'), 'utf8').split('\n').map(l => l.split('\t')).find(q => q[1] === f); if (row && g.lang === want) { const p = [...T.words(row[2]).join('')], q = [...T.words(text).join('')]; o.e += T.distance(p, q); o.c += p.length; }
  }
  for (const [d, o] of Object.entries(all)) console.log(d.padEnd(13), `language ${o.ok}/${o.n}`, o.c ? `characters wrong ${(100 * o.e / o.c).toFixed(1)}%` : '', speed === 'realtime' ? 'wait after release ms: ' + o.waits.join(' ') : ''); process.exit(0);
})();
