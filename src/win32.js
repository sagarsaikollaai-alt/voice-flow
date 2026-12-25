// Thin Windows API layer: key state polling, synthetic keys, active app lookup.
const koffi = require('koffi');
const u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll');
const GetAsyncKeyState = u.func('int16 __stdcall GetAsyncKeyState(int vKey)');
const keybd_event = u.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr_t extra)');
const GetForegroundWindow = u.func('intptr_t __stdcall GetForegroundWindow()');
const GetWindowThreadProcessId = u.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)');
const GetWindowTextW = u.func('int __stdcall GetWindowTextW(intptr_t hwnd, _Out_ uint16 *buf, int max)');
const OpenProcess = k.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)');
const CloseHandle = k.func('bool __stdcall CloseHandle(intptr_t h)');
const QueryName = k.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 flags, _Out_ uint16 *buf, _Inout_ uint32 *size)');

const VK = { ctrl: 0x11, alt: 0x12, shift: 0x10, lwin: 0x5b, rwin: 0x5c, space: 0x20, esc: 0x1b };
const down = vk => (GetAsyncKeyState(vk) & 0x8000) !== 0;
const mods = () => ({ ctrl: down(VK.ctrl), alt: down(VK.alt), shift: down(VK.shift), win: down(VK.lwin) || down(VK.rwin) });
// Any ordinary key, so real shortcuts such as Win+Shift+S are left alone.
const OTHER = [0x08, 0x09, 0x0d, 0x2c, 0x2e];
for (let v = 0x21; v <= 0x28; v++) OTHER.push(v);
for (let v = 0x30; v <= 0x5a; v++) OTHER.push(v);
for (let v = 0x60; v <= 0x7b; v++) OTHER.push(v);
const otherKeyDown = (skip = []) => OTHER.some(v => !skip.includes(v) && down(v));
const tap = (vk, held = []) => {
  for (const h of held) keybd_event(h, 0, 0, 0);
  keybd_event(vk, 0, 0, 0); keybd_event(vk, 0, 2, 0);
  for (const h of [...held].reverse()) keybd_event(h, 0, 2, 0);
};
const str = (buf, n) => String.fromCharCode(...buf.slice(0, n));
function activeApp() {
  const hwnd = GetForegroundWindow(); if (!hwnd) return { hwnd: 0, exe: '', title: '' };
  const t = new Uint16Array(512), n = GetWindowTextW(hwnd, t, 512), pid = [0];
  GetWindowThreadProcessId(hwnd, pid);
  let exe = ''; const h = OpenProcess(0x1000, false, pid[0]);
  if (h) { const b = new Uint16Array(1024), size = [1024]; if (QueryName(h, 0, b, size)) exe = str(b, size[0]).split('\\').pop(); CloseHandle(h); }
  return { hwnd: Number(hwnd), pid: pid[0], exe: exe.toLowerCase(), title: str(t, n) };
}
// Did the person go to another window since they started speaking?
const moved = (then, now) => !!then?.hwnd && now.hwnd !== then.hwnd;
module.exports = { moved, VK, down, mods, otherKeyDown, activeApp,
  neutralKey: () => tap(0xe8), // unassigned key: stops Windows opening Start when Win is released
  ctrlV: () => tap(0x56, [VK.ctrl]), ctrlC: () => tap(0x43, [VK.ctrl]) };
