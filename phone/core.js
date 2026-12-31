// The brain of the phone app. Runs in a hidden page and uses the same language rules as the PC app (src/). Native gives it sound, engines and storage.
const T = require('../src/text'), { Stream, RATE } = require('../src/stream'), { settle, pair, translation, join } = require('../src/language'), { script, which, stop } = require('../src/languages');
const { convert } = require('../src/numbers'), { words } = require('../src/words'), { prompt } = require('../src/prompts'), { prepare, tidyEnglish, oneByOne, TAG_ID } = require('../src/nmt-text'), MODELS = require('../src/packs').filter(f => f.only !== 'pc');
const N = window.Native, log = (...a) => N.log(a.join(' '));

// ---- calls into native: each gets a number, the answer comes back through done() ----
let seq = 0; const waiting = new Map();
const call = (what, args = {}) => new Promise((ok, no) => { waiting.set(++seq, { ok, no }); N.call(seq, what, JSON.stringify(args)); });
const done = (id, result, error) => { const w = waiting.get(id); waiting.delete(id); if (w) error ? w.no(new Error(error)) : w.ok(result); };

const DEFAULTS = {
  settings: { languages: { en: true, te: true, hi: true }, sounds: true, ignorePc: true, cleanup: true, numbers: true, mixed: true, always: false, saveHistory: true, asked: false, updates: true },
  tones: { personal: 'casual', work: 'formal', email: 'formal', other: 'formal' }, dictionary: [], snippets: [], notes: [], history: [], totals: { words: 0, seconds: 0, days: {} },
};
let db; try { const j = JSON.parse(N.load() || '{}'); db = { ...DEFAULTS, ...j, settings: { ...DEFAULTS.settings, ...j.settings, languages: { ...DEFAULTS.settings.languages, ...j.settings?.languages } }, tones: { ...DEFAULTS.tones, ...j.tones } }; } catch { db = structuredClone(DEFAULTS); }
const save = () => N.save(JSON.stringify(db));
let phone = { memory: 0, mic: false, typing: false, missing: null, english: false, version: '' }, busy = false, lastLang = '';
const getting = {}, of = p => MODELS.filter(f => f.pack === p), PACKS = [...new Set(MODELS.map(f => f.pack))], size = l => l.reduce((s, f) => s + f.size, 0);
const missing = p => of(p).filter(f => !phone.missing || phone.missing.includes(f.to)), have = p => !missing(p).length;
// A language counts when its voice is here and it is not switched off. English comes with the app.
const L = () => { const s = db.settings.languages, l = { te: s.te && have('te'), hi: s.hi && have('hi') }; return { ...l, en: s.en || !l.te && !l.hi }; }, spoken = () => ['te', 'hi'].filter(l => L()[l]);
const canWrite = () => !phone.memory || phone.memory >= 3e9; // grammar needs a phone with enough memory
const ready = () => !!phone.english;
const packs = () => Object.fromEntries(PACKS.map(p => [p, { size: size(of(p)), have: have(p), ...getting[p] }]));
const view = () => ({ labels: { dictate: '', long: '', command: '' }, settings: db.settings, tones: db.tones, dictionary: db.dictionary, snippets: db.snippets, notes: db.notes, history: db.history, totals: db.totals, packs: packs(), ready: ready(), llm: 'cpu', needs: { mic: !phone.mic, typing: !phone.typing }, canWrite: canWrite(), floating: !!phone.floating, version: phone.version, update });
const push = () => N.emit('state', JSON.stringify(view()));

// ---- updates: only pages and rules, well under 1 MB ----
let checked = 0, update = null;
async function lookForUpdate() {
  if (!db.settings.updates || update?.step || Date.now() - checked < 3 * 3600e3) return; checked = Date.now();
  try { const u = await call('check'); update = u && { ...u, later: update?.version === u.version && update.later }; if (u) log('update found', u.version, u.full ? 'full' : 'small'); push(); } catch (e) { checked = 0; log('update check', e.message); }
}
async function getUpdate(act) {
  if (!update || update.step) return; if (act === 'later') { update.later = true; return push(); } if (update.full) return call('open');
  update.step = 'Downloading'; update.done = 0; delete update.error; push();
  try { await call('update', update); update.step = 'Restarting'; push(); while (busy || live || now) await new Promise(r => setTimeout(r, 300)); N.restart(); } catch (e) { update.step = ''; update.error = /resolve host|connect|timeout/i.test(e.message) ? 'No internet connection. Check it and try again.' : e.message; push(); }
}
const updating = n => { if (update) { update.done = n; push(); } };
// ---- hearing ------------------------------------------------------------------
const heard = (role, r) => words(r, role === 'en', role === 'en' ? (r.lead || 0) / RATE : 0, .65); // the small English model sounds less sure than the PC's
async function speech(role, a, b) { const lead = role === 'en' && b - a < RATE ? 3200 : 0; return heard(role, { ...JSON.parse(await call('speech', { role, from: a, to: b, lead, tail: 4800 })), lead }); }
let live = null;
function listen() {
  const s = { samples: 0, peak: 0, streams: {}, lang: spoken().length === 1 ? spoken()[0] : '', sure: 0 };
  // Telugu and Hindi have a model each. Until it is clear which one is spoken, both listen; after that only one, which saves half the work.
  const indic = async (_, a, b) => {
    if (s.lang) return speech(s.lang, a, b); const [te, hi] = await Promise.all([speech('te', a, b), speech('hi', a, b)]);
    const w = which(te.text, hi.text, lastLang === 'te' ? .12 : lastLang === 'hi' ? -.12 : 0), r = w.lang === 'te' ? te : hi; s.sure += w.score; if (Math.abs(s.sure) > .45 && r.text.split(' ').length >= 5) s.lang = s.sure > 0 ? 'te' : 'hi'; return r;
  };
  if (L().en) s.streams.en = new Stream((_, a, b) => speech('en', a, b), Stream.EN); if (spoken().length) s.streams.indic = new Stream(indic, Stream.INDIC);
  if (s.streams.en && s.streams.indic) pair(s.streams.en, s.streams.indic, lastLang, () => {}, 0); return live = s;
}
function pcm(b64) {
  if (!live) return 0; const raw = atob(b64), x = new Float32Array(raw.length >> 1); let m = 0;
  for (let i = 0; i < x.length; i++) { const v = (raw.charCodeAt(2 * i) | raw.charCodeAt(2 * i + 1) << 8) << 16 >> 16; x[i] = v / 32768; m = Math.max(m, Math.abs(x[i])); }
  live.samples += x.length; live.peak = Math.max(live.peak, m); for (const k in live.streams) live.streams[k].push(x);
}
async function transcribe(s) {
  const { en, indic } = s.streams;
  if (en && indic) { const t = await translation(en, indic); if (t?.parts.length) return translate(t.parts); return settle(en, indic, lastLang, 0, db.settings.mixed); }
  const p = await (en || indic).finish(), lang = en ? 'en' : script(p.map(x => x.text).join(' ')); if (!en) { const t = await translation({ finish: async () => [], dip: () => 0 }, indic); if (t?.parts.length) return translate(t.parts); }
  return { lang, raw: join(p, lang) };
}
async function translate(parts) {
  if (!have('translate') && parts.some(p => p.lang !== 'en')) throw new Error('First add “Translate to English” in the Voice Flow app');
  const out = []; for (const p of parts) { if (p.lang === 'en') out.push(p.text); else for (const s of oneByOne(p.text, p.lang)) out.push(tidyEnglish((await call('translate', { text: prepare(s, p.lang), tag: TAG_ID[p.lang] })).toString())); }
  return { lang: 'en', raw: out.join(' '), said: parts.map(p => p.text).join(' '), translated: parts.some(p => p.lang !== 'en') };
}
// ---- writing ------------------------------------------------------------------
async function polish(raw, lang, app, translated) {
  if (translated) raw = T.sentenceCase(raw);
  let s = T.applyDictionary(lang === 'en' ? T.removeFillers(raw) : raw, db.dictionary); const whole = T.exactSnippet(s, db.snippets); if (whole) return whole.text;
  if (db.settings.cleanup && lang === 'en' && canWrite() && have('write') && T.count(raw) >= 3) {
    const out = [], until = Date.now() + 25000;
    for (const part of T.chunks(raw, 300)) {
      let fixed = T.removeFillers(part); try { if (Date.now() < until) { const p = prompt({ kind: 'polish', text: part, dictionary: db.dictionary.map(d => d.word) }), r = (await call('write', { system: p.system, prompt: p.prompt, max: Math.min(p.max, 60 + T.count(part) * 3), ms: until - Date.now() })).trim(); if (T.acceptCleanup(part, r, 'en') && (!translated || T.faithful(part, r))) fixed = r; else log('correction not used'); } } catch (e) { log('grammar', e.message); }
      out.push(fixed);
    }
    s = T.applyDictionary(out.join(' '), db.dictionary);
  }
  if (db.settings.numbers) { s = convert(s, lang); if (lang !== 'en') for (const l of ['hi', 'te', 'en']) if (l !== lang && (l === 'en' ? /[a-z]/i : l === 'hi' ? /[\u0905-\u0939]/ : /[\u0c05-\u0c39]/).test(s)) s = convert(s, l); }
  return T.inlineSnippets(T.applyTone(T.finish(s, lang === 'en' ? 'en' : script(s.slice(-15), 'en')), db.tones[T.category(app)]), db.snippets);
}
// ---- one dictation: native says start, sends sound, then stop ----
const start = () => { listen(); };
const cancel = () => { live = null; };
async function finish(app) {
  const s = live, t0 = Date.now(); live = null; if (!s || busy) return N.finished('', ''); busy = true;
  try {
    const seconds = s.samples / RATE; if (seconds < .3 || s.peak < .0015) return N.finished('', "Didn't hear anything");
    const { lang, raw, said, translated } = await transcribe(s), t1 = Date.now(); if (!raw) return N.finished('', "Didn't catch that");
    if (!translated) lastLang = lang; const text = await polish(raw, lang, { exe: app || '', title: '' }, translated), n = T.count(text), day = new Date().toLocaleDateString('en-CA');
    log('done', translated ? 'translate' : 'dictate', lang, 'audio', seconds.toFixed(1) + 's', 'speech', t1 - t0 + 'ms', 'ready', Date.now() - t0 + 'ms'); N.finished(text, '');
    db.totals.words += n; db.totals.seconds += seconds; db.totals.days[day] = (db.totals.days[day] || 0) + n;
    if (db.settings.saveHistory) { db.history.unshift({ id: Date.now(), mode: 'dictate', lang, raw: said || raw, text, alt: '', app: (app || '').split(' ').slice(1).join(' '), words: n }); db.history.length = Math.min(db.history.length, 1000); } save(); push();
  } catch (e) { log('dictation', e.stack || e.message); N.finished('', e.message); } finally { busy = false; }
}
// ---- downloads ------------------------------------------------------------------
let now = '', queue = Promise.resolve();
function pack(p, act) {
  if (!PACKS.includes(p)) return; log(act, p); const g = getting[p];
  if (act === 'stop') { if (now === p) N.pause(); else delete getting[p]; return push(); }
  if (act === 'remove') { if (g?.step) return; return queue = queue.then(() => call('remove', { pack: p, files: of(p).map(f => f.to) })).catch(e => log('remove', e.message)); }
  if (act !== 'get' || g?.step || have(p)) return; const files = missing(p), total = size(of(p)), before = total - size(files); getting[p] = { step: 'Waiting', done: before, total }; if (p in db.settings.languages) { db.settings.languages[p] = true; save(); } push();
  queue = queue.then(async () => { if (!getting[p]) return; now = p; try { await call('download', { files, before }); phone.missing = (phone.missing || []).filter(t => !files.some(f => f.to === t)); delete getting[p]; log('added', p); } catch (e) { if (e.message === 'paused') delete getting[p]; else getting[p] = { error: e.message }; } now = ''; refresh({}); });
}
const progress = (n, step) => { if (now && getting[now]) { getting[now].done = n; getting[now].step = step; push(); } };
const refresh = p => { Object.assign(phone, p); N.settings(JSON.stringify({ ...db.settings, packs: Object.keys(L()).filter(l => L()[l]), ready: ready() })); push(); };
// ---- calls from the visible page --------------------------------------------------
const LIMITS = { dictionary: ['word', 'heard'], snippets: ['trigger', 'text'], notes: ['text'] };
const API = {
  state: view, settings(p) { for (const k in p) if (k in DEFAULTS.settings) db.settings[k] = p[k]; save(); refresh({}); },
  update: act => { getUpdate(act); }, tone(c, t) { if (c in db.tones) { db.tones[c] = t; save(); push(); } }, pack,
  put(list, item) { if (!LIMITS[list]) return; const c = { id: item.id || Date.now(), at: Date.now() }; for (const k of LIMITS[list]) c[k] = String(item[k] || '').slice(0, 20000); const i = db[list].findIndex(x => x.id === c.id); i < 0 ? db[list].unshift(c) : db[list][i] = c; save(); push(); return c.id; },
  remove(list, id) { if (LIMITS[list] || list === 'history') { db[list] = id === 'all' ? [] : db[list].filter(x => x.id !== id); save(); push(); } },
};
const ask = (id, name, args) => { let r = null; try { r = API[name]?.(...JSON.parse(args)); } catch (e) { log(name, e.message); } N.answer(id, JSON.stringify(r ?? null)); };
window.Core = { done, start, cancel, finish, pcm, progress, update: p => { refresh(p); lookForUpdate(); }, updating, ask };
N.ready();
