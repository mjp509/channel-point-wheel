// The spin queue: one spin at a time, in order. Each spin plays on the overlay, then the result
// (VIP or timeout) is applied once the wheel stops, then the next spin starts.
const crypto = require('crypto');

const SHOW_RESULT_MS = 5000; // how long the overlay keeps the stopped wheel on screen

const fill = (template, vars) => String(template || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const sleep = ms => new Promise(r => setTimeout(r, ms));

class Wheel {
  constructor({ twitch, getSettings, broadcast, log }) {
    Object.assign(this, { twitch, getSettings, broadcast, log });
    this.queue = [];
    this.busy = false;
  }

  // Win chance is a percentage; rolls are 1-10000 so decimals like 2.5% work.
  roll() {
    const roll = crypto.randomInt(1, 10001);
    return { roll, isWin: roll <= Math.round(this.getSettings().winChance * 100) };
  }

  add(spin) {
    this.queue.push(spin);
    if (!this.busy) this.next();
  }

  async next() {
    const spin = this.queue.shift();
    if (!spin) { this.busy = false; return; }
    this.busy = true;
    const s = this.getSettings();
    const { roll, isWin } = spin.forceWin === undefined ? this.roll() : { roll: 0, isWin: spin.forceWin };
    this.log(`${spin.userName} spun the wheel: ${isWin ? 'WIN' : 'LOSE'}${spin.test ? ' (test)' : ''}`);
    this.broadcast({ type: 'spin', username: spin.userName, isWin, spinSeconds: s.spinSeconds });
    await sleep(s.spinSeconds * 1000);
    if (!spin.test) {
      try { await this.apply(spin, isWin, s); } catch (e) { this.log(`Spin for ${spin.userName} failed: ${e.message}`, 'ERROR'); }
    }
    await sleep(SHOW_RESULT_MS);
    this.next();
  }

  async apply(spin, isWin, s) {
    const me = this.twitch.userId;
    const vars = { user: spin.userName, seconds: s.timeoutSeconds };
    let outcome = 'done';
    if (spin.userId === me) {
      outcome = 'immune';
    } else if ((await this.isMod(spin.userId))) {
      outcome = 'immune';
    } else if (isWin) {
      const r = await this.twitch.helix('POST', '/channels/vips', { query: { broadcaster_id: me, user_id: spin.userId } });
      // 422: already a VIP, which counts as a win
      if (!r.ok && r.status !== 422) { this.log(`Couldn't give VIP (${r.status}): ${r.data.message || ''}`, 'ERROR'); outcome = 'failed'; }
    } else {
      const r = await this.twitch.helix('POST', '/moderation/bans', {
        query: { broadcaster_id: me, moderator_id: me },
        body: { data: { user_id: spin.userId, duration: s.timeoutSeconds, reason: 'Lost the wheel spin' } },
      });
      // 400: already banned/timed out, or can't be timed out
      if (!r.ok && r.status !== 400) { this.log(`Couldn't time out (${r.status}): ${r.data.message || ''}`, 'ERROR'); outcome = 'failed'; }
    }
    const message = outcome === 'immune' ? s.messages.immune : outcome === 'failed' ? s.messages.failed : isWin ? s.messages.win : s.messages.lose;
    await this.say(fill(message, vars));
    await this.markRedemption(spin, outcome === 'failed' ? 'CANCELED' : 'FULFILLED', s);
  }

  async isMod(userId) {
    const r = await this.twitch.helix('GET', '/moderation/moderators', { query: { broadcaster_id: this.twitch.userId, user_id: userId } });
    return r.ok && Array.isArray(r.data.data) && r.data.data.length > 0;
  }

  async say(message) {
    if (!message.trim()) return;
    const me = this.twitch.userId;
    const r = await this.twitch.helix('POST', '/chat/messages', { body: { broadcaster_id: me, sender_id: me, message } });
    if (!r.ok) this.log(`Couldn't send chat message (${r.status}): ${r.data.message || ''}`, 'WARN');
  }

  // Only rewards the wheel created can be marked done or refunded (Twitch rule).
  async markRedemption(spin, status, s) {
    if (!s.rewardManaged || !spin.redemptionId) return;
    const r = await this.twitch.helix('PATCH', '/channel_points/custom_rewards/redemptions', {
      query: { broadcaster_id: this.twitch.userId, reward_id: spin.rewardId, id: spin.redemptionId },
      body: { status },
    });
    if (!r.ok) this.log(`Couldn't mark the redemption ${status.toLowerCase()} (${r.status})`, 'WARN');
  }
}

module.exports = { Wheel, fill };
