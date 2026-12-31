const { app, ClipboardItem, BrowserWindow, ipcMain, screen, clipboard, Tray, Menu, nativeImage, session, globalShortcut, net, Notification, dialog, systemPreferences, shell } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), { fork } = require('child_process');
const { mac, keys: sys, sound } = require('./src/system'), T = require('./src/text'), { Stream, RATE } = require('./src/stream'), { decide, join, settle, pair, translation } = require('./src/language'), { script } = require('./src/languages'), { Hotkeys } = require('./src/hotkeys'), chords = require('./src/chords'), models = require('./src/models'), { removeTone } = require('./src/tone'), { convert } = require('./src/numbers'), updates = require('./src/updates'), { Lender } = require('./src/clip'), OWN = require('./package.json');

const DIR = require('./src/home').data(), FILE = path.join(DIR, 'data.json');
fs.mkdirSync(DIR, { recursive: true });
app.setPath('userData', path.join(DIR, 'electron'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.exit(0);

const DEFAULTS = {
  settings: { chords: { ...chords.DEFAULT }, language: 'auto', ignorePc: true, sounds: true, cleanup: true, numbers: true, mixed: true, showBar: false, mic: '', startup: false, saveHistory: true, name: '', asked: false, updates: true },
  tones: { personal: 'casual', work: 'formal', email: 'formal', other: 'formal' },
  dictionary: [], snippets: [], notes: [], history: [], totals: { words: 0, seconds: 0, days: {} },
};
let db;
try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); db = { ...DEFAULTS, ...j, settings: { ...DEFAULTS.settings, ...j.settings }, tones: { ...DEFAULTS.tones, ...j.tones } }; }
catch (e) { if (e.code !== 'ENOENT') try { fs.copyFileSync(FILE, FILE + '.broken'); } catch {} db = structuredClone(DEFAULTS); }
if (!('dictate' in db.settings.chords)) db.settings.chords = { dictate: db.settings.chords.en || 'ctrl+win', command: db.settings.chords.command ?? 'ctrl+alt+win' };
delete db.settings.chords.control;
if (!('long' in db.settings.chords)) db.settings.chords.long = Object.values(db.settings.chords).includes('alt+win') ? '' : 'alt+win';
if ((db.v || 0) < 14) { db.settings.showBar = false; db.v = 14; }
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); };

// Test mode: key states come from the test, nothing is typed into other apps.
const DRY = !!process.env.VF_DRY; if (DRY) globalThis.dryKeys = {};
const MODELS = models.dir();
let ready = false; const getting = {}; // getting: downloads under way or stopped by an error, by pack
let needs = { mic: false, typing: false }; // Mac permissions still missing
let main, bar, tray, quitting = false, llmState = 'loading', busy = false, last = '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => { try { fs.appendFileSync(path.join(DIR, 'voiceflow.log'), new Date().toISOString() + ' ' + a.join(' ') + '\n'); } catch {} };

// ---- model processes -------------------------------------------------------
function worker(start, onEvent) {
  let child, n = 0; const wait = new Map();
  const drop = why => { for (const w of wait.values()) { clearTimeout(w.t); w.no(new Error(why)); } wait.clear(); };
  const up = () => {
    const c = child = start();
    child.on('message', m => { const w = wait.get(m.id); if (!w) return onEvent?.(m); wait.delete(m.id); clearTimeout(w.t); m.error ? w.no(new Error(m.error)) : w.ok(m.result); });
    child.stderr?.on('data', d => log('worker', String(d).slice(0, 300)));
    child.on('exit', code => { if (child !== c) return; child = null; onEvent?.({ failed: 'stopped with code ' + code }); drop('The speech engine stopped (' + code + ')'); });
  };
  // end: stops it for good until the next question. Resolves once its files are free.
  const end = () => new Promise(ok => { const c = child; child = null; drop('Changed, please say that again'); if (!c) return ok(); c.once('exit', ok); c.kill(); });
  return { up, end, stop: () => child?.kill(), ask: (m, ms) => new Promise((ok, no) => { if (!child) up(); const id = ++n; wait.set(id, { ok, no, t: setTimeout(() => { wait.delete(id); no(new Error('Timed out')); }, ms) }); child.send({ ...m, id }); }) };
}
const forkOpt = { env: { ...process.env, VF_MODELS: MODELS }, serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true };
const asr = Object.fromEntries(['en', 'indic'].map(r => [r, worker(() => fork(path.join(__dirname, 'src/asr.js'), [r], forkOpt))]));
const llm = worker(() => {
  // The text engine cannot open very long Windows paths, so give it a short alias when needed.
  let root = __dirname, flags = [];
  if (!mac && root.length > 110) {
    const link = path.join(os.tmpdir(), 'voiceflow-app');
    fs.mkdirSync(path.dirname(link), { recursive: true });
    try { if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link); } catch {}
    fs.symlinkSync(root, link, 'junction'); root = link; flags = ['--preserve-symlinks', '--preserve-symlinks-main'];
  }
  const file = models.of(models.writer(MODELS))[0].to;
  return fork(path.join(root, 'src/llm.mjs'), [path.join(MODELS.startsWith(__dirname) ? root + MODELS.slice(__dirname.length) : MODELS, file)], { ...forkOpt, execArgv: flags, cwd: root });
}, m => { if (m.ready) { llmState = m.ready; log('text model', m.ready); } if (m.failed && !quitting) { llmState = 'off'; log('llm failed', m.failed); } push(); });

const nmt = worker(() => fork(path.join(__dirname, 'src/nmt.js'), [path.join(MODELS, 'translate')], forkOpt));

// ---- windows ---------------------------------------------------------------
const web = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false };
function icon(size = 32, dark = false) {
  const b = Buffer.alloc(size * size * 4), hs = [.34, .72, .5, .88, .42];
  hs.forEach((h, i) => { const x0 = Math.round(size * (.08 + i * .18)), w = Math.round(size * .11); for (let x = x0; x < x0 + w; x++) for (let y = Math.round(size * (1 - h) / 2); y < size * (1 + h) / 2; y++) { const p = (y * size + x) * 4; b[p] = dark ? 0 : 58; b[p + 1] = dark ? 0 : 110; b[p + 2] = dark ? 0 : 232; b[p + 3] = 255; } });
  const img = nativeImage.createFromBitmap(b, { width: size, height: size, scaleFactor: dark ? 2 : 1 }); if (dark) img.setTemplateImage(true); return img; // Mac menu bar icons follow light and dark
}
function createMain() {
  main = new BrowserWindow({ width: 1120, height: 760, minWidth: 860, minHeight: 560, show: false, title: 'Voice Flow', ...(mac ? {} : { icon: path.join(__dirname, 'build/voiceflow.ico') }), backgroundColor: '#f6f4ee', titleBarStyle: 'hidden', ...(mac ? { trafficLightPosition: { x: 14, y: 13 } } : { titleBarOverlay: { color: '#f6f4ee', symbolColor: '#3a3833', height: 38 } }), webPreferences: web });
  main.loadFile(path.join(__dirname, 'ui/index.html'));
  main.once('ready-to-show', () => { if (process.argv.includes('--inactive')) main.showInactive(); else if (!hidden()) main.show(); });
  main.on('close', e => { if (!quitting) { e.preventDefault(); main.hide(); } });
}
// Started quietly at sign-in?
const hidden = () => process.argv.includes('--hidden') || mac && app.getLoginItemSettings().wasOpenedAtLogin;
const BW = 460, BH = 96;
function placeBar() { const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea; bar.setBounds({ x: Math.round(a.x + (a.width - BW) / 2), y: a.y + a.height - BH - 6, width: BW, height: BH }); }
function createBar() {
  bar = new BrowserWindow({ width: BW, height: BH, show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, ...(mac ? { type: 'panel' } : {}), title: 'Voice Flow bar', webPreferences: web });
  bar.setAlwaysOnTop(true, 'screen-saver'); if (mac) bar.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); bar.setIgnoreMouseEvents(true); if (DRY) bar.setOpacity(0); placeBar(); // tests stay out of the user's way
  bar.loadFile(path.join(__dirname, 'ui/bar.html')); bar.webContents.on('did-finish-load', () => { bar.showInactive(); setBar('idle'); });
}
let barTimer;
function setBar(state, extra = {}) {
  if (process.env.VF_TRACE) log('bar', state, extra.text ? '"' + extra.text.slice(0, 50) + '"' : '');
  clearTimeout(barTimer); bar.webContents.send('bar', { state, show: db.settings.showBar, mic: db.settings.mic, ...extra });
  bar.setIgnoreMouseEvents(DRY || state !== 'locked');
  if (state === 'note') barTimer = setTimeout(() => setBar('idle'), 3200);
}
const view = () => ({ labels: Object.fromEntries(Object.entries(db.settings.chords).map(([k, c]) => [k, c ? chords.label(c) : ''])), settings: db.settings, tones: db.tones, dictionary: db.dictionary, snippets: db.snippets, notes: db.notes, history: db.history.filter(x => x.mode !== 'control'), totals: db.totals, packs: packs(), better: models.have(MODELS, 'better'), ready, needs, llm: llmState, version: OWN.version, update: update && { ...update, proof: undefined } });
// What can be added, how big it is, and how far a download is.
const packs = () => Object.fromEntries(models.PACKS.map(p => [p, { size: models.size(p), have: models.have(MODELS, p) || models.old(MODELS) && (p === 'te' || p === 'hi'), keep: models.old(MODELS) && (p === 'te' || p === 'hi'), ...getting[p] }]));
const push = () => main && !main.isDestroyed() && main.webContents.send('state', view());

// ---- updates: only the app's own code, under 1 MB -------------------------
let update = null; const DATA = require('./src/home').data(), web1 = (u, o) => net.fetch(u, o);
async function lookForUpdate() {
  if (!db.settings.updates || update?.step || !app.isPackaged && !process.env.VF_UPDATES) return;
  try {
    const u = await updates.check(OWN, web1); if (!u) { if (update) { update = null; push(); } return; } const known = update?.version === u.version; update = { ...u, later: known && update.later }; push(); if (known) return; log('update found', u.version, u.full ? 'full' : 'small');
    if (!DRY && Notification.isSupported() && db.told !== u.version) { db.told = u.version; save(); const n = new Notification({ title: 'Voice Flow ' + u.version + ' is here', body: u.notes || 'Open Voice Flow to update.' }); n.on('click', () => show()); n.show(); }
  } catch (e) { log('update check', e.message); }
}
ipcMain.handle('update', async (e, act) => {
  if (!own(e) || !update || update.step) return; if (act === 'later') { update.later = true; return push(); }
  if (update.full) return shell.openExternal(updates.HOME); update.step = 'Downloading'; update.done = 0; delete update.error; push();
  try {
    await updates.fetchUpdate(update, DATA, web1, n => { update.done = n; push(); }); update.step = 'Restarting'; push(); log('update ready', update.version); while (busy || live || lender.lent || Object.values(getting).some(g => g.job)) await sleep(300);
    quitting = true; app.relaunch({ args: process.argv.slice(1).filter(a => a !== '--hidden') }); app.quit();
  } catch (x) { log('update', x.message); update.step = ''; update.error = /ERR_|fetch|network/i.test(x.message) ? 'No internet connection. Check it and try again.' : x.message; push(); }
});
// ---- dictation -------------------------------------------------------------
let target = null;
const neutral = () => { if (!DRY) sys.neutralKey(); };
const keys = new Hotkeys(db.settings.chords);
// A shortcut with an ordinary key (Ctrl+Space) is claimed from Windows, so it never types into the app in front.
let chordKeys = []; // [name, virtual key] of the ordinary keys in use
function claim(c) { const a = c && chords.accelerator(c); if (!a || DRY) return true; try { return globalShortcut.isRegistered(a) || globalShortcut.register(a, () => {}); } catch { return false; } }
function useChords() {
  const all = Object.values(db.settings.chords).filter(Boolean); globalShortcut.unregisterAll(); globalShortcut.register('Alt+Shift+Z', () => { if (last && !busy) paste(last); });
  for (const c of all) if (!claim(c)) log('shortcut in use elsewhere', c); chordKeys = [...new Set(all.map(c => chords.split(c).key).filter(Boolean))].map(k => [k, chords.KEYS[k][0]]); keys.reset(); keys.setChords(db.settings.chords);
}
// Press your own keys: watch the keyboard until everything is let go.
let recording = null;
function record() {
  recording?.({ cancelled: true }); globalShortcut.unregisterAll(); keys.reset(); for (const a of ['Alt+Space', 'Control+Space', 'Control+Shift+Space', 'Alt+Shift+Space', 'Control+Alt+Space']) try { globalShortcut.register(a, () => {}); } catch {}
  return new Promise(done => {
    let best = [], since = Date.now(), dead = false; const stop = r => { clearInterval(t); recording = null; globalShortcut.unregisterAll(); done(r); }; recording = stop;
    const t = setInterval(() => {
      const m = sys.mods(), names = [...chords.MODS.filter(x => m[x]), ...Object.keys(chords.KEYS).filter(k => sys.down(chords.KEYS[k][0]))]; if (sys.down(sys.VK.esc) || !main.isFocused() && !names.length && !best.length) return stop({ cancelled: true });
      if (names.length && !m.win === false) { if (!dead) { dead = true; sys.neutralKey(); } }
      if (names.length > best.length) { best = names; main.webContents.send('recording', chords.label(chords.make(best, best.find(k => !chords.MODS.includes(k)) || ''))); }
      if (!names.length && best.length) { const plain = best.filter(k => !chords.MODS.includes(k)); return stop(plain.length > 1 ? { error: `Use only one key besides ${chords.MODS.map(chords.label).join(', ')}` } : { chord: chords.make(best, plain[0] || '') }); }
      if (Date.now() - since > 15000) stop({ cancelled: true });
    }, 12);
  });
}
keys.on('arm', () => { if (db.settings.ignorePc && !db.settings.sounds) quiet.start(); listen(); bar.webContents.send('mic', { on: true, mic: db.settings.mic }); });
keys.on('disarm', () => { hush(); live = null; bar.webContents.send('mic', { on: false }); });
keys.on('start', mode => { neutral(); target = sys.activeApp(); placeBar(); setBar('recording', { mode });
  if (!db.settings.sounds) return;
  const noisy = db.settings.ignorePc && sound.isPlaying(); chime('start');
  // If a video was playing, what the mic heard before the PC went quiet is thrown away.
  if (noisy) live = null;
  if (db.settings.ignorePc) muteTimer = setTimeout(() => { quiet.start(); if (noisy) listen(); }, 290);
});
keys.on('mode', mode => { neutral(); setBar('recording', { mode }); });
let free = false; // speaking without holding: the text goes wherever the cursor is at the end
keys.on('lock', () => { free = true; setBar('locked', { mode: keys.mode }); });
keys.on('cancel', mode => { const lost = live, long = free; free = false; hush(); live = null; if (long && lost && lost.samples > RATE * 5) rescue(lost, mode); neutral(); bar.webContents.send('mic', { on: false }); setBar('idle'); });
keys.on('stop', async mode => {
  neutral(); setBar('working', { mode });
  const mine = live, t0 = Date.now(); live = null; if (free) target = sys.activeApp(); free = false;
  try { try { await capture(mine); } finally { hush(); chime('end'); } await handle(mode, mine, target, t0); }
  catch (e) { log('dictation', e.stack || e); setBar('note', { text: e.message }); }
});
// English is fast and punctuates whole sentences, so it gets longer pieces.
const { EN, INDIC } = Stream;
// Audio arrives in small chunks and is transcribed as it comes in.
const quiet = new sound.Quiet(path.join(DIR, 'muted'), log);
const chime = kind => { if (db.settings.sounds) bar.webContents.send('chime', kind); };
// With sounds on, the start tone plays first and the PC goes quiet right after it.
let muteTimer; const hush = () => { clearTimeout(muteTimer); quiet.restore(); };
let live = null, taking = null, lastLang = '';
const spoken = () => models.speaks(MODELS).length ? db.settings.language : 'en';
function listen() {
  const lang = spoken(), s = { samples: 0, peak: 0, streams: {} };
  const make = (r, o) => { s.streams[r] = new Stream((samples, at) => asr[r].ask({ samples, at, last: lastLang }, 120000), o); };
  if (lang !== 'indic') make('en', EN);
  if (lang !== 'en') make('indic', INDIC);
  if (!s.streams.en) make('en', EN); // spoken edit instructions are always English
  if (lang === 'auto') pair(s.streams.en, s.streams.indic, lastLang, l => { if (live === s) bar.webContents.send('guess', l); }, habit());
  s.pair = lang === 'auto'; live = s;
}
const add = (s, x) => { if (db.settings.sounds && s.samples < RATE) removeTone(x); s.samples += x.length; for (const v of x) if (v > s.peak) s.peak = v; for (const k in s.streams) s.streams[k].push(x); };
ipcMain.on('pcm', (e, b) => { const s = taking?.s || live; if (s && e.sender === bar.webContents) add(s, new Float32Array(b)); });
const capture = s => new Promise((ok, no) => { const t = setTimeout(() => { taking = null; no(new Error('No sound from the microphone')); }, 4000); taking = { s, end: r => { clearTimeout(t); taking = null; r.error ? no(new Error(r.error)) : ok(); } }; bar.webContents.send('mic', { on: false, take: true }); });
ipcMain.on('mic-lost', (e, why) => { if (e.sender === bar.webContents) log('microphone stopped', String(why).slice(0, 200)); });
ipcMain.on('audio-end', (e, r) => { if (e.sender === bar.webContents) taking?.end(r); });
// A small lean towards the languages this person actually uses.
const habit = () => { const h = db.history.filter(x => x.mode === 'dictate').slice(0, 30); return h.length < 5 ? 0 : 0.06 * (h.filter(x => x.lang === 'en').length / h.length - 0.5); };
async function transcribe(s, mode) {
  if (mode === 'dictate' && s.streams.indic) { const t = await translation(s.streams.en, s.streams.indic).catch(e => { log('translation', e.message); return null; }); if (t?.parts.length) return translate(t.parts); }
  const want = mode !== 'dictate' || !s.streams.indic ? 'en' : !s.pair ? 'indic' : 'auto';
  if (want === 'auto') return settle(s.streams.en, s.streams.indic, lastLang, habit(), db.settings.mixed);
  s.streams[want].release(); // it may have been paused while guessing the language
  const p = await s.streams[want].finish(), lang = want === 'en' ? 'en' : decide([], p).lang;
  return { lang, margin: 0, raw: join(p, lang), alt: Promise.resolve('') };
}
// Everything after "translate this to English" comes out in English, whatever language it was said in.
async function translate(parts) {
  const said = parts.map(p => p.text).join(' '); if (parts.every(p => p.lang === 'en')) return { lang: 'en', margin: 0, raw: said, said, translated: true, alt: Promise.resolve('') };
  if (!models.have(MODELS, 'translate')) throw new Error('Add “Translate to English” in Settings first');
  const out = await nmt.ask({ parts }, 60000); return { lang: 'en', margin: 0, raw: out.join(' '), said, translated: true, alt: Promise.resolve(said) };
}
ipcMain.on('bar-action', (e, a) => { if (e.sender !== bar.webContents) return; log('bar button', a); if (keys.state === 'locked' || keys.state === 'locking') { const m = keys.mode; keys.reset(); keys.emit(a === 'done' ? 'stop' : 'cancel', m); } });

async function polish(raw, lang, app, translated) {
  if (translated) raw = T.sentenceCase(raw);
  let s = T.applyDictionary(lang === 'en' ? T.removeFillers(raw) : raw, db.dictionary);
  const whole = T.exactSnippet(s, db.snippets); if (whole) return whole.text;
  // Grammar and wording, English only.
  // Telugu and Hindi skip it: in testing the text model translated Telugu to English and altered Hindi.
  if (db.settings.cleanup && lang === 'en' && (llmState === 'gpu' ? T.count(raw) >= 3 : llmState === 'cpu' && raw.length < 700 && T.needsCleanup(raw))) { // without a graphics chip it is too slow to run every time
    // A long dictation is corrected a few sentences at a time; a part that fails keeps its own words.
    const out = []; const until = Date.now() + 30000;
    for (const part of T.chunks(raw, 500)) {
      let fixed = T.removeFillers(part); try { if (Date.now() < until) { const r = await llm.ask({ kind: 'polish', text: part, dictionary: db.dictionary.map(d => d.word) }, 12000); if (T.acceptCleanup(part, r, lang) && (!translated || T.faithful(part, r))) fixed = r; else log('cleanup rejected'); } } catch (e) { log('cleanup', e.message); }
      out.push(fixed);
    }
    s = T.applyDictionary(out.join(' '), db.dictionary);
  }
  if (db.settings.numbers) s = convert(s, lang); if (db.settings.numbers && lang !== 'en') for (const l of ['hi', 'te', 'en']) if (l !== lang && (l === 'en' ? /[a-z]/i : l === 'hi' ? /[\u0905-\u0939]/ : /[\u0c05-\u0c39]/).test(s)) s = convert(s, l);
  const tone = db.tones[T.category(app || { exe: '', title: '' })];
  return T.inlineSnippets(T.applyTone(T.finish(s, lang === 'en' ? 'en' : script(s.slice(-15), 'en')), tone), db.snippets);
}
async function released() { for (let i = 0; i < 150; i++) { const m = sys.mods(); if (!m.ctrl && !m.alt && !m.shift && !m.win && !chordKeys.some(([, vk]) => sys.down(vk))) return true; await sleep(20); } return false; }
// Keep a full copy of the clipboard (text, formatting, images) so dictating never loses it.
async function snapshot() {
  try {
    const out = [];
    for (const item of await clipboard.read()) { const data = {}; for (const t of item.types) try { data[t] = await item.getType(t); } catch {} if (Object.keys(data).length) out.push(new ClipboardItem(data)); }
    return out;
  } catch (e) { log('clipboard copy', e.message); const t = await clipboard.readText().catch(() => ''); return t ? [t] : []; }
}
async function restore(keep) {
  try { if (!keep.length) return clipboard.clear(); typeof keep[0] === 'string' ? await clipboard.writeText(keep[0]) : await clipboard.write(keep); }
  catch (e) { log('clipboard restore', e.message); }
}
const lender = new Lender({ read: () => clipboard.readText(), snapshot, restore });
const PASTE = mac ? 'Command+V' : 'Ctrl+V';
async function paste(text, where) {
  if (DRY) return true;
  if (needs.typing) { await clipboard.writeText(text); setBar('note', { text: `Text copied, press ${PASTE}. Allow typing in Voice Flow` }); return false; }
  const free = await released(), now = sys.activeApp();
  if (!free || sys.moved(where, now)) { await clipboard.writeText(text); setBar('note', { text: free ? `Window changed. Text copied, press ${PASTE}` : `Text copied, press ${PASTE}` }); return false; }
  const keep = await lender.borrow(); await clipboard.writeText(text); await sleep(15); sys.ctrlV(); lender.giveBack(text, keep); await sleep(450);
  return true;
}
async function selection() {
  if (needs.typing) throw new Error('Allow typing in Voice Flow first');
  await released(); const keep = await lender.borrow(); clipboard.clear(); sys.ctrlC();
  let s = ''; for (let i = 0; i < 12 && !s; i++) { await sleep(30); s = await clipboard.readText().catch(() => ''); }
  await restore(keep); return s;
}
// A long dictation cancelled by accident is kept on the Home page, not pasted.
async function rescue(s, mode) {
  if (mode === 'command' || !db.settings.saveHistory) return; try { const r = await transcribe(s, mode); if (!r.raw) return; const text = await polish(r.raw, r.lang, null); db.history.unshift({ id: Date.now(), mode, lang: r.lang, raw: r.raw, text, alt: '', app: '', words: T.count(text) }); save(); push(); setBar('note', { text: 'Cancelled. Your words are saved on the Home page' }); } catch (e) { log('rescue', e.message); }
}
async function handle(mode, s, where, t0) {
  if (busy) throw new Error('Still working on the last one'); busy = true;
  try {
    const seconds = s.samples / RATE;
    if (seconds < .3 || s.peak < .0015) { setBar('note', { text: "Didn't hear anything. Check your microphone" }); return ''; }
    const [picked, { lang, margin, raw, alt, said, translated }] = [mode === 'command' ? await selection() : '', await transcribe(s, mode)], t1 = Date.now();
    if (!raw) { setBar('note', { text: "Didn't catch that" }); return ''; }
    if (mode !== 'command') lastLang = lang;
    let text;
    if (mode === 'command') {
      if (!['gpu', 'cpu', 'none'].includes(llmState)) throw new Error('The text model is still loading');
      if (picked.length > 6000) throw new Error('That selection is too long to edit');
      const cmd = script(picked, '') && T.asksEnglish(raw); // translating selected text is a job for the translation model
      if (!cmd && !models.have(MODELS, 'edit')) throw new Error('Add “Edit by voice” in Settings first');
      text = cmd ? await polish((await translate(T.sentences(picked).map(x => ({ text: x, lang: script(x, 'en') })))).raw, 'en', where, true) : await llm.ask({ kind: 'edit', instruction: raw, text: picked }, 90000);
      if (!text) throw new Error('No result, your text is unchanged');
    } else text = await polish(raw, lang, where, translated);
    last = text; const t2 = Date.now(); const ok = await paste(text, where);
    log('done', translated ? 'translate' : mode, lang, 'margin', margin.toFixed(2), 'audio', seconds.toFixed(1) + 's', 'speech', t1 - t0 + 'ms', 'ready', t2 - t0 + 'ms');
    const words = T.count(mode === 'command' ? raw : text), day = new Date().toLocaleDateString('en-CA');
    db.totals.words += words; db.totals.seconds += seconds; db.totals.days[day] = (db.totals.days[day] || 0) + words;
    if (db.settings.saveHistory) { const item = { id: Date.now(), mode, lang, raw: translated ? said : raw, text, alt: '', app: (where?.exe || '').replace(/\.exe$/, ''), words }; db.history.unshift(item); if (mode !== 'command') alt.then(a => { if (a) { item.alt = a; save(); push(); } }); db.history.length = Math.min(db.history.length, 1000); }
    save(); push(); if (ok) setBar('idle'); return text;
  } finally { busy = false; }
}

// ---- interface calls -------------------------------------------------------
function own(e) { return e.sender === main?.webContents; }
const LIMITS = { dictionary: ['word', 'heard'], snippets: ['trigger', 'text'], notes: ['text'] };
ipcMain.handle('state', e => own(e) ? view() : null);
ipcMain.handle('settings', (e, p) => {
  if (!own(e)) return;
  for (const k of Object.keys(p)) if (k in DEFAULTS.settings) db.settings[k] = p[k];
  if (p.chords) useChords();
  if ('startup' in p) startup();
  save(); setBar('idle'); push();
});
// Set a shortcut from the keys the person presses, or turn it off.
ipcMain.handle('shortcut', async (e, mode, act) => {
  if (!own(e) || !(mode in DEFAULTS.settings.chords)) return; const C = db.settings.chords; if (act === 'cancel') return recording?.({ cancelled: true }); if (act === 'off') { C[mode] = ''; useChords(); save(); push(); return {}; }
  if (act === 'default') { const c = DEFAULTS.settings.chords[mode]; for (const o in C) if (o !== mode && C[o] === c) C[o] = ''; C[mode] = c; useChords(); save(); push(); return {}; }
  const r = await record(); try {
    if (r.cancelled) return {}; if (r.error) return r; const c = r.chord, bad = chords.problem(c); if (bad) return { error: bad }; const twin = Object.keys(C).find(o => o !== mode && C[o] === c); if (twin) return { error: chords.label(c) + ' is already your other shortcut' };
    if (!claim(c)) return { error: `${chords.label(c)} is used by ${mac ? 'your Mac' : 'Windows'} or another app. Pick another` }; C[mode] = c; save(); return { chord: c };
  } finally { useChords(); push(); }
});
ipcMain.handle('tone', (e, cat, tone) => { if (own(e) && cat in db.tones) { db.tones[cat] = tone; save(); push(); } });
ipcMain.handle('put', (e, list, item) => { if (!own(e) || !LIMITS[list]) return; const clean = { id: item.id || Date.now(), at: Date.now() }; for (const k of LIMITS[list]) clean[k] = String(item[k] || '').slice(0, 20000); const i = db[list].findIndex(x => x.id === clean.id); i < 0 ? db[list].unshift(clean) : db[list][i] = clean; save(); push(); return clean.id; });
ipcMain.handle('remove', (e, list, id) => { if (own(e) && (LIMITS[list] || list === 'history')) { db[list] = id === 'all' ? [] : db[list].filter(x => x.id !== id); save(); push(); } });
ipcMain.handle('swap', async (e, id) => { const x = own(e) && db.history.find(h => h.id === id); if (!x || !x.alt) return; [x.text, x.alt] = [x.alt, x.text]; x.raw = x.text; x.lang = T.script(x.text) === 'latin' ? 'en' : T.script(x.text); await clipboard.writeText(x.text); save(); push(); });
ipcMain.handle('copy', (e, s) => own(e) && clipboard.writeText(String(s)));

const startup = () => app.setLoginItemSettings(mac ? { openAtLogin: !!db.settings.startup } : { openAtLogin: !!db.settings.startup, path: process.execPath, args: [...(app.isPackaged ? [] : [`"${__dirname}"`]), '--hidden'] });
const show = () => { main.show(); main.focus(); };
app.on('second-instance', show); app.on('activate', show); // a click on the Dock icon
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { quiet.restore(); globalShortcut.unregisterAll(); asr.en.stop(); asr.indic.stop(); llm.stop(); nmt.stop(); });
app.on('window-all-closed', () => {});
app.on('web-contents-created', (_, c) => { c.setWindowOpenHandler(() => ({ action: 'deny' })); c.on('will-navigate', e => e.preventDefault()); });
app.whenReady().then(async () => {
  if (mac && await moved()) return;
  // A Mac needs its menu for Copy, Paste and Quit to work inside the app.
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null); if (app.isPackaged && !mac) { // only the installed app registers with Windows, never a test run
    app.setAppUserModelId('Voice Flow'); if (!process.env.VF_DATA) { app.setLoginItemSettings({ openAtLogin: false, name: 'Vaani' }); if (db.settings.startup) startup(); for (const old of ['voice', 'lid']) if (!MODELS.startsWith(__dirname)) fs.rmSync(path.join(MODELS, old), { recursive: true, force: true }); } // files from earlier versions
  }
  const mine = u => (u || '').startsWith('file://');
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(p === 'media' && mine(w.getURL())));
  session.defaultSession.setPermissionCheckHandler((_, p, o) => p === 'media' && mine(o));
  createBar(); createMain(); if (mac) { sound.ownProcesses(() => app.getAppMetrics().map(m => m.pid)); watchPermissions(); }
  tray = new Tray(mac ? icon(32, true) : icon(16)); tray.setToolTip('Voice Flow'); if (!mac) tray.on('click', show);
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Voice Flow', click: show }, { label: 'Copy last dictation', click: () => last && clipboard.writeText(last) }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
  useChords();
  setInterval(() => {
    if (DRY) { const k = globalThis.dryKeys; if (!busy && ready) keys.tick({ mods: k, space: !!k.space, esc: !!k.esc, other: false }, Date.now()); return; }
    const mods = sys.mods(), hit = chordKeys.find(([, vk]) => sys.down(vk)), any = mods.ctrl || mods.alt || mods.shift || mods.win || hit, active = keys.state !== 'idle';
    if (busy || !ready || recording) return;
    keys.tick({ mods, key: hit?.[0] || '', space: active && sys.down(sys.VK.space), esc: active && sys.down(sys.VK.esc), other: (any || active) && sys.otherKeyDown(hit ? [hit[1]] : []) }, Date.now());
  }, 12);
  screen.on('display-metrics-changed', placeBar);
  models.tidy(MODELS); engines();
});
// ---- Mac only --------------------------------------------------------------
// macOS asks the person before an app may use the microphone or type into other apps.
async function moved() {
  if (!app.isPackaged || DRY || process.env.VF_DATA || app.isInApplicationsFolder()) return false;
  const { response } = await dialog.showMessageBox({ message: 'Move Voice Flow to Applications?', detail: 'It has to be in the Applications folder to work properly.', buttons: ['Move and open', 'Quit'], defaultId: 0, cancelId: 1 });
  try { if (response === 0 && app.moveToApplicationsFolder()) return true; } catch (e) { log('move', e.message); }
  if (response === 0) await dialog.showMessageBox({ message: 'Could not move Voice Flow', detail: 'Drag Voice Flow into the Applications folder yourself, then open it from there.' });
  app.exit(0); return true;
}
function watchPermissions() {
  const look = () => {
    const now = { mic: systemPreferences.getMediaAccessStatus('microphone') !== 'granted', typing: !systemPreferences.isTrustedAccessibilityClient(false) };
    if (now.mic !== needs.mic || now.typing !== needs.typing) { needs = now; push(); }
  };
  look(); setInterval(look, 1500);
}
const PRIVACY = 'x-apple.systempreferences:com.apple.preference.security?Privacy_';
ipcMain.handle('allow', async (e, what) => {
  if (!own(e) || !mac) return;
  if (what === 'mic') { if (systemPreferences.getMediaAccessStatus('microphone') === 'not-determined') await systemPreferences.askForMediaAccess('microphone'); else shell.openExternal(PRIVACY + 'Microphone'); }
  if (what === 'typing') { systemPreferences.isTrustedAccessibilityClient(true); shell.openExternal(PRIVACY + 'Accessibility'); }
});

async function engines() {
  writer(); await Promise.all(['en', ...(models.speaks(MODELS).length ? ['indic'] : [])].map(r => asr[r].ask({}, 90000).catch(e => log('load', r, e.message))));
  ready = true; push(); log('speech models ready', OWN.version); translator(); setTimeout(() => { try { updates.started(DATA); } catch (e) { log('update', e.message); } lookForUpdate(); }, process.env.VF_UPDATES ? 1500 : 12000); setInterval(lookForUpdate, 6 * 3600e3);
}
function writer() { if (models.writer(MODELS)) { llmState = 'loading'; llm.up(); } else llmState = 'none'; push(); }
// Loaded ahead of time only where there is plenty of memory; elsewhere the first translation loads it.
function translator() { if (os.totalmem() > 12e9 && models.have(MODELS, 'translate')) nmt.ask({}, 90000).then(() => log('translation ready'), e => log('translation', e.message)); }
// After something was added or removed, the engine that uses it starts again.
async function changed(pack) {
  if (pack === 'te' || pack === 'hi') { live = null; await asr.indic.end(); if (models.speaks(MODELS).length) await asr.indic.ask({}, 90000); }
  if (pack === 'better') { live = null; await asr.en.end(); await asr.en.ask({}, 90000); }
  if (pack === 'translate') translator(); if (pack === 'write' || pack === 'edit') { await llm.end(); writer(); }
}
const engineOf = { te: () => asr.indic, hi: () => asr.indic, better: () => asr.en, translate: () => nmt, write: () => llm, edit: () => llm };
let queue = Promise.resolve();
// act: get, stop or remove.
ipcMain.handle('pack', (e, p, act) => {
  if (!own(e) || !models.PACKS.includes(p)) return; const g = getting[p];
  if (act === 'stop') { g?.job?.abort(); return; }
  if (act === 'get') { if (g?.job || models.have(MODELS, p)) return; const job = new AbortController(), total = models.size(p); Object.defineProperty(getting[p] = { step: 'Waiting', done: 0, total }, 'job', { value: job, configurable: true }); }
  else if (act !== 'remove' || g?.job) return;
  push(); queue = queue.then(() => act === 'get' ? fetchPack(p) : removePack(p)).catch(x => log('pack', p, x.message)).finally(push); return queue;
});
async function idle() { while (busy || live) await sleep(200); }
async function fetchPack(p) {
  const g = getting[p]; let at = 0;
  try {
    if (g.job.signal.aborted) throw new Error('stopped');
    await models.download(MODELS, p, s => { Object.assign(g, s); if (Date.now() - at > 200) { at = Date.now(); push(); } }, { signal: g.job.signal, get: (u, o) => net.fetch(u, o) });
    g.step = 'Starting'; push(); await idle(); delete getting[p]; await changed(p); log('added', p);
  } catch (x) { const stopped = g.job.signal.aborted; if (!stopped) log('download', p, x.message); if (stopped) delete getting[p]; else getting[p] = { error: /ERR_|fetch|network/i.test(x.message) ? 'No internet connection. Check it and try again.' : x.message }; }
}
async function removePack(p) { await idle(); await engineOf[p]().end(); models.remove(MODELS, p); await changed(p); log('removed', p); }
