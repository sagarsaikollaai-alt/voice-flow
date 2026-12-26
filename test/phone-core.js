// node test/phone-core.js  The phone's own logic (bundled core.js) with its real models, on a PC: this script plays the part of Android.
const vm = require('vm'), fs = require('fs'), path = require('path'), { fork } = require('child_process'), s = require('sherpa-onnx-node'), T = require('../src/text'), { TAG_ID } = require('../src/nmt-text');
const R = path.join(__dirname, '..'), A = path.join(R, 'android/app/src/main/assets'), M = process.env.VF_MODELS || path.join(R, '../small-test/models'), P = M + '/small';
const f = { sampleRate: 16000, featureDim: 80 }, o = { numThreads: 4, provider: 'cpu', debug: 0 }, rec = { en: new s.OfflineRecognizer({ featConfig: f, modelConfig: { ...o, transducer: { encoder: `${R}/voice/en/encoder.int8.onnx`, decoder: `${R}/voice/en/decoder.int8.onnx`, joiner: `${R}/voice/en/joiner.int8.onnx` }, tokens: `${R}/voice/en/tokens.txt`, modelType: 'nemo_transducer' } }) };
for (const l of ['te', 'hi']) rec[l] = new s.OfflineRecognizer({ featConfig: f, modelConfig: { ...o, nemoCtc: { model: `${P}/${l}/model.int8.onnx` }, tokens: `${P}/${l}/tokens.txt` } });
const nmt = fork(path.join(R, 'src/nmt.js'), [M + '/translate'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }), wait = new Map(); nmt.on('message', m => { wait.get(m.id)(m); });
let restarted, state, all, work = 0, finished; const count = { en: 0, te: 0, hi: 0 };
const Native = {
  log: x => console.log('   ', x), load: () => '', save() {}, asset: n => fs.readFileSync(path.join(A, n), 'utf8'), emit: (_, j) => { state = JSON.parse(j); }, answer() {}, settings() {}, pause() {}, restart() { restarted = true; }, ready() {}, finished: (t, e) => finished(e ? 'ERROR ' + e : t),
  call(id, what, args) {
    const a = JSON.parse(args), C = win.Core;
    if (what === 'speech') return setImmediate(() => { const t = Date.now(), x = new Float32Array(a.lead + a.to - a.from + a.tail); x.set(all.subarray(a.from, a.to), a.lead); const st = rec[a.role].createStream(); st.acceptWaveform({ sampleRate: 16000, samples: x }); rec[a.role].decode(st); work += Date.now() - t; count[a.role]++; C.done(id, JSON.stringify(rec[a.role].getResult(st)), ''); });
    if (what === 'translate') { wait.set(id, m => C.done(id, m.result?.[0], m.error || '')); return nmt.send({ id, parts: [{ text: a.text, lang: Object.keys(TAG_ID).find(k => TAG_ID[k] === a.tag) }] }); }
    if (what === 'download') { C.progress(a.before + 1e6, 'Downloading'); return setTimeout(() => C.done(id, null, ''), 50); } if (what === 'check') return C.done(id, { version: '9.9.9', notes: 'x', full: false, size: 5e4 }, ''); if (what === 'update') { C.updating(1e4); return C.done(id, null, ''); } if (what === 'remove') return C.done(id, null, '');
    C.done(id, null, 'not in this test');
  },
};
const win = { Native }, ctx = vm.createContext({ window: win, atob, structuredClone, setTimeout, console }); vm.runInContext(fs.readFileSync(path.join(A, 'core.js'), 'utf8'), ctx);
(async () => {
  const files = JSON.parse(fs.readFileSync(path.join(A, 'models.json'))), ok = (n, x) => console.log((x ? 'PASS ' : 'FAIL ') + n), sleep = ms => new Promise(r => setTimeout(r, ms));
  win.Core.update({ memory: 4e9, mic: true, typing: true, missing: files.map(f => f.to), english: true, version: 'test' });
  ok('a new phone is ready with English only', state.ready && !state.packs.te.have && !state.packs.hi.have && state.packs.te.size < 7e7); win.Core.ask(1, 'pack', '["te","get"]'); ok('adding shows at once', !!state.packs.te.step); await sleep(200); ok('Telugu is added', state.packs.te.have && !state.packs.te.step);
  ok('an update is offered', state.update?.version === '9.9.9'); win.Core.ask(2, 'update', '["get"]'); await sleep(100); ok('and starts by itself after one press', restarted);
  win.Core.update({ missing: files.filter(f => f.pack === 'write').map(f => f.to) });
  for (const n of ['te', 'hi', 'en', 'translate', 'grammar']) {
    const b = fs.readFileSync(path.join(__dirname, 'android', n + '.pcm')), x = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1))); all = Float32Array.from(x, v => v / 32768); work = 0; for (const k in count) count[k] = 0;
    const end = new Promise(r => { finished = r; }); win.Core.start(); for (let i = 0; i < x.length; i += 1280) { win.Core.pcm(Buffer.from(x.buffer, i * 2, Math.min(1280, x.length - i) * 2).toString('base64')); await new Promise(r => setTimeout(r, 12)); }
    win.Core.finish('com.whatsapp WhatsApp'); const text = await end, said = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'mac', n + '.json'))).text; } catch { return ''; } })();
    const p = [...T.words(said).join('')], q = [...T.words(text).join('')]; console.log(`== ${n}: ${text}${said ? '\n   ' + (100 * T.distance(p, q) / p.length).toFixed(1) + '% characters differ' : ''}\n   engine work ${(work / 1000).toFixed(2)} s for ${(x.length / 16000).toFixed(1)} s of sound, runs ${JSON.stringify(count)}`);
  }
  process.exit(0);
})();
