// node test/mac/e2e.js <models folder>  On a throwaway Mac: opens the installed app, holds the real shortcut, "speaks", and reads what landed in TextEdit.
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), T = require('../../src/text'), C = require('../../src/chords'), sys = require('../../src/system'), K = require('./keys');
const sleep = ms => new Promise(r => setTimeout(r, ms)), run = (c, ...a) => { try { return execFileSync(c, a, { encoding: 'utf8', timeout: 20000 }).trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message).trim().slice(0, 300); } };
const models = path.resolve(process.argv[2]), shots = path.resolve('shots'); fs.mkdirSync(shots, { recursive: true }); let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (more ? '  ' + more : '')); }, shot = n => run('screencapture', '-x', path.join(shots, n + '.png'));
// TextEdit works on a plain file, so reading it back needs no extra permission.
let file, n = 0; const doc = async () => { K.hold(['win']); K.tap(1); K.release(['win']); await sleep(1200); return fs.readFileSync(file, 'utf8').trim(); }, fresh = async () => { run('killall', 'TextEdit'); await sleep(800); file = path.join(os.tmpdir(), `note-${process.pid}-${++n}.txt`); fs.writeFileSync(file, ''); run('open', '-a', 'TextEdit', file); await sleep(3000); };
const keysOf = c => c.split('+');
async function session(lang, body) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'vf-')), log = () => { try { return fs.readFileSync(path.join(data, 'voiceflow.log'), 'utf8'); } catch { return ''; } };
  run('open', '-n', '-a', '/Applications/Voice Flow.app', '--env', 'VF_DATA=' + data, '--env', 'VF_MODELS=' + models, '--env', 'VF_TRACE=1', '--args', '--use-fake-device-for-media-stream', '--disable-features=AudioServiceSandbox', `--use-file-for-fake-audio-capture=${path.resolve(__dirname, lang + '.wav')}%noloop`);
  for (let i = 0; i < 150 && !log().includes('speech models ready'); i++) await sleep(400);
  check(lang + ': speech models start', log().includes('speech models ready')); await sleep(4000);
  try { await body({ data, log, db: () => JSON.parse(fs.readFileSync(path.join(data, 'data.json'), 'utf8')) }); } finally { console.log(log().split('\n').filter(Boolean).map(l => '    ' + l.slice(25)).join('\n')); run('open', '-a', 'Voice Flow'); await sleep(2500); shot('quit-' + lang); K.hold(['win']); K.tap(12); K.release(['win']);
    const t = Date.now(), alive = () => !run('pgrep', '-f', 'Voice Flow.app/Contents').startsWith('ERR'); while (alive() && Date.now() - t < 12000) await sleep(200); check(lang + ': app quits', !alive(), Date.now() - t + ' ms ' + (alive() ? run('pgrep', '-fl', 'Voice Flow.app/Contents').slice(0, 300) : '')); run('pkill', '-f', 'Voice Flow.app'); }
}
// Borrowed words may be written in either alphabet.
const loan = t => t.toLowerCase().replaceAll('కాల్షియం', 'calcium').replaceAll('పొటాషియం', 'potassium').replaceAll('इंटरनेट', 'internet');
async function dictate(lang, name, press, s, already = 0) {
  const finished = () => (s.log().match(/ done | dictation /g) || []).length > already;
  const said = JSON.parse(fs.readFileSync(path.join(__dirname, lang + '.json'), 'utf8')); await fresh(); execFileSync('pbcopy', { input: 'keep me' });
  await press(said.seconds * 1000 + 900, name); for (let i = 0; i < 60 && !finished(); i++) await sleep(250); await sleep(4500); const stuck = Object.entries(sys.keys.mods()).filter(x => x[1]).map(x => x[0]).join(); check(name + ': no key left pressed', !stuck, stuck);
  const got = await doc(), a = [...T.words(loan(said.text)).join('')], b = [...T.words(loan(got)).join('')], wrong = 100 * T.distance(a, b) / a.length; shot(name);
  check(name + ' lands in TextEdit', lang === 'en' ? /boil\w* water/i.test(got) && /minute/i.test(got) && /several minutes/i.test(got) : wrong < 25, `${wrong.toFixed(1)}% characters differ | ${got}`); check(name + ': clipboard is given back', run('pbpaste') === 'keep me', run('pbpaste').slice(0, 60)); const h = fs.existsSync(path.join(s.data, 'data.json')) ? s.db().history[0] : null; check(name + ': app recognised', h?.app === 'TextEdit', h?.app);
}
const hold = async (ms, name) => { const k = keysOf(C.DEFAULT.dictate); K.hold(k); await sleep(1500); shot(name + '-bar'); await sleep(ms - 1500); K.release(k); };
const long = async (ms, name) => { const k = keysOf(C.DEFAULT.long); K.hold(k); await sleep(70); K.release(k); await sleep(1500); shot(name + '-bar'); await sleep(ms - 1500); K.hold(k); await sleep(90); K.release(k); };
(async () => {
  // the building blocks first
  K.hold(['ctrl', 'alt']); await sleep(150); const m = sys.keys.mods(); K.release(['ctrl', 'alt']); await sleep(150); check('keys are seen', m.ctrl && m.alt && !m.win && !sys.keys.mods().ctrl, JSON.stringify(m));
  try { const Q = sys.sound.Quiet, f = path.join(os.tmpdir(), 'vf-muted'), q = new Q(f, (...a) => console.log('   sound:', ...a)), before = sys.sound.isMuted(); q.start(); await sleep(200); const during = sys.sound.isMuted(), flag = fs.existsSync(f); q.restore(); await sleep(200); check('speakers go quiet and come back', !before && (during || flag) && !sys.sound.isMuted() && !fs.existsSync(f), JSON.stringify({ before, during, flag })); console.log('other sound playing:', sys.sound.isPlaying()); } catch (e) { console.log('NOTE this Mac has no speakers:', e.message); }
  await session('te', async s => { shot('home'); await dictate('te', 'telugu', hold, s); });
  await session('hi', s => dictate('hi', 'hindi', hold, s));
  // Twice in a row without restarting. The recording starts again once the microphone has been closed for 15 seconds.
  await session('en', async s => { await dictate('en', 'english', hold, s); await sleep(16500); await dictate('en', 'english-again', hold, s, 1); });
  await session('en', s => dictate('en', 'long-speaking', long, s));
  // "Translate this to English", then the Telugu speaker.
  execFileSync('say', ['-o', path.join(__dirname, 'cmd.wav'), '--data-format=LEI16@48000', '[[slnc 700]] Translate this to English.']); const long3 = require('../join-wav')(path.join(__dirname, 'translate.wav'), [path.join(__dirname, 'cmd.wav')], [path.join(__dirname, 'te.wav'), .4]);
  await session('translate', async s => { await fresh(); await hold((long3 - 5.5) * 1000, 'translate'); for (let i = 0; i < 160 && !/ done | dictation /.test(s.log()); i++) await sleep(250); await sleep(4500); const got = await doc(); shot('translate'); check('translate to English', /calcium/i.test(got) && /potassium/i.test(got) && /silver/i.test(got) && /gold/i.test(got) && !/[\u0c00-\u0c7f]|translate|sodium/i.test(got), got); });
  // Edit by voice: select text, hold the keys, say the change.
  execFileSync('say', ['-o', path.join(__dirname, 'edit.wav'), '--data-format=LEI16@48000', '[[slnc 900]] Rewrite this in a polite and formal way. [[slnc 4000]]']);
  await session('edit', async s => {
    for (let i = 0; i < 60 && !s.log().includes('text model'); i++) await sleep(500);
    await fresh(); const before = 'hey send me that file fast ok'; execFileSync('pbcopy', { input: before }); K.hold(['win']); K.tap(9); K.release(['win']); await sleep(500); K.hold(['win']); K.tap(0); K.release(['win']); execFileSync('pbcopy', { input: 'keep me' }); await sleep(400);
    const k = keysOf(C.DEFAULT.command); K.hold(k); await sleep(4200); shot('edit-bar'); K.release(k); for (let i = 0; i < 440 && !/ done | dictation /.test(s.log()); i++) await sleep(250); await sleep(4500);
    const got = await doc(); shot('edit'); check('edit by voice', got !== before && /file/i.test(got) && !got.includes(before) && !/happy to|assist|let me know|certainly|i will send/i.test(got), `heard "${s.log().includes(' done ') && s.db().history[0]?.raw}" | ${got}`); check('edit by voice: clipboard is given back', run('pbpaste') === 'keep me');
  });
  console.log(bad ? bad + ' CHECKS FAILED' : 'ALL CHECKS PASSED'); process.exit(bad ? 1 : 0);
})();
