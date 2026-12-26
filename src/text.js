const languages = require('./languages');
// Text rules: fillers, dictionary, snippets, tone, and guards on what the AI may change.
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const B = '(?<![\\p{L}\\p{M}\\p{N}])', A = '(?![\\p{L}\\p{M}\\p{N}])';
const whole = (s, f = 'giu') => new RegExp(B + s.trim().split(/\s+/).map(esc).join('\\s+') + A, f);
const words = s => s.normalize('NFC').toLowerCase().replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ').trim().split(/\s+/).filter(Boolean);
const count = s => words(s).length;
function distance(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  a.forEach((x, i) => { const q = [i + 1]; b.forEach((y, j) => q.push(Math.min(p[j] + (x !== y), p[j + 1] + 1, q[j] + 1))); p = q; });
  return p[b.length];
}
const tidy = s => s.replace(/[ \t]+/g, ' ').replace(/ +([,.!?;:।])/g, '$1').replace(/([,.])(?:\s*,)+/g, '$1').replace(/^[\s,]+/, '').trim();
const capital = s => s.replace(/^(\s*)(\p{Ll})/u, (_, a, b) => a + b.toUpperCase());
const removeFillers = s => capital(tidy(s.replace(/(?<![\p{L}'])(?:u+m+|u+h+|e+r+m+|h+m+)(?![\p{L}'])[,.]?/giu, '')));
function applyDictionary(s, dict) {
  for (const d of dict) { for (const h of [d.heard, d.word]) if (h && h.trim()) s = s.replace(whole(h), () => d.word); }
  return s;
}
const bare = s => words(s).join(' ');
const exactSnippet = (s, snips) => snips.find(x => bare(x.trigger) && bare(x.trigger) === bare(s));
function inlineSnippets(s, snips) {
  // Single pass, longest first, so one expansion never triggers another.
  const list = snips.filter(x => bare(x.trigger)).sort((a, b) => b.trigger.length - a.trigger.length);
  if (!list.length) return s;
  const re = new RegExp(B + '(?:' + list.map(x => x.trigger.trim().split(/\s+/).map(esc).join('\\s+')).join('|') + ')' + A, 'giu');
  return s.replace(re, m => (list.find(x => bare(x.trigger) === bare(m)) || { text: m }).text);
}
const script = s => languages.script(s, 'latin');
// The AI may tidy, never answer, translate or invent.
function acceptCleanup(raw, out, lang) {
  if (!out || !out.trim() || script(raw) !== script(out)) return false;
  const a = words(raw), b = words(out);
  if (!b.length) return false;
  if (lang === 'hi') return distance([...a.join('')], [...b.join('')]) / Math.max(1, a.join('').length) <= 0.06;
  const have = new Set(a), num = /^\d+$/, fresh = b.filter(w => !have.has(w) && !num.test(w)).length;
  return b.length <= a.length * 1.3 + 3 && b.length >= a.length * 0.25 && fresh / b.length <= 0.4;
}
function category(app) {
  const s = (app.exe + ' ' + app.title).toLowerCase(), name = app.exe.toLowerCase(); // Mac apps go by their name
  if (name === 'messages') return 'personal'; if (/^(mail|spark|airmail|mimestream)$/.test(name)) return 'email';
  if (/whatsapp|telegram|discord|messenger|instagram|signal/.test(s)) return 'personal';
  if (/slack|teams|google chat|zoom/.test(s)) return 'work';
  if (/gmail|outlook|olk\.exe|thunderbird|proton mail|yahoo mail|inbox/.test(s)) return 'email';
  return 'other';
}
function applyTone(s, tone) {
  if (tone === 'casual') return s.includes('\n') ? s : s.replace(/([^.])\.$/, '$1');
  if (tone === 'very-casual') return s.replace(/([^.])\.$/, '$1').replace(/(^|[.!?]\s+)(\p{Lu})(?=\p{Ll}|\s)/gu, (_, a, b) => a + b.toLowerCase()).replace(/,(?=\s)/g, '');
  return s;
}
// Fillers, spoken corrections or lists that simple rules cannot fix.
// For a translation: may the corrected version be used? Only if it brings no word of its own: every new word is a small one or a form of one already there.
const SMALL = new Set('the a an and or but so of to in on at for with by from as is are was were be been being am do does did have has had will would can could should may might must not no this that these those it its he she they we you i me my your his her their our them him us there here who which what when where how if then than also too very much more most make makes made making get gets got getting come comes came coming go goes went going let please just still yet now only while because up out about into over such like well able unable don doesn didn won can couldn shouldn isn aren wasn weren haven hasn hadn ll ve re'.split(' '));
function faithful(before, after) {
  const have = words(before), split = w => w.replace(/'/g, ' ').split(' ').filter(Boolean), stem = w => w.slice(0, Math.max(3, Math.min(5, w.length - 2))), stems = new Set(have.flatMap(split).map(stem));
  return words(after).flatMap(split).every(w => /\d/.test(w) || SMALL.has(w) || w.length < 3 || stems.has(stem(w)));
}
const sentenceCase = s => s.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase()).replace(/\bi\b(?=['\s]|$)/g, 'I');
const needsCleanup = s => /\b(no wait|scratch that|i mean|actually|sorry|you know|kind of|sort of|first(ly)?\b.*\bsecond|um+|uh+|er+m*)\b|\b(\w+)[, ]+\3\b/i.test(s) && count(s) >= 4;
const finish = (s, lang) => /[.!?।…\n]$/.test(s) || !s ? s : s + languages.stop(lang);
// Whole sentences, joined into pieces of at most "max" letters.
const sentences = s => s.split(/(?<=[.!?।])\s+|\n+/).filter(x => x.trim());
function chunks(s, max) { const out = []; for (const x of sentences(s)) { if (out.length && out.at(-1).length + x.length < max) out[out.length - 1] += ' ' + x; else out.push(x); } return out; }
const asksEnglish = s => require('./command').english(s.split(/\s+/).map(w => ({ w }))) > 0 || /\b(translat\w*|in|into|to)\b.*\benglish\b/i.test(s);
module.exports = { faithful, sentenceCase, sentences, chunks, asksEnglish, words, count, distance, removeFillers, applyDictionary, exactSnippet, inlineSnippets, acceptCleanup, category, applyTone, finish, needsCleanup, script, tidy };
