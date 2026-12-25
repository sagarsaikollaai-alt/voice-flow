const test = require('node:test'), eq = require('node:assert').strictEqual, T = require('../src/text'), { Hotkeys } = require('../src/hotkeys'), { Stream } = require('../src/stream'), { decide, join } = require('../src/language');
test('fillers', () => { eq(T.removeFillers('um, so we should uh go'), 'So we should go'); eq(T.removeFillers('The umbrella hummed'), 'The umbrella hummed'); });
test('dictionary', () => { eq(T.applyDictionary('ask ravee about vani', [{ word: 'Ravi', heard: 'ravee' }, { word: 'Voice Flow', heard: 'vani' }]), 'ask Ravi about Voice Flow'); eq(T.applyDictionary('నేను హైదరాబాద్ లో', [{ word: 'Hyderabad', heard: 'హైదరాబాద్' }]), 'నేను Hyderabad లో'); });
test('dictionary keeps $ literal', () => eq(T.applyDictionary('pay cash', [{ word: '$&', heard: 'cash' }]), 'pay $&'));
test('snippets', () => { const s = [{ trigger: 'my email', text: 'a@b.c' }, { trigger: 'my email signature', text: 'Regards' }]; eq(T.exactSnippet('My email.', s).text, 'a@b.c'); eq(T.inlineSnippets('send to my email please', s), 'send to a@b.c please'); eq(T.inlineSnippets('add my email signature', s), 'add Regards'); });
test('cleanup guard', () => {
  eq(T.acceptCleanup('um can we meet at uh five no wait six pm tomorrow', 'Can we meet at 6 pm tomorrow?', 'en'), true);
  eq(T.acceptCleanup('what is the capital of france', 'The capital city of France is Paris, a beautiful place.', 'en'), false);
  eq(T.acceptCleanup('హలో నేను రేపు వస్తాను', 'Hello, I will come tomorrow.', 'te'), false);
  eq(T.acceptCleanup('नमस्ते मैं कल आऊंगा', 'नमस्ते, मैं कल आऊंगा।', 'hi'), true);
  eq(T.acceptCleanup('नमस्ते मैं कल आऊंगा', 'नमस्ते, मैं आज नहीं जाऊंगा।', 'hi'), false);
});
test('tone', () => { eq(T.applyTone('Hey, are you free? Let me know.', 'very-casual'), 'hey are you free? let me know'); eq(T.applyTone('Sounds good.', 'casual'), 'Sounds good'); eq(T.applyTone('Sounds good.', 'formal'), 'Sounds good.'); });
test('category', () => { eq(T.category({ exe: 'chrome.exe', title: 'Inbox - Gmail' }), 'email'); eq(T.category({ exe: 'slack.exe', title: '' }), 'work'); eq(T.category({ exe: 'notepad.exe', title: 'x' }), 'other'); });
const run = (steps, map) => { const h = new Hotkeys(map || { en: 'ctrl+win', hi: 'alt+win', te: 'shift+win', command: 'ctrl+alt+win' }), ev = []; for (const e of ['start', 'stop', 'cancel', 'lock', 'mode', 'disarm']) h.on(e, m => ev.push(m && e !== 'disarm' ? e + ':' + m : e)); for (const [t, keys] of steps) { const k = keys.split(' '); h.tick({ mods: { ctrl: k.includes('c'), alt: k.includes('a'), shift: k.includes('s'), win: k.includes('w') }, key: k.includes('K') ? 'space' : '', space: k.includes('sp') || k.includes('K'), esc: k.includes('esc'), other: k.includes('x') }, t); } return ev.join(' '); };
test('hold and release', () => eq(run([[0, 'c w'], [200, 'c w'], [1500, 'c'], [1545, 'c'], [1560, '']]), 'start:en stop:en'));
test('quick tap is ignored', () => eq(run([[0, 'c w'], [160, 'c w'], [300, ''], [345, '']]), 'start:en cancel:en'));
test('Win+Shift+S is left alone', () => eq(run([[0, 's w'], [60, 's w x'], [90, 's w'], [400, 's w'], [500, '']]), 'disarm'));
test('command upgrade', () => eq(run([[0, 'c w'], [200, 'c w'], [300, 'c a w'], [1500, ''], [1545, '']]), 'start:en mode:command stop:command'));
test('hands-free', () => eq(run([[0, 'c w'], [200, 'c w'], [400, 'c w sp'], [500, ''], [9000, 'x'], [9100, 'c w'], [9200, 'c w'], [9900, 'c w'], [9950, '']]), 'start:en lock stop:en'));
test('hands-free escape', () => eq(run([[0, 'c w'], [200, 'c w'], [400, 'c w sp'], [500, ''], [900, 'esc'], [950, '']]), 'start:en lock cancel:en'));
test('extra modifier or a glitch does not stop recording', () => eq(run([[0, 'c w'], [200, 'c w'], [900, 'c s w'], [1200, 'c'], [1212, 'c w'], [2000, 'c w'], [2500, ''], [2545, '']]), 'start:en stop:en'));
const tone = (s, a = .1) => Float32Array.from({ length: s * 16000 }, (_, i) => a * Math.sin(i / 5));
const feed = (st, x) => { for (let i = 0; i < x.length; i += 1280) st.push(x.slice(i, i + 1280)); };
test('stream covers all speech once and gets a head start', async () => {
  const got = [], st = new Stream(async x => { got.push(x.length); return { text: String(x.length) }; }, { minLen: 3, pause: .3 });
  for (const [s, a] of [[1, .0005], [4, .1], [.5, .0005], [2, .1]]) { feed(st, tone(s, a)); await null; await new Promise(r => setImmediate(r)); }
  feed(st, tone(.3, .0005)); await new Promise(r => setImmediate(r)); const n = got.length, out = await st.finish();
  eq(out.length, 2); eq(got.length, n, 'nothing left to do at release');
});
test('stream: silence gives nothing, endless speech is still cut', async () => { const st = new Stream(async x => ({ text: 'x' + x.length })); feed(st, tone(3, .0004)); eq((await st.finish()).length, 0); const l = []; const b = new Stream(async x => { l.push(x.length); return { text: 'x' }; }); feed(b, tone(60)); await b.finish(); eq(l.every(n => n <= 22.1 * 16000), true); eq(l.reduce((a, c) => a + c, 0), 960000); });
test('language choice', () => { const e = (conf, vote) => [{ conf, vote, tokens: 9, text: 'x' }]; eq(decide(e(-.03, 'en'), [{ text: 'हैलो' }]).lang, 'en'); eq(decide(e(-.5, 'ta'), [{ text: 'హలో' }]).lang, 'te'); eq(decide(e(-.4, 'ur'), [{ text: 'नमस्ते' }]).lang, 'hi'); eq(decide(e(-.1, 'hi'), [{ text: 'नमस्ते' }], 'en').lang, 'en'); eq(decide([], [{ text: 'హలో' }]).lang, 'te'); });
test('long pauses become full stops', () => eq(join([{ text: 'నేను వస్తాను', gap: 1 }, { text: 'మీరు రండి', gap: 0 }], 'te'), 'నేను వస్తాను. మీరు రండి'));
test('cleanup only when needed', () => { eq(T.needsCleanup('Can we meet at five, no wait, six?'), true); eq(T.needsCleanup('Please send me the the file.'), true); eq(T.needsCleanup('Please send me the file tomorrow.'), false); });
test('quiet microphone is still heard', async () => { const st = new Stream(async x => ({ text: 'x' })); feed(st, tone(.5, .0002)); feed(st, tone(2, .003)); eq((await st.finish()).length, 1); });
test('a clear early decision sticks and the other model waits', async () => {
  const { pair, settle } = require('../src/language'); let busy = 0; const opt = { minLen: 2, pause: .3, probe: 1 };
  const en = new Stream(async x => ({ text: 'hello', conf: -.02, tokens: 20, vote: 'en', words: Array.from({ length: Math.ceil(x.length / 4800) }, (_, i) => ({ w: 'hello', t: i * .3, c: -.02 })) }), opt), ind = new Stream(async () => { busy++; return { text: 'हैलो' }; }, opt); pair(en, ind);
  const x = tone(1.5); for (let i = 0; i < x.length; i += 1280) { en.push(x.slice(i, i + 1280)); ind.push(x.slice(i, i + 1280)); await new Promise(r => setImmediate(r)); }
  const before = busy; feed(en, tone(3)); feed(ind, tone(3)); const r = await settle(en, ind); eq(r.lang, 'en'); eq(busy, before, 'other model ran before the answer'); eq((await r.alt).includes('हैलो'), true);
});
test('Hindi that opens with English words is still Hindi', async () => {
  const { pair, settle } = require('../src/language'), opt = { minLen: 3, pause: .3, probe: 1 };
  const en = new Stream(async x => x.length < 24000 ? { text: 'University of', conf: -.03, tokens: 12, vote: 'en' } : { text: 'University liktehei', conf: -.35, tokens: 40, vote: '' }, opt), ind = new Stream(async () => ({ text: 'यूनिवर्सिटी लिखते हैं' }), opt); pair(en, ind);
  const x = tone(4); for (let i = 0; i < x.length; i += 1280) { en.push(x.slice(i, i + 1280)); ind.push(x.slice(i, i + 1280)); await new Promise(r => setImmediate(r)); }
  eq((await settle(en, ind)).lang, 'hi');
});
test('start tone is removed, speech-like sound is kept', () => { const { removeTone } = require('../src/tone'), t = Float32Array.from({ length: 1600 }, (_, i) => .05 * Math.sin(2 * Math.PI * 880 * i / 16000)); eq(removeTone(t).every(v => v === 0), true); const v = Float32Array.from({ length: 1600 }, (_, i) => .05 * [130, 260, 390, 520, 650, 1300, 2400].reduce((s, f) => s + Math.sin(2 * Math.PI * f * i / 16000), 0)); eq(removeTone(v).every(x => x === 0), false); });
test('one alphabet per dictation', () => { const { join } = require('../src/language'); eq(join([{ text: 'ఉ', gap: .2 }, { text: 'अभिल क्रोम', gap: 0 }], 'hi'), 'उ अभिल क्रोम'); eq(join([{ text: 'ప్రధాन', gap: 0 }], 'te'), 'ప్రధాన'); });
test('long silence before a short word is dropped', async () => { const got = [], st = new Stream(async x => { got.push(x.length); return { text: 'x' }; }, { minLen: .3, pause: .5, trim: true }); feed(st, tone(8, .0003)); feed(st, tone(.4, .1)); feed(st, tone(1, .0003)); await st.finish(); eq(got.every(n => n < 1.8 * 16000), true, got.join()); });
test('an early wrong guess of Telugu does not stick', async () => {
  const { pair, settle } = require('../src/language'), opt = { minLen: 6, pause: .4, probe: 1 };
  const en = new Stream(async x => x.length < 40000 ? { text: 'insam', conf: -.5, tokens: 12 } : { text: 'In some areas boiling water', conf: -.03, tokens: 26 }, opt), ind = new Stream(async () => ({ text: 'ఇన్ సమ్' }), opt); pair(en, ind);
  const x = tone(5); for (let i = 0; i < x.length; i += 1280) { en.push(x.slice(i, i + 1280)); ind.push(x.slice(i, i + 1280)); await new Promise(r => setImmediate(r)); } eq((await settle(en, ind)).lang, 'en');
});
const CS = { dictate: 'ctrl+space', command: 'alt+space' };
test('your own keys: Ctrl + Space, hold and release', () => { eq(run([[0, 'c'], [50, 'c K'], [220, 'c K'], [1500, 'c'], [1545, 'c'], [1600, '']], CS), 'start:dictate stop:dictate'); eq(run([[0, 'a K'], [200, 'a K'], [1500, ''], [1545, '']], CS), 'start:command stop:command'); });
test('a single key such as F8 works', () => { const h = new Hotkeys({ dictate: 'f8' }), ev = []; for (const e of ['start', 'stop']) h.on(e, () => ev.push(e)); const k = (t, on) => h.tick({ mods: {}, key: on ? 'f8' : '' }, t); k(0, 1); k(200, 1); k(1500, 0); k(1545, 0); eq(ev.join(' '), 'start stop'); });
test('twice quickly goes hands-free, with any shortcut', () => { eq(run([[0, 'c K'], [80, ''], [200, 'c K'], [260, ''], [9000, 'c K'], [9100, '']], CS), 'disarm start:dictate lock stop:dictate'); eq(run([[0, 'c w'], [80, ''], [200, 'c w'], [260, ''], [9000, 'c w'], [9100, '']]), 'disarm start:en lock stop:en'); eq(run([[0, 'c w'], [80, ''], [900, 'c w'], [1100, 'c w'], [2500, ''], [2545, '']]), 'disarm start:en stop:en'); });
test('which keys can be a shortcut', { skip: process.platform === 'darwin' }, () => { const C = require('../src/chords'); for (const c of ['ctrl+space', 'alt+space', 'alt+win', 'ctrl+alt+k', 'f9', 'ctrl+shift+/', 'win+j', 'ctrl+num5', 'shift+f6']) eq(C.problem(c), '', c); for (const c of ['ctrl', 'a', 'shift+a', 'ctrl+c', 'alt+f4', 'win+l', 'space']) eq(C.problem(c) !== '', true, c); eq(C.label('ctrl+alt+space'), 'Ctrl + Alt + Space'); eq(C.accelerator('win+alt+f2'), 'Alt+Super+F2'); eq(C.accelerator('alt+win'), ''); eq(C.make(['win', 'ctrl'], 'k'), 'ctrl+win+k'); });
const LS = { dictate: 'ctrl+win', long: 'alt+win', command: 'ctrl+alt+win' };
test('long speaking: one press starts, the next ends', () => { eq(run([[0, 'a w'], [60, ''], [400, ''], [60000, 'x'], [90000, 'a w'], [90050, '']], LS), 'start:dictate lock:true stop:dictate'); eq(run([[0, 'a w'], [130, 'a w'], [800, 'a w'], [900, ''], [9000, 'a w'], [9100, '']], LS), 'start:dictate lock:true stop:dictate'); eq(run([[0, 'a w'], [130, 'a w'], [200, ''], [9000, 'c w'], [9100, '']], LS), 'start:dictate lock:true stop:dictate'); });
test('long speaking leaves other shortcuts alone', () => { eq(run([[0, 'a w'], [40, 'a w x'], [90, '']], LS), 'disarm'); eq(run([[0, 'c w'], [200, 'c w'], [1500, ''], [1545, '']], LS), 'start:dictate stop:dictate'); eq(run([[0, 'a'], [20, 'a w'], [60, 'c a w'], [400, 'c a w'], [1500, ''], [1545, '']], LS).startsWith('start:command'), true); });
test('mixed languages', () => {
  const { merge, text, alike, sound, doubtful } = require('../src/mix'), mk = (s, c, t, d) => s.split(' ').map((w, i) => ({ w, c, t: t + i * d })), go = (a, b) => text(merge(a, b));
  // Said by the user: Telugu first, then English.
  eq(go([...mk('For example,', -.01, 0, .5), ...mk('irojo vodiyam varsham pade akasumbundi', -.35, 1.3, .6), ...mk('But there is also a chance of cyclone.', -.01, 5.4, .35)], [...mk('ఫర్ ఎగ్జాంపుల్ ఈరోజు ఉదయం వర్షం పడే అవకాశం ఉంది', 0, 0, .6), ...mk('బట దేర ఇజ ఆల్సో ఏ చాంస ఆఫ సాఇక్లోన', 0, 5.2, .36)]), 'For example ఈరోజు ఉదయం వర్షం పడే అవకాశం ఉంది But there is also a chance of cyclone.');
  // Telugu that only sounds like English stays Telugu, however sure the English model is.
  eq(go(mk('Kani chala mandi prajalu', -.05, 0, .5), mk('కానీ చాలా మంది ప్రజలు', 0, 0, .5)), 'కానీ చాలా మంది ప్రజలు');
  // One English word, with and without an ending.
  eq(go([...mk('Video games,', -.04, 0, .5), ...mk('chustunnaru', -.4, 1, .5)], mk('వీడియో గేమ్స్లో చూస్తున్నారు', 0, 0, .5)), 'Video games లో చూస్తున్నారు');
  eq(alike(sound('carpenters'), sound('कारपेंटर्स')) > .8, true); eq(doubtful(mk('He sat down on the log', -.02, 0, .3)), false); eq(doubtful(mk('irojo vodiyam varsham', -.4, 0, .3)), true);
});
test('mixing works in Hindi and in languages added later', () => {
  const { merge, text } = require('../src/mix'), { script, oneScript, LANGS } = require('../src/languages'), mk = (s, c, t, d) => s.split(' ').map((w, i) => ({ w, c, t: t + i * d })), go = (a, b) => text(merge(a, b));
  const tail = mk('but there is a meeting tomorrow.', -.01, 2, .35);
  for (const [native, heard, own] of [
    ['आज सुबह बारिश होगी', 'aj subah barish hogi', 'बट देर इज अ मीटिंग टुमारो'], ['ఈరోజు ఉదయం వర్షం పడుతుంది', 'irojo vodiyam varsham padutundi', 'బట్ దేర్ ఇజ్ అ మీటింగ్ టుమారో'],
    ['இன்று காலை மழை பெய்யும்', 'indru kalai malai peyyum', 'பட் தேர் இஸ் அ மீட்டிங் டுமாரோ'], ['ಇಂದು ಬೆಳಿಗ್ಗೆ ಮಳೆ ಬರುತ್ತದೆ', 'indu beligge male baruttade', 'ಬಟ್ ದೇರ್ ಇಸ್ ಅ ಮೀಟಿಂಗ್ ಟುಮಾರೋ'],
    ['আজ সকালে বৃষ্টি হবে', 'aj sokale brishti hobe', 'বাট দেয়ার ইজ অ মিটিং টুমরো'], ['ഇന്ന് രാവിലെ മഴ പെയ്യും', 'innu ravile mazha peyyum', 'ബട്ട് ദേർ ഈസ് അ മീറ്റിംഗ് ടുമോറോ'],
    ['آج صبح بارش ہوگی', 'aj subah barish hogi', 'بٹ دیر از ا میٹنگ ٹومارو'], // an alphabet that cannot be compared by sound
  ]) eq(go([...mk(heard, -.35, 0, .5), ...tail], [...mk(native, 0, 0, .5), ...mk(own, 0, 1.9, .35)]), native + ' but there is a meeting tomorrow.');
  eq(go(mk('Internet logo', -.02, 0, .5), mk('इंटरनेट लोगों', 0, 0, .5)), 'Internet लोगों');
  // One English word in the middle. The short word before it is not swallowed.
  eq(go([...mk('Is chemical', -.02, 0, .4), ...mk('ka naam', -.4, .9, .3)], mk('इसे केमिकल का नाम', 0, 0, .4)), 'इसे chemical का नाम');
  eq(go(mk('pencil kodi', -.03, 0, .5).map((w, i) => i ? { ...w, c: -.4 } : w), mk('ಪೆನ್ಸಿಲ್ ಕೊಡಿ', 0, 0, .5)), 'pencil ಕೊಡಿ');
  for (const [k, l] of Object.entries(LANGS)) eq(script(l.name), k); eq(script('hello', 'latin'), 'latin'); eq(oneScript('ऑफ़िस', 'te'), 'ఆఫిస'); eq(oneScript('కేరళ', 'hi'), 'केरळ');
});
test('Hindi and Telugu in one dictation keep their own letters', () => {
  const { join } = require('../src/language'), { merge, text } = require('../src/mix'), mk = (s, c, t, d) => s.split(' ').map((w, i) => ({ w, c, t: t + i * d }));
  // From the user's own dictation: this Hindi was typed in Telugu letters.
  eq(join([{ text: 'हमें इस नंबर पर आ रहा है', gap: .3 }, { text: 'ఈరోజు వర్షం పడే అవకాశం ఉంది అని చెప్పారు', gap: 0 }], 'te'), 'हमें इस नंबर पर आ रहा है ఈరోజు వర్షం పడే అవకాశం ఉంది అని చెప్పారు');
  eq(join([{ text: 'హమేం ఇస నంబర పర ఆ రహా హై', gap: .3 }, { text: 'ఈరోజు వర్షం పడే అవకాశం ఉంది అని చెప్పారు', gap: 0 }], 'te').startsWith('हमें इस नंबर पर आ रहा है'), true);
  eq(join([{ text: 'ఈరోజు వర్షం పడే అవకాశం ఉంది', gap: .3 }, { text: 'चाला मंचि पनि चेसारु', gap: 0 }], 'te'), 'ఈరోజు వర్షం పడే అవకాశం ఉంది చాలా మంచి పని చేసారు'.replace('చాలా', 'చాలా'));
  eq(text(merge([...mk('number', -.02, .5, .5)], mk('ఇస నంబర పర', 0, 0, .5))), 'ఇస number పర');
  eq(text(merge([...mk('member', -.05, .5, .5)], mk('ఇస నంబర పర', 0, 0, .5))), 'ఇస నంబర పర');
  eq(text(merge([...mk('neutron or proton', -.02, 0, .5), ...mk('se bante hai', -.4, 1.5, .4)], mk('न्यूट्रॉन और प्रोटोन से बनते हैं', 0, 0, .5))), 'neutron और proton से बनते हैं');
});
