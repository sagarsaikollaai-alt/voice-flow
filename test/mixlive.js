// node test/mixlive.js <first> <count>  Telugu/Hindi sentence followed by an English one (and the reverse), spoken in real time through the whole pipeline.
const { fork } = require('child_process'), path = require('path'), fs = require('fs'), s = require('sherpa-onnx-node'), { Stream } = require('../src/stream'), { settle, pair } = require('../src/language'), T = require('../src/text');
const R = path.join(__dirname, '../../speech-test'), sleep = ms => new Promise(r => setTimeout(r, ms)), [, , first, count] = process.argv;
const eng = r => { const c = fork(path.join(__dirname, '../src/asr.js'), [r], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }), w = new Map(); let n = 0; c.on('message', m => { w.get(m.id)(m.result || {}); }); return { ask: (samples, at) => new Promise(ok => { w.set(++n, ok); c.send({ id: n, samples, at }); }) }; };
const wavs = d => fs.readdirSync(path.join(R, d)).filter(f => f.endsWith('.wav')).sort();
const load = (d, i) => { const x = s.readWave(path.join(R, d, wavs(d)[i])).samples, t = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) * .06; let a = 0, b = x.length; while (Math.abs(x[a]) < t) a++; while (Math.abs(x[b - 1]) < t) b--; return x.slice(Math.max(0, a - 800), b + 800).map(v => v / t * .03); };
(async () => {
  const en = eng('en'), ind = eng('indic'); await Promise.all([en.ask(), ind.ask()]); let got = 0, want = 0; const waits = [];
  for (let i = +first; i < +first + +count; i++) {
    const nat = process.env.NATIVE ? 'fleurs/' + process.env.NATIVE + '_in' : i % 3 === 2 ? 'fleurs/hi_in' : 'fleurs/te_in', a = load(nat, i), b = load('in_en', i + 12), rev = i % 4 === 3, pause = new Float32Array([1600, 4800, 9600][i % 3]), x = Float32Array.from([...(rev ? b : a), ...pause, ...(rev ? a : b)]);
    const ref = T.words((await en.ask(b)).text), A = new Stream(en.ask, Stream.EN), B = new Stream(ind.ask, Stream.INDIC); pair(A, B, '', null, 0); const t = Date.now();
    for (let k = 0; k < x.length; k += 1280) { const c = x.slice(k, k + 1280); A.push(c); B.push(c); await sleep(Math.max(0, t + (k + 1280) / 16 - Date.now())); }
    const r0 = Date.now(), g = await settle(A, B, '', 0), ms = Date.now() - r0; await g.alt; waits.push(ms); const bag = T.words(g.raw); let hit = 0; for (const w of ref) { const p = bag.indexOf(w); if (p >= 0) { hit++; bag.splice(p, 1); } } got += hit; want += ref.length;
    console.log(`\n#${i} ${rev ? 'English first' : 'English last'}, ${(x.length / 16000).toFixed(0)}s, wait ${ms} ms, English words right ${hit}/${ref.length}\n${g.raw}`);
  }
  console.log(`\nTOTAL English words right ${got}/${want}, waits ${waits.join(' ')}`); process.exit(0);
})();
