// node test/mac/models.js <folder>  The app's own first-time download.
const M = require('../../src/models'), T0 = Date.now(); let last = 0;
M.download(process.argv[2], s => { if (Date.now() - last > 15000) { last = Date.now(); console.log(s.step, (s.done / 1e9).toFixed(2), 'of', (s.total / 1e9).toFixed(2)); } }).then(() => console.log('downloaded in', ((Date.now() - T0) / 1000).toFixed(0) + 's, missing:', M.missing(process.argv[2]).length));
