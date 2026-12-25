// electron test/echo.js  Plays a known clip from another program and reports how much of it the mic picks up per mode.
const { app, BrowserWindow, session, ipcMain } = require('electron'), { spawn, fork } = require('child_process'), path = require('path'), fs = require('fs'), T = require('../src/text');
app.setPath('userData', path.join(app.getPath('temp'), 'vaani-echo'));
const dir = path.join(__dirname, '../../speech-test/fleurs/en_us'), row = fs.readFileSync(path.join(dir, 'test.tsv'), 'utf8').split('\n').map(l => l.split('\t')).filter(r => fs.existsSync(path.join(dir, r[1] || '-')) && +r[5] < 16000 * 8)[1];
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(p === 'media'));
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } }); await w.loadFile(path.join(__dirname, '../ui/bar.html')).catch(() => {});
  const asr = fork(path.join(__dirname, '../src/asr.js'), ['en'], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }), hear = samples => new Promise(r => { asr.once('message', m => r(m.result?.text || '')); asr.send({ id: 1, samples }); });
  const js = x => w.webContents.executeJavaScript(x, true), want = new Set(T.words(row[2]));
  const rec = ec => js(`(async()=>{const s=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:${ec},noiseSuppression:true,autoGainControl:true}});const t=s.getAudioTracks()[0];const c=new AudioContext({sampleRate:16000});await c.audioWorklet.addModule('worklet.js');const n=new AudioWorkletNode(c,'tap'),o=[];n.port.onmessage=e=>o.push(...e.data);c.createMediaStreamSource(s).connect(n);n.connect(c.destination);await new Promise(r=>setTimeout(r,9000));const got=JSON.stringify(t.getSettings().echoCancellation),cap=JSON.stringify(t.getCapabilities().echoCancellation);t.stop();c.close();return{got,cap,o}})()`);
  const snd = require('../src/sound'), ec = 'false';
  for (const mute of [false, true]) {
    try {
      const early = process.argv.includes('early'); let p; if (!early) { p = rec(ec); await new Promise(r => setTimeout(r, 1500)); }
      const play = spawn('ffplay', ['-v', 'error', '-nodisp', '-autoexit', '-af', 'loudnorm', path.join(dir, row[1])], { stdio: 'ignore' }); if (early) { await new Promise(r => setTimeout(r, 1200)); if (mute) snd.setMuted(true); p = rec(ec); } let r; try { r = await p; } finally { if (mute) snd.setMuted(false); } play.kill();
      const x = Float32Array.from(r.o), text = await hear(x), rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length), hit = [...want].filter(v => T.words(text).includes(v)).length;
      console.log('mode', mute ? 'speakers silenced' : 'normal', '| before', rms(x.slice(8000, 22000)).toFixed(4), 'during', rms(x.slice(28000, 110000)).toFixed(4), `| clip words heard ${hit}/${want.size}`);
    } catch (e) { console.log('mode', ec, 'failed', String(e).slice(0, 160)); }
  }
  asr.kill(); app.exit(0);
});
