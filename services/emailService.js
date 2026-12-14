import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function isSmtpConfigured() {
  if (process.env.NODE_ENV === 'test') return false;
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

function createMailTransporter() {
  if (isSmtpConfigured()) {
    const isGmail = env.smtp.host.toLowerCase().includes('gmail');
    return nodemailer.createTransport({
      ...(isGmail ? { service: 'gmail' } : {}),
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465 ? true : env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }

  // Development fallback using Nodemailer's jsonTransport when SMTP credentials are not configured
  return nodemailer.createTransport({ jsonTransport: true });
}

export async function sendPasswordResetOtpEmail({ to, name, otp, expiresMinutes }) {
  const transporter = createMailTransporter();
  const smtpLive = isSmtpConfigured();

  const subject = 'RelayDrop — Your Password Reset OTP';
  const text = [
    `Hi ${name || 'there'},`,
    '',
    `Your RelayDrop password reset OTP is: ${otp}`,
    `This code expires in ${expiresMinutes} minutes.`,
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #1e3a8a; margin-top: 0;">RelayDrop Password Reset</h2>
      <p style="color: #334155; font-size: 14px;">Hi ${name || 'there'},</p>
      <p style="color: #334155; font-size: 14px;">Use the 6-digit verification code below to reset your password:</p>
      <div style="margin: 20px 0; padding: 16px; background: #eff6ff; border-radius: 10px; text-align: center;">
        <span style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #1d4ed8;">${otp}</span>
      </div>
      <p style="color: #64748b; font-size: 12px;">This OTP expires in <strong>${expiresMinutes} minutes</strong>. Never share this code with anyone.</p>
    </div>
  `;

  let info;
  try {
    info = await transporter.sendMail({
      from: env.smtp.from || env.smtp.user,
      to,
      subject,
      text,
      html,
    });
  } catch (err) {
    console.error('[Nodemailer SMTP Error]', err.message);
    throw new ApiError(
      502,
      `Failed to send OTP email via SMTP (${err.message}). Verify SMTP_HOST, SMTP_USER, and Gmail App Password in server/.env.`
    );
  }

  if (!smtpLive) {
    console.log(
      `[Nodemailer Dev Fallback] To=${to} | Subject="${subject}" | PasswordResetOTP=${otp} | Expires=${expiresMinutes}m | MessageId=${info.messageId}`
    );
  }

  return {
    provider: smtpLive ? 'smtp' : 'nodemailer-dev-fallback',
    messageId: info.messageId,
  };
}
