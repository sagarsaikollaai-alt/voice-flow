const test = require('node:test'), eq = require('node:assert').strictEqual, C = require('../src/command'), { tidyEnglish, prepare } = require('../src/nmt-text'), T = require('../src/text');
const W = s => s.split(' ').map((w, i) => ({ w, t: i * .4 })), rest = (f, s) => { const w = W(s), n = f(w); return n ? w.slice(n).map(x => x.w).join(' ') : null; };
test('"translate this to English" is recognised', () => {
  for (const s of ['Translate this to English.', 'Please translate this into English.', 'Can you translate this to English?', 'Translate to English,', 'Translate what I say to English', 'Hey, translate the following into English please.', 'Translate this in English', 'Translate Telugu to English', 'Convert this to English', 'Translation to English']) eq(rest(C.english, s + ' hello there'), 'hello there', s);
});
test('ordinary sentences are not translated', () => {
  for (const s of ['I will translate this to English tomorrow', 'Translate the document by Friday and send it in English', 'Change the meeting to Monday', 'The English version is ready', 'Please change my order', 'Translators work in English every day', 'English is a language', 'Convert the file to PDF']) eq(C.english(W(s)), 0, s);
  for (const s of ['నాకు ఇంగ్లీష్ రాదు కానీ నేర్చుకుంటాను', 'मुझे इंग्लिश नहीं आती', 'మీరు రేపు వస్తారా', 'यह फाइल कल भेज दो', 'నేను ఇంగ్లీష్ సినిమా చూసాను']) eq(C.native(W(s)), 0, s);
});
test('the instruction works in Telugu and Hindi too', () => {
  for (const [s, r] of [['దీన్ని ఇంగ్లీష్ లోకి ట్రాన్స్లేట్ చెయ్యి రేపు వస్తాను', 'రేపు వస్తాను'], ['ట్రాన్స్లేట్ దిస్ టు ఇంగ్లీష్ రేపు వస్తాను', 'రేపు వస్తాను'], ['ఇంగ్లీష్ లో అనువదించు నాకు ఆకలిగా ఉంది', 'నాకు ఆకలిగా ఉంది'], ['इसको इंग्लिश में ट्रांसलेट करो मैं कल आऊंगा', 'मैं कल आऊंगा'], ['इसका अंग्रेजी में अनुवाद कीजिए मैं कल आऊंगा', 'मैं कल आऊंगा'], ['ट्रांसलेट दिस टू इंग्लिश मैं कल आऊंगा', 'मैं कल आऊंगा'], ['दिस translate करो English में हम चलते हैं', 'हम चलते हैं']]) eq(rest(C.native, s), r, s);
});
test('translator text in and out', () => { eq(prepare('నేను ౧౦ గంటలకు వస్తాను.', 'te'), 'नेनु 10 गंटलकु वस्तानु .'); eq(tidyEnglish("I am at ten o 'clock , don 't wait ."), "I am at ten o'clock, don't wait."); });
test('long text is corrected in pieces and nothing is lost', () => { const s = Array.from({ length: 40 }, (_, i) => `This is sentence number ${i}.`).join(' '), c = T.chunks(s, 300); eq(c.join(' '), s); eq(c.length > 3 && c.every(x => x.length < 330), true); });
test('polishing a translation never adds something nobody said', () => {
  for (const [a, b] of [['Elements such as calcium, potassium, and are considered metals.', 'Elements such as calcium, potassium, and sodium are considered metals.'], ['Calcium and potassium are metals, there are also silver.', 'Calcium and potassium are metals in the body, and there is also silver.'], ['I will come tomorrow.', 'I will come tomorrow with my family.']]) eq(T.faithful(a, b), false, b);
  for (const [a, b] of [['i will be at the office tomorrow at ten am please keep the file ready', 'I will be at the office tomorrow at 10 a.m. Please keep the file ready.'], ["I am not feeling well today so I can't come to the meeting.", "I'm not feeling well today, so I can't make it to the meeting."], ['He have went to school.', 'He went to school.']]) eq(T.faithful(a, b), true, b);
  eq(T.sentenceCase('i am here. are you coming? i think so'), 'I am here. Are you coming? I think so');
});
