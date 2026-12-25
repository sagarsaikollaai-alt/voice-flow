// node test/mac/e2e.js <models folder>  On a throwaway Mac: opens the installed app, holds the real shortcut, "speaks", and reads what landed in TextEdit.
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), T = require('../../src/text'), C = require('../../src/chords'), sys = require('../../src/system'), K = require('./keys');
const sleep = ms => new Promise(r => setTimeout(r, ms)), run = (c, ...a) => { try { return execFileSync(c, a, { encoding: 'utf8', timeout: 20000 }).trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message).trim().slice(0, 300); } };
const models = path.resolve(process.argv[2]), shots = path.resolve('shots'); fs.mkdirSync(shots, { recursive: true }); let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (more ? '  ' + more : '')); }, shot = n => run('screencapture', '-x', path.join(shots, n + '.png'));
const doc = () => run('osascript', '-e', 'tell application "TextEdit" to get text of document 1'), fresh = () => run('osascript', '-e', 'tell application "TextEdit"', '-e', 'activate', '-e', 'close every document saving no', '-e', 'make new document', '-e', 'end tell');
const keysOf = c => c.split('+');
async function session(lang, body) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'vf-')), log = () => { try { return fs.readFileSync(path.join(data, 'voiceflow.log'), 'utf8'); } catch { return ''; } };
  run('open', '-n', '-a', '/Applications/Voice Flow.app', '--env', 'VF_DATA=' + data, '--env', 'VF_MODELS=' + models, '--env', 'VF_TRACE=1', '--args', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.resolve(__dirname, lang + '.wav')}%noloop`);
  for (let i = 0; i < 150 && !log().includes('speech models ready'); i++) await sleep(400);
  check(lang + ': speech models start', log().includes('speech models ready')); await sleep(4000);
  try { await body({ data, log, db: () => JSON.parse(fs.readFileSync(path.join(data, 'data.json'), 'utf8')) }); } finally { console.log(log().split('\n').filter(l => !/ bar /.test(l)).map(l => '    ' + l.slice(25)).join('\n')); run('osascript', '-e', 'quit app "Voice Flow"'); await sleep(2500); check(lang + ': app quits', run('pgrep', '-f', 'Voice Flow.app/Contents/MacOS').startsWith('ERR')); run('pkill', '-f', 'Voice Flow.app'); }
}
async function dictate(lang, name, press, s) {
  const said = JSON.parse(fs.readFileSync(path.join(__dirname, lang + '.json'), 'utf8')); fresh(); await sleep(1500); run('osascript', '-e', 'set the clipboard to "keep me"');
  await press(said.seconds * 1000 + 900, name); for (let i = 0; i < 60 && !/ done | dictation /.test(s.log()); i++) await sleep(250); await sleep(1500);
  const got = doc(), a = [...T.words(said.text).join('')], b = [...T.words(got).join('')], wrong = 100 * T.distance(a, b) / a.length; shot(name);
  check(name + ' lands in TextEdit', wrong < 25, `${wrong.toFixed(1)}% characters differ | ${got}`); check(name + ': clipboard is given back', run('pbpaste') === 'keep me', run('pbpaste').slice(0, 60)); const h = fs.existsSync(path.join(s.data, 'data.json')) ? s.db().history[0] : null; check(name + ': app recognised', h?.app === 'TextEdit', h?.app);
}
const hold = async (ms, name) => { const k = keysOf(C.DEFAULT.dictate); K.hold(k); await sleep(1500); shot(name + '-bar'); await sleep(ms - 1500); K.release(k); };
const long = async (ms, name) => { const k = keysOf(C.DEFAULT.long); K.hold(k); await sleep(70); K.release(k); await sleep(1500); shot(name + '-bar'); await sleep(ms - 1500); K.hold(k); await sleep(90); K.release(k); };
(async () => {
  // the building blocks first
  K.hold(['ctrl', 'alt']); await sleep(150); const m = sys.keys.mods(); K.release(['ctrl', 'alt']); await sleep(150); check('keys are seen', m.ctrl && m.alt && !m.win && !sys.keys.mods().ctrl, JSON.stringify(m));
  fresh(); await sleep(1500); console.log('front app', JSON.stringify(sys.keys.activeApp()));
  try { const Q = sys.sound.Quiet, f = path.join(os.tmpdir(), 'vf-muted'), q = new Q(f, (...a) => console.log('   sound:', ...a)), before = sys.sound.isMuted(); q.start(); await sleep(200); const during = sys.sound.isMuted(), flag = fs.existsSync(f); q.restore(); await sleep(200); check('speakers go quiet and come back', !before && (during || flag) && !sys.sound.isMuted() && !fs.existsSync(f), JSON.stringify({ before, during, flag })); console.log('other sound playing:', sys.sound.isPlaying()); } catch (e) { console.log('NOTE this Mac has no speakers:', e.message); }
  await session('te', async s => { shot('home'); await dictate('te', 'telugu', hold, s); });
  await session('hi', s => dictate('hi', 'hindi', hold, s));
  await session('en', s => dictate('en', 'english', hold, s));
  await session('en', s => dictate('en', 'long-speaking', long, s));
  console.log(bad ? bad + ' CHECKS FAILED' : 'ALL CHECKS PASSED'); process.exit(bad ? 1 : 0);
})();
