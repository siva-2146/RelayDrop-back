import { Router } from 'express';
import {
  matchJourneysForRequest,
  matchRequestsForJourney,
} from '../controllers/matchingController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.get('/request/:requestId', protect, matchJourneysForRequest);
router.get('/journey/:journeyId', protect, matchRequestsForJourney);

export default router;
