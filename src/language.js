const command = require('./command'), nmt = require('./nmt-text');
const mix = require('./mix'), { LANGS, script, oneScript, stop, phraseLangs } = require('./languages');
// Decide English vs Hindi/Telugu from the English model's own confidence: about -0.175 separates them (77 of 78 test snippets).
// Short English commands such as "Open the file" are English, whatever the accent.
const isCommand = t => /^(?:open|close|search|click|scroll|send|call|start|stop|please|can you|let me|let us|thank you|good (?:morning|afternoon|evening)|hello|yes|no|okay)\b/i.test(t.trim());
// en: [{text, conf, tokens}] pieces, indic: [{text}] pieces, last: language of the previous dictation (tie-break only)
function score(en, bias = 0) {
  const total = en.reduce((s, p) => s + p.tokens, 0) || 1, text = en.map(p => p.text).join(' ');
  const known = text.split(/\s+/).length <= 14 && isCommand(text) ? 0.2 : 0; // "Open Chrome" is English, whatever the accent
  return en.reduce((s, p) => s + Math.max(-1.2, p.conf) * p.tokens, 0) / total + 0.175 + bias + known;
}
function decide(en, indic, last, bias) {
  const local = indic.map(p => p.text).join(' '), other = script(local);
  if (!en.length) return { lang: local ? other : 'en', margin: -1 };
  if (!local) return { lang: 'en', margin: 1 };
  const margin = score(en, bias);
  if (Math.abs(margin) < 0.06 && last) return { lang: last === 'en' ? 'en' : other, margin };
  return { lang: margin > 0 ? 'en' : other, margin };
}
// The model sometimes writes a vowel sign or nasal mark twice.
const tidyMarks = t => t.replace(/(^|\s)\p{M}+\s*/gu, '$1').replace(/[\u0901\u0902]{2,}/g, '\u0902').replace(/(\p{M})\1+/gu, '$1').replace(/([\u0905-\u0914\u0c05-\u0c14])[\u093e-\u094c\u0c3e-\u0c4c]/g, '$1');
function join(pieces, lang) {
  if (lang === 'en') return pieces.map(p => p.text).join(' ').trim(); const ls = phraseLangs(pieces.map(p => p.text));
  return pieces.map((p, i) => tidyMarks(oneScript(p.gap >= 0.7 && i < pieces.length - 1 && !/[.!?।]$/.test(p.text) ? p.text + stop(ls[i]) : p.text, ls[i]))).join(' ').trim();
}
// Watch both streams while the user talks. Once the evidence is clear the choice is final and the losing model pauses.
function pair(en, indic, last, onGuess, bias) {
  en.onResult = indic.onResult = () => {
    if (en.choice?.lang === 'indic') return; const k = en.known(), i = indic.known(); if (!k.length) return;
    const margin = score(k, bias), heard = k.reduce((s, p) => s + p.tokens, 0);
    // Measured: before about 3.5 s of speech English can still look like Hindi or Telugu, and that choice is final, so it needs more evidence.
    const clear = margin > 0 ? margin > 0.1 && heard >= 12 && !partly(en, k) : margin < -0.12 && heard >= 24;
    // Hindi and Telugu sentences often open with English words, so English stays open to correction.
    if (en.choice) { if (margin < 0.05 || partly(en, k)) { en.choice = null; indic.release(); } else return; }
    if (clear) { en.choice = { lang: margin > 0 ? 'en' : 'indic', margin }; if (margin > 0) indic.hold(); } // English keeps listening too: a Telugu or Hindi sentence can hold English words
    if (margin > 0 && clear) onGuess?.('en'); else if (i.length) onGuess?.(decide(k, i, last, bias).lang);
  };
}
// Did the English model miss or misunderstand part of what was said?
const partly = (en, pieces) => { const w = wordsOf(pieces); return mix.doubtful(w) || en.unheard(w.map(x => x.t), Math.max(0, ...pieces.map(p => p.to))) > 1.15; };
const wordsOf = pieces => pieces.flatMap(p => (p.words || []).map(w => ({ ...w, t: w.t + p.at })));
const nativeWords = ip => { const ls = phraseLangs(ip.map(p => p.text)); return ip.flatMap((p, i) => { const ws = (p.words || []).map(w => ({ ...w, lang: ls[i], w: tidyMarks(oneScript(w.w, ls[i])), t: w.t + p.at })); if (ws.length && p.gap >= 0.7 && i < ip.length - 1) ws.at(-1).w += stop(ls[i]); if (ws.length) ws.at(-1).pause = true; return ws; }); };
// "Translate this to English" at the start? Then: what was said after it, cut into parts for the translator. Otherwise null.
async function translation(en, indic) {
  const ep = await en.finish(), E = wordsOf(ep); let n = command.english(E), from = 0, I = null;
  if (!n) { const first = indic.known()[0]; if (!first || !command.native(nativeWords([{ ...first, gap: 0 }]))) return null; }
  indic.release(); let ip = await indic.finish(); if (n) from = en.dip(E[n - 1].t + 0.28, Math.max(E[n - 1].t + 0.6, Math.min(E[n - 1].t + 1.1, (E[n]?.t ?? 1e9) + 0.1))); // the pause after the word "English"
  else { I = nativeWords(ip); n = command.native(I); if (!n) return null; if (!I[n]) return { parts: [] }; from = indic.dip(I[n - 1].t + 0.2, I[n].t + 0.1); }
  // The phrase holding both the instruction and the text is heard again without the instruction, or a bit of it sticks to the first word.
  ip = (await Promise.all(ip.filter(p => p.to > from + 0.2).map(async p => p.at >= from - 0.05 ? p : { ...await indic.again(from, p.to), gap: p.gap, at: from, to: p.to }))).filter(p => p.text);
  I = nativeWords(ip); while (I.length && command.isEnglishName(I[0].w)) I.shift();
  return { parts: partsOf(E.filter(w => w.t > from), I) };
}
// Longer English stretches stay as they were said; everything else is translated sentence by sentence.
function partsOf(E, I) {
  if (!I.length) return E.length ? [{ lang: 'en', text: E.map(w => w.w).join(' ') }] : [];
  const runs = mix.merge(E, I), out = [], spans = [];
  runs.forEach((r, i) => { if (r.lang === 'en' && (r.words.length >= 5 || runs.length === 1)) spans.push({ a: r.words[0].t - 0.15, b: runs[i + 1]?.words[0].t ?? 1e9, text: r.words.map(w => w.w).join(' ') }); });
  let cur = null; const close = () => { if (cur?.words.length) out.push({ lang: cur.lang, text: cur.words.join(' ') }); cur = null; };
  for (const w of I) {
    const s = spans.find(x => w.t >= x.a && w.t < x.b - 0.1); if (s) { close(); if (!s.done) { s.done = true; out.push({ lang: 'en', text: s.text }); } continue; }
    for (const x of spans) if (!x.done && x.a < w.t) { close(); x.done = true; out.push({ lang: 'en', text: x.text }); }
    const lang = nmt.known(w.lang) ? w.lang : 'hi'; if (cur && cur.lang !== lang) close(); cur ||= { lang, words: [] }; cur.words.push(w.w); if (/[.।?!]$/.test(w.w) || w.pause && cur.words.length >= 22) close();
  }
  close(); for (const x of spans) if (!x.done) out.push({ lang: 'en', text: x.text }); return out;
}
// Combine both results word by word.
async function blend(en, ep, ip) {
  const lang = script(ip.map(p => p.text).join(' ')), E = wordsOf(ep);
  const I = nativeWords(ip);
  // Next to Telugu or Hindi the English model sometimes says nothing at all. Listen again to those stretches on their own.
  const gaps = []; let run = []; const end = I.length ? I.at(-1).t + 0.8 : 0;
  I.forEach((w, i) => { const next = I[i + 1]?.t ?? end; if (!E.some(e => e.t > w.t - 0.4 && e.t < next + 0.4)) run.push([w.t, next]); else run = []; if (run.length && (i === I.length - 1 || run.at(-1)[1] - run[0][0] >= 2.4)) { if (run.at(-1)[1] - run[0][0] >= 0.8) gaps.push([run[0][0], run.at(-1)[1]]); run = []; } });
  for (const [a, b] of gaps.slice(-6)) { const from = Math.max(0, a - 0.15), r = await en.again(from, b + 0.25).catch(() => null); if (r?.words) E.push(...r.words.map(w => ({ ...w, t: w.t + from })).filter(w => !E.some(e => Math.abs(e.t - w.t) < 0.25))); }
  E.sort((x, y) => x.t - y.t);
  const runs = mix.merge(E, I), native = runs.filter(r => r.lang !== 'en').reduce((n, r) => n + r.words.length, 0);
  return { lang, native, english: runs.some(r => r.lang === 'en'), raw: mix.text(runs) };
}
async function settle(en, indic, last, bias, mixed = true) {
  const a = en.finish(), b = indic.finish(); a.catch(() => {}); b.catch(() => {});
  let order = en.choice;
  if (order?.lang === 'en') { const m = score(await a, bias); if (m < 0.07) { order = null; indic.release(); } else order.margin = m; }
  const d = order || decide(await a, await b, last, bias), [mine, other, loser] = d.lang === 'en' ? [a, b, indic] : [b, a, en];
  try {
    const pieces = await mine;
    if (mixed && (d.lang !== 'en' || partly(en, pieces))) {
      loser.release(); const ep = await a, ip = await b, m = await blend(en, ep, ip).catch(() => ({ native: 0 }));
      // Mostly English: a word or two in other letters is an accent, not another language.
      if (d.lang !== 'en' ? m.english && m.raw : m.native >= 3) return { lang: m.native ? m.lang : 'en', mixed: m.native > 0 && m.english, margin: d.margin, raw: m.raw, alt: Promise.resolve(join(m.native ? ip : ep, m.native ? m.lang : 'en')) };
    }
    const lang = d.lang === 'en' ? 'en' : script(pieces.map(p => p.text).join(' '));
    return { lang, margin: d.margin, raw: join(pieces, lang), alt: other.then(p => join(p, lang === 'en' ? script(p.map(x => x.text).join(' ')) : 'en'), () => '') };
  } finally { setTimeout(() => loser.release(), 60); }
}
module.exports = { translation, partsOf, settle, pair, decide, join, script };
