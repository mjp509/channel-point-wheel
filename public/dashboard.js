// Setup dashboard: walks through the four setup steps and edits settings.
const $ = id => document.getElementById(id);
let state = null;
let rewardsLoadedFor = '';
let shownServerError = '';

async function api(path, body) {
  const res = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { if (data.state) render(data.state); throw new Error(data.error || `Request failed (${res.status})`); }
  return data;
}

function showError(msg) {
  $('error').textContent = msg || '';
  $('error').hidden = !msg;
}

async function act(button, fn) {
  if (button) button.disabled = true;
  try { showError(''); const s = await fn(); if (s && s.connected !== undefined) render(s); }
  catch (e) { showError(e.message); }
  finally { if (button) button.disabled = false; }
}

function setDone(id, done) {
  $(id).classList.toggle('done', done);
  $(id).querySelector('.done-mark').hidden = !done;
}

function render(s) {
  state = s;
  const live = s.listening === 'listening';
  const pill = $('status');
  pill.textContent = live ? 'Live: listening for spins'
    : !s.clientId || !s.connected || !s.rewardId ? 'Setup not finished'
    : s.listening === 'error' ? 'Not listening' : 'Connecting to Twitch…';
  pill.className = 'pill' + (live ? ' live' : s.listening === 'error' ? ' bad' : '');
  if (s.lastError) showError(s.lastError);
  else if (shownServerError && $('error').textContent === shownServerError) showError('');
  shownServerError = s.lastError;

  // 1. Client ID
  setDone('step-app', Boolean(s.clientId));
  if (document.activeElement !== $('client-id')) $('client-id').value = s.clientId || '';

  // 2. Connect
  setDone('step-connect', s.connected && !s.needsReconnect);
  $('connect-idle').hidden = s.connected || Boolean(s.loginPending);
  $('connect-pending').hidden = !s.loginPending;
  $('connect-done').hidden = !s.connected;
  $('connect').disabled = !s.clientId;
  if (s.loginPending) { $('code').textContent = s.loginPending.code; $('activate-link').href = s.loginPending.url; }
  $('login').textContent = s.login;
  $('reconnect-note').hidden = !s.needsReconnect;

  // 3. Reward
  setDone('step-reward', Boolean(s.rewardId));
  $('reward-title-preview').textContent = s.settings.reward.title;
  $('create-reward').disabled = !s.connected;
  $('use-reward').disabled = !s.connected;
  if (s.connected && rewardsLoadedFor !== s.login + s.rewardId) { rewardsLoadedFor = s.login + s.rewardId; loadRewards(); }

  // 4. OBS
  $('overlay-url').value = s.overlayUrl;

  // Settings form (don't overwrite what's being typed)
  if (!$('settings').contains(document.activeElement)) {
    for (const el of $('settings').elements) {
      if (!el.name || el.dataset.dirty) continue; // keep edits that aren't saved yet
      const v = el.name.split('.').reduce((o, k) => (o == null ? o : o[k]), s.settings);
      if (v !== undefined) el.value = v;
    }
    updateThumbs();
  }
}

// Picture previews next to the 7TV link boxes (same link rules as the wheel itself).
const DEFAULT_IMAGES = { pointer: 'assets/Pointer.png', win: 'assets/Win.png', background: 'assets/Lose.webp' };
function sevenTvUrl(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  const m = s.match(/^(?:https?:\/\/)?(?:(?:www\.|old\.)?7tv\.app\/emotes\/|cdn\.7tv\.app\/emote\/)?([0-9A-Za-z]{20,32})(?:[/?#].*)?$/);
  return m ? `https://cdn.7tv.app/emote/${m[1]}/4x.webp` : null;
}
function updateThumbs() {
  for (const img of document.querySelectorAll('.thumb')) {
    const key = img.dataset.for;
    const url = sevenTvUrl($('settings').elements[`images.${key}`].value);
    img.hidden = url === null;
    if (url !== null) img.src = url || DEFAULT_IMAGES[key];
  }
}

// Pictures save on their own a moment after a link is pasted, so they can't get lost.
const PICTURE_NAMES = { pointer: 'pointer', win: 'VIP slice picture', background: 'wheel background' };
let pictureTimer = null;
function picStatus(msg, isError) {
  const el = $('pic-status');
  el.textContent = msg;
  el.className = 'wide ' + (isError ? 'warn' : 'muted');
  el.hidden = !msg;
  clearTimeout(picStatus.t);
  if (msg && !isError) picStatus.t = setTimeout(() => { el.hidden = true; }, 4000);
}
async function savePictures() {
  const els = $('settings').elements;
  const images = {};
  for (const [key, name] of Object.entries(PICTURE_NAMES)) {
    const value = els[`images.${key}`].value;
    if (sevenTvUrl(value) === null) {
      picStatus(`The ${name} link isn't a 7TV emote. Open the emote on 7tv.app and copy the address from the address bar.`, true);
      return;
    }
    images[key] = value;
  }
  try {
    const s = await api('settings', { images });
    for (const key of Object.keys(PICTURE_NAMES)) delete els[`images.${key}`].dataset.dirty;
    render(s);
    picStatus('Saved. The wheel uses it from the next spin.');
  } catch (e) { picStatus(e.message, true); }
}

$('settings').addEventListener('input', e => {
  if (!e.target.name) return;
  e.target.dataset.dirty = '1';
  if (!e.target.name.startsWith('images.')) return;
  updateThumbs();
  clearTimeout(pictureTimer);
  pictureTimer = setTimeout(savePictures, 700);
});

async function loadRewards() {
  try {
    const { rewards } = await api('rewards');
    const sel = $('reward-list');
    sel.replaceChildren(new Option('Or pick an existing reward…', ''));
    for (const r of rewards) sel.add(new Option(`${r.title} (${r.cost.toLocaleString()} points)`, r.id));
    const current = rewards.find(r => r.id === state.rewardId);
    $('reward-current').hidden = !state.rewardId;
    $('reward-current').textContent = current
      ? `Using "${current.title}" (${current.cost.toLocaleString()} points)${current.managed ? '. Failed spins get refunded.' : '. Made outside the wheel, so failed spins can\'t be refunded automatically.'}`
      : state.rewardId ? 'The reward the wheel was using is gone from your channel. Create or pick one again.' : '';
  } catch (e) { showError(e.message); }
}

$('client-form').onsubmit = e => { e.preventDefault(); act(e.submitter, () => api('client-id', { clientId: $('client-id').value })); };
$('connect').onclick = e => act(e.target, () => api('connect', {}));
$('disconnect').onclick = e => act(e.target, () => api('disconnect', {}));
$('create-reward').onclick = e => act(e.currentTarget, () => api('reward/create', {}));
$('use-reward').onclick = e => act(e.target, async () => {
  if (!$('reward-list').value) throw new Error('Pick a reward from the list first.');
  return api('reward/use', { id: $('reward-list').value });
});
$('test-win').onclick = e => act(e.target, () => api('test-spin', { win: true }));
$('test-lose').onclick = e => act(e.target, () => api('test-spin', { win: false }));
$('copy-url').onclick = async () => {
  try { await navigator.clipboard.writeText($('overlay-url').value); $('copy-url').textContent = 'Copied'; }
  catch { $('overlay-url').select(); }
  setTimeout(() => { $('copy-url').textContent = 'Copy'; }, 1500);
};

$('settings').onsubmit = e => {
  e.preventDefault();
  const patch = {};
  for (const el of e.target.elements) {
    if (!el.name) continue;
    const keys = el.name.split('.');
    let o = patch;
    keys.slice(0, -1).forEach(k => { o = o[k] = o[k] || {}; });
    o[keys.at(-1)] = el.type === 'number' ? Number(el.value) : el.value;
  }
  act(e.submitter, async () => {
    const s = await api('settings', patch);
    for (const el of e.target.elements) delete el.dataset.dirty;
    $('saved').hidden = false;
    setTimeout(() => { $('saved').hidden = true; }, 2000);
    return s;
  });
};

async function refresh() {
  try { render(await api('state')); } catch (e) { showError('Can\'t reach the wheel. Is it still running?'); }
  setTimeout(refresh, state && state.loginPending ? 2000 : 8000);
}
refresh();
