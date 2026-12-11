# Vantage

A full-screen home dashboard for a laptop. Everything is on one screen at once:

- **Live camera**: Tapo C230 (or any RTSP camera) with low latency, snapshot, fill/fit, camera-only mode, and on-screen **pan & tilt** with presets (ONVIF)
- **Clock**: large animated clock with date and a sunrise/sunset daylight arc
- **Weather**: location detected from your IP or picked manually. Current conditions with animated icons, feels-like, humidity, wind, UV, air quality, rain chance, a 16-hour temperature curve and a multi-day forecast
- **News hero**: rotating full-bleed headlines with images (BBC by default, plus Guardian, Sky, Al Jazeera, NPR, Ars Technica, The Verge or any RSS feed), an "Up next" queue and a scrolling ticker
- **Music**: choose **Radio** (about 50,000 live stations from every country, with the song title when the station sends it), **YouTube Music** (plays inside the app) or **Spotify** (signed in through your default browser, controls the Spotify app or web player). All share the same mini player (artwork, title, play / pause / skip) and slide-out library
- **Status bar**: camera state, number of stories, and **power**: plugged in (green) or *On battery · 43%* (amber, red and pulsing when low, with a warning at 20% and 10%)
- **Updates**: checks GitHub for a new version and shows an **Update** button in the bottom bar

One codebase builds native apps for **Windows**, **macOS** and **Linux (Kali / Debian / Ubuntu)**.

---

## 1. Prepare the camera (once)

1. In the Tapo app open the C230 → **Settings → Advanced settings → Camera account**.
2. Create a username and password. This is a **local camera account**, not your TP-Link cloud login.
3. Note the camera's IP address (Tapo app → Settings → Device info, or your router). Giving it a fixed/reserved IP in the router is recommended.

Vantage reads `rtsp://<ip>:554/stream1` (2K) or `/stream2` (low-res), and uses ONVIF on port `2020` for pan/tilt.

## 2. Run from source (any OS)

Requires Node.js 20+.

```bash
npm install
npm start          # normal
npm run demo       # generated test picture instead of the camera
```

Open **Settings** (gear icon bottom-right, or `Ctrl+,` / `⌘,`) → **Camera**, enter the IP, username and password, then press **Test connection**.

## 3. Build installers

Each platform must be built **on that platform**, because the bundled ffmpeg binary is platform-specific.

| Target | Command (run on that OS) | Output in `dist/` |
|---|---|---|
| Windows | `npm run dist:win` | `Vantage-1.0.0-win-x64.exe` installer + portable `.exe` |
| macOS | `npm run dist:mac` | `Vantage-1.0.0-mac-arm64.dmg` (or `x64` on Intel) |
| Linux / Kali | `npm run dist:linux` | `.AppImage` and `.deb` |

Or push a tag such as `v1.0.0` (or run the workflow manually) and **GitHub Actions** (`.github/workflows/build.yml`) builds all of them, including separate Apple Silicon and Intel Mac builds.

### Ubuntu / Kali Linux notes
```bash
sudo apt install ./Vantage-*-linux-amd64.deb     # recommended
# or AppImage:
sudo apt install libfuse2t64 && chmod +x Vantage-*.AppImage && ./Vantage-*.AppImage
```
- Run it as your normal user. If you must run as **root**, Chromium requires `vantage --no-sandbox`.
- The password is saved through the keyring (`gnome-keyring` / `kwallet`). Without one, Vantage warns you and stores it in your user-only app data folder instead.
- On first start Ubuntu may ask you to **choose a password for a new keyring**. If you sign in with a password, enter that same password: the keyring then unlocks by itself at login. With **automatic login** (a wall display), nothing unlocks it, so it would ask every boot. Leave the password blank instead (Ubuntu warns it is stored unencrypted). The saved camera password then has the same protection as any file in your home folder.
- If the bundled ffmpeg can't start, `sudo apt install ffmpeg` and set the path in Settings → Camera.

### macOS notes
- The builds are unsigned: the first time, right-click the app → **Open** (or run `xattr -dr com.apple.quarantine /Applications/Vantage.app`).
- macOS asks for **Local Network** access the first time. Allow it, or the camera can't be reached (System Settings → Privacy & Security → Local Network).

## Keyboard & mouse

| | |
|---|---|
| `F11` | Toggle full screen (starts full screen by default) |
| `Ctrl+,` / `⌘,` | Settings |
| `F5` | Reconnect camera, refresh weather and news |
| `←` / `→` | Previous / next headline |
| Double-click camera | Camera only; `Esc` returns |
| Hover the camera | Snapshot, fill/fit, pan & tilt joystick, presets |
| Click a headline | Opens the article in your browser |

Snapshots are saved to `Pictures/Vantage/`.

## Tablet mode (touchscreens)

Switch it with the **tablet button** next to the gear in the bottom bar, or in **Settings → Display → Tablet mode**:

- **Off**: mouse and keyboard layout (default).
- **On**: touch layout.
- **Auto**: on whenever the device has a touchscreen.

In tablet mode:

| | |
|---|---|
| Tap the camera | Shows snapshot, fill/fit, joystick and presets; they hide again after 6 s |
| Double-tap the camera | Camera only; double-tap again to return |
| Swipe the headline left / right | Next / previous story (works with a mouse drag too) |
| Tap a headline | Opens the article in your browser |

Buttons, the joystick, music controls and settings fields get larger, the long-press menu is disabled, and the news no longer pauses from a "stuck" hover after a tap.

Turn the screen to **portrait** and the layout restacks automatically (camera on top, then the headline, then clock, weather and music side by side), with or without tablet mode. The music library opens as a bottom sheet.

## Settings reference

- **Camera**: name, IP, RTSP port, account, quality (2K / 360p), *Playback* (**Smooth**: about 1.5 s behind live, rides out Wi-Fi hiccups; **Lowest delay**: about 0.3 s behind but stutters on any network hiccup), pan & tilt, *Transcode to H.264* (only if the camera sends H.265; the Tapo C230 sends H.264, so leave it off: transcoding costs a lot of CPU and makes video less smooth), audio (speaker button on the camera to mute), demo feed, ONVIF port, custom ffmpeg path.

Vantage does not record video. Only snapshots you take are saved. For recording, use the camera's microSD card or the Tapo app.
- **Weather & Location**: detect from IP, or search for a city. °C/°F, km/h, mph or m/s, 24h/12h clock. An IP lookup on a VPN shows the VPN's exit location, so pick a city manually in that case.
- **News**: choose providers, add your own RSS/Atom URLs, seconds per headline.
- **Music**: YouTube Music, Spotify or off. Switch any time.
- **Display**: full screen at launch, keep screen awake, hide idle cursor, ambient camera glow, time-of-day colours (or a fixed accent colour), tablet mode (off / on / auto).

Settings live in the per-user app data folder (`%APPDATA%\Vantage`, `~/Library/Application Support/Vantage`, `~/.config/Vantage`). The camera password is encrypted with the OS keychain (Electron `safeStorage`) and never sent to the dashboard UI.

## Music: Radio, YouTube Music or Spotify

Pick one in **Settings → Music**. You can switch back and forth at any time.

**Radio** uses the free community [Radio Browser](https://www.radio-browser.info) directory (about 50,000 stations, no account):
- In **Settings → Music → Radio** (or **Library** on the music card), pick a **country** and optionally search by name or genre (*jazz*, *news*, *rock*…).
- Tap the **star** on stations you like. They become **your stations**: tap one to play it, and ⏮ ⏭ on the dashboard switch between them. Reorder or remove them in Settings.
- The song title appears when the station sends it (ICY metadata). The radio resumes after a restart if it was playing.
- Streams play through a small relay inside Vantage on `127.0.0.1` (random port, secret path, only for stations you picked), so older `http://` stations play and the title can be read. HLS-only stations are left out of the list because they can't be played.

**YouTube Music** plays inside Vantage. Google blocks sign-in from apps that embed a browser ("This browser or app may not be secure"), so it plays without your account.

**Spotify** uses Spotify's official Web API:
- You sign in in your **default browser**, with the account you're already logged into there. Spotify then redirects the browser to `http://127.0.0.1:43821/callback`, a one-shot listener inside Vantage that receives the sign-in (OAuth Authorization Code + PKCE; no password or secret is stored, only an encrypted refresh token).
- Music plays from the **Spotify desktop app** or the **Spotify web player in your browser**. Vantage shows what's playing and controls it: play/pause, skip, seek, shuffle, repeat, volume, your playlists, and which device plays (laptop, speakers, phone).
- If nothing is playing anywhere, picking a playlist starts the Spotify app (or the web player if the app isn't installed) and begins playback when it's ready.
- Needs **Spotify Premium**. Spotify only allows playback control for Premium accounts, and its personal-tier developer apps require the app owner to have Premium.

One-time Spotify setup (about two minutes; the Settings tab walks you through it):
1. Open <https://developer.spotify.com/dashboard> → **Create app** (any name).
2. Add the redirect URI `http://127.0.0.1:43821/callback`, tick **Web API**, save.
3. Copy the app's **Client ID** into Settings → Music.
4. Press **Sign in with Spotify**, approve in the browser, come back, press **Save**.

A personal Spotify app allows up to 5 accounts; add others under **User Management** in the dashboard.

## Updates

Vantage checks the [releases](https://github.com/eduardoo87/vantage/releases) shortly after it starts and every 6 hours (also **Settings → Display → Check for updates**). When a newer version exists, an **Update** button appears in the bottom bar. **Update now**:

| Installed as | What happens |
|---|---|
| Ubuntu / Debian `.deb` | Downloads the new `.deb`, asks for your password (`pkexec apt-get install`), restarts |
| AppImage | Downloads it, replaces the AppImage file, restarts |
| Windows installer | Downloads the setup, installs silently, restarts |
| Windows portable | Saves the new portable `.exe` to Downloads |
| macOS | Downloads and opens the `.dmg`; drag Vantage into Applications |
| From source | Opens the release page (`git pull` and `npm install`) |

Every download is checked against the SHA-256 digest GitHub publishes for the file; a mismatch is deleted and nothing is installed. To publish a version: bump `version` in `package.json`, commit, and push a tag `vX.Y.Z`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| *Sign-in failed* | Use the **camera account** from the Tapo app, not the TP-Link cloud account. |
| *Camera offline* | Check the IP, and that the laptop is on the same network (and not on a VPN that blocks the LAN). |
| Black picture / "cannot play" | Turn on **Transcode to H.264** in Settings → Camera. |
| Pan/tilt errors | Make sure ONVIF port is `2020` and the camera account is set up. Some firmware only supports step moves; Vantage falls back to those automatically. |
| Location wrong | Settings → Weather → *Choose a city*. |
| Google sign-in blocked in YouTube Music | Expected: Google doesn't allow sign-in inside apps that embed a browser. Play signed out, or switch to Spotify. |
| Spotify "Invalid redirect URI" | The redirect URI in your Spotify app must be exactly `http://127.0.0.1:43821/callback` (not `localhost`). |
| Spotify "Premium is required" | Playback control through the API only works on Premium accounts. |
| Spotify 403 for another account | Add that account under **User Management** in your Spotify app (max 5). |
| Nothing happens when picking a playlist | Open the Spotify app or web player once, then pick again. Or choose a device under **Playing on**. |

## How it works

```
Tapo C230 ──RTSP/H.264──▶ ffmpeg (bundled, -c:v copy) ──fMP4──▶ Electron main ──IPC──▶ <video> via Media Source Extensions
          ──ONVIF SOAP──▶ pan/tilt                                │
Open-Meteo (weather, geocoding, air quality) · ipwho.is (IP location) · RSS feeds ──▶ fetched in main (no CORS issues)
YouTube Music ──▶ sandboxed <webview> (persistent session) ◀── mini player via Media Session metadata
```

- `src/main/`: window, settings + keychain, camera pipeline, ONVIF, weather, news, Spotify (browser sign-in + Web API)
- `src/preload/`: the narrow, typed bridge exposed to the UI (`window.vantage`)
- `src/renderer/`: dashboard UI (vanilla ES modules, no build step)

With stream copy, ffmpeg only repackages the camera's H.264, so CPU use stays low and latency is typically under a second.

### Developer test hooks
`VANTAGE_USERDATA=<dir>` uses an isolated profile. `VANTAGE_SHOT=<file.png>` with `VANTAGE_SIZE=1920x1080` and `VANTAGE_SHOT_DELAY=ms` saves a screenshot and quits; add `VANTAGE_SHOT_HIDDEN=1` to render off-screen. `VANTAGE_SPOTIFY_MOCK=1` feeds sample Spotify data so the player layout can be checked without an account. `VANTAGE_SHOT_JS` runs a script in the page (at `VANTAGE_SHOT_JS_AT` ms, default half the delay). `VANTAGE_PRETEND_VERSION=1.0.0` makes the update check treat this copy as that version.
