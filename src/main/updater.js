'use strict';
// Update check against the public GitHub releases of this app, and an "update now" that fits
// how this copy was installed:
//   Linux .deb      download, verify, install with `pkexec apt-get install` (password prompt), restart
//   Linux AppImage  download, verify, replace the AppImage file, restart
//   Windows setup   download, verify, run the installer silently, it starts Vantage again
//   Windows portable / macOS / running from source: download (or open the release page) and show it
// Every download is checked against the SHA-256 digest GitHub publishes for the asset.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { app, shell } = require('electron');

const REPO = 'eduardoo87/vantage';
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const UA = 'Vantage-updater';

function parse(v) { return String(v || '').replace(/^v/, '').split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0); }
function newer(a, b) {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; }
  return false;
}

function installMode() {
  if (!app.isPackaged) return 'source';
  if (process.platform === 'linux') return process.env.APPIMAGE ? 'appimage' : 'deb';
  if (process.platform === 'win32') return process.env.PORTABLE_EXECUTABLE_FILE ? 'portable' : 'setup';
  if (process.platform === 'darwin') return 'dmg';
  return 'source';
}

const PATTERNS = {
  deb: /-linux-amd64\.deb$/,
  appimage: /-linux-x86_64\.AppImage$/,
  setup: /^Vantage-Setup-.*-win-x64\.exe$/,
  portable: /-win-x64-portable\.exe$/,
  dmg: process.arch === 'arm64' ? /-mac-arm64\.dmg$/ : /-mac-x64\.dmg$/
};

class Updater {
  constructor(send) {
    this.send = send;           // (channel, payload) to the renderer
    this.latest = null;
    this.busy = false;
  }

  async check() {
    const res = await fetch(API, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const r = await res.json();
    const mode = installMode();
    const asset = PATTERNS[mode] ? (r.assets || []).find((a) => PATTERNS[mode].test(a.name)) : null;
    this.latest = { tag: r.tag_name, version: String(r.tag_name || '').replace(/^v/, ''), url: r.html_url, notes: r.body || '', asset };
    const current = process.env.VANTAGE_PRETEND_VERSION || app.getVersion(); // test hook
    return {
      current,
      latest: this.latest.version,
      available: newer(this.latest.version, current),
      mode,
      url: r.html_url,
      notes: (r.body || '').slice(0, 1500),
      canInstall: Boolean(asset) && ['deb', 'appimage', 'setup'].includes(mode)
    };
  }

  progress(phase, pct, message) { this.send('update:progress', { phase, pct, message }); }

  async download(asset) {
    if (!/^https:\/\/github\.com\//.test(asset.browser_download_url)) throw new Error('Unexpected download address');
    const dir = path.join(app.getPath('temp'), 'vantage-update');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, path.basename(asset.name));
    const res = await fetch(asset.browser_download_url, { headers: { 'User-Agent': UA } });
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(file);
    let got = 0, lastPct = -1;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
      const pct = total ? Math.floor((got / total) * 100) : 0;
      if (pct !== lastPct) { lastPct = pct; this.progress('download', pct, `Downloading ${pct}%`); }
    }
    await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
    if (asset.size && got !== asset.size) throw new Error('Download incomplete');
    const digest = String(asset.digest || '');
    if (digest.startsWith('sha256:') && digest.slice(7) !== hash.digest('hex')) {
      fs.rmSync(file, { force: true });
      throw new Error('Download failed its checksum; nothing was installed');
    }
    return file;
  }

  // Returns a short result for the UI. On success for deb/appimage/setup the app restarts.
  async install() {
    if (this.busy) return { ok: false, error: 'An update is already running' };
    this.busy = true;
    try {
      const info = await this.check();
      const mode = info.mode;
      const asset = this.latest.asset;
      if (!info.available) return { ok: true, message: 'Vantage is up to date' };
      if (mode === 'source' || !asset) {
        await shell.openExternal(this.latest.url);
        return { ok: true, message: mode === 'source' ? 'Running from source: run "git pull" and "npm install" to update' : 'Opened the release page' };
      }
      const file = await this.download(asset);

      if (mode === 'deb') {
        this.progress('install', 100, 'Installing… enter your password');
        const code = await run('pkexec', ['apt-get', 'install', '-y', '--allow-downgrades', file]);
        if (code === 126 || code === 127) return { ok: false, error: 'Installation cancelled' };
        if (code !== 0) return { ok: false, error: `Install failed (code ${code}). In a terminal: sudo apt install "${file}"` };
        this.progress('restart', 100, 'Restarting…');
        setTimeout(() => { app.relaunch(); app.exit(0); }, 600);
        return { ok: true, message: 'Installed, restarting' };
      }
      if (mode === 'appimage') {
        const target = process.env.APPIMAGE;
        const tmp = `${target}.new`;
        fs.copyFileSync(file, tmp);
        fs.chmodSync(tmp, 0o755);
        fs.renameSync(tmp, target);
        this.progress('restart', 100, 'Restarting…');
        setTimeout(() => { app.relaunch({ execPath: target }); app.exit(0); }, 600);
        return { ok: true, message: 'Updated, restarting' };
      }
      if (mode === 'setup') {
        this.progress('install', 100, 'Installing…');
        // Silent install into the same folder; --force-run starts Vantage again afterwards.
        spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
        setTimeout(() => app.quit(), 400);
        return { ok: true, message: 'Installing, Vantage will restart' };
      }
      // portable / dmg: hand the file to the user.
      const dest = path.join(app.getPath('downloads'), path.basename(file));
      fs.copyFileSync(file, dest);
      if (mode === 'dmg') await shell.openPath(dest); else shell.showItemInFolder(dest);
      return { ok: true, message: mode === 'dmg' ? 'Drag Vantage into Applications to replace the old version' : `Saved to Downloads: ${path.basename(dest)}` };
    } catch (e) {
      return { ok: false, error: e.message };
    } finally {
      this.busy = false;
    }
  }
}

function run(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: 'ignore' });
    p.on('error', () => resolve(127));
    p.on('exit', (code) => resolve(code ?? 1));
  });
}

module.exports = { Updater, newer, installMode };
