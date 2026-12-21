import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import os from 'node:os';
// @ts-expect-error server.js is plain ESM JavaScript
import { attachSignalingServer } from './server.js';

function getLanIp(): string | null {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

function signalingPlugin(): Plugin {
  return {
    name: 'gesture-canvas-signaling',
    configureServer(server) {
      if (server.httpServer) {
        attachSignalingServer(server.httpServer, '/ws');
      }

      server.middlewares.use('/api/lan-ip', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ip: getLanIp() }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), signalingPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});
