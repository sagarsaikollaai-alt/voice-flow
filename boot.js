// Starts Voice Flow: the version that came with the installer, or a newer one that the app fetched itself (src/updates.js). A fetched version that fails to start is dropped and the installed one is used again.
const { app } = require('electron'), path = require('path'), U = require('./src/updates');
let start = __dirname; try { start = U.choose(__dirname, require('./src/home').data(), app.isPackaged || !!process.env.VF_UPDATES); } catch {}
try { require(path.join(start, 'main.js')); } catch (e) { if (start === __dirname) throw e; U.drop(require('./src/home').data()); app.relaunch(); app.exit(0); }
