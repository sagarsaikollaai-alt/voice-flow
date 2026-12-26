// The recording bar's microphone code, run against a pretend browser whose microphone can be slow to open.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function bar({ slow = () => 0 } = {}) {
  const sent = [], lost = [], timers = [], S = { opens: 0, ctx: null, nodes: [] }; let mic, skew = 0;
  const el = { getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }), textContent: '', className: '' };
  class AudioContext {
    constructor() { S.ctx = this; this.audioWorklet = { addModule: async () => { await sleep(slow(S.opens)); if (this.closed) throw new Error("Unable to load a worklet's module."); } }; }
    close() { this.closed = true; } createMediaStreamSource() { return { connect() {} }; }
  }
  class AudioWorkletNode { constructor(ctx) { this.port = {}; S.nodes.push(this); this.ctx = ctx; } connect() {} }
  const flow = { onMic: f => { mic = f; }, onBar() {}, onChime() {}, action() {}, onGuess() {}, pcm: b => sent.push(...new Float32Array(b)), end: d => sent.push(d), micLost: w => lost.push(w) };
  const box = { document: { getElementById: () => ({ ...el }) }, flow, AudioContext, AudioWorkletNode, Float32Array, Math, Promise, Error, Array, clearTimeout,
    performance: { now: () => performance.now() + skew }, setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); timers.push(t); return t; }, setInterval: (f, ms) => { const t = setInterval(f, ms > 100 ? 20 : ms); timers.push(t); return t; },
    navigator: { mediaDevices: { getUserMedia: async () => { S.opens++; const s = { active: true, getTracks: () => [{ stop: () => { s.active = false; } }] }; return s; } } } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../ui/bar.js'), 'utf8'), box);
  // The newest open microphone hears this value.
  const hear = v => { const n = S.nodes.at(-1); if (n && !n.ctx.closed) n.port.onmessage?.({ data: new Float32Array(128).fill(v) }); };
  return { S, sent, lost, hear, on: () => mic({ on: true, mic: '' }), off: take => mic({ on: false, take }), later: ms => { skew += ms; }, stop: () => timers.forEach(clearInterval), box };
}
const heard = (b, v) => b.sent.filter(x => x === v).length;

test('a slow microphone after a pause is not mistaken for a broken one', async () => {
  const b = bar({ slow: n => n > 1 ? 150 : 0 });
  try {
    b.on(); await sleep(20); b.hear(0.25); await b.off(true);
    vm.runInContext('close()', b.box); // what happens after 15 quiet seconds
     b.later(16000); b.sent.length = 0;
    b.on(); await sleep(260); b.hear(0.5); await b.off(true);
    assert.deepEqual(b.lost, []); assert.equal(heard(b, 0.5), 128); assert.deepEqual({ ...b.sent.at(-1) }, {});
  } finally { b.stop(); }
});
test('pressing again while the microphone is still opening records the second time', async () => {
  const b = bar({ slow: () => 80 });
  try { b.on(); await sleep(20); const first = b.off(false); await sleep(10); b.on(); await first; await sleep(150); b.hear(0.5); await b.off(true); assert.equal(heard(b, 0.5), 128); assert.deepEqual({ ...b.sent.at(-1) }, {}); } finally { b.stop(); }
});
test('pressing again right after letting go keeps both recordings', async () => {
  const b = bar();
  try { b.on(); await sleep(20); b.hear(0.25); const first = b.off(true); await sleep(30); b.on(); await first; b.hear(0.5); await b.off(true);
    assert.equal(heard(b, 0.25), 128); assert.equal(heard(b, 0.5), 128); assert.equal(b.sent.filter(x => typeof x === 'object').length, 2); } finally { b.stop(); }
});
test('a microphone that really stops is connected again and nothing is lost', async () => {
  const b = bar();
  try { b.on(); await sleep(20); b.hear(0.25); b.later(3000); await sleep(80); assert.equal(b.lost.length, 1); b.hear(0.5); await b.off(true); assert.equal(heard(b, 0.25), 128); assert.equal(heard(b, 0.5), 128); assert.deepEqual({ ...b.sent.at(-1) }, {}); } finally { b.stop(); }
});
test('a microphone that fails to open says so, and works the next time', async () => {
  const b = bar(); const real = b.box.navigator.mediaDevices.getUserMedia; b.box.navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error('x'), { name: 'NotFoundError' }); };
  try { b.on(); await b.off(true); assert.match(b.sent.at(-1).error, /No microphone/); b.box.navigator.mediaDevices.getUserMedia = real; b.on(); await sleep(20); b.hear(0.5); await b.off(true); assert.equal(heard(b, 0.5), 128); } finally { b.stop(); }
});
