// Settings live in settings.json (created on first run, edited from the dashboard).
// The Twitch login lives in .tokens.json. Both stay on your PC and are git-ignored.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SETTINGS_FILE = path.join(ROOT, 'settings.json');
const TOKENS_FILE = path.join(ROOT, '.tokens.json');

const DEFAULTS = {
  clientId: '',
  rewardId: '',          // set when the wheel creates its reward, or when you pick an existing one
  rewardManaged: false,  // true if the wheel created the reward (then it can refund failed spins)
  reward: { title: 'Spin the Wheel', cost: 5000, prompt: 'Win VIP or get timed out.', cooldownSeconds: 0 },
  winChance: 5,          // percent chance to win VIP
  timeoutSeconds: 75,
  spinSeconds: 14,
  labels: { win: 'VIP', lose: 'BAN' },
  outlineColor: '#FFD700', // wheel outline, slice borders and the VIP slice tint
  images: { pointer: '', win: '', background: '' }, // 7TV emote links; empty = the plain default picture
  messages: {
    win: '{user} won VIP!',
    lose: '{user} lost the spin. See you in {seconds}s o7',
    immune: '{user} is a mod, so the wheel can\'t touch them.',
    failed: 'Something went wrong with {user}\'s spin. Points refunded if possible.',
  },
  port: 3000,
};

const clamp = (n, lo, hi, fallback) => (Number.isFinite(+n) ? Math.min(hi, Math.max(lo, +n)) : fallback);
const text = (s, max, fallback) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, max) : fallback);

// A 7TV emote link (7tv.app/emotes/ID, a cdn.7tv.app image link, or just the emote ID) becomes
// that emote's image URL on 7TV's CDN. Returns '' when empty and null when it isn't a 7TV emote.
// The result always points at cdn.7tv.app, the only outside site the overlay may load pictures from.
function sevenTvUrl(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  const m = s.match(/^(?:https?:\/\/)?(?:(?:www\.|old\.)?7tv\.app\/emotes\/|cdn\.7tv\.app\/emote\/)?([0-9A-Za-z]{20,32})(?:[/?#].*)?$/);
  return m ? `https://cdn.7tv.app/emote/${m[1]}/4x.webp` : null;
}

// Accepts anything (old file, dashboard form) and returns a complete, safe settings object.
function clean(s = {}) {
  const d = DEFAULTS;
  const r = s.reward || {};
  const m = s.messages || {};
  const l = s.labels || {};
  const i = s.images || {};
  return {
    clientId: /^[a-z0-9]{10,64}$/i.test(s.clientId || '') ? s.clientId : '',
    rewardId: /^[a-f0-9-]{36}$/i.test(s.rewardId || '') ? s.rewardId : '',
    rewardManaged: Boolean(s.rewardId && s.rewardManaged),
    reward: {
      title: text(r.title, 45, d.reward.title),
      cost: Math.round(clamp(r.cost, 1, 1000000, d.reward.cost)),
      prompt: typeof r.prompt === 'string' ? r.prompt.slice(0, 200) : d.reward.prompt,
      cooldownSeconds: Math.round(clamp(r.cooldownSeconds, 0, 604800, 0)),
    },
    winChance: clamp(s.winChance, 0, 100, d.winChance),
    timeoutSeconds: Math.round(clamp(s.timeoutSeconds, 1, 1209600, d.timeoutSeconds)),
    spinSeconds: clamp(s.spinSeconds, 3, 60, d.spinSeconds),
    labels: { win: text(l.win, 12, d.labels.win), lose: text(l.lose, 12, d.labels.lose) },
    outlineColor: /^#[0-9a-f]{6}$/i.test(s.outlineColor || '') ? s.outlineColor : d.outlineColor,
    images: {
      pointer: sevenTvUrl(i.pointer) || '',
      win: sevenTvUrl(i.win) || '',
      background: sevenTvUrl(i.background) || '',
    },
    messages: {
      win: typeof m.win === 'string' ? m.win.slice(0, 400) : d.messages.win,
      lose: typeof m.lose === 'string' ? m.lose.slice(0, 400) : d.messages.lose,
      immune: typeof m.immune === 'string' ? m.immune.slice(0, 400) : d.messages.immune,
      failed: typeof m.failed === 'string' ? m.failed.slice(0, 400) : d.messages.failed,
    },
    port: Math.round(clamp(s.port, 1024, 65535, d.port)),
  };
}

// Older versions used a .env file. Carry over what still applies (reward ID and port).
function fromOldEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return {};
  const env = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return { rewardId: env.REDEMPTION_ID, port: env.PORT };
}

function writePrivate(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
}

function loadSettings() {
  let raw = {};
  if (fs.existsSync(SETTINGS_FILE)) {
    try { raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); } catch (e) {
      throw new Error(`settings.json isn't valid JSON (${e.message}). Fix it or delete it to start fresh.`);
    }
  } else {
    raw = fromOldEnv();
  }
  const s = clean(raw);
  saveSettings(s);
  return s;
}

function saveSettings(s) {
  writePrivate(SETTINGS_FILE, clean(s));
}

function loadTokens() {
  try { return JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8')); } catch { return null; }
}

function saveTokens(t) {
  if (t) writePrivate(TOKENS_FILE, t);
  else fs.rmSync(TOKENS_FILE, { force: true });
}

module.exports = { DEFAULTS, clean, sevenTvUrl, loadSettings, saveSettings, loadTokens, saveTokens, SETTINGS_FILE, TOKENS_FILE };
