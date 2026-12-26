// Join 48 kHz mono 16-bit recordings: join(out, [file, secondsToSkip], ...). Returns the length in seconds.
const fs = require('fs');
module.exports = (out, ...parts) => {
  const body = Buffer.concat(parts.map(([f, skip = 0]) => { const b = fs.readFileSync(f), at = b.indexOf('data'); return b.subarray(at + 8 + Math.round(skip * 48000) * 2, at + 8 + b.readUInt32LE(at + 4)); })), h = Buffer.alloc(44);
  h.write('RIFF'); h.writeUInt32LE(36 + body.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(96000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(body.length, 40);
  fs.writeFileSync(out, Buffer.concat([h, body])); return body.length / 96000;
};
