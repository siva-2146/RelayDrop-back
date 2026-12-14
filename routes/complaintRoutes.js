import { Router } from 'express';
import { body } from 'express-validator';
import { createComplaint, getMyComplaints } from '../controllers/complaintController.js';
import { protect } from '../middleware/auth.js';
import { uploadSingleImage } from '../middleware/upload.js';

const router = Router();

router.post(
  '/',
  protect,
  uploadSingleImage.single('evidence'),
  [
    body('deliveryId').notEmpty().withMessage('deliveryId is required'),
    body('reason').trim().notEmpty().withMessage('Complaint reason is required'),
    body('description')
      .trim()
      .isLength({ min: 10, max: 2000 })
      .withMessage('Description must be 10–2000 characters'),
  ],
  createComplaint
);

router.get('/my', protect, getMyComplaints);

export default router;
