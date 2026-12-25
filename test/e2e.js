// node test/e2e.js <en|hi|te|command|lock>  Real window, real key presses, recorded voice as microphone.
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), koffi = require('koffi');
const w = require('../src/win32'), T = require('../src/text');
const kb = koffi.load('user32.dll').func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 f, uintptr_t e)');
const mode = process.argv[2], lang = ['hi', 'te'].includes(mode) ? mode : 'en', root = path.join(__dirname, '..');
const dir = path.join(root, '../speech-test/fleurs', { hi: 'hi_in', te: 'te_in', en: 'en_us' }[lang]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vaani-')), wav = path.join(tmp, 'mic.wav'), port = 9340 + ['en', 'hi', 'te', 'command', 'lock'].indexOf(mode);
const row = fs.readFileSync(path.join(dir, 'test.tsv'), 'utf8').split('\n').map(l => l.split('\t')).filter(r => fs.existsSync(path.join(dir, r[1] || '-'))).filter(r => +r[5] < 16000 * 8)[1];
if (mode === 'command') execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -A System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}.raw.wav'); $s.Speak('Make this more formal and polite.')`]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mode === 'command' ? wav + '.raw.wav' : path.join(dir, row[1]), '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', '-af', 'apad=pad_dur=20', wav]);
const secs = mode === 'command' ? 3 : +row[5] / 16000;
const chords = { dictate: 'alt+shift', command: 'ctrl+shift' };
fs.writeFileSync(path.join(tmp, 'data.json'), JSON.stringify({ settings: { chords }, snippets: [], notes: [{ id: 1, text: '' }] }));
const app = spawn(require('electron'), [root, `--remote-debugging-port=${port}`, '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`], { env: { ...process.env, VF_DATA: tmp }, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms)), VK = { ctrl: 0x11, alt: 0x12, shift: 0x10, win: 0x5b };
const press = c => c.split('+').forEach(k => kb(VK[k], 0, 0, 0)), release = c => c.split('+').reverse().forEach(k => kb(VK[k], 0, 2, 0));
async function cdp(match) {
  for (let i = 0; i < 60; i++) { try { const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.url.includes(match)); if (t) { const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const m = new Map(); ws.onmessage = e => { const d = JSON.parse(e.data); m.get(d.id)?.(d.result); }; const send = (method, params = {}) => new Promise(r => { m.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); }); return { send, ev: async x => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value }; } } catch {} await sleep(300); }
  throw new Error('app did not open');
}
(async () => {
  const c = await cdp('index.html'), bar = await cdp('bar.html'), log = () => { try { return fs.readFileSync(path.join(tmp, 'voiceflow.log'), 'utf8'); } catch { return ''; } };
  for (let i = 0; i < 60 && !log().includes('speech models ready'); i++) await sleep(500);
  for (let i = 0; i < 40 && await c.ev('S.llm') === 'loading'; i++) await sleep(500);
  console.log('text model:', await c.ev('S.llm'));
  const seed = mode === 'command' ? 'hey send me the file now' : '';
  await c.ev(`page='scratchpad';render();const t=document.querySelector('#pad');t.value=${JSON.stringify(seed)};t.focus();t.select();1`);
  await sleep(300); const front = w.activeApp(); if (front.title !== 'Voice Flow') { console.log('SKIPPED: test window is not in front, it is', front.exe); return; }
  const ch = chords[mode === 'command' ? 'command' : 'dictate']; press(ch);
  try { await sleep(700); if (mode === 'lock') { kb(0x20, 0, 0, 0); await sleep(80); kb(0x20, 0, 2, 0); release(ch); } await sleep(secs * 500); console.log('bar:', await bar.ev('document.getElementById("p").className+" "+document.getElementById("l").textContent')); fs.writeFileSync(path.join(root, `../bar-${mode}.png`), Buffer.from((await bar.send('Page.captureScreenshot')).data, 'base64')); await sleep(secs * 500 + 300); if (mode === 'lock') { press(ch); await sleep(60); } } finally { release(ch); }
  for (let i = 0; i < 60 && !/ done | dictation /.test(log()); i++) await sleep(250); await sleep(700);
  const got = await c.ev(`document.querySelector('#pad').value`);
  if (got === undefined) console.log('DEBUG', log(), JSON.stringify(await c.send('Runtime.evaluate',{expression:"page+'|'+view.innerText.slice(0,300)+'|'+document.activeElement.tagName"})), JSON.stringify(await c.send('Runtime.evaluate',{expression:'render()'})).slice(0,900));
  if (mode === 'command') console.log('BEFORE:', seed); else console.log('SAID :', row[2]);
  console.log('TYPED:', got); if (mode !== 'command') { const a = [...T.words(row[2]).join('')], b = [...T.words(got).join('')]; console.log('characters wrong:', (100 * T.distance(a, b) / a.length).toFixed(1) + '%'); }
  console.log(log().split('\n').filter(l => !l.includes('ready')).map(l => l.slice(25)).join('\n').trim());
})().catch(e => console.log('ERROR', e.message)).finally(async () => { app.kill(); await sleep(800); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(0); });
