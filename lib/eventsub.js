// Listens for channel point redemptions through Twitch EventSub (WebSocket).
// Works for any reward, with or without "Require viewer to enter text".
const WebSocket = require('ws');
const { EventEmitter } = require('events');

const EVENTSUB_URL = 'wss://eventsub.wss.twitch.tv/ws';

// Only ever follow a reconnect to Twitch's own servers.
function isTwitchSocket(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'wss:' && (u.hostname === 'twitch.tv' || u.hostname.endsWith('.twitch.tv'));
  } catch { return false; }
}
const TYPE = 'channel.channel_points_custom_reward_redemption.add';

class EventSub extends EventEmitter {
  constructor(twitch, log) {
    super();
    this.twitch = twitch;
    this.log = log;
    this.ws = null;
    this.target = null;      // { broadcasterId, rewardId }
    this.watchdog = null;
    this.retry = 0;
    this.seen = [];          // recent message ids (Twitch can send the same one twice)
    this.status = 'stopped';
  }

  start(broadcasterId, rewardId) {
    this.stop();
    this.target = { broadcasterId, rewardId };
    this.connect(EVENTSUB_URL, false);
  }

  stop() {
    this.target = null;
    clearTimeout(this.watchdog);
    clearTimeout(this.retryTimer);
    if (this.ws) { this.ws.removeAllListeners(); this.ws.close(); this.ws = null; }
    this.setStatus('stopped');
  }

  setStatus(s, detail) {
    this.status = s;
    this.emit('status', s, detail);
  }

  // isReconnect: Twitch asked us to move to a new URL; subscriptions carry over, so don't resubscribe.
  connect(url, isReconnect) {
    const ws = new WebSocket(url);
    const old = this.ws;
    this.ws = ws;
    if (!isReconnect) this.setStatus('connecting');

    ws.on('message', raw => this.onMessage(ws, old, raw, isReconnect));
    ws.on('close', () => {
      if (ws !== this.ws || !this.target) return;
      clearTimeout(this.watchdog);
      const wait = Math.min(30000, 1000 * 2 ** this.retry++);
      this.setStatus('reconnecting');
      this.log(`Lost the Twitch events connection, retrying in ${Math.round(wait / 1000)}s`, 'WARN');
      this.retryTimer = setTimeout(() => this.target && this.connect(EVENTSUB_URL, false), wait);
    });
    ws.on('error', err => this.log(`Twitch events connection error: ${err.message}`, 'WARN'));
  }

  armWatchdog(seconds) {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => {
      this.log('No word from Twitch events for a while, reconnecting', 'WARN');
      if (this.ws) this.ws.terminate();
    }, (seconds + 10) * 1000);
  }

  async onMessage(ws, old, raw, isReconnect) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const { metadata = {}, payload = {} } = msg;
    if (metadata.message_id) {
      if (this.seen.includes(metadata.message_id)) return;
      this.seen.push(metadata.message_id);
      if (this.seen.length > 200) this.seen.shift();
    }
    const type = metadata.message_type;

    if (type === 'session_welcome') {
      this.keepaliveSeconds = payload.session.keepalive_timeout_seconds || 10;
      this.armWatchdog(this.keepaliveSeconds);
      if (old && old !== ws) { old.removeAllListeners(); old.close(); }
      if (!isReconnect) {
        try {
          await this.subscribe(payload.session.id);
        } catch (e) {
          this.log(e.message, 'ERROR');
          const target = this.target;
          this.stop();
          this.target = target;   // remembered so a later restart can retry
          this.setStatus('error', e.message);
          return;
        }
      }
      this.retry = 0;
      this.setStatus('listening');
    } else if (type === 'session_keepalive') {
      this.armWatchdog(this.keepaliveSeconds || 10);
    } else if (type === 'notification') {
      this.armWatchdog(this.keepaliveSeconds || 10);
      if (metadata.subscription_type === TYPE) this.emit('redemption', payload.event);
    } else if (type === 'session_reconnect') {
      const next = payload.session && payload.session.reconnect_url;
      if (isTwitchSocket(next)) {
        this.log('Twitch moved the events connection, following it');
        this.connect(next, true);
      } else {
        // Stay on the current connection; if it closes, the wheel reconnects to Twitch from scratch.
        this.log('Ignored a reconnect address that isn\'t on twitch.tv', 'WARN');
      }
    } else if (type === 'revocation') {
      this.log(`Twitch stopped sending redemptions (${payload.subscription && payload.subscription.status}). Reconnect from the dashboard.`, 'ERROR');
      this.setStatus('error', 'Twitch revoked access. Reconnect from the dashboard.');
    }
  }

  async subscribe(sessionId) {
    const { broadcasterId, rewardId } = this.target;
    const r = await this.twitch.helix('POST', '/eventsub/subscriptions', {
      body: {
        type: TYPE, version: '1',
        condition: { broadcaster_user_id: broadcasterId, reward_id: rewardId },
        transport: { method: 'websocket', session_id: sessionId },
      },
    });
    if (!r.ok) throw new Error(`Couldn't listen for redemptions: ${r.data.message || r.status}`);
  }
}

module.exports = { EventSub };
