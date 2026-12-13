// OBS overlay: hidden until a spin arrives, then spins the wheel, plays the result sound and hides again.
// The odds, labels and spin time come from the bot's settings (sent over the WebSocket).
const canvas = document.getElementById('wheelCanvas');
const ctx = canvas.getContext('2d');
const wheelContainer = document.querySelector('.wheel-container');

canvas.width = 600;
canvas.height = 600;

const TICKS = 20;                 // tick sounds per full turn
const SHOW_RESULT_MS = 5000;      // matches the bot: how long the stopped wheel stays up
let config = { winChance: 5, labels: { win: 'VIP', lose: 'BAN' }, spinSeconds: 14 };
let isSpinning = false;

// Pictures: the plain defaults in assets/, or 7TV emotes picked on the setup page.
const DEFAULT_IMAGES = { pointer: 'assets/Pointer.png', win: 'assets/Win.png', background: 'assets/Lose.webp' };
const loseImage = new Image();
const winImage = new Image();
const pointerImage = document.querySelector('.wheel-pointer-image');
const imageFor = { background: loseImage, win: winImage, pointer: pointerImage };

function setImage(key, src) {
  const img = imageFor[key];
  const want = src || DEFAULT_IMAGES[key];
  if (img.getAttribute('src') === want) return;
  // If a 7TV emote can't load (deleted, typo), fall back to the default picture.
  img.onerror = () => { if (img.getAttribute('src') !== DEFAULT_IMAGES[key]) img.src = DEFAULT_IMAGES[key]; };
  img.onload = () => { if (!isSpinning) drawWheel(); };
  img.src = want;
}

function applyImages(images = {}) {
  for (const key of Object.keys(DEFAULT_IMAGES)) setImage(key, images[key]);
}
applyImages();
const winSound = new Audio('assets/win.wav');
const loseSound = new Audio('assets/lose.wav');

const audioContext = new (window.AudioContext || window.webkitAudioContext)();

function playTickSound() {
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.connect(gain);
  gain.connect(audioContext.destination);
  osc.frequency.value = 300;
  osc.type = 'sine';
  gain.gain.setValueAtTime(0.15, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.07);
  osc.start(audioContext.currentTime);
  osc.stop(audioContext.currentTime + 0.07);
}

// The win slice sits at the end of the circle: from (1 - winChance) of a turn to a full turn.
function winArc() {
  const w = Math.max(0, Math.min(1, config.winChance / 100));
  return { start: (1 - w) * 2 * Math.PI, end: 2 * Math.PI, size: w * 2 * Math.PI };
}

function drawWheel() {
  const r = canvas.width / 2 - 20;
  const win = winArc();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);

  // Background image clipped to the circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 2 * Math.PI);
  ctx.clip();
  if (loseImage.complete && loseImage.naturalHeight) ctx.drawImage(loseImage, -r, -r, r * 2, r * 2);
  else { ctx.fillStyle = '#ff0000'; ctx.fill(); }
  ctx.restore();

  if (win.size > 0) {
    // Gold overlay on the win slice
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, win.start, win.end);
    ctx.closePath();
    ctx.fillStyle = (config.outlineColor || '#FFD700');
    ctx.fill();
    ctx.restore();

    // Win label and image
    const mid = win.start + win.size / 2;
    ctx.save();
    ctx.translate(r * 0.85 * Math.cos(mid), r * 0.85 * Math.sin(mid));
    ctx.rotate(mid + Math.PI / 2);
    ctx.font = '36px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#00ff00';
    ctx.fillText(config.labels.win, 0, 0);
    if (winImage.complete && winImage.naturalHeight) ctx.drawImage(winImage, -25, 15, 50, 50);
    ctx.restore();

    // Slice borders
    ctx.strokeStyle = (config.outlineColor || '#FFD700');
    ctx.lineWidth = 3;
    for (const a of [win.start, win.end]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
      ctx.stroke();
    }
  }

  // Lose label
  ctx.font = '300 50px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff0000';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 10;
  ctx.fillText(config.labels.lose, 0, -r * 0.8);
  ctx.shadowBlur = 0;

  // Outer ring
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 2 * Math.PI);
  ctx.strokeStyle = (config.outlineColor || '#FFD700');
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

// Same curve as the CSS animation (cubic-bezier 0.1, 0.5, 0.1, 1), used to time the ticks.
function ease(t) {
  const cy = 1.5, by = 3 * (1 - 0.5) - cy, ay = 1 - cy - by;
  return ((ay * t + by) * t + cy) * t;
}

function spinWheel(isWin, seconds) {
  if (isSpinning) return;
  isSpinning = true;
  const duration = seconds * 1000;
  wheelContainer.classList.add('visible');
  drawWheel();

  // Land somewhere inside the winning or losing area, away from the edges.
  const win = winArc();
  const lose = { start: 0, size: 2 * Math.PI - win.size };
  const area = isWin && win.size > 0 ? win : lose;
  const landAt = area.start + area.size * (0.15 + Math.random() * 0.7);
  const pointer = (3 * Math.PI) / 2; // top of the wheel
  let target = pointer - landAt;
  if (target < 0) target += 2 * Math.PI;
  const total = 8 * 2 * Math.PI + target;

  canvas.style.setProperty('--spin-degrees', `${total * (180 / Math.PI)}deg`);
  canvas.style.setProperty('--spin-duration', `${duration}ms`);
  canvas.classList.add('spinning');

  const start = performance.now();
  const step = (2 * Math.PI) / TICKS;
  let lastTick = 0;
  let frame;
  const watch = now => {
    const p = Math.min((now - start) / duration, 1);
    const tick = Math.floor((ease(p) * total) / step);
    if (tick !== lastTick) { lastTick = tick; if (tick % 3 === 0) playTickSound(); }
    if (p < 1) frame = requestAnimationFrame(watch);
  };
  frame = requestAnimationFrame(watch);

  setTimeout(() => {
    cancelAnimationFrame(frame);
    canvas.classList.remove('spinning');
    canvas.style.transform = `rotate(${total * (180 / Math.PI)}deg)`;
    const sound = isWin ? winSound : loseSound;
    sound.currentTime = 0;
    sound.play().catch(() => {});
    setTimeout(() => {
      canvas.style.transform = '';
      wheelContainer.classList.remove('visible');
      isSpinning = false;
    }, SHOW_RESULT_MS - 300);
  }, duration);
}

function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`);
  ws.onmessage = event => {
    const data = JSON.parse(event.data);
    if (data.type === 'config') { config = { ...config, ...data }; applyImages(config.images); }
    else if (data.type === 'spin') spinWheel(data.isWin, data.spinSeconds || config.spinSeconds);
  };
  ws.onclose = () => setTimeout(connect, 3000);
}

connect();
