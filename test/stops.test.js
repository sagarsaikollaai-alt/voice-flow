const test = require('node:test'), assert = require('assert'), { stops, oneByOne } = require('../src/nmt-text');
const cut = (s, l) => stops(s, l).split('. ').length;
test('joined sentences get their full stop, so the translator reads both', () => {
  assert.equal(stops('కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తారు వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి', 'te'), 'కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తారు. వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి');
  assert.equal(cut('मुझे कल सुबह जल्दी उठना है इसलिए मैं अब सोने जा रहा हूँ', 'hi'), 2); assert.equal(oneByOne('నేను రేపు ఉదయం వస్తాను దయచేసి ఫైల్ సిద్ధంగా ఉంచండి', 'te').length, 2);
  const s = 'वह आया है। हाँ। मैं अब घर जा रहा हूँ'; assert.equal(oneByOne(s, 'hi').join(' '), s); assert.deepEqual(oneByOne('कीमत 3.5 लाख रुपये है', 'hi').length, 1);
});
test('one sentence stays one', () => {
  for (const s of ['ఆయన రేపు ఆఫీసుకు వస్తారు అని నాకు చెప్పాడు', 'ఈ రెండు విషయాల మధ్య తేడాను గుర్తించడం చాలా కష్టం', 'ఇక్కడ మొక్కలు తయారు చేసిన ఆహారం చాలా బాగుంది', 'అక్కడ బంగారం మరియు వెండి నగలు చాలా దొరుకుతాయి', 'నిన్న సాయంత్రం రవి గారు మా ఇంటికి వచ్చారు', 'ఈ విషయం గురించి తాను ఏమీ చెప్పలేనని అన్నాడు', 'మేము హైదరాబాద్ నుండి రేపు ఉదయం బయలుదేరుతాం', 'ఆ పెద్ద బస్తా ఎవరూ మోయలేక అక్కడే వదిలేశారు', 'సుమారు ఐదు వందల మంది సభ్యులు ఈ సమావేశానికి వచ్చారు']) assert.equal(cut(s, 'te'), 1, s);
  for (const s of ['मुझे लगता है कि वह कल नहीं आएगा', 'यह दवा हर एक रोगी को सुबह दी जाती है', 'वह लड़का जो वहाँ खड़ा है और मेरा भाई दोस्त हैं']) assert.equal(cut(s, 'hi'), 1, s);
});
test('text with stops, other languages and short bits are left alone', () => { assert.equal(stops('वह आया है। मैं जा रहा हूँ।', 'hi'), 'वह आया है। मैं जा रहा हूँ।'); assert.equal(stops('అతను వచ్చాడు వెళ్ళు', 'te'), 'అతను వచ్చాడు వెళ్ళు'); assert.equal(stops('hello there my friend', 'en'), 'hello there my friend'); });
test('a verb cut in two is joined again', () => { assert.deepEqual(oneByOne('కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తా రు వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి', 'te'), ['కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తారు.', 'వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి']); });
test('silver stays in its own sentence', () => { assert.ok(oneByOne('కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్త వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి', 'te').every(x => !/వెండి\.?$/.test(x)));
  assert.equal(oneByOne('కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్త వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి', 'te').length, 2); });
test('polite requests end a sentence', () => { for (const w of ['చేయండి', 'ఉండండి', 'తీసుకోండి', 'పంపించండి']) assert.equal(oneByOne('దయచేసి ఆ పని ఇప్పుడే ' + w + ' నేను తర్వాత మీతో మాట్లాడతాను', 'te').length, 2, w); });
test('a stutter at a pause is dropped, real words stay', () => { assert.deepEqual(oneByOne('ఈ మూలకాలను లో లోహాలుగా చూస్తారు', 'te'), ['ఈ మూలకాలను లోహాలుగా చూస్తారు']); assert.deepEqual(oneByOne('ఆ ఆలోచన చాలా బాగుంది', 'te'), ['ఆ ఆలోచన చాలా బాగుంది']); assert.deepEqual(oneByOne('यह राम का काम है', 'hi'), ['यह राम का काम है']); });
test('everyday speech without the last syllable ends a sentence too', () => { assert.equal(oneByOne('నేను రేపు సాయంత్రం వస్తా నువ్వు ఇంట్లో ఉండు సరేనా', 'te').length, 2); assert.equal(oneByOne('కాల్షియం పొటాషియం వంటి మూలకాలను లోహాలుగా పరిగణిస్తా వెండి బంగారం వంటి లోహాలు కూడా ఉన్నాయి', 'te').length, 2); });
