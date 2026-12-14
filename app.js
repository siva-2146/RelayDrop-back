import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import { getDbMode } from './config/db.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import contactRoutes from './routes/contactRoutes.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import geoRoutes from './routes/geoRoutes.js';
import deliveryRoutes from './routes/deliveryRoutes.js';
import journeyRoutes from './routes/journeyRoutes.js';
import matchingRoutes from './routes/matchingRoutes.js';
import otpRoutes from './routes/otpRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import complaintRoutes from './routes/complaintRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadsDir = path.resolve(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

export function getAllowedOrigins() {
  return env.clientUrl
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function isOriginAllowed(origin) {
  if (!origin) return true;
  const cleanOrigin = origin.replace(/\/+$/, '');
  const allowed = getAllowedOrigins();
  if (allowed.includes('*') || allowed.includes(cleanOrigin)) return true;
  if (process.env.ALLOW_VERCEL_PREVIEWS === 'true' && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(cleanOrigin)) {
    return true;
  }
  return false;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        console.warn(`[CORS] Blocked origin: ${origin}. Allowed: ${getAllowedOrigins().join(', ')}`);
        return callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.use('/uploads', express.static(uploadsDir));

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      message: 'RelayDrop API server is running',
      health: '/api/health',
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      message: 'RelayDrop API is running',
      data: {
        status: 'ok',
        environment: env.nodeEnv,
        dbMode: getDbMode(),
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/contact', contactRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/geo', geoRoutes);
  app.use('/api/deliveries', deliveryRoutes);
  app.use('/api/journeys', journeyRoutes);
  app.use('/api/matching', matchingRoutes);
  app.use('/api/otp', otpRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/complaints', complaintRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
