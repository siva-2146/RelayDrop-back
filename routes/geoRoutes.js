import { Router } from 'express';
import { query, body, validationResult } from 'express-validator';
import { protect } from '../middleware/auth.js';
import {
  geocodeAddress,
  reverseGeocode,
  calculateRoadRoute,
} from '../services/geoService.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();

router.get(
  '/geocode',
  protect,
  [query('q').trim().notEmpty().withMessage('Search query q is required')],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) throw new ApiError(400, errors.array()[0].msg);

    const data = await geocodeAddress(req.query.q);
    return sendSuccess(res, { message: 'Address geocoded', data });
  })
);

router.get(
  '/reverse',
  protect,
  [
    query('lat').isFloat({ min: -90, max: 90 }).withMessage('Valid lat required'),
    query('lng').isFloat({ min: -180, max: 180 }).withMessage('Valid lng required'),
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) throw new ApiError(400, errors.array()[0].msg);

    const data = await reverseGeocode(Number(req.query.lat), Number(req.query.lng));
    return sendSuccess(res, { message: 'Reverse geocoded', data });
  })
);

router.post(
  '/route',
  protect,
  [
    body('waypoints')
      .isArray({ min: 2, max: 5 })
      .withMessage('Provide 2 to 5 waypoints with lat and lng'),
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) throw new ApiError(400, errors.array()[0].msg);

    const waypoints = req.body.waypoints.map((w) => ({
      lat: Number(w.lat),
      lng: Number(w.lng),
    }));
    const route = await calculateRoadRoute(waypoints);
    return sendSuccess(res, { message: 'Route calculated', data: route });
  })
);

export default router;
