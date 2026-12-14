import jwt from 'jsonwebtoken';
import { validationResult } from 'express-validator';
import { User } from '../models/User.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateNumericOtp, hashOtp, verifyOtpHash } from '../services/otpService.js';
import { sendPasswordResetOtpEmail, isSmtpConfigured } from '../services/emailService.js';

function signToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function handleValidation(req) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(
      400,
      errors.array()[0]?.msg || 'Validation failed',
      errors.array().map((e) => ({ field: e.path, message: e.msg }))
    );
  }
}

export const register = asyncHandler(async (req, res) => {
  handleValidation(req);

  const { name, email, phone, password, role } = req.body;

  // Enforce strict security: Admin role can NEVER be granted through public registration
  if (role && role === 'admin') {
    throw new ApiError(403, 'Admin accounts cannot be created via public registration');
  }

  const assignedRole = role === 'traveller' ? 'traveller' : 'user';

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const user = await User.create({
    name,
    email,
    phone,
    password,
    role: assignedRole,
  });

  const token = signToken(user);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Registration successful',
    data: {
      token,
      user: user.toSafeJSON(),
    },
  });
});

export const login = asyncHandler(async (req, res) => {
  handleValidation(req);

  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (user.accountStatus === 'SUSPENDED') {
    throw new ApiError(403, user.suspensionReason || 'Your account has been suspended');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const token = signToken(user);

  return sendSuccess(res, {
    message: 'Login successful',
    data: {
      token,
      user: user.toSafeJSON(),
    },
  });
});

export const adminLogin = asyncHandler(async (req, res) => {
  handleValidation(req);

  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

  if (!user || user.role !== 'admin') {
    throw new ApiError(401, 'Invalid administrator credentials');
  }

  if (user.accountStatus === 'SUSPENDED') {
    throw new ApiError(403, 'Administrator account is suspended');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid administrator credentials');
  }

  const token = signToken(user);

  return sendSuccess(res, {
    message: 'Admin login successful',
    data: {
      token,
      user: user.toSafeJSON(),
    },
  });
});

export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    message: 'Current user profile fetched',
    data: {
      user: req.user.toSafeJSON(),
    },
  });
});

const MAX_RESET_OTP_ATTEMPTS = 5;

export const forgotPassword = asyncHandler(async (req, res) => {
  handleValidation(req);

  const email = req.body.email.toLowerCase().trim();
  const user = await User.findOne({ email });

  // Return a consistent message to avoid leaking whether an email exists
  if (!user || user.accountStatus === 'SUSPENDED') {
    return sendSuccess(res, {
      message: 'If an active account exists for this email, a 6-digit OTP has been sent.',
      data: {
        emailProvider: isSmtpConfigured() ? 'smtp' : 'nodemailer-dev-fallback',
        expiresInMinutes: env.passwordResetOtpExpiryMinutes,
      },
    });
  }

  const otp = generateNumericOtp(6);
  user.resetPasswordOtpHash = await hashOtp(otp);
  user.resetPasswordOtpExpiresAt = new Date(
    Date.now() + env.passwordResetOtpExpiryMinutes * 60 * 1000
  );
  user.resetPasswordOtpAttempts = 0;
  await user.save();

  const mailResult = await sendPasswordResetOtpEmail({
    to: user.email,
    name: user.name,
    otp,
    expiresMinutes: env.passwordResetOtpExpiryMinutes,
  });

  return sendSuccess(res, {
    message: 'If an active account exists for this email, a 6-digit OTP has been sent.',
    data: {
      emailProvider: mailResult.provider,
      expiresInMinutes: env.passwordResetOtpExpiryMinutes,
      // Only expose dev preview when SMTP is not configured in non-production
      ...(!isSmtpConfigured() && env.nodeEnv !== 'production' ? { devOtpPreview: otp } : {}),
    },
  });
});

async function validateUserResetOtp(email, otp) {
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
    '+resetPasswordOtpHash +resetPasswordOtpExpiresAt +resetPasswordOtpAttempts'
  );

  if (!user || !user.resetPasswordOtpHash || !user.resetPasswordOtpExpiresAt) {
    throw new ApiError(400, 'Invalid or expired password reset OTP');
  }

  if (user.resetPasswordOtpExpiresAt < new Date()) {
    throw new ApiError(400, 'Password reset OTP has expired. Please request a new one.');
  }

  if ((user.resetPasswordOtpAttempts || 0) >= MAX_RESET_OTP_ATTEMPTS) {
    throw new ApiError(429, 'Too many failed OTP attempts. Please request a new OTP.');
  }

  const valid = await verifyOtpHash(otp, user.resetPasswordOtpHash);
  if (!valid) {
    user.resetPasswordOtpAttempts = (user.resetPasswordOtpAttempts || 0) + 1;
    await user.save();
    throw new ApiError(400, 'Invalid password reset OTP');
  }

  return user;
}

export const verifyResetOtp = asyncHandler(async (req, res) => {
  handleValidation(req);

  const { email, otp } = req.body;
  await validateUserResetOtp(email, otp);

  return sendSuccess(res, {
    message: 'OTP verified successfully. You may now set a new password.',
    data: { verified: true },
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  handleValidation(req);

  const { email, otp, newPassword } = req.body;
  const user = await validateUserResetOtp(email, otp);

  user.password = newPassword;
  user.resetPasswordOtpHash = '';
  user.resetPasswordOtpExpiresAt = null;
  user.resetPasswordOtpAttempts = 0;
  await user.save();

  return sendSuccess(res, {
    message: 'Password reset successful. You can now log in with your new password.',
  });
});
