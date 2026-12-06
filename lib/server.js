// Local web server: the OBS overlay (/), the setup dashboard (/dashboard) and its API.
// It only listens on this PC (localhost) and only takes dashboard actions from the dashboard
// itself, so other websites open in your browser can't press its buttons.
const express = require('express');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');

const PUBLIC = path.join(__dirname, '..', 'public');

function createServer(app) {
  const port = app.settings().port;
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
  const sameOrigin = origin => Boolean(origin) && hosts.has(origin.replace(/^https?:\/\//, ''));

  const ex = express();
  ex.disable('x-powered-by');

  // Only answer requests addressed to this PC by name (blocks DNS-rebinding tricks).
  ex.use((req, res, next) => (hosts.has(req.headers.host) ? next() : res.status(403).send('Forbidden')));
  ex.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://cdn.7tv.app; media-src 'self'; style-src 'self'; "
        + `script-src 'self'; connect-src 'self' ws://localhost:${port} ws://127.0.0.1:${port}; frame-ancestors 'none'`,
    });
    next();
  });

  // Dashboard API: JSON in, JSON out. Changes must come from the dashboard page (same origin).
  ex.use('/api', express.json({ limit: '20kb' }), (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'GET') return next();
    if (!sameOrigin(req.headers.origin)) return res.status(403).json({ error: 'Blocked: that request didn\'t come from the dashboard.' });
    if (!req.is('application/json')) return res.status(415).json({ error: 'Expected JSON.' });
    next();
  });

  const route = fn => async (req, res) => {
    try { res.json((await fn(req.body || {}, req)) || app.state()); } catch (e) { res.status(400).json({ error: e.message, state: app.state() }); }
  };
  ex.get('/api/state', route(() => app.state()));
  ex.get('/api/rewards', route(() => app.listRewards()));
  ex.post('/api/client-id', route(b => app.setClientId(b.clientId)));
  ex.post('/api/connect', route(() => app.connect()));
  ex.post('/api/disconnect', route(() => app.disconnect()));
  ex.post('/api/reward/create', route(() => app.createReward()));
  ex.post('/api/reward/use', route(b => app.useReward(b.id)));
  ex.post('/api/settings', route(b => app.updateSettings(b)));
  ex.post('/api/test-spin', route(b => app.testSpin(Boolean(b.win))));

  ex.get('/dashboard', (req, res) => res.sendFile(path.join(PUBLIC, 'dashboard.html')));
  ex.use(express.static(PUBLIC));

  // Overlay connections (WebSocket), accepted only from this PC's pages.
  const wss = new WebSocket.Server({ noServer: true, maxPayload: 1024 });
  wss.on('connection', ws => {
    app.log('Overlay connected (OBS browser source)');
    ws.send(JSON.stringify({ type: 'config', ...app.overlayConfig() }));
    ws.on('error', () => {});
  });
  const onUpgrade = (req, socket, head) => {
    const origin = req.headers.origin;
    if (!hosts.has(req.headers.host) || (origin && !sameOrigin(origin))) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  };

  // Listen on both localhost addresses (IPv4 and IPv6), never on the network.
  const servers = [];
  for (const host of ['127.0.0.1', '::1']) {
    const srv = http.createServer(ex);
    srv.on('upgrade', onUpgrade);
    srv.on('error', err => {
      if (host === '::1') return; // no IPv6 on this PC: fine
      if (err.code === 'EADDRINUSE') app.log(`Port ${port} is already in use. Is the wheel already running? (Change "port" in settings.json to use another.)`, 'ERROR');
      else app.log(`Server error: ${err.message}`, 'ERROR');
      process.exit(1);
    });
    srv.listen(port, host, () => {
      if (host === '127.0.0.1') {
        app.log(`Overlay for OBS:  http://localhost:${port}`);
        app.log(`Setup dashboard:  http://localhost:${port}/dashboard`);
      }
    });
    servers.push(srv);
  }

  return {
    broadcast(data) {
      const msg = JSON.stringify(data);
      for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.send(msg);
    },
    close() { for (const s of servers) s.close(); for (const c of wss.clients) c.terminate(); },
  };
}

module.exports = { createServer };
