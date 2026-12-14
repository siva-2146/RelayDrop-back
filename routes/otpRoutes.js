import { Router } from 'express';
import {
  regeneratePickupOtp,
  verifyPickupOtp,
  verifyDeliveryOtp,
  getOtpStatus,
} from '../controllers/otpController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.get('/status/:deliveryId', protect, getOtpStatus);
router.post('/generate-pickup/:deliveryId', protect, regeneratePickupOtp);
router.post('/verify-pickup/:deliveryId', protect, verifyPickupOtp);
router.post('/verify-delivery/:deliveryId', protect, verifyDeliveryOtp);

export default router;
