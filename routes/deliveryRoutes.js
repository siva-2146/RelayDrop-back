import { Router } from 'express';
import { body } from 'express-validator';
import {
  createDeliveryRequest,
  getMyRequests,
  getOpenRequests,
  getRequestById,
  cancelRequest,
  createDeliveryProposal,
  getMyDeliveries,
  getDeliveryById,
  respondToDelivery,
  updateDeliveryStatus,
} from '../controllers/deliveryController.js';
import { protect, authorize } from '../middleware/auth.js';
import { uploadSingleImage } from '../middleware/upload.js';

const router = Router();

router.post(
  '/requests',
  protect,
  authorize('user', 'admin'),
  uploadSingleImage.single('parcelImage'),
  [
    body('pickupAddress').trim().notEmpty().withMessage('Pickup address is required'),
    body('deliveryAddress').trim().notEmpty().withMessage('Delivery address is required'),
    body('parcelName').trim().notEmpty().withMessage('Parcel name is required'),
    body('parcelDescription').trim().notEmpty().withMessage('Parcel description is required'),
    body('parcelSize').isIn(['Small', 'Medium', 'Large']).withMessage('Valid parcel size required'),
    body('parcelWeight').isFloat({ min: 0.1, max: 30 }).withMessage('Weight must be 0.1–30 kg'),
    body('preferredDate').notEmpty().withMessage('Preferred delivery date is required'),
    body('deliveryDeadline').notEmpty().withMessage('Delivery deadline is required'),
    body('reward').isFloat({ min: 1 }).withMessage('Proposed reward must be at least 1'),
  ],
  createDeliveryRequest
);

router.get('/requests/my', protect, authorize('user', 'admin'), getMyRequests);
router.get('/requests/open', protect, getOpenRequests);
router.get('/requests/:id', protect, getRequestById);
router.patch('/requests/:id/cancel', protect, authorize('user', 'admin'), cancelRequest);

router.post(
  '/',
  protect,
  authorize('user'),
  [
    body('requestId').notEmpty().withMessage('requestId is required'),
    body('journeyId').notEmpty().withMessage('journeyId is required'),
  ],
  createDeliveryProposal
);

router.get('/my', protect, getMyDeliveries);
router.get('/:id', protect, getDeliveryById);
router.patch('/:id/respond', protect, authorize('traveller'), respondToDelivery);
router.patch('/:id/status', protect, updateDeliveryStatus);

export default router;
