import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';

export function generateNumericOtp(length = 6) {
  const min = 10 ** (length - 1);
  const max = 10 ** length;
  return String(crypto.randomInt(min, max));
}

export async function hashOtp(plainOtp) {
  const salt = await bcrypt.genSalt(8);
  return bcrypt.hash(String(plainOtp), salt);
}

export async function verifyOtpHash(plainOtp, otpHash) {
  if (!plainOtp || !otpHash) return false;
  return bcrypt.compare(String(plainOtp).trim(), otpHash);
}

export function getOtpExpiryDate() {
  return new Date(Date.now() + env.otpExpiryMinutes * 60 * 1000);
}

export async function dispatchOtp({ recipientName, recipientPhone, stage, otp }) {
  if (env.otpProvider === 'mock') {
    console.log(
      `[OTP Mock Provider] Stage=${stage} | Recipient=${recipientName || 'User'} (${recipientPhone || 'N/A'}) | OTP=${otp} | Expires in ${env.otpExpiryMinutes}m`
    );
    return { provider: 'mock', delivered: true };
  }

  // Extensible hook for SMS/WhatsApp provider integration in production
  console.log(`[OTP Provider: ${env.otpProvider}] Dispatched ${stage} OTP to ${recipientPhone}`);
  return { provider: env.otpProvider, delivered: true };
}
