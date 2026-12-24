const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { randomUUID } = require('crypto');

const app = express();

app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    game: 'Jeet Shahr',
    status: 'online',
    websocket: '/ws'
  });
});

const players = new Map();

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    game: 'Jeet Shahr',
    players: players.size
  });
});

const server = http.createServer(app);

const wss = new WebSocket.Server({
  server,
  path: '/ws'
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(data, except = null) {
  const payload = JSON.stringify(data);

  for (const client of wss.clients) {
    if (
      client !== except &&
      client.readyState === WebSocket.OPEN
    ) {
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

wss.on('connection', (ws) => {

  const id = randomUUID();

  const player = {
    id,
    name: 'بازیکن',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    lastMove: 0
  };

  players.set(id, player);

  send(ws, {
    type: 'welcome',
    id
  });

  broadcast({
    type: 'state',
    players: getPlayers()
  });

  ws.on('message', (buffer) => {

    if (buffer.length > 4096) {
      ws.close(1009, 'Message too large');
      return;
    }

    let msg;

    try {
      msg = JSON.parse(buffer.toString());
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== 'string') {
      return;
    }

    // ورود بازیکن
    if (msg.type === 'join') {

      player.name =
        cleanText(msg.name, 24) || 'بازیکن';

      send(ws, {
        type: 'welcome',
        id
      });

      broadcast({
        type: 'state',
        players: getPlayers()
      });
    }

    // حرکت بازیکن
    else if (msg.type === 'move') {

      const now = Date.now();

      if (now - player.lastMove < 40) {
        return;
      }

      player.lastMove = now;

      function safeNumber(value, fallback) {
        const n = Number(value);

        if (!Number.isFinite(n)) {
          return fallback;
        }

        return Math.max(-240, Math.min(240, n));
      }

      player.x = safeNumber(msg.x, player.x);
      player.y = safeNumber(msg.y, player.y);
      player.z = safeNumber(msg.z, player.z);
      player.yaw = safeNumber(msg.yaw, player.yaw);
    }

    // چت آنلاین
    else if (msg.type === 'chat') {

      const message = cleanText(msg.message, 120);

      if (message) {
        broadcast({
          type: 'chat',
          id,
          name: player.name,
          message
        });
      }
    }
  });

  // خروج بازیکن
  ws.on('close', () => {

    players.delete(id);

    broadcast({
      type: 'state',
      players: getPlayers()
    });
  });

  ws.on('error', () => {});
});

// ارسال وضعیت بازیکنان
setInterval(() => {

  broadcast({
    type: 'state',
    players: getPlayers()
  });

}, 100);

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `Jeet Shahr server running on port ${PORT}`
  );
});
