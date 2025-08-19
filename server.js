import express from 'express';
import { WebSocketServer } from 'ws';
import http from 'http';

const app = express();
app.use(express.static('public'));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const rooms = new Map();

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'join' && msg.room) {
        ws.room = msg.room;
        if (!rooms.has(msg.room)) rooms.set(msg.room, new Set());
        rooms.get(msg.room).add(ws);
        ws.send(JSON.stringify({ type: 'joined', room: msg.room }));
        return;
      }
      if (ws.room && rooms.has(ws.room)) {
        for (const client of rooms.get(ws.room)) {
          if (client !== ws && client.readyState === client.OPEN) {
            client.send(JSON.stringify({ ...msg, room: ws.room }));
          }
        }
      }
    } catch (e) {
      console.error('Invalid message', e);
    }
  });
  ws.on('close', () => {
    if (ws.room && rooms.has(ws.room)) {
      rooms.get(ws.room).delete(ws);
      if (rooms.get(ws.room).size === 0) rooms.delete(ws.room);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});