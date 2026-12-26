// Text in and out of the translation model. It reads every Indian language in Hindi letters, with a tag saying which language it is.
const { LANGS, indian, toHindi } = require('./languages');
const TAG = { hi: 'hin_Deva', te: 'tel_Telu', bn: 'ben_Beng', pa: 'pan_Guru', gu: 'guj_Gujr', or: 'ory_Orya', ta: 'tam_Taml', kn: 'kan_Knda', ml: 'mal_Mlym' };
// The same tags as numbers, for the phone.
const TAG_ID = { hi: 8, te: 15, bn: 10, pa: 30, gu: 17, or: 48, ta: 16, kn: 14, ml: 13 };
const plainDigits = s => s.replace(/\p{Nd}/gu, c => { const n = c.codePointAt(0); return n < 128 ? c : String((n & 0x7f) - 0x66); });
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
module.exports = { Tokenizer, prepare, tidyEnglish, TAG, TAG_ID, known: l => l in TAG && l in LANGS };
