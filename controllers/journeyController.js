import { validationResult } from 'express-validator';
import { Journey } from '../models/Journey.js';
import { Delivery } from '../models/Delivery.js';
import { resolveCoordinates, calculateRoadRoute } from '../services/geoService.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createJourney = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array()[0]?.msg || 'Validation failed');
  }

  const {
    startingLocation,
    startingCoordinates,
    destination,
    destinationCoordinates,
    travelDate,
    departureTime,
    arrivalTime,
    availableCapacity,
    maxParcelSize,
    vehicleMode,
    notes,
  } = req.body;

  const tDate = new Date(travelDate);
  if (Number.isNaN(tDate.getTime())) {
    throw new ApiError(400, 'Valid travel date is required');
  }

  const startCoords = await resolveCoordinates(startingLocation, startingCoordinates);
  const destCoords = await resolveCoordinates(destination, destinationCoordinates);

  const routeInfo = await calculateRoadRoute([startCoords, destCoords]);
  const cap = Number(availableCapacity);

  const journey = await Journey.create({
    travellerId: req.user._id,
    startingLocation,
    startingCoordinates: startCoords,
    destination,
    destinationCoordinates: destCoords,
    travelDate: tDate,
    departureTime,
    arrivalTime,
    availableCapacity: cap,
    totalCapacity: cap,
    maxParcelSize: maxParcelSize || 'Medium',
    vehicleMode: vehicleMode || req.user.travellerProfile?.vehicleType || 'Car',
    routeGeometry: routeInfo.geometry,
    routeDistanceKm: routeInfo.distanceKm,
    routeDurationMinutes: routeInfo.durationMinutes,
    notes: notes || '',
    status: 'ACTIVE',
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Journey published successfully',
    data: { journey, routeProvider: routeInfo.provider },
  });
});

export const getMyJourneys = asyncHandler(async (req, res) => {
  const journeys = await Journey.find({ travellerId: req.user._id }).sort({ travelDate: 1 });
  return sendSuccess(res, {
    message: 'Your journeys retrieved',
    data: { journeys },
  });
});

export const getActiveJourneys = asyncHandler(async (_req, res) => {
  const journeys = await Journey.find({
    status: { $in: ['ACTIVE', 'IN_PROGRESS'] },
  })
    .populate('travellerId', 'name verificationStatus ratingSummary profileImage travellerProfile')
    .sort({ travelDate: 1 });

  return sendSuccess(res, {
    message: 'Active journeys retrieved',
    data: { journeys },
  });
});

export const getJourneyById = asyncHandler(async (req, res) => {
  const journey = await Journey.findById(req.params.id).populate(
    'travellerId',
    'name email phone verificationStatus ratingSummary profileImage travellerProfile'
  );
  if (!journey) throw new ApiError(404, 'Journey not found');

  return sendSuccess(res, {
    message: 'Journey retrieved',
    data: { journey },
  });
});

export const updateJourney = asyncHandler(async (req, res) => {
  const journey = await Journey.findById(req.params.id);
  if (!journey) throw new ApiError(404, 'Journey not found');

  if (journey.travellerId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    throw new ApiError(403, 'You can only edit your own journeys');
  }

  const conflictingDelivery = await Delivery.findOne({
    journeyId: journey._id,
    status: { $in: ['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'] },
  });
  if (conflictingDelivery) {
    throw new ApiError(
      400,
      'Cannot modify journey details while an active accepted delivery exists'
    );
  }

  const {
    startingLocation,
    startingCoordinates,
    destination,
    destinationCoordinates,
    travelDate,
    departureTime,
    arrivalTime,
    availableCapacity,
    maxParcelSize,
    vehicleMode,
    notes,
  } = req.body;

  let routeNeedsRecalc = false;
  if (startingLocation && startingLocation !== journey.startingLocation) {
    journey.startingLocation = startingLocation;
    journey.startingCoordinates = await resolveCoordinates(startingLocation, startingCoordinates);
    routeNeedsRecalc = true;
  } else if (startingCoordinates) {
    journey.startingCoordinates = startingCoordinates;
    routeNeedsRecalc = true;
  }

  if (destination && destination !== journey.destination) {
    journey.destination = destination;
    journey.destinationCoordinates = await resolveCoordinates(destination, destinationCoordinates);
    routeNeedsRecalc = true;
  } else if (destinationCoordinates) {
    journey.destinationCoordinates = destinationCoordinates;
    routeNeedsRecalc = true;
  }

  if (routeNeedsRecalc) {
    const routeInfo = await calculateRoadRoute([
      journey.startingCoordinates,
      journey.destinationCoordinates,
    ]);
    journey.routeGeometry = routeInfo.geometry;
    journey.routeDistanceKm = routeInfo.distanceKm;
    journey.routeDurationMinutes = routeInfo.durationMinutes;
  }

  if (travelDate) journey.travelDate = new Date(travelDate);
  if (departureTime) journey.departureTime = departureTime;
  if (arrivalTime) journey.arrivalTime = arrivalTime;
  if (availableCapacity !== undefined) {
    journey.availableCapacity = Number(availableCapacity);
    journey.totalCapacity = Number(availableCapacity);
  }
  if (maxParcelSize) journey.maxParcelSize = maxParcelSize;
  if (vehicleMode) journey.vehicleMode = vehicleMode;
  if (notes !== undefined) journey.notes = notes;

  await journey.save();

  return sendSuccess(res, {
    message: 'Journey updated successfully',
    data: { journey },
  });
});

export const cancelJourney = asyncHandler(async (req, res) => {
  const journey = await Journey.findById(req.params.id);
  if (!journey) throw new ApiError(404, 'Journey not found');

  if (journey.travellerId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    throw new ApiError(403, 'You can only cancel your own journeys');
  }

  const conflictingDelivery = await Delivery.findOne({
    journeyId: journey._id,
    status: { $in: ['REQUESTED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'] },
  });
  if (conflictingDelivery) {
    throw new ApiError(
      400,
      'Cannot cancel journey because there are pending or active deliveries linked to it'
    );
  }

  journey.status = 'CANCELLED';
  await journey.save();

  return sendSuccess(res, {
    message: 'Journey cancelled successfully',
    data: { journey },
  });
});
