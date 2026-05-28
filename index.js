const http = require('http');
const WebSocket = require('ws');

const PORT = process.env.PORT || 8080;

// Render requires an HTTP server — WebSocket upgrades from it
const httpServer = http.createServer((req, res) => {
  // Health check endpoint for Render
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('System Reboot signaling server OK');
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocket.Server({ server: httpServer });

const rooms = {}; // { 'ABCD': [ws1, ws2] }

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

wss.on('connection', (ws) => {
  let myRoom = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {
      case 'create-room': {
        let code;
        do { code = makeCode(); } while (rooms[code]);
        rooms[code] = [ws];
        myRoom = code;
        ws.send(JSON.stringify({ type: 'room-created', room: code }));
        console.log(`Room ${code} created`);
        break;
      }

      case 'join-room': {
        const room = rooms[msg.room];
        if (!room) { ws.send(JSON.stringify({ type: 'error', message: 'Room not found' })); return; }
        if (room.length >= 2) { ws.send(JSON.stringify({ type: 'error', message: 'Room full' })); return; }
        room.push(ws);
        myRoom = msg.room;
        room[0].send(JSON.stringify({ type: 'peer-joined', room: msg.room }));
        console.log(`Player joined ${msg.room}`);
        break;
      }

      case 'offer':
      case 'answer':
      case 'ice-candidate': {
        const room = rooms[msg.room || myRoom];
        if (!room) return;
        room.forEach(peer => {
          if (peer !== ws && peer.readyState === WebSocket.OPEN) {
            peer.send(JSON.stringify(msg));
          }
        });
        break;
      }
    }
  });

  ws.on('close', () => {
    if (myRoom && rooms[myRoom]) {
      rooms[myRoom] = rooms[myRoom].filter(p => p !== ws);
      if (rooms[myRoom].length === 0) {
        delete rooms[myRoom];
        console.log(`Room ${myRoom} deleted`);
      } else {
        rooms[myRoom].forEach(p => {
          p.send(JSON.stringify({ type: 'error', message: 'Other player disconnected' }));
        });
      }
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`Signaling server running on port ${PORT}`);
});
