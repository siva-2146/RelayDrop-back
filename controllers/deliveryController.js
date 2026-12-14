import { validationResult } from 'express-validator';
import {
  DeliveryRequest,
  PERMITTED_CATEGORIES,
  PROHIBITED_KEYWORDS,
} from '../models/DeliveryRequest.js';
import { Delivery, VALID_STATUS_TRANSITIONS } from '../models/Delivery.js';
import { Journey } from '../models/Journey.js';
import { User } from '../models/User.js';
import { uploadImageFile } from '../config/cloudinary.js';
import { resolveCoordinates } from '../services/geoService.js';
import { createNotification } from '../services/notificationService.js';
import {
  generateNumericOtp,
  hashOtp,
  getOtpExpiryDate,
  dispatchOtp,
} from '../services/otpService.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function assertNoProhibitedContent(text) {
  const lower = String(text || '').toLowerCase();
  const matched = PROHIBITED_KEYWORDS.find((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
  if (matched) {
    throw new ApiError(
      400,
      `Parcel rejected: "${matched}" is a restricted/prohibited item category on RelayDrop.`
    );
  }
}

export const createDeliveryRequest = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array()[0]?.msg || 'Validation failed');
  }

  const {
    pickupAddress,
    pickupCoordinates,
    deliveryAddress,
    deliveryCoordinates,
    parcelName,
    parcelCategory,
    permittedDeclaration,
    parcelDescription,
    parcelSize,
    parcelWeight,
    preferredDate,
    deliveryDeadline,
    reward,
    receiverName,
    receiverEmail,
    receiverPhone,
  } = req.body;

  assertNoProhibitedContent(`${parcelName} ${parcelDescription}`);

  if (permittedDeclaration !== true && permittedDeclaration !== 'true') {
    throw new ApiError(400, 'You must confirm the parcel contains only permitted items');
  }

  if (!PERMITTED_CATEGORIES.includes(parcelCategory)) {
    throw new ApiError(400, 'Please select a valid permitted parcel category');
  }

  const pref = new Date(preferredDate);
  const dead = new Date(deliveryDeadline);
  if (Number.isNaN(pref.getTime()) || Number.isNaN(dead.getTime())) {
    throw new ApiError(400, 'Valid preferred date and delivery deadline are required');
  }
  if (dead.getTime() < pref.getTime()) {
    throw new ApiError(400, 'Delivery deadline cannot be earlier than preferred delivery date');
  }

  const parsedPickupCoords =
    typeof pickupCoordinates === 'string' ? JSON.parse(pickupCoordinates) : pickupCoordinates;
  const parsedDeliveryCoords =
    typeof deliveryCoordinates === 'string'
      ? JSON.parse(deliveryCoordinates)
      : deliveryCoordinates;

  const resolvedPickup = await resolveCoordinates(pickupAddress, parsedPickupCoords);
  const resolvedDelivery = await resolveCoordinates(deliveryAddress, parsedDeliveryCoords);

  let parcelImage = '';
  if (req.file) {
    parcelImage = await uploadImageFile(req.file, 'relaydrop/parcels');
  }

  let receiverId = null;
  if (receiverEmail) {
    const existingReceiver = await User.findOne({ email: receiverEmail.toLowerCase().trim() });
    if (existingReceiver) {
      receiverId = existingReceiver._id;
    }
  }

  const created = await DeliveryRequest.create({
    senderId: req.user._id,
    receiverId,
    receiverName: receiverName || '',
    receiverEmail: receiverEmail || '',
    receiverPhone: receiverPhone || '',
    pickupAddress,
    pickupCoordinates: resolvedPickup,
    deliveryAddress,
    deliveryCoordinates: resolvedDelivery,
    parcelName,
    parcelCategory,
    permittedDeclaration: true,
    parcelDescription,
    parcelImage,
    parcelSize,
    parcelWeight: Number(parcelWeight),
    preferredDate: pref,
    deliveryDeadline: dead,
    reward: Number(reward),
    status: 'OPEN',
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Delivery request created successfully',
    data: { request: created },
  });
});

export const getMyRequests = asyncHandler(async (req, res) => {
  const requests = await DeliveryRequest.find({ senderId: req.user._id }).sort({ createdAt: -1 });
  return sendSuccess(res, {
    message: 'Your delivery requests retrieved',
    data: { requests },
  });
});

export const getOpenRequests = asyncHandler(async (req, res) => {
  const { size, maxWeight } = req.query;
  const filter = { status: 'OPEN' };
  if (size && ['Small', 'Medium', 'Large'].includes(size)) {
    filter.parcelSize = size;
  }
  if (maxWeight && !Number.isNaN(Number(maxWeight))) {
    filter.parcelWeight = { $lte: Number(maxWeight) };
  }

  const requests = await DeliveryRequest.find(filter)
    .populate('senderId', 'name verificationStatus ratingSummary profileImage')
    .sort({ createdAt: -1 });

  return sendSuccess(res, {
    message: 'Open delivery requests retrieved',
    data: { requests },
  });
});

export const getRequestById = asyncHandler(async (req, res) => {
  const request = await DeliveryRequest.findById(req.params.id).populate(
    'senderId',
    'name email phone verificationStatus ratingSummary profileImage'
  );
  if (!request) throw new ApiError(404, 'Delivery request not found');

  return sendSuccess(res, {
    message: 'Delivery request retrieved',
    data: { request },
  });
});

export const cancelRequest = asyncHandler(async (req, res) => {
  const request = await DeliveryRequest.findById(req.params.id);
  if (!request) throw new ApiError(404, 'Delivery request not found');

  if (request.senderId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    throw new ApiError(403, 'You can only cancel your own delivery requests');
  }

  const activeDelivery = await Delivery.findOne({
    requestId: request._id,
    status: { $in: ['REQUESTED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'] },
  });
  if (activeDelivery) {
    throw new ApiError(400, 'Cannot cancel request while an active delivery is underway');
  }

  request.status = 'CANCELLED';
  await request.save();

  return sendSuccess(res, {
    message: 'Delivery request cancelled',
    data: { request },
  });
});

export const createDeliveryProposal = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array()[0]?.msg || 'Validation failed');
  }

  const { requestId, journeyId, matchScore = 0, matchExplanation = [] } = req.body;

  const request = await DeliveryRequest.findById(requestId);
  if (!request) throw new ApiError(404, 'Delivery request not found');
  if (request.senderId.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'Only the parcel sender can select a traveller for this request');
  }
  if (!['OPEN', 'MATCHED'].includes(request.status)) {
    throw new ApiError(400, `Cannot assign traveller when request status is ${request.status}`);
  }

  const journey = await Journey.findById(journeyId).populate('travellerId', 'name phone email');
  if (!journey) throw new ApiError(404, 'Journey not found');
  if (!['ACTIVE', 'IN_PROGRESS'].includes(journey.status)) {
    throw new ApiError(400, 'Selected journey is no longer active');
  }
  if (journey.travellerId._id.toString() === req.user._id.toString()) {
    throw new ApiError(400, 'You cannot select your own journey');
  }
  if (journey.availableCapacity < request.parcelWeight) {
    throw new ApiError(400, 'Journey does not have enough remaining capacity');
  }

  const existingActive = await Delivery.findOne({
    requestId: request._id,
    status: { $in: ['REQUESTED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'] },
  });
  if (existingActive) {
    throw new ApiError(409, 'This parcel request already has an active delivery proposal or assignment');
  }

  const delivery = await Delivery.create({
    requestId: request._id,
    journeyId: journey._id,
    senderId: request.senderId,
    travellerId: journey.travellerId._id,
    receiverId: request.receiverId || null,
    agreedReward: request.reward,
    matchScore: Number(matchScore) || 0,
    matchExplanation: Array.isArray(matchExplanation) ? matchExplanation : [],
    status: 'REQUESTED',
    statusHistory: [
      {
        status: 'REQUESTED',
        updatedBy: req.user._id,
        note: `Sender proposed delivery for "${request.parcelName}"`,
      },
    ],
  });

  request.status = 'MATCHED';
  await request.save();

  await createNotification(req.app, {
    userId: journey.travellerId._id,
    title: 'New Delivery Request Assigned to Your Journey',
    message: `${req.user.name} wants you to carry "${request.parcelName}" (${request.parcelWeight} kg) from ${request.pickupAddress} to ${request.deliveryAddress}.`,
    type: 'DELIVERY_REQUESTED',
    relatedDeliveryId: delivery._id,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Traveller selected! Waiting for traveller confirmation.',
    data: { delivery },
  });
});

export const getMyDeliveries = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const query =
    req.user.role === 'traveller'
      ? { travellerId: userId }
      : { $or: [{ senderId: userId }, { receiverId: userId }] };

  const deliveries = await Delivery.find(query)
    .populate('requestId')
    .populate('journeyId')
    .populate('senderId', 'name email phone verificationStatus ratingSummary profileImage')
    .populate('travellerId', 'name email phone verificationStatus ratingSummary profileImage travellerProfile')
    .populate('receiverId', 'name email phone')
    .sort({ createdAt: -1 });

  return sendSuccess(res, {
    message: 'Deliveries retrieved',
    data: { deliveries },
  });
});

export const getDeliveryById = asyncHandler(async (req, res) => {
  const delivery = await Delivery.findById(req.params.id)
    .select('+mockPickupOtpPreview +mockDeliveryOtpPreview')
    .populate('requestId')
    .populate('journeyId')
    .populate('senderId', 'name email phone verificationStatus ratingSummary profileImage')
    .populate('travellerId', 'name email phone verificationStatus ratingSummary profileImage travellerProfile')
    .populate('receiverId', 'name email phone');

  if (!delivery) throw new ApiError(404, 'Delivery not found');

  const uid = req.user._id.toString();
  const isSender = delivery.senderId?._id?.toString() === uid;
  const isTraveller = delivery.travellerId?._id?.toString() === uid;
  const isReceiver = delivery.receiverId?._id?.toString() === uid;
  const isAdmin = req.user.role === 'admin';

  if (!isSender && !isTraveller && !isReceiver && !isAdmin) {
    throw new ApiError(403, 'You are not authorized to view this delivery');
  }

  const result = delivery.toObject();
  // Strip mock OTP fields from unauthorized viewers
  const canSeePickupOtp = isSender && delivery.status === 'ACCEPTED';
  const canSeeDeliveryOtp =
    ['PICKED_UP', 'IN_TRANSIT'].includes(delivery.status) &&
    (delivery.receiverId ? isReceiver : isSender);

  result.otpAccess = {
    canViewPickupOtp: canSeePickupOtp,
    canViewDeliveryOtp: canSeeDeliveryOtp,
    pickupOtp: canSeePickupOtp && env.otpProvider === 'mock' ? result.mockPickupOtpPreview : null,
    deliveryOtp: canSeeDeliveryOtp && env.otpProvider === 'mock' ? result.mockDeliveryOtpPreview : null,
    pickupOtpExpiresAt: delivery.pickupOtpExpiresAt,
    deliveryOtpExpiresAt: delivery.deliveryOtpExpiresAt,
  };
  delete result.mockPickupOtpPreview;
  delete result.mockDeliveryOtpPreview;

  return sendSuccess(res, {
    message: 'Delivery details retrieved',
    data: { delivery: result },
  });
});

export const respondToDelivery = asyncHandler(async (req, res) => {
  const { action, note } = req.body;
  if (!['accept', 'reject'].includes(action)) {
    throw new ApiError(400, 'Action must be either "accept" or "reject"');
  }

  const delivery = await Delivery.findById(req.params.id)
    .populate('requestId')
    .populate('journeyId')
    .populate('senderId', 'name phone');

  if (!delivery) throw new ApiError(404, 'Delivery not found');
  if (delivery.travellerId.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'Only the assigned traveller can respond to this delivery');
  }
  if (delivery.status !== 'REQUESTED') {
    throw new ApiError(400, `Cannot ${action} a delivery in ${delivery.status} state`);
  }

  if (action === 'reject') {
    delivery.status = 'CANCELLED';
    delivery.statusHistory.push({
      status: 'CANCELLED',
      updatedBy: req.user._id,
      note: note || 'Traveller declined the delivery request',
    });
    await delivery.save();

    await DeliveryRequest.findByIdAndUpdate(delivery.requestId._id, { status: 'OPEN' });

    await createNotification(req.app, {
      userId: delivery.senderId._id,
      title: 'Traveller Declined Request',
      message: `${req.user.name} declined carrying "${delivery.requestId.parcelName}". Your request is open again for other travellers.`,
      type: 'DELIVERY_REJECTED',
      relatedDeliveryId: delivery._id,
    });

    return sendSuccess(res, {
      message: 'Delivery request declined',
      data: { delivery },
    });
  }

  // Accept flow: reserve capacity and generate Pickup OTP
  const journey = await Journey.findById(delivery.journeyId._id);
  if (!journey || journey.availableCapacity < delivery.requestId.parcelWeight) {
    throw new ApiError(400, 'Insufficient remaining journey capacity to accept this parcel');
  }

  journey.availableCapacity = Number(
    (journey.availableCapacity - delivery.requestId.parcelWeight).toFixed(2)
  );
  await journey.save();

  const pickupOtp = generateNumericOtp(6);
  delivery.pickupOtpHash = await hashOtp(pickupOtp);
  delivery.pickupOtpExpiresAt = getOtpExpiryDate();
  if (env.otpProvider === 'mock') {
    delivery.mockPickupOtpPreview = pickupOtp;
  }
  delivery.status = 'ACCEPTED';
  delivery.statusHistory.push({
    status: 'ACCEPTED',
    updatedBy: req.user._id,
    note: note || 'Traveller accepted the delivery; Pickup OTP generated',
  });
  await delivery.save();

  await DeliveryRequest.findByIdAndUpdate(delivery.requestId._id, { status: 'IN_PROGRESS' });

  await dispatchOtp({
    recipientName: delivery.senderId.name,
    recipientPhone: delivery.senderId.phone,
    stage: 'PICKUP',
    otp: pickupOtp,
  });

  await createNotification(req.app, {
    userId: delivery.senderId._id,
    title: 'Delivery Accepted by Traveller',
    message: `${req.user.name} accepted "${delivery.requestId.parcelName}". Use the Pickup OTP in Delivery Details during parcel handover.`,
    type: 'DELIVERY_ACCEPTED',
    relatedDeliveryId: delivery._id,
  });

  return sendSuccess(res, {
    message: 'Delivery accepted and Pickup OTP generated',
    data: { delivery },
  });
});

export const updateDeliveryStatus = asyncHandler(async (req, res) => {
  const { status, note } = req.body;
  const delivery = await Delivery.findById(req.params.id).populate('requestId');
  if (!delivery) throw new ApiError(404, 'Delivery not found');

  const uid = req.user._id.toString();
  const isSender = delivery.senderId.toString() === uid;
  const isTraveller = delivery.travellerId.toString() === uid;
  const isAdmin = req.user.role === 'admin';

  if (!isSender && !isTraveller && !isAdmin) {
    throw new ApiError(403, 'Not authorized to update this delivery');
  }

  if (status === 'PICKED_UP' || status === 'DELIVERED') {
    if (!isAdmin) {
      throw new ApiError(
        400,
        `Transition to ${status} requires OTP verification via /api/otp endpoints`
      );
    }
  }

  const allowedNext = VALID_STATUS_TRANSITIONS[delivery.status] || [];
  if (!allowedNext.includes(status)) {
    throw new ApiError(
      400,
      `Invalid status transition from ${delivery.status} to ${status}`
    );
  }

  if (status === 'IN_TRANSIT' && !isTraveller && !isAdmin) {
    throw new ApiError(403, 'Only the traveller can mark a delivery IN_TRANSIT');
  }

  if (status === 'CANCELLED' && ['ACCEPTED'].includes(delivery.status)) {
    const journey = await Journey.findById(delivery.journeyId);
    if (journey) {
      journey.availableCapacity = Number(
        (journey.availableCapacity + delivery.requestId.parcelWeight).toFixed(2)
      );
      await journey.save();
    }
    await DeliveryRequest.findByIdAndUpdate(delivery.requestId._id, { status: 'OPEN' });
  } else if (status === 'CANCELLED' && delivery.status === 'REQUESTED') {
    await DeliveryRequest.findByIdAndUpdate(delivery.requestId._id, { status: 'OPEN' });
  }

  delivery.status = status;
  delivery.statusHistory.push({
    status,
    updatedBy: req.user._id,
    note: note || `Status updated to ${status}`,
  });
  await delivery.save();

  const notifyTargets = [delivery.senderId, delivery.travellerId].filter(
    (id) => id.toString() !== uid
  );
  await Promise.all(
    notifyTargets.map((targetId) =>
      createNotification(req.app, {
        userId: targetId,
        title: `Delivery Status: ${status.replace(/_/g, ' ')}`,
        message: `Parcel "${delivery.requestId.parcelName}" is now ${status.replace(/_/g, ' ')}.`,
        type: 'STATUS_UPDATE',
        relatedDeliveryId: delivery._id,
      })
    )
  );

  return sendSuccess(res, {
    message: `Delivery status updated to ${status}`,
    data: { delivery },
  });
});
