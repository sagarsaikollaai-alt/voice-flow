// Shortcuts are stored with Windows key numbers on every system. This turns them into Mac key codes.
const CODE = {}, put = (vk, code) => { CODE[vk] = code; };
[0, 11, 8, 2, 14, 3, 5, 4, 34, 38, 40, 37, 46, 45, 31, 35, 12, 15, 1, 17, 32, 9, 13, 7, 16, 6].forEach((c, i) => put(65 + i, c)); // A-Z
[29, 18, 19, 20, 21, 23, 22, 26, 28, 25].forEach((c, i) => put(48 + i, c)); // 0-9
[82, 83, 84, 85, 86, 87, 88, 89, 91, 92].forEach((c, i) => put(96 + i, c)); // number pad
[122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90].forEach((c, i) => put(112 + i, c)); // F1-F20
for (const [vk, c] of [[8, 51], [9, 48], [13, 36], [27, 53], [32, 49], [33, 116], [34, 121], [35, 119], [36, 115], [37, 123], [38, 126], [39, 124], [40, 125], [45, 114], [46, 117], [186, 41], [187, 24], [188, 43], [189, 27], [190, 47], [191, 44], [192, 50], [219, 33], [220, 42], [221, 30], [222, 39]]) put(vk, c);
const FLAG = { ctrl: 0x40000, alt: 0x80000, shift: 0x20000, win: 0x100000 }; // win is the Command key
const mods = flags => Object.fromEntries(Object.entries(FLAG).map(([k, f]) => [k, (flags & f) !== 0]));
module.exports = { CODE, FLAG, mods };
