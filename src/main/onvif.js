'use strict';
// Minimal ONVIF client for pan/tilt on Tapo cameras (ONVIF listens on port 2020).
// Uses the same "camera account" as RTSP, with WS-Security UsernameToken digest auth.

const crypto = require('crypto');
const { XMLParser } = require('fast-xml-parser');

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true });

const NS = {
  device: 'http://www.onvif.org/ver10/device/wsdl',
  media: 'http://www.onvif.org/ver10/media/wsdl',
  ptz: 'http://www.onvif.org/ver20/ptz/wsdl',
  schema: 'http://www.onvif.org/ver10/schema'
};

function securityHeader(user, pass) {
  const nonce = crypto.randomBytes(16);
  const created = new Date().toISOString();
  const digest = crypto.createHash('sha1')
    .update(Buffer.concat([nonce, Buffer.from(created), Buffer.from(pass || '')]))
    .digest('base64');
  const esc = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
<UsernameToken><Username>${esc(user)}</Username>
<Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${digest}</Password>
<Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonce.toString('base64')}</Nonce>
<Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created>
</UsernameToken></Security>`;
}

function find(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  for (const v of Object.values(obj)) {
    const r = find(v, key);
    if (r !== undefined) return r;
  }
  return undefined;
}

class OnvifPtz {
  constructor() {
    this.key = '';
    this.ptzUrl = null;
    this.profile = null;
    this.mode = 'continuous';
    this.stopTimer = null;
  }

  async soap(url, body, cfg) {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Header>${securityHeader(cfg.user, cfg.pass)}</s:Header><s:Body>${body}</s:Body></s:Envelope>`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
      body: xml,
      signal: AbortSignal.timeout(6000)
    });
    const text = await res.text();
    const doc = parser.parse(text);
    const fault = find(doc, 'Fault');
    if (!res.ok || fault) {
      const reason = find(fault, 'Text');
      throw new Error(typeof reason === 'string' ? reason : (reason && reason['#text']) || `ONVIF HTTP ${res.status}`);
    }
    return doc;
  }

  async ensure(cfg) {
    const key = `${cfg.host}:${cfg.port}:${cfg.user}`;
    if (this.key === key && this.ptzUrl && this.profile) return;
    this.key = key;
    this.ptzUrl = null;
    this.profile = null;
    const deviceUrl = `http://${cfg.host}:${cfg.port}/onvif/device_service`;
    const caps = await this.soap(deviceUrl, `<GetCapabilities xmlns="${NS.device}"><Category>All</Category></GetCapabilities>`, cfg);
    const c = find(caps, 'Capabilities') || {};
    const mediaUrl = (c.Media && c.Media.XAddr) || deviceUrl;
    this.ptzUrl = (c.PTZ && c.PTZ.XAddr) || deviceUrl;
    const prof = await this.soap(mediaUrl, `<GetProfiles xmlns="${NS.media}"/>`, cfg);
    let profiles = find(prof, 'Profiles');
    if (!Array.isArray(profiles)) profiles = profiles ? [profiles] : [];
    if (!profiles.length) throw new Error('Camera returned no media profiles');
    this.profile = profiles[0]['@_token'];
  }

  async move(cfg, x, y) {
    await this.ensure(cfg);
    clearTimeout(this.stopTimer);
    if (this.mode === 'continuous') {
      try {
        await this.soap(this.ptzUrl, `<ContinuousMove xmlns="${NS.ptz}"><ProfileToken>${this.profile}</ProfileToken><Velocity><PanTilt x="${x}" y="${y}" xmlns="${NS.schema}"/></Velocity></ContinuousMove>`, cfg);
        // Safety net: never let the camera keep spinning if the release event is lost.
        this.stopTimer = setTimeout(() => this.stop(cfg).catch(() => {}), 4000);
        return { ok: true, mode: 'continuous' };
      } catch (e) {
        this.mode = 'relative';
      }
    }
    await this.soap(this.ptzUrl, `<RelativeMove xmlns="${NS.ptz}"><ProfileToken>${this.profile}</ProfileToken><Translation><PanTilt x="${x * 0.2}" y="${y * 0.2}" xmlns="${NS.schema}"/></Translation></RelativeMove>`, cfg);
    return { ok: true, mode: 'relative' };
  }

  async stop(cfg) {
    clearTimeout(this.stopTimer);
    if (this.mode !== 'continuous') return { ok: true };
    await this.ensure(cfg);
    await this.soap(this.ptzUrl, `<Stop xmlns="${NS.ptz}"><ProfileToken>${this.profile}</ProfileToken><PanTilt>true</PanTilt><Zoom>false</Zoom></Stop>`, cfg);
    return { ok: true };
  }

  async presets(cfg) {
    await this.ensure(cfg);
    const doc = await this.soap(this.ptzUrl, `<GetPresets xmlns="${NS.ptz}"><ProfileToken>${this.profile}</ProfileToken></GetPresets>`, cfg);
    let list = find(doc, 'Preset');
    if (!Array.isArray(list)) list = list ? [list] : [];
    return list.map((p) => ({ token: p['@_token'], name: p.Name || p['@_token'] }));
  }

  async gotoPreset(cfg, token) {
    await this.ensure(cfg);
    await this.soap(this.ptzUrl, `<GotoPreset xmlns="${NS.ptz}"><ProfileToken>${this.profile}</ProfileToken><PresetToken>${String(token).replace(/[<>&]/g, '')}</PresetToken></GotoPreset>`, cfg);
    return { ok: true };
  }
}

module.exports = { OnvifPtz };
