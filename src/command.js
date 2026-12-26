// "Translate this to English ..." at the start of a dictation: is it there, and where does the text itself begin?
const clean = w => w.normalize('NFC').toLowerCase().replace(/[\u200b-\u200d.,?!:;।"']/g, '');
const POLITE = /^(please|can|could|would|you|hey|hi|okay|ok|so|and|now|just|kindly|voice|flow|will)$/, VERB = /^(translat(e|es|ed|ing|ion|or)|convert|change)$/, FILL = /^(this|that|it|these|the|following|text|sentence|message|speech|words?|what|i|am|im|say|saying|said|all|everything|me|for|from|telugu|hindi|into|in|to|too|two|as|language|a|an|my|and|be)$/;
// In Telugu or Hindi: "इसको इंग्लिश में ट्रांसलेट करो", "దీన్ని ఇంగ్లీష్ లోకి ట్రాన్స్లేట్ చెయ్యి". Compared without joining and nasal marks and
// with long and short vowels alike, because the speech model writes these borrowed words in many ways.
const SAME = { 'ी': 'ि', 'ू': 'ु', 'ई': 'इ', 'ऊ': 'उ', 'ॉ': 'ा', 'श': 'ष', 'స': 'స', 'ీ': 'ి', 'ూ': 'ు', 'ఈ': 'ఇ', 'ఊ': 'ఉ', 'శ': 'ష', 'ే': 'ె', 'ో': 'ొ' };
const plain = w => [...clean(w).replace(/[\u094d\u0c4d\u093c\u0901\u0902\u0c02]/g, '')].map(c => SAME[c] || c).join('');
const starts = list => { const p = list.split(' ').map(plain); return w => p.some(x => w.startsWith(x)); }, exact = list => { const p = new Set(list.split(' ').map(plain)); return w => p.has(w); };
const N_ENG = starts('इंग्लिश इंगलिश अंग्रेजी अंग्रेज़ी ఇంగ్లీష్ ఇంగ్లిష్ ఇంగ్లీషు ఇంగిలీష్ ఆంగ్ల'), N_VERB = starts('ट्रांसलेट ट्रान्सलेट ट्रांस्लेट ट्रांसलेशन अनुवाद అనువాద అనువది ట్రాన్స్లేట్ ట్రాన్సలేట్ ట్రాన్స్లేషన్ ట్రాంస్లేట్ ట్రాస్లేట్');
const N_TAIL = exact('कर करो करें करना करके कीजिए कीजिये दो दीजिए दे को में मे प्लीज चैट చెయ్ చెయ్యి చేయి చేయండి చెయ్యండి చేసి చేసేయ్ చెయ్యవా చేయవా లో లోకి లోనికి కి గా ఇవ్వు ఇవ్వండి పెట్టు ప్లీజ్');
const N_FILL = exact('इस इसे इसको इसका यह ये दिस डिस टू टु मुझे कृपया इट इन इनटू हिंदी तेलुगु से का की जो मैं बोल रहा हूं ఇది దీని దీన్ని దీనిని ఈ దిస్ డిస్ టు టూ నాకు దయచేసి ఇట్ ఇన్ ఇంటు తెలుగు హిందీ నుండి నుంచి ను ని');
// words: [{w, t}]. Returns the number of words that belong to the instruction, or 0.
function english(words) {
  let i = 0; while (i < 4 && words[i] && POLITE.test(clean(words[i].w))) i++;
  if (!words[i] || !VERB.test(clean(words[i].w))) return 0;
  const strict = !/^translat/.test(clean(words[i].w)); let k = i + 1; // "change ... to English" needs the whole phrase, close together
  for (; k <= i + (strict ? 4 : 12) && words[k]; k++) { const w = clean(words[k].w); if (w === 'english') { k++; while (words[k] && /^(please|language|only|and|for|me)$/.test(clean(words[k].w)) && !/[.?!:]$/.test(words[k - 1].w)) k++; return k; } if (!FILL.test(w)) return 0; }
  return 0;
}
function native(words) {
  let eng = -1, verb = -1, k = 0;
  for (; k < Math.min(words.length, 9); k++) { const w = plain(words[k].w), latin = /^[a-z]/.test(w); if (N_ENG(w) || latin && w === 'english') eng = k; else if (N_VERB(w) || latin && VERB.test(w)) verb = k; else if (eng >= 0 && verb >= 0) break; else if (!N_FILL(w) && !N_TAIL(w) && !(latin && (FILL.test(w) || POLITE.test(w)))) return 0; }
  if (eng < 0 || verb < 0) return 0; k = Math.max(eng, verb) + 1; while (words[k] && k < 12 && N_TAIL(plain(words[k].w))) k++; return k;
}
module.exports = { english, native, isEnglishName: w => N_ENG(plain(w)) };
