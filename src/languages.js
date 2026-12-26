// Every language that can be spoken besides English. This is the only list to extend when a language is added.
// block: first character of its alphabet in Unicode. Indian alphabets share one layout, so word sounds are compared without any extra work.
// stop: full stop. endings: what gets attached to an English word ("games" + "లో"); leave out when such words are written apart, as in Hindi.
// common: everyday words that prove a phrase is this language, whatever letters it arrived in.
// own: words that sound like an English one but are not ("और" / "or"); between native words they stay native.
// Languages without a speech model yet are listed too, so mixing with English works from the day a model is added.
const LANGS = {
  hi: { name: 'हिन्दी', block: 0x0900, stop: '।',
    common: 'है हैं था थे थी हूँ हूं हो का की के को में से पर और यह ये वह वो इस उस हम हमें मैं मुझे आप तुम नहीं भी तो ही कि जो क्या कर रहा रहे रही गया गई लिए एक अब कल आज बहुत कुछ सब लोग लोगों मेरा मेरे मेरी अपने अपनी उनके इसके बाद जाता होता होती करता करते सकते सकता'.split(' '),
    own: 'और वाले वाला वाली इसे इस उस लोग लोगों में सब पर की के से है हैं हम तो आई ये यह को का भी ही दिन मन बस कम'.split(' ') },
  te: { name: 'తెలుగు', block: 0x0c00, stop: '.', endings: /(లో|కి|కు|ని|ను|తో|లోని|లోకి|గా)$/,
    common: 'ఉంది ఉన్నాయి ఉన్నారు కూడా ఇది అది ఈ ఆ మరియు నేను మీరు మనం వారు వారి మీ నా నాకు నాకు మీకు ఒక చాలా కానీ లేదా కాదు లేదు ఉంటుంది ఉండే వంటి అని అంటే కోసం వల్ల నుండి నుంచి వరకు అయితే ఎందుకంటే ఏమి ఎలా ఎక్కడ ఎప్పుడు రేపు ఈరోజు నిన్న చేయండి చేసి చెయ్యి వస్తాను పడే చేస్తే తర్వాత ముందు లో కి గా దాని దీని అనే'.split(' '),
    own: 'అంటే అని ఆ ఈ ఇది అది మీ మా ఏ లో కానీ మంది మరి కల పని వాడు'.split(' ') },
  bn: { name: 'বাংলা', block: 0x0980, stop: '।' },
  pa: { name: 'ਪੰਜਾਬੀ', block: 0x0a00, stop: '।' },
  gu: { name: 'ગુજરાતી', block: 0x0a80, stop: '.' },
  or: { name: 'ଓଡ଼ିଆ', block: 0x0b00, stop: '।' },
  ta: { name: 'தமிழ்', block: 0x0b80, stop: '.' },
  kn: { name: 'ಕನ್ನಡ', block: 0x0c80, stop: '.', endings: /(ನಲ್ಲಿ|ಲ್ಲಿ|ಗೆ|ಅನ್ನು|ನ್ನು)$/ },
  ml: { name: 'മലയാളം', block: 0x0d00, stop: '.' },
};
const indian = c => { const n = c.charCodeAt(0); return n >= 0x0900 && n < 0x0d80; };
const blockOf = c => c.charCodeAt(0) & ~0x7f;
// The same letter in the Hindi alphabet, the common yardstick for comparing sounds.
const toHindi = c => indian(c) ? String.fromCharCode(0x0900 + (c.charCodeAt(0) & 0x7f)) : c;
// Which language a text is in, by its alphabet. Hindi's full stop is used by several languages, so it does not count.
function script(t, none = 'hi') {
  const n = {}; for (const c of t) if (indian(c) && c !== '।' && c !== '॥') n[blockOf(c)] = (n[blockOf(c)] || 0) + 1;
  let best = none, top = 0; for (const k in LANGS) if ((n[LANGS[k].block] || 0) > top) { top = n[LANGS[k].block]; best = k; } return best;
}
// One dictation, one alphabet: letters the speech model took from a neighbouring alphabet are moved to the right one.
function oneScript(t, lang) {
  const L = LANGS[lang]; if (!L) return t;
  return [...t].map(c => {
    if (!indian(c) || blockOf(c) === L.block || c === '।' || c === '॥') return c;
    const simple = { 'ऑ': 'आ', 'ॉ': 'ा', 'ॅ': 'ॆ', 'ऍ': 'ऎ', '़': '' }, h = toHindi(c), s = L.block !== 0x0900 && h in simple ? simple[h] : h; if (!s) return '';
    const out = String.fromCharCode(L.block + (s.charCodeAt(0) & 0x7f)); return /\p{Cn}/u.test(out) ? '' : out;
  }).join('');
}
// Share of everyday words of a language in a text, after moving it to that language's letters.
function likely(t, lang) {
  const c = LANGS[lang]?.common; if (!c) return null; const plain = w => w.replace(/[ँं़्।.,?!]/g, ''), set = LANGS[lang].set ||= new Set(c.map(plain));
  const ws = oneScript(t, lang).split(/\s+/).filter(Boolean); return ws.filter(w => set.has(plain(w))).length / (ws.length || 1);
}
// Two speech models each wrote down the same recording, one in Telugu and one in Hindi. Which one makes sense? Only the right one is full of everyday words
// and of the typical word endings of its language. score > 0: Telugu.
const TE_END = /(లు|ను|ని|కు|కి|లో|తో|గా|ాయి|ారు|ింది|ంది|ాను|ాడు|డం|ాలి|ిన|ైన|లను|లకు|ల|న్ని|ండి|ాము|ాం)$/, HI_END = /(ने|ना|ता|ते|ती|ों|ें|ीं|ेंगे|ेगा|ेगी|िए|कर|या|ये|यी)$/;
function which(te, hi, lean = 0) {
  const a = te.split(/\s+/).filter(Boolean), b = hi.split(/\s+/).filter(Boolean), end = (ws, re) => ws.filter(w => w.length > 3 && re.test(w)).length / (ws.length || 1), long = ws => ws.reduce((n, w) => n + w.length, 0) / (ws.length || 1);
  const score = 1.4 * (likely(te, 'te') || 0) + .5 * end(a, TE_END) - 1.4 * (likely(hi, 'hi') || 0) - .5 * end(b, HI_END) + .06 * (long(a) - 5.2) + lean;
  return { lang: score > 0 ? 'te' : 'hi', score };
}
// People also switch between Indian languages. Each phrase keeps its own language when it is long enough to be sure; short bits follow the rest.
function phraseLangs(texts) {
  const main = script(texts.join(' ')), hiMain = main === 'hi';
  return texts.map(t => {
    if (t.split(/\s+/).filter(Boolean).length < 3) return main; const s = script(t), hi = likely(t, 'hi');
    if (s === 'hi' && !hiMain) return hi >= .15 ? 'hi' : main;
    if (s !== 'hi') return hi >= .35 ? 'hi' : s;
    return s;
  });
}
module.exports = { which, likely, phraseLangs, LANGS, indian, toHindi, script, oneScript, stop: l => LANGS[l]?.stop || '.' };
