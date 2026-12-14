import { Router } from 'express';
import {
  getDashboardStats,
  listUsers,
  updateUserAccountStatus,
  listVerifications,
  reviewVerification,
  listAllDeliveriesAndRequests,
  listComplaints,
  respondToComplaint,
  listContactMessages,
} from '../controllers/adminController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = Router();

router.use(protect, authorize('admin'));

router.get('/analytics', getDashboardStats);
router.get('/users', listUsers);
router.patch('/users/:id/status', updateUserAccountStatus);
router.get('/verifications', listVerifications);
router.patch('/verifications/:id', reviewVerification);
router.get('/deliveries', listAllDeliveriesAndRequests);
router.get('/complaints', listComplaints);
router.patch('/complaints/:id', respondToComplaint);
router.get('/contacts', listContactMessages);

export default router;
