import { Router } from 'express';
import { body } from 'express-validator';
import {
  createJourney,
  getMyJourneys,
  getActiveJourneys,
  getJourneyById,
  updateJourney,
  cancelJourney,
} from '../controllers/journeyController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = Router();

router.post(
  '/',
  protect,
  authorize('traveller', 'admin'),
  [
    body('startingLocation').trim().notEmpty().withMessage('Starting location is required'),
    body('destination').trim().notEmpty().withMessage('Destination is required'),
    body('travelDate').notEmpty().withMessage('Travel date is required'),
    body('departureTime').trim().notEmpty().withMessage('Departure time is required'),
    body('arrivalTime').trim().notEmpty().withMessage('Expected arrival time is required'),
    body('availableCapacity')
      .isFloat({ min: 0.5, max: 50 })
      .withMessage('Available capacity must be 0.5–50 kg'),
  ],
  createJourney
);

router.get('/my', protect, authorize('traveller', 'admin'), getMyJourneys);
router.get('/active', protect, getActiveJourneys);
router.get('/:id', protect, getJourneyById);
router.put('/:id', protect, authorize('traveller', 'admin'), updateJourney);
router.patch('/:id/cancel', protect, authorize('traveller', 'admin'), cancelJourney);

export default router;
