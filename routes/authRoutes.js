import { Router } from 'express';
import { body } from 'express-validator';
import {
  register,
  login,
  adminLogin,
  getMe,
  forgotPassword,
  verifyResetOtp,
  resetPassword,
} from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.post(
  '/register',
  [
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2–80 characters'),
    body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('phone').trim().isLength({ min: 7, max: 20 }).withMessage('Valid phone number is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
    body('role')
      .optional()
      .custom((val) => {
        if (val === 'admin') {
          throw new Error('Admin role cannot be registered publicly');
        }
        if (!['user', 'traveller'].includes(val)) {
          throw new Error('Role must be user or traveller');
        }
        return true;
      }),
  ],
  register
);

router.post(
  '/login',
  [
    body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  login
);

router.post(
  '/admin-login',
  [
    body('email').trim().isEmail().withMessage('Valid admin email is required').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  adminLogin
);

router.get('/me', protect, getMe);

router.post(
  '/forgot-password',
  [body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail()],
  forgotPassword
);

router.post(
  '/verify-reset-otp',
  [
    body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('otp')
      .trim()
      .isLength({ min: 6, max: 6 })
      .isNumeric()
      .withMessage('Enter a valid 6-digit OTP'),
  ],
  verifyResetOtp
);

router.post(
  '/reset-password',
  [
    body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('otp')
      .trim()
      .isLength({ min: 6, max: 6 })
      .isNumeric()
      .withMessage('Enter a valid 6-digit OTP'),
    body('newPassword')
      .isLength({ min: 6 })
      .withMessage('New password must be at least 6 characters'),
  ],
  resetPassword
);

export default router;
