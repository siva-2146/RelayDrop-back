import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/relaydrop',
  useMemoryDbFallback: process.env.USE_MEMORY_DB_FALLBACK !== 'false',
  jwtSecret: process.env.JWT_SECRET || 'relaydrop_dev_secret_change_in_production_2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  otpProvider: process.env.OTP_PROVIDER || 'mock',
  otpExpiryMinutes: Number(process.env.OTP_EXPIRY_MINUTES) || 15,
  matchMaxPickupKm: Number(process.env.MATCH_MAX_PICKUP_KM) || 25,
  matchMaxRouteDeviationKm: Number(process.env.MATCH_MAX_ROUTE_DEVIATION_KM) || 25,
  nominatimBaseUrl: process.env.NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org',
  nominatimUserAgent: process.env.NOMINATIM_USER_AGENT || 'RelayDrop/1.0 (community-delivery-platform)',
  osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'RelayDrop <no-reply@relaydrop.local>',
  },
  passwordResetOtpExpiryMinutes: Number(process.env.PASSWORD_RESET_OTP_EXPIRY_MINUTES) || 10,
};
