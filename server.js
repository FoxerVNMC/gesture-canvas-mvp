import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

/**
 * Simple in-memory WebSocket signaling server for WebRTC P2P rooms.
 * Works both attached to Vite's HTTP server (via vite.config.ts)
 * and standalone via `node server.js`.
 *
 * @param {import('node:http').Server} httpServer
 * @param {string} wsPath
 */
export function attachSignalingServer(httpServer, wsPath = '/ws') {
  const wss = new WebSocketServer({ noServer: true });
  /** @type {Map<string, { stage?: import('ws').WebSocket, phone?: import('ws').WebSocket }>} */
  const rooms = new Map();

  const send = (ws, payload) => {
    if (ws && ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== wsPath) return;

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    let currentRoom = null;
    let currentRole = null;

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'join' && msg.room && (msg.role === 'stage' || msg.role === 'phone')) {
        currentRoom = String(msg.room);
        currentRole = msg.role;

        if (!rooms.has(currentRoom)) {
          rooms.set(currentRoom, {});
        }
        const room = rooms.get(currentRoom);

        // Replace previous socket for the same role if reconnecting
        const prev = room[currentRole];
        if (prev && prev !== ws && prev.readyState === prev.OPEN) {
          prev.close();
        }
        room[currentRole] = ws;

        const otherRole = currentRole === 'stage' ? 'phone' : 'stage';
        const peer = room[otherRole];
        if (peer && peer.readyState === peer.OPEN) {
          send(ws, { type: 'peer-joined', role: otherRole });
          send(peer, { type: 'peer-joined', role: currentRole });
        }
        return;
      }

      if (!currentRoom || !currentRole) return;
      const room = rooms.get(currentRoom);
      if (!room) return;

      const otherRole = currentRole === 'stage' ? 'phone' : 'stage';
      const peer = room[otherRole];

      if (msg.type === 'offer' || msg.type === 'answer' || msg.type === 'ice' || msg.type === 'meta') {
        send(peer, { ...msg, from: currentRole });
      }
    });

    ws.on('close', () => {
      if (!currentRoom || !currentRole) return;
      const room = rooms.get(currentRoom);
      if (!room) return;

      if (room[currentRole] === ws) {
        delete room[currentRole];
        const otherRole = currentRole === 'stage' ? 'phone' : 'stage';
        send(room[otherRole], { type: 'peer-left', role: currentRole });
      }

      if (!room.stage && !room.phone) {
        rooms.delete(currentRoom);
      }
    });
  });

  return wss;
}

function serveStaticFile(req, res) {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (urlPath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, service: 'gesture-canvas' }));
    return;
  }

  // Prevent path traversal outside DIST_DIR
  const safePath = path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  // Serve exact static file if it exists, otherwise SPA fallback to dist/index.html
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Build not found. Run "npm run build" first.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
}

// Production / standalone mode: `node server.js`
if (process.argv[1] === __filename) {
  const port = Number(process.env.PORT || 3000);
  const server = http.createServer(serveStaticFile);
  attachSignalingServer(server, '/ws');
  server.listen(port, '0.0.0.0', () => {
    console.log(`GestureCanvas server listening on http://0.0.0.0:${port}`);
    console.log(`WebSocket signaling endpoint ready at /ws`);
  });
}
