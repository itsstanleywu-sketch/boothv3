const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 12e6,
  cors: { origin: true, credentials: true }
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_, res) => res.json({ ok: true }));
app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeCode() {
  let code;
  do {
    code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}
function publicRoom(room) {
  return {
    code: room.code,
    locked: room.locked,
    members: [...room.members.values()].map(({ id, name, role, ready }) => ({ id, name, role, ready }))
  };
}
function emitRoom(code) {
  const room = rooms.get(code);
  if (room) io.to(code).emit('room-state', publicRoom(room));
}

io.on('connection', (socket) => {
  socket.on('create-room', ({ name }, reply) => {
    const code = makeCode();
    const room = { code, locked: false, members: new Map() };
    room.members.set(socket.id, { id: socket.id, name: String(name || 'Me').slice(0, 24), role: 'host', ready: false });
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    reply?.({ ok: true, code, role: 'host' });
    emitRoom(code);
  });

  socket.on('join-room', ({ code, name }, reply) => {
    code = String(code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return reply?.({ ok: false, error: 'Room not found.' });
    if (room.locked || room.members.size >= 2) return reply?.({ ok: false, error: 'This room is already full.' });
    room.members.set(socket.id, { id: socket.id, name: String(name || 'You').slice(0, 24), role: 'guest', ready: false });
    room.locked = true;
    socket.join(code);
    socket.data.roomCode = code;
    reply?.({ ok: true, code, role: 'guest' });
    emitRoom(code);
    socket.to(code).emit('peer-joined', { peerId: socket.id });
  });

  socket.on('signal', ({ target, data }) => io.to(target).emit('signal', { from: socket.id, data }));
  socket.on('ready', ({ ready }) => {
    const room = rooms.get(socket.data.roomCode);
    const member = room?.members.get(socket.id);
    if (member) member.ready = !!ready;
    emitRoom(socket.data.roomCode);
  });
  socket.on('start-session', ({ shots = 4, countdown = 3 }) => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room || room.members.size !== 2) return;
    io.to(code).emit('session-started', { shots: Math.min(6, Math.max(1, shots)), countdown: Math.min(10, Math.max(3, countdown)), startsAt: Date.now() + 900 });
  });
  socket.on('capture-frame', ({ index, image }) => {
    const code = socket.data.roomCode;
    if (!code || typeof image !== 'string' || image.length > 10e6) return;
    socket.to(code).emit('partner-frame', { index, image });
  });
  socket.on('retake', ({ index }) => socket.to(socket.data.roomCode).emit('retake', { index }));
  socket.on('leave-room', () => leave(socket));
  socket.on('disconnect', () => leave(socket));
});

function leave(socket) {
  const code = socket.data.roomCode;
  const room = rooms.get(code);
  if (!room) return;
  room.members.delete(socket.id);
  socket.leave(code);
  socket.data.roomCode = null;
  socket.to(code).emit('peer-left');
  if (!room.members.size) rooms.delete(code);
  else {
    room.locked = false;
    const remaining = [...room.members.values()][0];
    remaining.role = 'host';
    emitRoom(code);
  }
}

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`TogetherBooth running on http://localhost:${port}`));
