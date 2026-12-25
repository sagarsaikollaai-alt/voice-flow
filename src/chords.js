// Which key combinations can be a shortcut, how Windows and Electron name them, and what to warn about.
const MODS = ['ctrl', 'alt', 'shift', 'win'], KEYS = {}; // name -> [virtual key, Electron accelerator name, label]
const add = (n, vk, acc, label) => { KEYS[n] = [vk, acc, label || acc]; };
for (let i = 0; i < 26; i++) { const c = String.fromCharCode(97 + i); add(c, 65 + i, c.toUpperCase()); }
for (let i = 0; i < 10; i++) { add(String(i), 48 + i, String(i)); add('num' + i, 96 + i, 'num' + i, 'Num ' + i); }
for (let i = 1; i <= 24; i++) add('f' + i, 111 + i, 'F' + i);
add('space', 32, 'Space'); add('insert', 45, 'Insert'); add('home', 36, 'Home'); add('end', 35, 'End'); add('pageup', 33, 'PageUp', 'Page Up'); add('pagedown', 34, 'PageDown', 'Page Down');
add('up', 38, 'Up'); add('down', 40, 'Down'); add('left', 37, 'Left'); add('right', 39, 'Right'); add('scrolllock', 145, 'Scrolllock', 'Scroll Lock');
for (const [c, vk] of [[';', 186], ['=', 187], [',', 188], ['-', 189], ['.', 190], ['/', 191], ['`', 192], ['[', 219], ['\\', 220], [']', 221], ["'", 222]]) add(c, vk, c);
const ALONE = /^(f\d+|insert|scrolllock)$/, USED = { a: 'Select all', b: 'Bold', c: 'Copy', f: 'Find', i: 'Italic', n: 'New', p: 'Print', s: 'Save', t: 'New tab', u: 'Underline', v: 'Paste', w: 'Close tab', x: 'Cut', y: 'Redo', z: 'Undo' };
const split = c => { const p = c.split('+').filter(Boolean); if (c.endsWith('++')) p.push('+'); return { mods: MODS.filter(m => p.includes(m)), key: p.find(k => !MODS.includes(k)) || '' }; };
const make = (mods, key) => [...MODS.filter(m => mods.includes(m)), key].filter(Boolean).join('+');
const mac = process.platform === 'darwin', NAME = mac ? { ctrl: 'Control', alt: 'Option', shift: 'Shift', win: 'Command' } : { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', win: 'Win' };
// On a Mac, Control + Command + Space opens the emoji list, so holding uses Control + Option instead.
const DEFAULT = mac ? { dictate: 'ctrl+alt', command: 'ctrl+alt+win', long: 'alt+win' } : { dictate: 'ctrl+win', command: 'ctrl+alt+win', long: 'alt+win' };
const label = c => { const { mods, key } = split(c); return [...mods.map(m => NAME[m]), ...(key ? [KEYS[key]?.[2] || key] : [])].join(' + '); };
// A problem in plain words, or '' when it is fine to use.
const ADD = `${NAME.ctrl}, ${NAME.alt} or ${NAME.win}`;
function problem(c) {
  const { mods, key } = split(c); if (key && !KEYS[key]) return 'That key can\'t be used. Try another';
  if (!key) return mods.length < 2 ? 'Press at least two keys together, for example ' + label('ctrl+space') : '';
  if (!mods.length) return ALONE.test(key) ? '' : `${label(c)} on its own is needed for typing. Add ${ADD}`;
  if (mods.length === 1 && mods[0] === 'shift' && !ALONE.test(key)) return `Shift with a typing key is needed for typing. Add ${ADD}`;
  if (mac) {
    if (mods.join() === 'alt' && !ALONE.test(key) && key.length === 1) return 'Option with a typing key types special letters. Add Control or Command';
    if (c === 'win+' + key && (USED[key] || /^(q|h|m|o|r|l|,|`|tab|space)$/.test(key)) || /^(shift\+win\+[345z]|alt\+win\+space|ctrl\+win\+(q|f|space)|ctrl\+(up|down|left|right))$/.test(c)) return `${label(c)} is already used by your Mac. Pick another`; return '';
  }
  if (make(mods, key) === `ctrl+${key}` && USED[key]) return `${label(c)} is ${USED[key]} in most apps. Pick another`; if (c === 'alt+f4') return 'Alt + F4 closes apps. Pick another'; if (/^win\+(l|d|e|r|v|tab|space)$/.test(c)) return `Windows needs ${label(c)}. Pick another`; return '';
}
const accelerator = c => { const { mods, key } = split(c); return key ? [...mods.map(m => ({ ctrl: 'Control', alt: 'Alt', shift: 'Shift', win: 'Super' }[m])), KEYS[key][1]].join('+') : ''; };
module.exports = { DEFAULT, MODS, KEYS, split, make, label, problem, accelerator };
