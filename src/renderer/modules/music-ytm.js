import { icon } from './icons.js';

// YouTube Music in a sandboxed <webview>. The drawer only slides off-screen when closed, so
// playback continues; the mini player reads Media Session metadata from the page.

const YTM = 'https://music.youtube.com/';

const PLAY_PAUSE = `(() => {
  const b = document.querySelector('#play-pause-button');
  if (b) { b.click(); return; }
  const v = document.querySelector('video'); if (v) { v.paused ? v.play() : v.pause(); }
})()`;

const READ = `(() => {
  const m = navigator.mediaSession && navigator.mediaSession.metadata;
  const v = document.querySelector('video');
  const art = m && m.artwork && m.artwork.length ? m.artwork[m.artwork.length - 1].src : '';
  return { title: m ? m.title : '', artist: m ? m.artist : '', album: m ? m.album : '', art,
           playing: !!(v && !v.paused && !v.ended), t: v ? v.currentTime : 0, d: v ? v.duration : 0 };
})()`;

export function createYouTube(ui) {
  let wv = null;
  let ready = false;
  let poll = null;

  function create() {
    if (wv) return;
    localStorage.setItem('ytmUsed', '1');
    wv = document.createElement('webview');
    wv.setAttribute('src', YTM);
    wv.setAttribute('partition', 'persist:music');
    wv.setAttribute('useragent', navigator.userAgent);
    wv.setAttribute('allowpopups', '');
    // Only run scripts once the page has finished loading: while it is still loading,
    // executeJavaScript waits for 'did-stop-loading' and each 1 s poll would add a listener.
    wv.addEventListener('dom-ready', () => {
      try { wv.setZoomFactor(0.9); } catch { /* ignore */ }
    });
    wv.addEventListener('did-start-loading', () => { ready = false; });
    wv.addEventListener('did-stop-loading', () => { ready = true; });
    ui.drawerBody().innerHTML = '';
    ui.drawerBody().appendChild(wv);
    clearInterval(poll);
    poll = setInterval(update, 1000);
  }

  function exec(code) {
    if (!wv || !ready) return Promise.resolve(null);
    try { if (wv.isLoadingMainFrame()) return Promise.resolve(null); } catch { return Promise.resolve(null); }
    return wv.executeJavaScript(code, false).catch(() => null);
  }

  let reading = false;
  async function update() {
    if (reading) return; // never stack polls if the page is slow to answer
    reading = true;
    try {
      const info = await exec(READ);
      ui.render(info && info.title ? info : null);
    } finally { reading = false; }
  }

  return {
    name: 'YouTube Music',
    label: 'YouTube Music',
    color: '#ff4e45',
    logo: icon.ytm,
    idleHint: () => (wv ? 'Pick something in the library' : 'Open the library to pick something'),
    start() {
      // Re-open the player automatically if it was used before (keeps the queue).
      if (localStorage.getItem('ytmUsed') === '1') create();
    },
    destroy() {
      clearInterval(poll);
      if (wv) wv.remove();
      wv = null;
      ready = false;
    },
    onDrawer(open) { if (open) create(); },
    home() { if (wv) wv.loadURL(YTM); },
    playPause() { if (wv) exec(PLAY_PAUSE); else ui.openDrawer(true); },
    next() { exec(`document.querySelector('.next-button, tp-yt-paper-icon-button.next-button')?.click()`); },
    prev() { exec(`document.querySelector('.previous-button, tp-yt-paper-icon-button.previous-button')?.click()`); }
  };
}
