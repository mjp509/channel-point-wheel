// Channel Point Wheel: viewers redeem a channel point reward, a wheel spins on stream,
// and they either win VIP or get timed out. Run with `npm start`, then open the dashboard.
const { spawn } = require('child_process');
const { loadSettings, saveSettings, clean, sevenTvUrl } = require('./lib/settings');
const { Twitch, SCOPES, startDeviceLogin, checkDeviceLogin } = require('./lib/twitch');
const { EventSub } = require('./lib/eventsub');
const { Wheel } = require('./lib/wheel');
const { createServer } = require('./lib/server');

if (+process.versions.node.split('.')[0] < 18) {
  console.error('The wheel needs Node.js 18 or newer. Get the LTS version from https://nodejs.org');
  process.exit(1);
}

function log(message, level = 'INFO') {
  console.log(`[${new Date().toISOString()}] ${level}: ${message}`);
}

let settings;
try { settings = loadSettings(); } catch (e) { log(e.message, 'ERROR'); process.exit(1); }

const twitch = new Twitch(() => settings.clientId, log);
const eventsub = new EventSub(twitch, log);
let login = null;      // the code to enter on twitch.tv while connecting
let lastError = '';

const app = {
  log,
  settings: () => settings,
  overlayConfig: () => ({ winChance: settings.winChance, labels: settings.labels, spinSeconds: settings.spinSeconds, images: settings.images, outlineColor: settings.outlineColor }),

  state() {
    const missing = twitch.connected ? SCOPES.filter(s => !(twitch.tokens.scopes || []).includes(s)) : [];
    return {
      clientId: settings.clientId,
      connected: twitch.connected,
      login: twitch.login || '',
      needsReconnect: missing.length > 0,
      loginPending: login && { code: login.user_code, url: login.verification_uri },
      rewardId: settings.rewardId,
      rewardManaged: settings.rewardManaged,
      listening: eventsub.status,
      lastError,
      queue: wheel.queue.length + (wheel.busy ? 1 : 0),
      overlayUrl: `http://localhost:${settings.port}`,
      settings: {
        reward: settings.reward, winChance: settings.winChance, timeoutSeconds: settings.timeoutSeconds,
        spinSeconds: settings.spinSeconds, labels: settings.labels, messages: settings.messages, images: settings.images, outlineColor: settings.outlineColor,
      },
    };
  },

  setClientId(clientId) {
    const id = String(clientId || '').trim();
    if (!/^[a-z0-9]{10,64}$/i.test(id)) throw new Error('That doesn\'t look like a Twitch Client ID (letters and numbers, about 30 long).');
    if (twitch.connected && id !== settings.clientId) throw new Error('Disconnect first, then change the Client ID.');
    settings = clean({ ...settings, clientId: id });
    saveSettings(settings);
  },

  async connect() {
    if (!settings.clientId) throw new Error('Add your Twitch Client ID first (step 1).');
    const d = await startDeviceLogin(settings.clientId);
    login = { ...d, expiresAt: Date.now() + d.expires_in * 1000 };
    lastError = '';
    const mine = login;
    const poll = async () => {
      if (login !== mine) return;
      if (Date.now() > mine.expiresAt) { login = null; lastError = 'The login code expired. Click Connect again.'; return; }
      try {
        const tokens = await checkDeviceLogin(settings.clientId, mine.device_code);
        if (!tokens) { setTimeout(poll, (mine.interval || 5) * 1000); return; }
        await twitch.finishLogin(tokens);
        login = null;
        log(`Connected to Twitch as ${twitch.login}`);
        restartListening();
      } catch (e) { login = null; lastError = e.message; log(e.message, 'ERROR'); }
    };
    setTimeout(poll, (mine.interval || 5) * 1000);
  },

  async disconnect() {
    login = null;
    eventsub.stop();
    await twitch.logout();
    log('Disconnected from Twitch');
  },

  async listRewards() {
    if (!twitch.connected) return { rewards: [] };
    const q = { broadcaster_id: twitch.userId };
    const [all, mine] = await Promise.all([
      twitch.helix('GET', '/channel_points/custom_rewards', { query: q }),
      twitch.helix('GET', '/channel_points/custom_rewards', { query: { ...q, only_manageable_rewards: 'true' } }),
    ]);
    if (!all.ok) throw new Error(all.status === 403 ? 'Channel points need Twitch Affiliate or Partner.' : `Couldn't load your rewards: ${all.data.message || all.status}`);
    const managed = new Set((mine.data.data || []).map(r => r.id));
    return { rewards: (all.data.data || []).map(r => ({ id: r.id, title: r.title, cost: r.cost, managed: managed.has(r.id) })) };
  },

  async createReward() {
    if (!twitch.connected) throw new Error('Connect your Twitch channel first.');
    const r = settings.reward;
    const res = await twitch.helix('POST', '/channel_points/custom_rewards', {
      query: { broadcaster_id: twitch.userId },
      body: { title: r.title, cost: r.cost, prompt: r.prompt, is_enabled: true,
        is_global_cooldown_enabled: r.cooldownSeconds > 0, global_cooldown_seconds: r.cooldownSeconds || undefined },
    });
    if (!res.ok) {
      const msg = String(res.data.message || '');
      if (res.status === 403) throw new Error('Twitch says this channel can\'t have channel point rewards yet (you need Affiliate or Partner).');
      if (/duplicate/i.test(msg)) throw new Error(`You already have a reward called "${r.title}". Pick it from the list instead, or change the title in Settings.`);
      throw new Error(`Couldn't create the reward: ${msg || res.status}`);
    }
    settings = clean({ ...settings, rewardId: res.data.data[0].id, rewardManaged: true });
    saveSettings(settings);
    log(`Created the "${r.title}" reward`);
    restartListening();
  },

  async useReward(id) {
    const { rewards } = await app.listRewards();
    const pick = rewards.find(r => r.id === id);
    if (!pick) throw new Error('That reward wasn\'t found on your channel.');
    settings = clean({ ...settings, rewardId: pick.id, rewardManaged: pick.managed });
    saveSettings(settings);
    log(`Using the "${pick.title}" reward`);
    restartListening();
  },

  async updateSettings(patch) {
    const before = settings;
    const names = { pointer: 'pointer', win: 'VIP slice picture', background: 'wheel background' };
    for (const [key, name] of Object.entries(names)) {
      if (patch.images && sevenTvUrl(patch.images[key]) === null) {
        throw new Error(`The ${name} link isn't a 7TV emote. Open the emote on 7tv.app and copy the address from your browser's address bar.`);
      }
    }
    settings = clean({
      ...settings, ...patch,
      clientId: settings.clientId, rewardId: settings.rewardId, rewardManaged: settings.rewardManaged, port: settings.port,
      reward: { ...settings.reward, ...(patch.reward || {}) },
      labels: { ...settings.labels, ...(patch.labels || {}) },
      images: { ...settings.images, ...(patch.images || {}) },
      messages: { ...settings.messages, ...(patch.messages || {}) },
    });
    saveSettings(settings);
    server.broadcast({ type: 'config', ...app.overlayConfig() });
    // Keep the reward on Twitch in step, if the wheel owns it
    const r = settings.reward, b = before.reward;
    if (twitch.connected && settings.rewardManaged && (r.title !== b.title || r.cost !== b.cost || r.prompt !== b.prompt || r.cooldownSeconds !== b.cooldownSeconds)) {
      const res = await twitch.helix('PATCH', '/channel_points/custom_rewards', {
        query: { broadcaster_id: twitch.userId, id: settings.rewardId },
        body: { title: r.title, cost: r.cost, prompt: r.prompt, is_global_cooldown_enabled: r.cooldownSeconds > 0,
          global_cooldown_seconds: r.cooldownSeconds || undefined },
      });
      if (!res.ok) throw new Error(`Settings saved, but Twitch didn't accept the reward change: ${res.data.message || res.status}`);
    }
  },

  testSpin(win) {
    wheel.add({ userName: 'Test spin', forceWin: win, test: true });
  },
};

const server = createServer(app);
const wheel = new Wheel({ twitch, getSettings: () => settings, broadcast: server.broadcast, log });

eventsub.on('redemption', ev => wheel.add({
  userId: ev.user_id, userName: ev.user_name || ev.user_login, redemptionId: ev.id, rewardId: ev.reward && ev.reward.id,
}));
eventsub.on('status', (status, detail) => {
  if (status === 'listening') { lastError = ''; log('Listening for wheel redemptions'); }
  if (status === 'error') lastError = detail;
});

function restartListening() {
  if (twitch.connected && settings.rewardId) eventsub.start(twitch.userId, settings.rewardId);
  else eventsub.stop();
}

restartListening();
twitch.keepAlive();
setInterval(() => twitch.keepAlive(), 55 * 60 * 1000);

// First run: open the dashboard so setup can start right away.
if ((!twitch.connected || !settings.rewardId) && !process.env.NO_BROWSER) {
  const url = `http://localhost:${settings.port}/dashboard`;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  setTimeout(() => { try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch {} }, 800);
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { log('Shutting down'); eventsub.stop(); server.close(); process.exit(0); });
}
process.on('unhandledRejection', err => log(`Unexpected error: ${err && err.message ? err.message : err}`, 'ERROR'));
