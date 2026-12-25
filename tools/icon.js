// Draws build/vaani.ico (run with electron)
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
app.setPath('userData', path.join(app.getPath('temp'), 'vaani-icon'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); await w.loadURL('about:blank');
  const png = async n => Buffer.from(await w.webContents.executeJavaScript(`(()=>{const c=document.createElement('canvas'),n=${n};c.width=c.height=n;const g=c.getContext('2d');g.fillStyle='#fbeadf';g.beginPath();g.roundRect(0,0,n,n,n*.22);g.fill();g.fillStyle='#e0602a';[.34,.66,.46,.78,.38].forEach((h,i)=>{const x=n*(.15+i*.155),b=n*.085;g.beginPath();g.roundRect(x,n*(1-h)/2,b,n*h,b/2);g.fill()});return c.toDataURL('image/png').split(',')[1]})()`), 'base64');
  const sizes = [16, 24, 32, 48, 64, 128, 256], imgs = []; for (const s of sizes) imgs.push(await png(s));
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
  sizes.forEach((s, i) => { const o = 6 + i * 16; head[o] = head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(imgs[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += imgs[i].length; });
  fs.mkdirSync('build', { recursive: true }); fs.writeFileSync('build/vaani.ico', Buffer.concat([head, ...imgs])); app.exit(0);
});
