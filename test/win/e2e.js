// node test/win/e2e.js <Voice Flow.exe> <models folder>  On a throwaway Windows PC: opens the installed app, holds the real shortcut, "speaks", and reads what landed in another window.
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), koffi = require('koffi');
const w = require('../../src/win32'), T = require('../../src/text'), C = require('../../src/chords');
const kb = koffi.load('user32.dll').func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 f, uintptr_t e)'), VK = { ctrl: 0x11, alt: 0x12, shift: 0x10, win: 0x5b };
const u = koffi.load('user32.dll'), moveTo = u.func('bool __stdcall SetCursorPos(int x, int y)'), mouse = u.func('void __stdcall mouse_event(uint32 f, uint32 x, uint32 y, uint32 d, uintptr_t e)');
const press = c => c.split('+').forEach(k => kb(VK[k], 0, 0, 0)), release = c => c.split('+').reverse().forEach(k => kb(VK[k], 0, 2, 0));
const sleep = ms => new Promise(r => setTimeout(r, ms)), exe = process.argv[2], models = path.resolve(process.argv[3]), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vf-')); let bad = 0, pads = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (more ? '  ' + more : '')); };
const ps = s => execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', s], { encoding: 'utf8' }).trim();
const clip = () => ps('Get-Clipboard -Raw'), shots = path.resolve('shots'); fs.mkdirSync(shots, { recursive: true });
const shot = n => { try { ps(`Add-Type -A System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$b.Size); $i.Save('${path.join(shots, n + '.png')}')`); } catch (e) { console.log('NOTE no picture', n); } };
async function pad(start = '') {
  const file = path.join(tmp, `pad-${++pads}.txt`); if (start) fs.writeFileSync(file + '.start', start);
  const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'pad.ps1'), file], { stdio: 'inherit' });
  for (let i = 0; i < 80 && !fs.existsSync(file); i++) await sleep(250); await sleep(600);
  moveTo(400, 74); mouse(2, 0, 0, 0, 0); mouse(4, 0, 0, 0, 0); await sleep(500); // click its title bar, like a person going to another app
  check('test window is in front', w.activeApp().title === 'Test pad', JSON.stringify(w.activeApp())); return { read: () => fs.readFileSync(file, 'utf8').trim(), close: () => p.kill() };
}
async function session(name, wav, body) {
  const data = fs.mkdtempSync(path.join(tmp, name + '-')), log = () => { try { return fs.readFileSync(path.join(data, 'voiceflow.log'), 'utf8'); } catch { return ''; } };
  const app = spawn(exe, ['--hidden', '--use-fake-device-for-media-stream', '--disable-features=AudioServiceSandbox', `--use-file-for-fake-audio-capture=${wav}%noloop`], { env: { ...process.env, VF_DATA: data, VF_MODELS: models, VF_TRACE: '1' }, stdio: 'ignore' });
  for (let i = 0; i < 200 && !log().includes('speech models ready'); i++) await sleep(400);
  check(name + ': speech models start', log().includes('speech models ready')); await sleep(2500); if (name === 'te') shot('home');
  try { await body({ log, db: () => JSON.parse(fs.readFileSync(path.join(data, 'data.json'), 'utf8')) }); } finally { console.log(log().split('\n').filter(Boolean).map(l => '    ' + l.slice(25)).join('\n')); try { execFileSync('taskkill', ['/PID', app.pid, '/T', '/F'], { stdio: 'ignore' }); } catch {} await sleep(1500); }
}
// English words inside Telugu may be written in either alphabet: writing them in English is what the app is meant to do.
const LOAN = { 'కాల్షియం': 'calcium', 'పొటాషియం': 'potassium' }, same = t => Object.entries(LOAN).reduce((x, [te, en]) => x.replaceAll(te, en), t.toLowerCase());
const ended = s => (s.log().match(/ done | dictation /g) || []).length;
async function dictate(lang, name, way, s) {
  const said = JSON.parse(fs.readFileSync(path.join(__dirname, '../mac', lang + '.json'), 'utf8')), before = ended(s), p = await pad(); ps("Set-Clipboard 'keep me'");
  const c = C.DEFAULT[way]; press(c); if (way === 'long') { await sleep(70); release(c); } await sleep(said.seconds * 1000 + 900); if (way === 'long') { press(c); await sleep(90); } release(c);
  for (let i = 0; i < 80 && ended(s) === before; i++) await sleep(250); await sleep(4500); const stuck = Object.entries(w.mods()).filter(x => x[1]).map(x => x[0]).join(); check(name + ': no key left pressed', !stuck, stuck);
  const got = p.read(), a = [...T.words(same(said.text)).join('')], b = [...T.words(same(got)).join('')], wrong = 100 * T.distance(a, b) / a.length; shot(name);
  check(name + ' lands in the other window', lang === 'en' ? /boil\w* water/i.test(got) && /minute/i.test(got) && /several minutes/i.test(got) : wrong < 25, `${wrong.toFixed(1)}% characters differ | ${got}`); check(name + ': clipboard is given back', clip() === 'keep me', clip().slice(0, 60)); p.close(); await sleep(500);
}
const wav = n => path.resolve(__dirname, '../mac', n + '.wav');
(async () => {
  await session('te', wav('te'), s => dictate('te', 'telugu', 'dictate', s));
  await session('hi', wav('hi'), s => dictate('hi', 'hindi', 'dictate', s));
  await session('en', wav('en'), async s => { await dictate('en', 'english', 'dictate', s); await sleep(16500); await dictate('en', 'english-again', 'dictate', s); });
  await session('en', wav('en'), s => dictate('en', 'long-speaking', 'long', s));
  const edit = path.join(tmp, 'edit.wav');
  ps(`Add-Type -A System.Speech; $s=New-Object Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${edit}',(New-Object Speech.AudioFormat.SpeechAudioFormatInfo 48000,([Speech.AudioFormat.AudioBitsPerSample]::Sixteen),([Speech.AudioFormat.AudioChannel]::Mono))); $s.SpeakSsml('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><break time="900ms"/>Rewrite this in a polite and formal way.<break time="4s"/></speak>'); $s.Dispose()`);
  await session('edit', edit, async s => {
    for (let i = 0; i < 120 && !s.log().includes('text model'); i++) await sleep(500);
    const before = 'hey send me that file fast ok', p = await pad(before); ps("Set-Clipboard 'keep me'"); const c = C.DEFAULT.command; press(c); await sleep(4200); release(c);
    for (let i = 0; i < 400 && !ended(s); i++) await sleep(250); await sleep(4500); const got = p.read(); shot('edit');
    check('edit by voice', got !== before && /file/i.test(got) && !got.includes(before) && !/happy to|assist|let me know|certainly|i will send/i.test(got), `heard "${s.db().history[0]?.raw}" | ${got}`); check('edit by voice: clipboard is given back', clip() === 'keep me'); p.close();
  });
  // "Translate this to English", then the Telugu speaker.
  const cmd = path.join(tmp, 'cmd.wav'), tr = path.join(tmp, 'translate.wav');
  ps(`Add-Type -A System.Speech; $s=New-Object Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${cmd}',(New-Object Speech.AudioFormat.SpeechAudioFormatInfo 48000,([Speech.AudioFormat.AudioBitsPerSample]::Sixteen),([Speech.AudioFormat.AudioChannel]::Mono))); $s.SpeakSsml('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><break time="700ms"/>Translate this to English.</speak>'); $s.Dispose()`);
  const secs = require('../join-wav')(tr, [cmd], [wav('te'), .4]);
  await session('translate', tr, async s => {
    const p = await pad(); const c = C.DEFAULT.dictate; press(c); await sleep((secs - 5.5) * 1000); release(c); for (let i = 0; i < 300 && !ended(s); i++) await sleep(250); await sleep(4500);
    const got = p.read(); shot('translate'); check('translate to English', /calcium/i.test(got) && /potassium/i.test(got) && /silver/i.test(got) && /gold/i.test(got) && !/[\u0c00-\u0c7f]|translate|sodium/i.test(got), got); p.close();
  });
  console.log(bad ? bad + ' CHECKS FAILED' : 'ALL CHECKS PASSED'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.stack); process.exit(1); });
