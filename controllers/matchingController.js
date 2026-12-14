import { DeliveryRequest } from '../models/DeliveryRequest.js';
import { Journey } from '../models/Journey.js';
import { scoreMatch } from '../services/matchingService.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const matchJourneysForRequest = asyncHandler(async (req, res) => {
  const request = await DeliveryRequest.findById(req.params.requestId);
  if (!request) throw new ApiError(404, 'Delivery request not found');

  const maxPickupKm = Number(req.query.maxPickupKm) || env.matchMaxPickupKm;
  const maxRouteDeviationKm =
    Number(req.query.maxRouteDeviationKm) || env.matchMaxRouteDeviationKm;

  const journeys = await Journey.find({
    status: { $in: ['ACTIVE', 'IN_PROGRESS'] },
    travellerId: { $ne: request.senderId },
  }).populate(
    'travellerId',
    'name profileImage verificationStatus ratingSummary travellerProfile'
  );

  const matches = [];
  for (const journey of journeys) {
    const scored = scoreMatch(request, journey, { maxPickupKm, maxRouteDeviationKm });
    if (scored) {
      matches.push({
        journey,
        ...scored,
      });
    }
  }

  matches.sort((a, b) => b.matchScore - a.matchScore);

  return sendSuccess(res, {
    message: `Found ${matches.length} matching traveller journey(s)`,
    data: {
      request,
      thresholds: { maxPickupKm, maxRouteDeviationKm },
      matches,
    },
  });
});

export const matchRequestsForJourney = asyncHandler(async (req, res) => {
  const journey = await Journey.findById(req.params.journeyId);
  if (!journey) throw new ApiError(404, 'Journey not found');

  const maxPickupKm = Number(req.query.maxPickupKm) || env.matchMaxPickupKm;
  const maxRouteDeviationKm =
    Number(req.query.maxRouteDeviationKm) || env.matchMaxRouteDeviationKm;

  const requests = await DeliveryRequest.find({
    status: 'OPEN',
    senderId: { $ne: journey.travellerId },
  }).populate('senderId', 'name profileImage verificationStatus ratingSummary');

  const matches = [];
  for (const request of requests) {
    const scored = scoreMatch(request, journey, { maxPickupKm, maxRouteDeviationKm });
    if (scored) {
      matches.push({
        request,
        ...scored,
      });
    }
  }

  matches.sort((a, b) => b.matchScore - a.matchScore);

  return sendSuccess(res, {
    message: `Found ${matches.length} matching delivery request(s)`,
    data: {
      journey,
      thresholds: { maxPickupKm, maxRouteDeviationKm },
      matches,
    },
  });
});
