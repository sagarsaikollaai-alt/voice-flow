const test = require('node:test'), assert = require('assert'), { stops, oneByOne } = require('../src/nmt-text');
const cut = (s, l) => stops(s, l).split('. ').length;
test('joined sentences get their full stop, so the translator reads both', () => {
  assert.equal(stops('కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తారు వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి', 'te'), 'కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తారు. వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి');
  assert.equal(cut('मुझे कल सुबह जल्दी उठना है इसलिए मैं अब सोने जा रहा हूँ', 'hi'), 2); assert.equal(oneByOne('నేను రేపు ఉదయం వస్తాను దయచేసి ఫైల్ సిద్ధంగా ఉంచండి', 'te').length, 2);
  const s = 'वह आया है। हाँ। मैं अब घर जा रहा हूँ'; assert.equal(oneByOne(s, 'hi').join(' '), s); assert.deepEqual(oneByOne('कीमत 3.5 लाख रुपये है', 'hi').length, 1);
});
test('one sentence stays one', () => {
  for (const s of ['ఆయన రేపు ఆఫీసుకు వస్తారు అని నాకు చెప్పాడు', 'ఈ రెండు విషయాల మధ్య తేడాను గుర్తించడం చాలా కష్టం', 'ఇక్కడ మొక్కలు తయారు చేసిన ఆహారం చాలా బాగుంది', 'సుమారు ఐదు వందల మంది సభ్యులు ఈ సమావేశానికి వచ్చారు']) assert.equal(cut(s, 'te'), 1, s);
  for (const s of ['मुझे लगता है कि वह कल नहीं आएगा', 'यह दवा हर एक रोगी को सुबह दी जाती है', 'वह लड़का जो वहाँ खड़ा है और मेरा भाई दोस्त हैं']) assert.equal(cut(s, 'hi'), 1, s);
});
test('text with stops, other languages and short bits are left alone', () => { assert.equal(stops('वह आया है। मैं जा रहा हूँ।', 'hi'), 'वह आया है। मैं जा रहा हूँ।'); assert.equal(stops('అతను వచ్చాడు వెళ్ళు', 'te'), 'అతను వచ్చాడు వెళ్ళు'); assert.equal(stops('hello there my friend', 'en'), 'hello there my friend'); });
test('a verb cut in two is joined again', () => { assert.deepEqual(oneByOne('కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తా రు వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి', 'te'), ['కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తారు.', 'వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి']); });
