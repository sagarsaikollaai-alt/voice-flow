// Text in and out of the translation model. It reads every Indian language in Hindi letters, with a tag saying which language it is.
const { LANGS, indian, toHindi } = require('./languages');
const TAG = { hi: 'hin_Deva', te: 'tel_Telu', bn: 'ben_Beng', pa: 'pan_Guru', gu: 'guj_Gujr', or: 'ory_Orya', ta: 'tam_Taml', kn: 'kan_Knda', ml: 'mal_Mlym' };
// The same tags as numbers, for the phone.
const TAG_ID = { hi: 8, te: 15, bn: 10, pa: 30, gu: 17, or: 48, ta: 16, kn: 14, ml: 13 };
const plainDigits = s => s.replace(/\p{Nd}/gu, c => { const n = c.codePointAt(0); return n < 128 ? c : String((n & 0x7f) - 0x66); });
// Spoken sentences often arrive joined, without a full stop, and then the model may translate only the first (measured: 3 of 68 joined pairs, none with a full stop). Telugu and Hindi sentences end in a verb, which shows where the stop belongs.
const END = {
  te: /(?:(?:స్తా|న్నా|శా|చ్చా|ళ్ళా|ళ్లా|ట్టా|య్యా|పోయా|ంటా|గలు|లే|తా|డా)(?:రు|డు|యి|ను|ము|వు)|[^\s]స్తా|[ిు]ంది|య్యింది|లేదు|కాదు|కూడదు|వద్దు|వచ్చు|వాలి|యాలి|[^\s]{3}ండి)$/,
  hi: /^(?:है|हैं|हूँ|हूं|था|थी|थे|थीं|चाहिए|दीजिए|कीजिए|.+(?:ूंगा|ूंगी|ूँगा|ूँगी|ेगा|ेगी|ेंगे|ेंगी|ोगे)|होगा|होगी)$/ };
// Nouns and pronouns that only look like verbs: about, they, silver, from, difference, prepared, places ending in -a ...
const NOT_END = /^(?:రాస్తా|బస్తా|దస్తా|నాస్తా|గుమస్తా|సుమారు|వారు|తారు|తాను|తాము|గారు|బంగారు|క్రింది|కింది|.*తయారు|.*తేడాను|వీసాను|కెనడాను|.*[-].*|.*(?:వెండి|నుండి|బండి|తిండి|పండి|నిండి))$/;
// Words that carry the same sentence on: "that", "and", "which", "so".
const ON = { te: /^(?:అని|అనే|అనేది|అన్న|అంటే|అంటూ|అనుకు.*|కదా|కాబట్టి|కనుక|గానీ|కూడా|మరియు|లేదా)$/, hi: /^(?:कि|और|जो|या|तो|लेकिन|पर|मगर|क्योंकि|जिस.*|जिन.*|जब|ना|न|नहीं|ताकि|जैसे|जहां|जहाँ|बल्कि|तथा|एवं|व|ही|भी|की|का|के|को|में|से)$/ };
function stops(s, lang) {
  if (!END[lang]) return s; const w = s.split(/\s+/).filter(Boolean); let from = 0;
  return w.map((x, i) => { const n = w[i + 1]; if (/[.?!।]$/.test(x)) { from = i + 1; return x; } if (!n || /[,;:]$/.test(x) || !END[lang].test(x) || NOT_END.test(x) || ON[lang].test(n) || i - from < 2 || w.length - i - 1 < 3) return x; from = i + 1; return x + '.'; }).join(' ');
}
// The model was made for one sentence at a time; given several it can skip one. Very short bits stay with their neighbour.
// A pause can also cut a Telugu verb in two ("పరిగణిస్తా రు"); its ending alone is no word.
const whole = (s, lang) => lang === 'te' ? s.replace(/(\S(?:స్తా|న్నా|శా|సా|డా|చ్చా|ళ్ళా|ళ్లా|య్యా|ంటా|తా)) (రు|డు|యి|ను|ము|వు)(?=[\s.,]|$)/g, '$1$2').replace(/(\S{2,}ిస్త)(?=\s|$)/g, '$1ారు').replace(/(^|\s)(లో|కి|కు|ను|గా|తో|ని|లు) (?=\2\S)/g, '$1') : s; // the last syllable is sometimes not heard at all; and the start of a word may be heard twice ("లో లోహాలు"): these endings are never words themselves
function oneByOne(s, lang) {
  const out = []; for (const x of stops(whole(s.normalize('NFC'), lang), lang).split(/(?<=[^\s.\d][.?!।])\s+/)) if (x.trim()) { if (out.length && (x.split(/\s+/).length < 3 || out.at(-1).split(/\s+/).length < 3)) out[out.length - 1] += ' ' + x; else out.push(x); } return out;
}
function prepare(s, lang) {
  s = plainDigits(s.normalize('NFC')).replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  s = [...s].map(c => indian(c) && c !== '।' && c !== '॥' ? toHindi(c) : c).join('');
  return s.replace(/([.,!?;:"()[\]{}\-–—।॥'/%])/g, ' $1 ').replace(/(\d) ([.,]) (\d)/g, '$1$2$3').replace(/\s+/g, ' ').trim();
}
class Tokenizer {
  constructor(src, tgt, size = 122706) {
    this.vocab = src.model.vocab; this.size = size; this.tags = Object.fromEntries(src.added_tokens.map(a => [a.content, a.id]));
    this.rank = new Map(src.model.merges.map((m, i) => [Array.isArray(m) ? m.join(' ') : m, i])); this.words = []; for (const [k, v] of Object.entries(tgt.model.vocab)) this.words[v] = k;
  }
  split(w) { const p = [...w]; for (;;) { let best = Infinity, at = -1; for (let i = 0; i < p.length - 1; i++) { const r = this.rank.get(p[i] + ' ' + p[i + 1]); if (r < best) { best = r; at = i; } } if (at < 0) return p; p.splice(at, 2, p[at] + p[at + 1]); } }
  encode(text, lang) {
    const out = [this.tags[TAG[lang] || TAG.hi], this.tags.eng_Latn];
    for (const w of prepare(text, lang).split(' ').filter(Boolean)) for (const t of this.split('▁' + w)) { const i = this.vocab[t], id = i === undefined || i >= this.size ? 3 : i; if (id !== 3 || out.at(-1) !== 3) out.push(id); }
    return [...out, 2];
  }
  decode(ids) { return ids.filter(i => i > 3).map(i => this.words[i] ?? '').join('').replace(/▁/g, ' ').trim(); }
}
const tidyEnglish = s => s.replace(/ ([.,!?;:%)\]}])/g, '$1').replace(/([([{]) /g, '$1').replace(/ ?' ?(s|t|re|ve|ll|d|m|clock)\b/gi, "'$1").replace(/(\w) - (\w)/g, '$1-$2').replace(/" ([^"]*?) "/g, '"$1"').replace(/\s+/g, ' ').trim();
module.exports = { Tokenizer, stops, oneByOne, prepare, tidyEnglish, TAG, TAG_ID, known: l => l in TAG && l in LANGS };
