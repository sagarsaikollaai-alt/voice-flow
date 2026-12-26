// node test/translive.js <te|hi> <first> <count>  "Translate this to English" + a real speaker, in real time through the whole pipeline.
const { fork } = require('child_process'), path = require('path'), fs = require('fs'), s = require('sherpa-onnx-node'), { Stream } = require('../src/stream'), { pair, translation } = require('../src/language'), T = require('../src/text');
process.env.VF_MODELS ||= path.join(require('os').homedir(), '.voiceflow/models');
const [, , lang, first, count] = process.argv, R = path.join(__dirname, '../../speech-test'), D = path.join(R, 'fleurs', lang + '_in'), sleep = ms => new Promise(r => setTimeout(r, ms));
const eng = (f, a) => { const c = fork(path.join(__dirname, '../src', f), a, { serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }), w = new Map(); let n = 0; c.on('message', m => { m.error && console.log(m.error); w.get(m.id)(m.result || {}); }); return m => new Promise(ok => { w.set(++n, ok); c.send({ ...m, id: n }); }); };
const chrf = eval('(' + fs.readFileSync(path.join(__dirname, 'translate.mjs'), 'utf8').match(/function chrf[^\n]*/)[0] + ')');
const read = f => { const x = s.readWave(f).samples, t = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) * .06; let a = 0, b = x.length; while (Math.abs(x[a]) < t) a++; while (Math.abs(x[b - 1]) < t) b--; return x.slice(Math.max(0, a - 800), b + 800).map(v => v / t * .03); };
const tsv = l => fs.readFileSync(path.join(R, 'fleurs', l, 'test.tsv'), 'utf8').split('\n').map(x => x.split('\t')).filter(r => r[2]);
(async () => {
  const en = eng('asr.js', ['en']), ind = eng('asr.js', ['indic']), nmt = eng('nmt.js', [path.join(process.env.VF_MODELS ||= path.join(require('os').homedir(), '.voiceflow/models'), 'translate')]), E = (samples, at) => en({ samples, at }), I = (samples, at) => ind({ samples, at }); await Promise.all([en({}), ind({}), nmt({})]);
  const ref = new Map(tsv('en_us').map(r => [r[0], r[2]])), rows = tsv(lang + '_in').filter(r => ref.has(r[0]) && fs.existsSync(path.join(D, r[1])) && +r[5] < 16000 * 11 && fs.statSync(path.join(D, r[1])).size >= +r[5] * 2), sum = []; let missed = 0; const waits = [];
  for (let i = +first; i < Math.min(rows.length, +first + +count); i++) {
    const plain = process.env.PLAIN, cmd = plain ? new Float32Array(0) : read(path.join(R, 'cmd', `c${i % 8}.wav`)), gap = new Float32Array([1600, 4800, 9600][i % 3]), x = Float32Array.from([...cmd, ...gap, ...read(path.join(D, rows[i][1]))]);
    const A = new Stream(E, Stream.EN), B = new Stream(I, Stream.INDIC); pair(A, B, '', null, 0); const t = Date.now(); for (let k = 0; k < x.length; k += 1280) { const c = x.slice(k, k + 1280); A.push(c); B.push(c); await sleep(Math.max(0, t + (k + 1280) / 16 - Date.now())); }
    const r0 = Date.now(), p = await translation(A, B); if (plain) { if (p) { missed++; console.log('WRONGLY translated', rows[i][2]); } continue; } if (!p) { missed++; console.log(`#${i} COMMAND MISSED:`, (await A.finish()).map(z => z.text).join(' ')); continue; }
    const out = (await nmt({ parts: p.parts })).join(' '); waits.push(Date.now() - r0); sum.push(chrf(out, ref.get(rows[i][0]))); console.log(`#${i} ${waits.at(-1)} ms\n  heard ${p.parts.map(z => z.lang + ': ' + z.text).join(' | ')}\n  = ${ref.get(rows[i][0])}\n  > ${out}`);
  }
  console.log(`\nTOTAL ${lang} commands missed ${missed}, chrF ${(sum.reduce((a, b) => a + b, 0) / (sum.length || 1)).toFixed(1)}, waits ${waits.join(' ')}`); process.exit(0);
})();
