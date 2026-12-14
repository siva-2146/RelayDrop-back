import { v2 as cloudinary } from 'cloudinary';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { env } from './env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isCloudinaryConfigured = Boolean(
  env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret
);

if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
  });
}

export async function uploadImageFile(file, folder = 'relaydrop') {
  if (!file) return '';

  if (isCloudinaryConfigured) {
    const result = await cloudinary.uploader.upload(file.path, {
      folder,
      resource_type: 'image',
    });
    fs.promises.unlink(file.path).catch(() => {});
    return result.secure_url;
  }

  // Development fallback: serve from Express /uploads static route
  const filename = path.basename(file.path);
  return `/uploads/${filename}`;
}

export function getImageStorageMode() {
  return isCloudinaryConfigured ? 'cloudinary' : 'local-uploads-fallback';
}
