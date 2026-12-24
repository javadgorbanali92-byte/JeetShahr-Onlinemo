
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const { randomUUID } = require('crypto');

const app = express();
const server = http.createServer(app);

app.use(express.json());

// نمایش فایل‌های بازی از پوشه اصلی پروژه
app.use(express.static(__dirname));

// صفحه اصلی بازی
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// بازیکنان آنلاین
const players = new Map();

// وضعیت سرور
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    game: 'Jeet Shahr',
    players: players.size
  });
});

// WebSocket
const wss = new WebSocket.Server({
  server,
  path: '/ws',
  maxPayload: 4096
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(data) {
  const payload = JSON.stringify(data);

  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function cleanText(value, max = 120) {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, max);
}

function safeNumber(value, fallback) {
  const n = Number(value);

  if (!Number.isFinite(n)) return fallback;

  return Math.max(-240, Math.min(240, n));
}

function getPlayers() {
  return [...players.values()].map(p => ({
    id: p.id,
    name: p.name,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw
  }));
}

function broadcastState() {
  broadcast({
    type: 'state',
    players: getPlayers()
  });
}

// اتصال بازیکن جدید
wss.on('connection', (ws) => {
  const id = randomUUID();

  const player = {
    id,
    name: 'بازیکن',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    lastMove: 0,
    alive: true
  };

  players.set(id, player);
  ws.isAlive = true;

  // معرفی شناسه بازیکن
  send(ws, {
    type: 'welcome',
    id
  });

  // اعلام بازیکنان موجود
  send(ws, {
    type: 'state',
    players: getPlayers()
  });

  broadcastState();

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (buffer) => {
    let msg;

    try {
      msg = JSON.parse(buffer.toString());
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== 'string') {
      return;
    }

    // ورود به شهر
    if (msg.type === 'join') {
      player.name =
        cleanText(msg.name, 24) || 'بازیکن';

      send(ws, {
        type: 'welcome',
        id
      });

      broadcastState();
    }

    // حرکت
    else if (msg.type === 'move') {
      const now = Date.now();

      if (now - player.lastMove < 40) return;

      player.lastMove = now;

      player.x = safeNumber(msg.x, player.x);
      player.y = safeNumber(msg.y, player.y);
      player.z = safeNumber(msg.z, player.z);
      player.yaw = safeNumber(msg.yaw, player.yaw);
    }

    // چت
    else if (msg.type === 'chat') {
      const message = cleanText(msg.message, 120);

      if (!message) return;

      broadcast({
        type: 'chat',
        id,
        name: player.name,
        message
      });
    }
  });

  // پاک‌سازی بازیکن هنگام قطع اتصال
  function cleanup() {
    if (!player.alive) return;

    player.alive = false;
    players.delete(id);
    broadcastState();
  }

  ws.on('close', cleanup);
  ws.on('error', cleanup);
});

// ارسال وضعیت بازیکنان
const stateTimer = setInterval(() => {
  broadcastState();
}, 100);

// بررسی زنده‌بودن اتصال‌ها
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }

    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

// خاموش‌شدن مرتب سرور
function shutdown() {
  clearInterval(stateTimer);
  clearInterval(heartbeatTimer);

  for (const ws of wss.clients) {
    ws.close(1001, 'Server shutting down');
  }

  server.close(() => {
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Jeet Shahr server running on port ${PORT}`
  );
});
