// Twitch login (device code flow: you approve on twitch.tv, no passwords or third-party token sites)
// and a small Helix API client that refreshes the login by itself.
const { loadTokens, saveTokens } = require('./settings');

const ID_BASE = 'https://id.twitch.tv';
const API_BASE = 'https://api.twitch.tv/helix';

// Only what the wheel needs: its reward, timeouts, VIPs, checking mods, and chat replies.
const SCOPES = [
  'channel:manage:redemptions',
  'moderator:manage:banned_users',
  'channel:manage:vips',
  'moderation:read',
  'user:write:chat',
];

async function post(url, params) {
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams(params) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// Step 1 of logging in: Twitch gives a short code for you to enter at twitch.tv/activate.
async function startDeviceLogin(clientId) {
  const r = await post(`${ID_BASE}/oauth2/device`, { client_id: clientId, scopes: SCOPES.join(' ') });
  if (!r.ok) {
    throw new Error(r.data.message === 'invalid client'
      ? 'Twitch doesn\'t recognise that Client ID. Copy it again from your Twitch app.'
      : `Twitch refused the login (${r.data.message || r.status}). Is your Twitch app set to Client Type "Public"?`);
  }
  return r.data; // { device_code, user_code, verification_uri, expires_in, interval }
}

// Step 2: ask Twitch whether you've approved yet. Returns tokens, or null while still waiting.
async function checkDeviceLogin(clientId, deviceCode) {
  const r = await post(`${ID_BASE}/oauth2/token`, {
    client_id: clientId, scopes: SCOPES.join(' '), device_code: deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  });
  if (r.ok) return r.data;
  const msg = String(r.data.message || '');
  if (/pending|slow_down/i.test(msg)) return null;
  throw new Error(/invalid device code|expired/i.test(msg) ? 'The login code expired. Click Connect again.' : `Login failed: ${msg || r.status}`);
}

async function validate(accessToken) {
  const res = await fetch(`${ID_BASE}/oauth2/validate`, { headers: { Authorization: `OAuth ${accessToken}` } });
  return res.ok ? res.json() : null;
}

class Twitch {
  constructor(getClientId, log) {
    this.getClientId = getClientId;
    this.log = log;
    this.tokens = loadTokens();
    this.refreshing = null;
  }

  get connected() { return Boolean(this.tokens && this.tokens.access_token && this.tokens.user_id); }
  get userId() { return this.tokens && this.tokens.user_id; }
  get login() { return this.tokens && this.tokens.login; }

  async finishLogin(raw) {
    const info = await validate(raw.access_token);
    if (!info) throw new Error('Twitch gave back a login that doesn\'t work. Try connecting again.');
    this.tokens = {
      access_token: raw.access_token, refresh_token: raw.refresh_token,
      expires_at: Date.now() + (raw.expires_in || info.expires_in || 3600) * 1000,
      user_id: info.user_id, login: info.login, client_id: info.client_id, scopes: info.scopes || [],
    };
    saveTokens(this.tokens);
    return this.tokens;
  }

  async logout() {
    const t = this.tokens;
    this.tokens = null;
    saveTokens(null);
    if (t && t.access_token) {
      await post(`${ID_BASE}/oauth2/revoke`, { client_id: this.getClientId(), token: t.access_token }).catch(() => {});
    }
  }

  // Public-client refresh tokens work once: save the new pair straight away.
  async refresh() {
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      const r = await post(`${ID_BASE}/oauth2/token`, {
        client_id: this.getClientId(), grant_type: 'refresh_token', refresh_token: this.tokens.refresh_token,
      });
      if (!r.ok) {
        this.log('Twitch login expired and could not be renewed. Reconnect from the dashboard.', 'ERROR');
        this.tokens = null;
        saveTokens(null);
        throw new Error('Twitch login expired. Reconnect from the dashboard.');
      }
      this.tokens = { ...this.tokens, access_token: r.data.access_token, refresh_token: r.data.refresh_token,
        expires_at: Date.now() + (r.data.expires_in || 3600) * 1000 };
      saveTokens(this.tokens);
    })().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  // Twitch asks apps to check their login once an hour; this also renews it before it runs out.
  async keepAlive() {
    if (!this.connected) return;
    try {
      if (Date.now() > this.tokens.expires_at - 10 * 60 * 1000) await this.refresh();
      else if (!(await validate(this.tokens.access_token))) await this.refresh();
    } catch (e) { this.log(e.message, 'ERROR'); }
  }

  async helix(method, path, { query, body } = {}, retried = false) {
    if (!this.connected) throw new Error('Not connected to Twitch.');
    if (Date.now() > this.tokens.expires_at - 60 * 1000) await this.refresh();
    const url = new URL(API_BASE + path);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined) url.searchParams.set(k, v);
    const res = await fetch(url, {
      method,
      headers: {
        'Client-Id': this.getClientId(),
        Authorization: `Bearer ${this.tokens.access_token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !retried) { await this.refresh(); return this.helix(method, path, { query, body }, true); }
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }
}

module.exports = { Twitch, SCOPES, startDeviceLogin, checkDeviceLogin };
