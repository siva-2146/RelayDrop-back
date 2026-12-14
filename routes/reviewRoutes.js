import { Router } from 'express';
import { body } from 'express-validator';
import { createReview, getMyReviews, getUserReviews } from '../controllers/reviewController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.post(
  '/',
  protect,
  [
    body('deliveryId').notEmpty().withMessage('deliveryId is required'),
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'),
    body('comment').optional().trim().isLength({ max: 800 }),
  ],
  createReview
);

router.get('/my', protect, getMyReviews);
router.get('/user/:userId', protect, getUserReviews);

export default router;
