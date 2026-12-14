import { Delivery } from '../models/Delivery.js';
import { DeliveryRequest } from '../models/DeliveryRequest.js';
import { Journey } from '../models/Journey.js';
import {
  generateNumericOtp,
  hashOtp,
  verifyOtpHash,
  getOtpExpiryDate,
  dispatchOtp,
} from '../services/otpService.js';
import { createNotification } from '../services/notificationService.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const regeneratePickupOtp = asyncHandler(async (req, res) => {
  const delivery = await Delivery.findById(req.params.deliveryId)
    .populate('senderId', 'name phone')
    .populate('requestId', 'parcelName');

  if (!delivery) throw new ApiError(404, 'Delivery not found');
  if (delivery.senderId._id.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'Only the sender can regenerate the Pickup OTP');
  }
  if (delivery.status !== 'ACCEPTED') {
    throw new ApiError(400, 'Pickup OTP can only be generated while delivery is ACCEPTED');
  }

  const otp = generateNumericOtp(6);
  delivery.pickupOtpHash = await hashOtp(otp);
  delivery.pickupOtpExpiresAt = getOtpExpiryDate();
  if (env.otpProvider === 'mock') {
    delivery.mockPickupOtpPreview = otp;
  }
  await delivery.save();

  await dispatchOtp({
    recipientName: delivery.senderId.name,
    recipientPhone: delivery.senderId.phone,
    stage: 'PICKUP',
    otp,
  });

  return sendSuccess(res, {
    message: 'New Pickup OTP generated',
    data: {
      expiresAt: delivery.pickupOtpExpiresAt,
      ...(env.otpProvider === 'mock' ? { mockOtp: otp } : {}),
    },
  });
});

export const verifyPickupOtp = asyncHandler(async (req, res) => {
  const { otp } = req.body;
  if (!otp) throw new ApiError(400, 'Pickup OTP is required');

  const delivery = await Delivery.findById(req.params.deliveryId)
    .select('+pickupOtpHash +mockPickupOtpPreview')
    .populate('requestId')
    .populate('senderId', 'name phone')
    .populate('receiverId', 'name phone');

  if (!delivery) throw new ApiError(404, 'Delivery not found');
  if (delivery.travellerId.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'Only the assigned traveller can verify Pickup OTP');
  }
  if (delivery.status !== 'ACCEPTED') {
    throw new ApiError(400, `Cannot verify pickup in ${delivery.status} state`);
  }
  if (!delivery.pickupOtpExpiresAt || delivery.pickupOtpExpiresAt < new Date()) {
    throw new ApiError(400, 'Pickup OTP has expired. Ask the sender to regenerate a new code.');
  }

  const valid = await verifyOtpHash(otp, delivery.pickupOtpHash);
  if (!valid) {
    throw new ApiError(400, 'Invalid Pickup OTP. Please check with the sender.');
  }

  // Generate separate Delivery OTP for the receiver (or sender if receiver is unregistered)
  const deliveryOtp = generateNumericOtp(6);
  delivery.pickupOtpVerifiedAt = new Date();
  delivery.pickupOtpHash = '';
  delivery.mockPickupOtpPreview = '';
  delivery.deliveryOtpHash = await hashOtp(deliveryOtp);
  delivery.deliveryOtpExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72h transit window
  if (env.otpProvider === 'mock') {
    delivery.mockDeliveryOtpPreview = deliveryOtp;
  }

  delivery.status = 'PICKED_UP';
  delivery.statusHistory.push({
    status: 'PICKED_UP',
    updatedBy: req.user._id,
    note: 'Pickup OTP verified at handover; separate Delivery OTP issued to receiver',
  });
  await delivery.save();

  const receiverRecipient = delivery.receiverId || delivery.senderId;
  await dispatchOtp({
    recipientName: receiverRecipient?.name,
    recipientPhone: delivery.requestId?.receiverPhone || receiverRecipient?.phone,
    stage: 'DELIVERY',
    otp: deliveryOtp,
  });

  await createNotification(req.app, {
    userId: delivery.senderId._id,
    title: 'Parcel Picked Up (OTP Verified)',
    message: `${req.user.name} verified pickup for "${delivery.requestId.parcelName}". Delivery OTP has been issued to the receiver.`,
    type: 'PICKUP_CONFIRMED',
    relatedDeliveryId: delivery._id,
  });

  if (delivery.receiverId && delivery.receiverId._id.toString() !== delivery.senderId._id.toString()) {
    await createNotification(req.app, {
      userId: delivery.receiverId._id,
      title: 'Incoming Parcel — Delivery OTP Ready',
      message: `Your parcel "${delivery.requestId.parcelName}" is on its way. View your Delivery OTP in Delivery Details to confirm drop-off.`,
      type: 'PICKUP_CONFIRMED',
      relatedDeliveryId: delivery._id,
    });
  }

  return sendSuccess(res, {
    message: 'Pickup verified! Delivery is now PICKED_UP.',
    data: {
      status: delivery.status,
      pickupOtpVerifiedAt: delivery.pickupOtpVerifiedAt,
    },
  });
});

export const verifyDeliveryOtp = asyncHandler(async (req, res) => {
  const { otp } = req.body;
  if (!otp) throw new ApiError(400, 'Delivery OTP is required');

  const delivery = await Delivery.findById(req.params.deliveryId)
    .select('+deliveryOtpHash')
    .populate('requestId');

  if (!delivery) throw new ApiError(404, 'Delivery not found');
  if (delivery.travellerId.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'Only the assigned traveller can submit the receiver Delivery OTP');
  }
  if (!['PICKED_UP', 'IN_TRANSIT'].includes(delivery.status)) {
    throw new ApiError(400, `Cannot complete delivery in ${delivery.status} state`);
  }
  if (!delivery.deliveryOtpExpiresAt || delivery.deliveryOtpExpiresAt < new Date()) {
    throw new ApiError(400, 'Delivery OTP has expired');
  }

  const valid = await verifyOtpHash(otp, delivery.deliveryOtpHash);
  if (!valid) {
    throw new ApiError(400, 'Invalid Delivery OTP. Please verify the code with the receiver.');
  }

  delivery.deliveryOtpVerifiedAt = new Date();
  delivery.deliveryOtpHash = '';
  delivery.mockDeliveryOtpPreview = '';
  delivery.status = 'DELIVERED';
  delivery.statusHistory.push({
    status: 'DELIVERED',
    updatedBy: req.user._id,
    note: 'Receiver Delivery OTP verified; parcel safely delivered',
  });
  await delivery.save();

  await DeliveryRequest.findByIdAndUpdate(delivery.requestId._id, { status: 'COMPLETED' });

  // Mark journey completed if all linked deliveries are delivered/cancelled
  const openLinked = await Delivery.countDocuments({
    journeyId: delivery.journeyId,
    status: { $in: ['REQUESTED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'] },
  });
  if (openLinked === 0) {
    await Journey.findByIdAndUpdate(delivery.journeyId, { status: 'COMPLETED' });
  }

  await createNotification(req.app, {
    userId: delivery.senderId,
    title: 'Parcel Delivered Successfully',
    message: `"${delivery.requestId.parcelName}" was delivered and verified via receiver OTP. You can now rate your traveller!`,
    type: 'DELIVERY_COMPLETED',
    relatedDeliveryId: delivery._id,
  });

  await createNotification(req.app, {
    userId: delivery.travellerId,
    title: 'Delivery Completed',
    message: `Delivery of "${delivery.requestId.parcelName}" is complete. Reward $${delivery.agreedReward} recorded in your earnings.`,
    type: 'DELIVERY_COMPLETED',
    relatedDeliveryId: delivery._id,
  });

  return sendSuccess(res, {
    message: 'Delivery OTP verified! Parcel marked DELIVERED.',
    data: {
      status: delivery.status,
      deliveryOtpVerifiedAt: delivery.deliveryOtpVerifiedAt,
    },
  });
});

export const getOtpStatus = asyncHandler(async (req, res) => {
  const delivery = await Delivery.findById(req.params.deliveryId).select(
    '+mockPickupOtpPreview +mockDeliveryOtpPreview'
  );
  if (!delivery) throw new ApiError(404, 'Delivery not found');

  const uid = req.user._id.toString();
  const isSender = delivery.senderId.toString() === uid;
  const isReceiver = delivery.receiverId && delivery.receiverId.toString() === uid;
  const isTraveller = delivery.travellerId.toString() === uid;

  if (!isSender && !isReceiver && !isTraveller && req.user.role !== 'admin') {
    throw new ApiError(403, 'Unauthorized');
  }

  const canSeePickupOtp = isSender && delivery.status === 'ACCEPTED';
  const canSeeDeliveryOtp =
    ['PICKED_UP', 'IN_TRANSIT'].includes(delivery.status) &&
    (delivery.receiverId ? isReceiver : isSender);

  return sendSuccess(res, {
    message: 'OTP status retrieved',
    data: {
      status: delivery.status,
      pickupOtpVerifiedAt: delivery.pickupOtpVerifiedAt,
      deliveryOtpVerifiedAt: delivery.deliveryOtpVerifiedAt,
      pickupOtp: canSeePickupOtp && env.otpProvider === 'mock' ? delivery.mockPickupOtpPreview : null,
      deliveryOtp:
        canSeeDeliveryOtp && env.otpProvider === 'mock' ? delivery.mockDeliveryOtpPreview : null,
      provider: env.otpProvider,
    },
  });
});
