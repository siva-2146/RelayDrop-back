import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp, isOriginAllowed } from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';

let ioInstance = null;

export function getIO() {
  return ioInstance;
}

async function startServer() {
  await connectDB();

  const app = createApp();
  const server = http.createServer(app);

  ioInstance = new SocketIOServer(server, {
    cors: {
      origin(origin, callback) {
        if (isOriginAllowed(origin)) return callback(null, true);
        return callback(new Error(`Socket CORS blocked: ${origin}`));
      },
      credentials: true,
    },
  });

  app.set('io', ioInstance);

  ioInstance.on('connection', (socket) => {
    const userId = socket.handshake.auth?.userId || socket.handshake.query?.userId;
    if (userId) {
      socket.join(`user:${userId}`);
    }
    socket.on('join:user', (uid) => {
      if (uid) socket.join(`user:${uid}`);
    });
  });

  server.listen(env.port, () => {
    console.log(`[Server] RelayDrop API listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    console.log('[Server] Shutting down gracefully...');
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[Server] Failed to start:', err);
  process.exit(1);
});
