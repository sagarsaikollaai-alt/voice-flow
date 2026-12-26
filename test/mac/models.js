// node test/mac/models.js <folder>  Adds the extras the way the app does.
const M = require('../../src/models'), T0 = Date.now(), d = process.argv[2]; let last = 0;
(async () => { for (const p of ['te', 'hi', 'translate', 'edit']) await M.download(d, p, s => { if (Date.now() - last > 15000) { last = Date.now(); console.log(p, s.step, (s.done / 1e6).toFixed(0), 'of', (s.total / 1e6).toFixed(0), 'MB'); } }); console.log('downloaded in', ((Date.now() - T0) / 1000).toFixed(0) + 's, missing:', ['te', 'hi', 'translate', 'edit'].filter(p => !M.have(d, p)).join() || 'nothing'); })();
