// The microphone opening slowly must never look like a microphone that stopped. Runs ui/bar.js with fake parts, 20 times faster than real time.
const test = require('node:test'), assert = require('node:assert'), vm = require('vm'), fs = require('fs'), path = require('path');
const X = 20, wait = ms => new Promise(r => setTimeout(r, ms / X));
function bar({ slow }) {
  const seen = { lost: [], ends: [], pcm: 0 }, on = {}, timers = [], el = () => ({ getContext: () => ({ clearRect() {}, beginPath() {}, roundRect() {}, fill() {} }) }), els = {}; let node, alive = true;
  const flow = new Proxy({}, { get: (_, k) => k === 'micLost' ? w => seen.lost.push(w) : k === 'end' ? d => seen.ends.push(d) : k === 'pcm' ? () => seen.pcm++ : String(k).startsWith('on') ? f => { on[k] = f; } : () => {} });
  class AudioContext { constructor() { this.audioWorklet = { addModule: async () => { await wait(slow); if (this.closed) throw new Error("Unable to load a worklet's module."); } }; } createMediaStreamSource() { return { connect() {} }; } close() { this.closed = true; node = null; } }
  class AudioWorkletNode { constructor() { this.port = {}; node = this; } connect() {} }
  const ctx = { flow, AudioContext, AudioWorkletNode, Float32Array, document: { getElementById: i => els[i] ||= el() }, navigator: { mediaDevices: { getUserMedia: async () => ({ active: true, getTracks: () => [{ stop() {} }] }) } }, performance: { now: () => performance.now() * X }, setTimeout: (f, ms) => setTimeout(f, ms / X), clearTimeout, setInterval: (f, ms) => { const t = setInterval(f, ms / X); timers.push(t); return t; }, Math, Promise };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../ui/bar.js'), 'utf8'), ctx);
  const sound = setInterval(() => { if (alive) node?.port.onmessage?.({ data: new Float32Array(1600) }); }, 100 / X); timers.push(sound);
  return { seen, mic: on.onMic, silent: () => { alive = false; }, stop: () => timers.forEach(clearInterval) };
}
test('a slow microphone is not cut off the second time', async () => {
  const b = bar({ slow: 1800 }); try {
    for (let i = 0; i < 2; i++) { b.mic({ on: true, mic: '' }); await wait(4000); await b.mic({ on: false, take: true }); await wait(17000); } // long enough for the microphone to close in between
    assert.deepEqual(b.seen.lost, []); assert.equal(b.seen.ends.length, 2); assert.ok(b.seen.ends.every(e => !e.error), JSON.stringify(b.seen.ends));
  } finally { b.stop(); }
});
test('a microphone that really stops is connected again', async () => { const b = bar({ slow: 50 }); try { b.mic({ on: true, mic: '' }); await wait(1500); b.silent(); await wait(4000); assert.deepEqual(b.seen.lost, ['reconnecting']); } finally { b.stop(); } });
