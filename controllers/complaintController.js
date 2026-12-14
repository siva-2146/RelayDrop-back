import { validationResult } from 'express-validator';
import { Complaint } from '../models/Complaint.js';
import { Delivery } from '../models/Delivery.js';
import { User } from '../models/User.js';
import { uploadImageFile } from '../config/cloudinary.js';
import { createNotification } from '../services/notificationService.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createComplaint = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array()[0]?.msg || 'Validation failed');
  }

  const { deliveryId, reason, description } = req.body;
  const delivery = await Delivery.findById(deliveryId).populate('requestId', 'parcelName');
  if (!delivery) throw new ApiError(404, 'Delivery not found');

  const uid = req.user._id.toString();
  const isSender = delivery.senderId.toString() === uid;
  const isTraveller = delivery.travellerId.toString() === uid;
  const isReceiver = delivery.receiverId && delivery.receiverId.toString() === uid;

  if (!isSender && !isTraveller && !isReceiver) {
    throw new ApiError(403, 'You can only report complaints on deliveries you participate in');
  }

  const reportedUser = isTraveller ? delivery.senderId : delivery.travellerId;

  let evidence = '';
  if (req.file) {
    evidence = await uploadImageFile(req.file, 'relaydrop/complaints');
  }

  const complaint = await Complaint.create({
    deliveryId: delivery._id,
    reportedBy: req.user._id,
    reportedUser,
    reason,
    description,
    evidence,
    status: 'OPEN',
  });

  if (['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT', 'REQUESTED'].includes(delivery.status)) {
    delivery.status = 'DISPUTED';
    delivery.statusHistory.push({
      status: 'DISPUTED',
      updatedBy: req.user._id,
      note: `Complaint filed: ${reason}`,
    });
    await delivery.save();
  }

  // Notify admins and the other party
  const admins = await User.find({ role: 'admin' }).select('_id');
  await Promise.all([
    ...admins.map((admin) =>
      createNotification(req.app, {
        userId: admin._id,
        title: 'New Delivery Complaint Reported',
        message: `${req.user.name} filed a complaint (${reason}) on "${delivery.requestId?.parcelName || 'Delivery'}".`,
        type: 'COMPLAINT_UPDATE',
        relatedDeliveryId: delivery._id,
      })
    ),
    createNotification(req.app, {
      userId: reportedUser,
      title: 'Complaint Filed on Delivery',
      message: `A complaint (${reason}) was opened on delivery "${delivery.requestId?.parcelName || ''}". An admin will review it.`,
      type: 'COMPLAINT_UPDATE',
      relatedDeliveryId: delivery._id,
    }),
  ]);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Complaint reported and sent to administrators',
    data: { complaint },
  });
});

export const getMyComplaints = asyncHandler(async (req, res) => {
  const complaints = await Complaint.find({
    $or: [{ reportedBy: req.user._id }, { reportedUser: req.user._id }],
  })
    .populate('reportedBy', 'name email role')
    .populate('reportedUser', 'name email role')
    .populate({
      path: 'deliveryId',
      select: 'status requestId',
      populate: { path: 'requestId', select: 'parcelName' },
    })
    .sort({ createdAt: -1 });

  return sendSuccess(res, {
    message: 'Complaints retrieved',
    data: { complaints },
  });
});
