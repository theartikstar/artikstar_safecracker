/*
 * server.js — starts the website.
 *
 *   npm start   → http://localhost:3000
 *
 * Express serves the pages in /public. Socket.IO carries the live
 * messages between the host screen, the projector and the iPads.
 * All the game rules live in game/Session.js.
 */
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const config = require('./game/config');
const words = require('./game/wordLists');
const Session = require('./game/Session');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  // iPads can briefly lose Wi-Fi; give them time before we call them "offline"
  pingInterval: 10000,
  pingTimeout: 20000,
});

words.loadAll();

// ---------- Pages ----------
const PUB = path.join(__dirname, 'public');
app.use(express.static(PUB, { extensions: ['html'] }));
app.get('/host', (req, res) => res.sendFile(path.join(PUB, 'host.html')));
app.get('/keyboard-test', (req, res) => res.sendFile(path.join(PUB, 'keyboard-test.html')));

// ---------- Sessions (one per join code) ----------
const sessions = new Map(); // code -> Session

function newCode() {
  let code;
  do code = String(Math.floor(1000 + Math.random() * 9000)); // 4 digits, easy for kids
  while (sessions.has(code));
  return code;
}

// Forget sessions nobody has touched for 12 hours
setInterval(() => {
  for (const [code, s] of sessions) {
    if (Date.now() - s.lastActivity > 12 * 60 * 60 * 1000) sessions.delete(code);
  }
}, 60 * 60 * 1000);

// ---------- Live connections ----------
io.on('connection', (socket) => {
  // ===== HOST =====
  socket.on('host:create', (_, reply) => {
    const code = newCode();
    const s = new Session(code, io);
    sessions.set(code, s);
    socket.data = { code, host: true };
    socket.join([s.room, s.hostRoom]);
    reply && reply({ ok: true, code, hostToken: s.hostToken });
    s.broadcast();
  });

  socket.on('host:rejoin', ({ code, hostToken } = {}, reply) => {
    const s = sessions.get(String(code));
    if (!s || s.hostToken !== hostToken) return reply && reply({ error: 'Session not found' });
    socket.data = { code: s.code, host: true };
    socket.join([s.room, s.hostRoom]);
    reply && reply({ ok: true, code: s.code, hostToken: s.hostToken });
    s.broadcast();
  });

  socket.on('host:action', (action = {}, reply) => {
    const s = socket.data && socket.data.host && sessions.get(socket.data.code);
    if (!s) return reply && reply({ error: 'Not the host' });
    const result = s.hostAction(action) || { ok: true };
    reply && reply(result);
  });

  // ===== PLAYER =====
  socket.on('player:join', ({ code, name, token } = {}, reply) => {
    const s = sessions.get(String(code || '').trim());
    if (!s) return reply && reply({ error: 'No game with that code. Check the code on the big screen!' });
    const result = s.join({ name, token }, socket.id);
    if (result.ok) {
      socket.data = { code: s.code, playerId: result.playerId };
      socket.join(s.room);
      socket.emit('state', s.publicState());
      // If a typing test is running right now, let the kid jump in
      if (s.test && s.test.startsAt > Date.now() - 5000) {
        socket.emit('test:start', {
          words: s.test.words,
          language: s.test.language,
          startsInMs: Math.max(0, s.test.startsAt - Date.now()),
          durationMs: Math.max(0, s.test.endsAt - Math.max(Date.now(), s.test.startsAt)),
        });
      }
    }
    reply && reply(result);
  });

  const playerSession = () => {
    const d = socket.data || {};
    return d.playerId ? sessions.get(d.code) : null;
  };

  socket.on('player:testDone', (stats) => {
    const s = playerSession();
    if (s) s.submitTest(socket.data.playerId, stats);
  });

  socket.on('player:progress', ({ typed } = {}) => {
    const s = playerSession();
    if (s) s.progress(socket.data.playerId, String(typed || '').slice(0, 300));
  });

  socket.on('player:wordDone', ({ typed, stats } = {}, reply) => {
    const s = playerSession();
    if (!s) return reply && reply({ error: 'Not in a game' });
    reply && reply(s.wordDone(socket.data.playerId, String(typed || ''), stats));
  });

  socket.on('disconnect', () => {
    const d = socket.data || {};
    const s = sessions.get(d.code);
    if (s && d.playerId) {
      // Only mark offline if this was their latest connection
      const p = s.players.get(d.playerId);
      if (p && p.socketId === socket.id) s.disconnect(d.playerId);
    }
  });
});

server.listen(config.PORT, () => {
  console.log('');
  console.log('  🔐 Safecracker is running!');
  console.log(`     Host / projector:  http://localhost:${config.PORT}/host`);
  console.log(`     Players (iPads):   http://localhost:${config.PORT}/`);
  console.log(`     Keyboard test:     http://localhost:${config.PORT}/keyboard-test`);
  console.log('');
  console.log('  Share it with the iPads:  cloudflared tunnel --url http://localhost:' + config.PORT);
  console.log('');
});
