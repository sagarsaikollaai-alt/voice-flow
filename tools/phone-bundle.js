// node tools/phone-bundle.js  Puts the shared code, interface and data into the Android app.
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), out = path.join(R, 'android/app/src/main/assets'), read = f => fs.readFileSync(path.join(R, f), 'utf8');
// Older phones have older web engines.
const old = code => require('esbuild').transformSync(code, { target: 'chrome79', charset: 'utf8' }).code;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const mods = {}, add = f => { if (mods[f]) return; const code = f.endsWith('.json') ? 'module.exports = ' + read(f) : read(f); mods[f] = 'pending'; mods[f] = code.replace(/require\('(\.[^']+)'\)/g, (_, p) => { let t = path.posix.join(path.posix.dirname(f), p); t = [t, t + '.js', t + '.json'].find(x => fs.existsSync(path.join(R, x)) && fs.statSync(path.join(R, x)).isFile()); if (!t) throw new Error(f + ' needs ' + p); add(t); return `require('${t}')`; }); };
add('phone/core.js');
const bundle = `(() => { const M = {${Object.entries(mods).map(([k, v]) => `\n${JSON.stringify(k)}(module, exports, require, __dirname) {\n${v}\n}`).join(',')}\n}, C = {};
const fs = { readFileSync: p => window.Native.asset(p.split('/').pop()) }, path = { join: (...a) => a.join('/') };
const require = n => { if (n === 'fs') return fs; if (n === 'path') return path; if (!C[n]) { C[n] = { exports: {} }; M[n](C[n], C[n].exports, require, ''); } return C[n].exports; }; require('phone/core.js'); })();`;
fs.writeFileSync(path.join(out, 'core.js'), old(bundle)); fs.writeFileSync(path.join(out, 'core.html'), '<!doctype html><meta charset="utf-8"><script src="old.js"></script><script src="core.js"></script>');
fs.copyFileSync(path.join(R, 'src/english.txt'), path.join(out, 'english.txt')); fs.copyFileSync(path.join(R, 'phone/translate.vocab'), path.join(out, 'translate.vocab')); fs.copyFileSync(path.join(R, 'phone/models.json'), path.join(out, 'models.json')); fs.copyFileSync(path.join(R, 'THIRD-PARTY.txt'), path.join(out, 'THIRD-PARTY.txt'));
fs.writeFileSync(path.join(out, 'index.html'), read('ui/index.html').replace('<title>', '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>').replace('<link rel="stylesheet" href="app.css">', '<link rel="stylesheet" href="app.css"><link rel="stylesheet" href="phone.css">').replace('<script src="app.js">', '<script src="old.js"></script><script src="bridge.js"></script><script src="app.js">'));
for (const [a, b] of [['ui/app.css', 'app.css'], ['phone/phone.css', 'phone.css']]) fs.copyFileSync(path.join(R, a), path.join(out, b)); for (const [a, b] of [['ui/app.js', 'app.js'], ['phone/bridge.js', 'bridge.js'], ['phone/old.js', 'old.js']]) fs.writeFileSync(path.join(out, b), old(read(a)));
console.log('bundled', Object.keys(mods).join(' '));
