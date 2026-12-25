// Records how the merged Hindi+Telugu model differs from the published Hindi file (a few KB), so users never download both.
const fs = require('fs'), a = fs.readFileSync(process.argv[2]), b = fs.readFileSync(process.argv[3]), W = 4096, ops = [], lit = []; let from = 0;
const index = new Map(); for (let i = 0; i + W <= a.length; i += W) { const k = a.toString('latin1', i, i + 32); if (!index.has(k)) index.set(k, []); index.get(k).push(i); }
for (let p = 0; p < b.length;) {
  let hit = null; for (const i of index.get(b.toString('latin1', p, p + 32)) || []) if (i + W <= a.length && p + W <= b.length && a.compare(b, p, p + W, i, i + W) === 0) { hit = i; break; }
  if (hit == null) { p++; continue; }
  let s = hit, d = p; while (s > 0 && d > from && a[s - 1] === b[d - 1]) { s--; d--; }
  let n = p - d + W; while (s + n + 65536 <= a.length && d + n + 65536 <= b.length && a.compare(b, d + n, d + n + 65536, s + n, s + n + 65536) === 0) n += 65536; while (s + n < a.length && d + n < b.length && a[s + n] === b[d + n]) n++;
  if (d > from) lit.push(b.subarray(from, d)), ops.push([-1, d - from]); ops.push([s, n]); from = p = d + n;
}
if (from < b.length) lit.push(b.subarray(from)), ops.push([-1, b.length - from]);
const h = Buffer.from(JSON.stringify(ops)), z = Buffer.alloc(4); z.writeUInt32LE(h.length); fs.writeFileSync(process.argv[4], require('zlib').brotliCompressSync(Buffer.concat([z, h, ...lit]))); console.log('ops', ops.length, 'patch bytes', fs.statSync(process.argv[4]).size);
