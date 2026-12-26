// node tools/slim.js in.onnx out.onnx keep  Makes a speech model far smaller to download: its stored weights are rounded to coarser steps, so the file compresses well.
// The result is an ordinary model of the same size on disk; only the .gz that people download is small. keep: how many steps fit in one standard deviation (3 = fine, 1.5 = coarse).
const fs = require('fs'), zlib = require('zlib');
const varint = (b, p) => { let v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128); return [v, p]; };
function* fields(b, p, end) { while (p < end) { let k; [k, p] = varint(b, p); const w = k & 7, n = Math.floor(k / 8); if (w === 0) { let v; [v, p] = varint(b, p); yield { n, v }; } else if (w === 2) { let l; [l, p] = varint(b, p); yield { n, a: p, z: p + l }; p += l; } else p += w === 1 ? 8 : 4; } }
// Every stored tensor: name, type, shape and where its bytes are.
function tensors(b) { const out = []; for (const g of fields(b, 0, b.length)) if (g.n === 7 && g.a) for (const t of fields(b, g.a, g.z)) if (t.n === 5 && t.a) { const x = { dims: [], name: '' }; for (const f of fields(b, t.a, t.z)) { if (f.n === 1) { if (f.a) { let p = f.a, v; while (p < f.z) { [v, p] = varint(b, p); x.dims.push(v); } } else x.dims.push(f.v); } if (f.n === 2) x.type = f.v; if (f.n === 13) { const kv = {}; for (const e of fields(b, f.a, f.z)) kv[e.n] = b.toString('utf8', e.a, e.z); (x.ext ||= {})[kv[1]] = kv[2]; } if (f.n === 8) x.name = b.toString('utf8', f.a, f.z); if (f.n === 5) x.one = f.a ? varint(b, f.a)[0] : f.v; if (f.n === 9) { x.a = f.a; x.z = f.z; } } out.push(x); } return out; }
// data: the weights, when a model keeps them in a separate file.
function slim(b, keep, data = b) {
  const list = tensors(b), by = Object.fromEntries(list.map(t => [t.name, t])); if (data !== b) for (const t of list) if (t.ext) { t.a = +t.ext.offset; t.z = t.a + +t.ext.length; }
  for (const t of list) if ((t.type === 2 || t.type === 3) && t.z - t.a > 20000) {
    const w = t.ext ? data : b, zp = by[t.name.replace(/_quantized$/, '_zero_point')], zero = (zp?.a ? b[zp.a] : zp?.one ?? NaN) << (t.type === 3 ? 24 : 0) >> (t.type === 3 ? 24 : 0), n = t.z - t.a; let s = 0; if (!zp) throw new Error('no zero point for ' + t.name);
    const get = i => (t.type === 3 ? w.readInt8(i) : w[i]) - zero; for (let i = t.a; i < t.z; i++) s += get(i) ** 2; const step = Math.max(1, Math.sqrt(s / n) / keep), lo = t.type === 3 ? -128 : 0, hi = lo + 255;
    for (let i = t.a; i < t.z; i++) { const v = Math.min(hi, Math.max(lo, Math.round(Math.round(get(i) / step) * step) + zero)); if (t.type === 3) w.writeInt8(v, i); else w[i] = v; }
  }
  return data;
}
// The table of positions covers 200 seconds of speech; phrases are never longer than 22. The rest is blanked, and what stays loses digits nobody can hear.
const SHAPE = Buffer.from([0x08, 0x01, 0x08, 0x8f, 0x4e, 0x08, 0x80, 0x04]), SHAPE2 = Buffer.from([0x0a, 0x04, 0x01, 0x8f, 0x4e, 0x80, 0x04]);
function positions(b, rows = 1000) {
  let at = b.indexOf(SHAPE); if (at < 0) at = b.indexOf(SHAPE2); if (at < 0) return false; const size = 9999 * 512 * 4; let p = at; for (; p < at + 200; p++) if (b[p] === 0x4a) { const [n, q] = varint(b, p + 1); if (n === size) { p = q; break; } } if (p >= at + 200) return false;
  for (let r = 0; r < 9999; r++) for (let c = 0; c < 512; c++) { const i = p + (r * 512 + c) * 4; if (Math.abs(r - 4999) > rows) b.writeUInt32LE(0, i); else b.writeFloatLE(Math.round(b.readFloatLE(i) * 4096) / 4096, i); } return true;
}
module.exports = { positions, slim, tensors };
if (require.main === module) { const [, , i, o, k] = process.argv, b = fs.readFileSync(i), t = tensors(b); if (!k) { const m = {}; for (const x of t) m[x.type] = (m[x.type] || 0) + (x.z - x.a || 0); console.log(t.length, m, t.filter(x => x.z - x.a > 1e6).slice(0, 5), t.find(x => /zero_point/.test(x.name))); } else { slim(b, +k); console.log('positions', positions(b)); fs.writeFileSync(o, b); const z = zlib.gzipSync(b, { level: 9 }); console.log(k, (b.length / 1e6).toFixed(1), '->', (z.length / 1e6).toFixed(1), 'MB'); } }
