// Mac shortcut rules and key codes. Runs on any system.
const test = require('node:test'), eq = require('node:assert').strictEqual, K = require('../src/mac-keys');
function macChords() { const was = process.platform, at = require.resolve('../src/chords'); Object.defineProperty(process, 'platform', { value: 'darwin' }); delete require.cache[at]; try { return require('../src/chords'); } finally { Object.defineProperty(process, 'platform', { value: was }); delete require.cache[at]; } }
const C = macChords();
test('Mac shortcut names and limits', () => {
  eq(C.label('ctrl+alt+win'), 'Control + Option + Command'); eq(C.accelerator('win+f2'), 'Super+F2');
  for (const c of [...Object.values(C.DEFAULT), 'ctrl+space', 'f9', 'ctrl+alt+k', 'ctrl+win+k', 'alt+f5']) eq(C.problem(c), '', c);
  for (const c of ['win', 'a', 'shift+a', 'alt+a', 'win+c', 'win+v', 'win+q', 'win+space', 'shift+win+4', 'ctrl+win+space', 'ctrl+win+q', 'ctrl+up']) eq(C.problem(c) !== '', true, c);
  for (const c of ['win', 'shift+a', 'win+c']) eq(/Ctrl|Alt|Win\b|Windows/.test(C.problem(c)), false, C.problem(c));
});
test('every shortcut key has its own Mac key code', () => {
  const none = Object.keys(C.KEYS).filter(k => !(C.KEYS[k][0] in K.CODE)); eq(none.join(), 'f21,f22,f23,f24,scrolllock'); // keys no Mac has
  const all = Object.values(K.CODE); eq(new Set(all).size, all.length); eq(K.CODE[86], 9); eq(K.CODE[67], 8);
});
test('Mac modifier flags', () => { const m = K.mods(0x40000 | 0x80000); eq([m.ctrl, m.alt, m.shift, m.win].join(), 'true,true,false,false'); eq(K.mods(0x100000).win, true); });
test('Mac app names pick the right style', () => { const { category } = require('../src/text'); eq(category({ exe: 'Mail', title: '' }), 'email'); eq(category({ exe: 'Messages', title: '' }), 'personal'); eq(category({ exe: 'Google Chrome', title: 'Inbox (2) - Gmail' }), 'email'); eq(category({ exe: 'TextEdit', title: 'mail' }), 'other'); });
