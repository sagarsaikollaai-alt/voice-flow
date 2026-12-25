// Shows how Windows reports a held chord over time: node test/keytrace.js alt+win
const w = require('../src/win32'), koffi = require('koffi');
const kb = koffi.load('user32.dll').func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 f, uintptr_t e)');
const VK = { ctrl: 0x11, alt: 0x12, shift: 0x10, win: 0x5b }, keys = (process.argv[2] || 'alt+win').split('+');
const sleep = ms => new Promise(r => setTimeout(r, ms)), f = m => Object.keys(m).filter(k => m[k]).join('+') || '-';
(async () => {
  for (const neutral of [false, true]) {
    const t0 = Date.now(); let last = '', done = false;
    const see = () => { const s = f(w.mods()) + ' ' + w.activeApp().exe; if (s !== last) { console.log(neutral ? 'neutral' : 'plain  ', Date.now() - t0, s); last = s; } };
    keys.forEach(k => kb(VK[k], 0, 0, 0));
    try { while (Date.now() - t0 < 2500) { see(); if (neutral && !done && Date.now() - t0 > 200) { done = true; w.neutralKey(); } await sleep(10); } }
    finally { w.neutralKey(); [...keys].reverse().forEach(k => kb(VK[k], 0, 2, 0)); }
    await sleep(50); see(); await sleep(400);
  }
})();
