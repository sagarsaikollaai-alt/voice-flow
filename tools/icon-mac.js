// Draws build/icon.png for the Mac app (run with electron). Mac icons keep a margin around the shape.
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
app.setPath('userData', path.join(app.getPath('temp'), 'voiceflow-icon'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); await w.loadURL('about:blank');
  const png = await w.webContents.executeJavaScript(`(()=>{const c=document.createElement('canvas');c.width=c.height=1024;const g=c.getContext('2d'),n=824;g.translate(100,100);g.fillStyle='#fbeadf';g.beginPath();g.roundRect(0,0,n,n,n*.225);g.fill();g.fillStyle='#e0602a';[.34,.66,.46,.78,.38].forEach((h,i)=>{const x=n*(.15+i*.155),b=n*.085;g.beginPath();g.roundRect(x,n*(1-h)/2,b,n*h,b/2);g.fill()});return c.toDataURL('image/png').split(',')[1]})()`);
  fs.writeFileSync(path.join(__dirname, '../build/icon.png'), Buffer.from(png, 'base64')); app.exit(0);
});
