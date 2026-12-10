// Renders build/icon.svg to build/icon.png (1024px) using Electron itself.
// Run with:  npx electron scripts/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const svgPath = path.join(__dirname, '..', 'build', 'icon.svg');
const outPath = path.join(__dirname, '..', 'build', 'icon.png');

app.whenReady().then(async () => {
  const svg = fs.readFileSync(svgPath, 'utf8');
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  const html = `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', '<svg width="1024" height="1024" ')}</body></html>`;
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 500));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  fs.writeFileSync(outPath, img.resize({ width: 1024, height: 1024 }).toPNG());
  console.log('wrote', outPath);
  app.quit();
});
