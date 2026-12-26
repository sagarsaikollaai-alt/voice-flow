const $ = id => document.getElementById(id), p = $('p'), g = $('c').getContext('2d');
const LABEL = { en: 'English', hi: 'हिन्दी', te: 'తెలుగు', command: 'Edit', dictate: 'Listening' };
let source, lastSound = 0, micId = '';
let ctx, stream, node, chunks = [], on = false, failure = '', opening = null, idleTimer, levels = Array(24).fill(0);
// The microphone is opened by one caller at a time: a second one waits, and never closes it half way.
let chain = Promise.resolve();
const open = mic => { const p = chain.then(() => connect(mic)); chain = p.catch(() => {}); return p; };
async function connect(mic) {
  clearTimeout(idleTimer); if (stream?.active && node && setup === mic) return; close(); setup = mic;
  try { await attach(mic); } catch (e) { close(); throw e; }
}
async function attach(mic) {
  const audio = { channelCount: 1, echoCancellation: false,  noiseSuppression: true, autoGainControl: true };
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: mic ? { ...audio, deviceId: { exact: mic } } : audio }); }
  catch (e) { if (!mic) throw e; stream = await navigator.mediaDevices.getUserMedia({ audio }); }
  ctx = new AudioContext({ sampleRate: 16000 }); await ctx.audioWorklet.addModule('worklet.js');
  node = new AudioWorkletNode(ctx, 'tap'); source = ctx.createMediaStreamSource(stream); source.connect(node); node.connect(ctx.destination);
  node.port.onmessage = e => { lastSound = performance.now(); if (!on) return; chunks.push(e.data); if (chunks.length >= 10) flush(); let m = 0; for (const v of e.data) m = Math.max(m, Math.abs(v)); level = Math.max(level, m); };
}
let level = 0, setup = '';
function flush() { if (!chunks.length) return; const a = new Float32Array(chunks.reduce((n, c) => n + c.length, 0)); let i = 0; for (const c of chunks) { a.set(c, i); i += c.length; } chunks = []; flow.pcm(a.buffer); }
flow.onGuess(l => { if (p.className === 'recording' || p.className === 'locked') $('l').textContent = LABEL[l] || l; });
function close() { if (node) node.port.onmessage = null; stream?.getTracks().forEach(t => t.stop()); ctx?.close(); stream = ctx = node = source = null; lastSound = 0; } // no sound yet from the next one, so it cannot look broken while it opens
let turn = 0, finish = null; // finish: hands over a recording that is still collecting its last word
flow.onMic(async m => {
  if (m.on) {
    finish?.(); clearTimeout(idleTimer); const mine = ++turn; micId = m.mic; chunks = []; failure = ''; on = true;
    opening = open(m.mic).catch(e => { if (mine === turn) failure = e.name === 'NotAllowedError' ? flow.mac ? 'Allow the microphone in Voice Flow first' : 'Microphone is blocked in Windows settings' : e.name === 'NotFoundError' ? 'No microphone found' : 'Microphone problem: ' + e.message; }); return;
  }
  const mine = turn; let ended = false;
  const end = finish = () => { if (ended) return; ended = true; finish = null; if (m.take) { flush(); flow.end(failure ? { error: failure } : {}); } on = false; chunks = []; };
  await opening;
  if (m.take && !ended) await new Promise(r => setTimeout(r, 130)); // keep the end of the last word
  end(); if (mine === turn) { clearTimeout(idleTimer); idleTimer = setTimeout(close, 15000); }
});
flow.onBar(s => { p.className = s.state === 'idle' ? (s.show ? 'idle' : 'idle hidden') : s.state; $('l').textContent = LABEL[s.mode] || (s.state === 'working' ? s.text || '' : ''); $('n').textContent = s.text || ''; });
$('x').onclick = () => flow.action('cancel'); $('ok').onclick = () => flow.action('done');
setInterval(() => { if (!on) return; levels.push(Math.min(1, level * 2.6)); levels.shift(); level = 0; g.clearRect(0, 0, 192, 44); g.fillStyle = '#fff'; levels.forEach((v, i) => { const h = 4 + v * 36; g.beginPath(); g.roundRect(i * 8 + 1, 22 - h / 2, 4, h, 2); g.fill(); }); }, 50);

// Two soft notes: rising when recording starts, falling when it ends.
let out, outTimer;
flow.onChime(async kind => {
  out ||= new AudioContext({ latencyHint: 'interactive' }); if (out.state !== 'running') await out.resume();
  const at = out.currentTime + 0.005, notes = kind === 'start' ? [587.3, 880] : [880, 587.3];
  notes.forEach((f, i) => { for (const [mul, vol] of [[1, 0.11], [2, 0.018]]) { const o = out.createOscillator(), v = out.createGain(), t = at + i * 0.055; o.frequency.value = f * mul; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + 0.006); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.085); o.connect(v).connect(out.destination); o.start(t); o.stop(t + 0.09); } });
  clearTimeout(outTimer); outTimer = setTimeout(() => out.suspend(), 1500);
});

// If a working microphone stops mid-recording (unplugged, or taken by another app), connect again and carry on.
// What was already heard is kept even if that fails.
setInterval(async () => {
  if (!on || !lastSound || performance.now() - lastSound < 2000) return;
  flow.micLost('reconnecting'); close(); try { await open(micId); } catch (e) { flow.micLost('for good: ' + e.message); }
}, 500);
