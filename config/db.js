import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env } from './env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let memoryServer = null;
let dbMode = 'uninitialized';

export const getDbMode = () => dbMode;

export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  try {
    await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 3000,
    });
    dbMode = 'mongodb';
    console.log(`[DB] Connected to MongoDB: ${env.mongoUri}`);
    return mongoose.connection;
  } catch (err) {
    if (env.nodeEnv === 'production' || !env.useMemoryDbFallback) {
      console.error('[DB] MongoDB connection failed:', err.message);
      throw err;
    }

    console.warn(`[DB] Primary MongoDB unavailable (${err.message}). Starting local development MongoDB fallback...`);
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.resolve(__dirname, '../.local-db');
    if (!fs.existsSync(dbPath)) {
      fs.mkdirSync(dbPath, { recursive: true });
    }
    const instanceOpts = {
      ip: '127.0.0.1',
      port: 27017,
      dbPath,
      storageEngine: 'wiredTiger',
    };
    memoryServer = await MongoMemoryServer.create({
      instance: instanceOpts,
    }).catch(async () => {
      // Fallback to dynamic port if 27017 cannot be bound, or ephemeral storage if wiredTiger check fails
      return MongoMemoryServer.create({
        instance: { dbPath, storageEngine: 'wiredTiger' },
      }).catch(() => MongoMemoryServer.create());
    });

    const memUri = memoryServer.getUri('relaydrop');
    await mongoose.connect(memUri);
    dbMode = 'mongodb-memory-server';
    console.log(`[DB] Connected to development MongoMemoryServer (${memUri})`);
    return mongoose.connection;
  }
}

export async function disconnectDB() {
  if (mongoose.connection.readyState === 1 && dbMode === 'mongodb-memory-server') {
    await mongoose.connection.db.admin().command({ fsync: 1 }).catch(() => {});
  }
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
