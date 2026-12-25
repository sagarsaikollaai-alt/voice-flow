// Where Voice Flow keeps its data. The app used to be called Vaani, so an existing folder from then is carried over once.
const fs = require('fs'), os = require('os'), path = require('path');
const home = os.homedir(), NOW = path.join(home, '.voiceflow'), OLD = path.join(home, '.vaani');
let dir;
function data() {
  if (process.env.VF_DATA) return process.env.VF_DATA; if (dir) return dir;
  if (!fs.existsSync(path.join(NOW, 'data.json')) && fs.existsSync(path.join(OLD, 'data.json'))) { try { if (fs.existsSync(NOW)) fs.rmdirSync(NOW); // only succeeds when empty
    fs.renameSync(OLD, NOW); try { fs.renameSync(path.join(NOW, 'vaani.log'), path.join(NOW, 'voiceflow.log')); } catch {} } catch { return dir = OLD; } }
  return dir = NOW;
}
module.exports = { data };
