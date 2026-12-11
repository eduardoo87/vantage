'use strict';
// RTSP -> ffmpeg -> fragmented MP4 -> renderer (Media Source Extensions).
// With "-c:v copy" the H.264 stream from the camera is only remuxed, so CPU use is tiny
// and latency stays well under a second.

const { spawn } = require('child_process');
const fs = require('fs');

function ffmpegPath(custom) {
  if (custom && fs.existsSync(custom)) return custom;
  try {
    let p = require('ffmpeg-static');
    if (p) {
      p = p.replace('app.asar', 'app.asar.unpacked');
      if (fs.existsSync(p)) return p;
    }
  } catch { /* fall through */ }
  return 'ffmpeg'; // system ffmpeg on PATH (e.g. `sudo apt install ffmpeg` on Kali)
}

function rtspUrl(cam, password) {
  const auth = cam.username
    ? `${encodeURIComponent(cam.username)}:${encodeURIComponent(password || '')}@`
    : '';
  return `rtsp://${auth}${cam.host}:${cam.port || 554}/${cam.stream || 'stream1'}`;
}

function redact(text) {
  return String(text).replace(/rtsp:\/\/[^@\s]*@/gi, 'rtsp://***@');
}

function buildArgs(cam, password) {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostats'];
  const demo = cam.demo || !cam.host;
  if (demo) {
    args.push(
      '-re', '-f', 'lavfi',
      '-i', 'testsrc2=size=1920x1080:rate=25,drawbox=x=0:y=ih-90:w=iw:h=90:color=black@0.45:t=fill'
    );
    // With "Camera audio" on, the demo adds a soft beep once a second to test sound.
    if (cam.audio) args.push('-re', '-f', 'lavfi', '-i', 'sine=frequency=660:beep_factor=2:sample_rate=16000,volume=0.25', '-map', '0:v', '-map', '1:a');
    args.push(
      '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency',
      '-pix_fmt', 'yuv420p', '-g', '50', '-b:v', '2500k'
    );
    if (cam.audio) args.push('-c:a', 'aac', '-b:a', '64k', '-ar', '16000', '-ac', '1');
    else args.push('-an');
  } else {
    args.push(
      '-rtsp_transport', 'tcp',
      '-timeout', '8000000',
      '-fflags', '+nobuffer+genpts',
      '-flags', 'low_delay',
      '-analyzeduration', '1000000',
      '-probesize', '1000000',
      '-i', rtspUrl(cam, password)
    );
    if (cam.transcode) {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-g', '30', '-crf', '23');
    } else {
      args.push('-c:v', 'copy');
    }
    if (cam.audio) args.push('-c:a', 'aac', '-b:a', '64k', '-ar', '16000', '-ac', '1');
    else args.push('-an');
  }
  args.push(
    '-f', 'mp4',
    '-movflags', 'empty_moov+default_base_moof+frag_keyframe',
    '-frag_duration', '250000',
    '-avoid_negative_ts', 'make_zero',
    'pipe:1'
  );
  return args;
}

// Walk top-level MP4 boxes until ftyp+moov are complete; return the init segment.
function extractInit(buf) {
  let off = 0;
  let sawMoov = false;
  while (off + 8 <= buf.length) {
    const size = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    if (size < 8 || off + size > buf.length) break;
    off += size;
    if (type === 'moov') { sawMoov = true; break; }
  }
  return sawMoov ? { init: buf.subarray(0, off), rest: buf.subarray(off) } : null;
}

function codecFromInit(init) {
  const codecs = [];
  const hex = (n) => n.toString(16).padStart(2, '0');
  const avc = init.indexOf('avcC');
  if (avc > 0) {
    codecs.push(`avc1.${hex(init[avc + 5])}${hex(init[avc + 6])}${hex(init[avc + 7])}`);
  } else if (init.indexOf('hvcC') > 0) {
    codecs.push('hvc1.1.6.L120.90');
  } else {
    codecs.push('avc1.640028');
  }
  if (init.indexOf('mp4a') > 0) codecs.push('mp4a.40.2');
  return codecs.join(', ');
}

class CameraStream {
  constructor({ send, getConfig }) {
    this.send = send;          // (channel, payload) => void
    this.getConfig = getConfig;
    this.proc = null;
    this.running = false;
    this.retry = 0;
    this.timer = null;
    this.watchdog = null;
    this.bytes = 0;
    this.lastData = 0;
  }

  start() {
    this.stop();
    this.running = true;
    this.retry = 0;
    this._spawn();
    this.statsTimer = setInterval(() => {
      this.send('camera:stats', { kbps: Math.round((this.bytes * 8) / 1000) });
      this.bytes = 0;
    }, 1000);
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    clearInterval(this.watchdog);
    clearInterval(this.statsTimer);
    this._kill();
  }

  _kill() {
    if (this.proc) {
      const p = this.proc;
      this.proc = null;
      p.removeAllListeners();
      p.stdout.removeAllListeners();
      p.stderr.removeAllListeners();
      try { p.kill('SIGKILL'); } catch { /* already gone */ }
    }
  }

  _spawn() {
    const { cam, password, ffmpeg } = this.getConfig();
    const demo = cam.demo || !cam.host;
    this.send('camera:status', { state: 'connecting', demo, attempt: this.retry, message: demo ? 'Starting demo feed' : `Connecting to ${cam.host}` });

    let pending = Buffer.alloc(0);
    let initDone = false;
    let errTail = '';

    const proc = spawn(ffmpegPath(ffmpeg), buildArgs(cam, password), { windowsHide: true });
    this.proc = proc;
    this.lastData = Date.now();

    proc.stdout.on('data', (chunk) => {
      this.lastData = Date.now();
      this.bytes += chunk.length;
      if (!initDone) {
        pending = Buffer.concat([pending, chunk]);
        const r = extractInit(pending);
        if (!r) return;
        initDone = true;
        this.retry = 0;
        this.send('camera:init', { codec: codecFromInit(r.init), init: new Uint8Array(r.init), demo });
        this.send('camera:status', { state: 'live', demo });
        if (r.rest.length) this.send('camera:data', new Uint8Array(r.rest));
        pending = null;
        return;
      }
      this.send('camera:data', new Uint8Array(chunk));
    });

    proc.stderr.on('data', (d) => {
      errTail = (errTail + d.toString()).slice(-2000);
    });

    proc.on('error', (e) => {
      errTail += `\n${e.message}`;
    });

    proc.on('close', (code) => {
      if (this.proc !== proc) return;
      this.proc = null;
      if (!this.running) return;
      this._scheduleRestart(classify(errTail, code));
    });

    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (this.proc === proc && Date.now() - this.lastData > 12000) {
        errTail += '\nNo video received for 12 seconds';
        try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      }
    }, 3000);
  }

  _scheduleRestart(info) {
    this.retry += 1;
    const delay = Math.min(2000 * this.retry, 15000);
    this.send('camera:status', { state: info.state, message: info.message, detail: info.detail, retryIn: delay });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.running && this._spawn(), delay);
  }
}

function classify(stderr, code) {
  const s = redact(stderr || '');
  const lines = s.replace(/\[[\w#]+ @ [0-9a-fx]+\]\s*/gi, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const detail = [...new Set(lines)].slice(-2).join('\n');
  if (/ENOENT/.test(s)) return { state: 'error', message: 'ffmpeg was not found. Install it or set its path in Settings.', detail };
  if (/401|Unauthorized/i.test(s)) return { state: 'auth', message: 'Camera rejected the username or password', detail };
  if (/404|Not Found/i.test(s)) return { state: 'error', message: 'Stream path not found on the camera', detail };
  if (/refused|timed out|timeout|No route|unreachable|Network is|Error number -(138|110|113|111|10060|10061|10065)|Immediate exit requested/i.test(s)) return { state: 'offline', message: 'Camera is unreachable on the network', detail };
  if (/No video received/.test(s)) return { state: 'offline', message: 'Stream stalled, reconnecting', detail };
  return { state: 'error', message: `Stream stopped${code != null ? ` (code ${code})` : ''}`, detail };
}

// One-shot probe used by the "Test connection" button in Settings.
function probe(cam, password, ffmpeg) {
  return new Promise((resolve) => {
    if (!cam.host) return resolve({ ok: false, message: 'Enter the camera IP address first' });
    const args = ['-hide_banner', '-rtsp_transport', 'tcp', '-timeout', '6000000', '-i', rtspUrl(cam, password), '-frames:v', '1', '-f', 'null', '-'];
    let out = '';
    const p = spawn(ffmpegPath(ffmpeg), args, { windowsHide: true });
    const kill = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* ignore */ } }, 12000);
    p.stderr.on('data', (d) => { out += d.toString(); });
    p.on('error', (e) => { out += e.message; });
    p.on('close', (code) => {
      clearTimeout(kill);
      const m = out.match(/Video:\s*([a-z0-9]+)[^\n]*?(\d{3,5})x(\d{3,5})[^\n]*?(?:([\d.]+)\s*fps)?/i);
      if (code === 0 && m) {
        const codec = m[1].toLowerCase();
        return resolve({
          ok: true,
          codec,
          width: Number(m[2]),
          height: Number(m[3]),
          fps: m[4] ? Number(m[4]) : null,
          needsTranscode: codec !== 'h264',
          message: `Connected: ${codec.toUpperCase()} ${m[2]}×${m[3]}${m[4] ? ` @ ${m[4]} fps` : ''}`
        });
      }
      const c = classify(out, code);
      resolve({ ok: false, message: c.message, detail: c.detail });
    });
  });
}

module.exports = { CameraStream, probe, ffmpegPath };
