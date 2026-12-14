import { Router } from 'express';
import { body } from 'express-validator';
import {
  getProfile,
  updateProfile,
  requestVerification,
  getPublicUser,
} from '../controllers/userController.js';
import { protect } from '../middleware/auth.js';
import { uploadSingleImage } from '../middleware/upload.js';

const router = Router();

router.get('/profile', protect, getProfile);

router.put(
  '/profile',
  protect,
  uploadSingleImage.single('profileImage'),
  [
    body('name').optional().trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2–80 characters'),
    body('phone').optional().trim().isLength({ min: 7, max: 20 }).withMessage('Phone must be 7–20 characters'),
    body('bio').optional().trim().isLength({ max: 400 }),
  ],
  updateProfile
);

router.post(
  '/verification-request',
  protect,
  [
    body('documentType').trim().notEmpty().withMessage('Document type is required'),
    body('documentLast4')
      .trim()
      .isLength({ min: 4, max: 6 })
      .withMessage('Enter the last 4–6 characters of your ID document'),
  ],
  requestVerification
);

router.get('/:id/public', protect, getPublicUser);

export default router;
