// The parts that talk to the operating system: keys, pasting, the app in front, and the speakers. Same interface on Windows and Mac.
const mac = process.platform === 'darwin';
module.exports = { mac, keys: mac ? require('./mac') : require('./win32'), sound: mac ? require('./sound-mac') : require('./sound') };
