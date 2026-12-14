import { User } from '../models/User.js';
import { DeliveryRequest } from '../models/DeliveryRequest.js';
import { Journey } from '../models/Journey.js';
import { Delivery } from '../models/Delivery.js';
import { Complaint } from '../models/Complaint.js';
import { ContactMessage } from '../models/ContactMessage.js';
import { createNotification } from '../services/notificationService.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getDashboardStats = asyncHandler(async (_req, res) => {
  const [
    totalUsers,
    totalTravellers,
    pendingVerifications,
    suspendedAccounts,
    totalRequests,
    totalJourneys,
    totalDeliveries,
    activeDeliveries,
    completedDeliveries,
    disputedDeliveries,
    openComplaints,
    statusBreakdown,
    recentDeliveries,
    dailyDeliveries,
  ] = await Promise.all([
    User.countDocuments({ role: { $ne: 'admin' } }),
    User.countDocuments({ role: 'traveller' }),
    User.countDocuments({ verificationStatus: 'PENDING' }),
    User.countDocuments({ accountStatus: 'SUSPENDED' }),
    DeliveryRequest.countDocuments(),
    Journey.countDocuments(),
    Delivery.countDocuments(),
    Delivery.countDocuments({
      status: { $in: ['REQUESTED', 'ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'] },
    }),
    Delivery.countDocuments({ status: 'DELIVERED' }),
    Delivery.countDocuments({ status: 'DISPUTED' }),
    Complaint.countDocuments({ status: { $in: ['OPEN', 'UNDER_REVIEW'] } }),
    Delivery.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 }, totalReward: { $sum: '$agreedReward' } } },
    ]),
    Delivery.find()
      .populate('requestId', 'parcelName pickupAddress deliveryAddress')
      .populate('senderId', 'name')
      .populate('travellerId', 'name')
      .sort({ createdAt: -1 })
      .limit(8),
    Delivery.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
          rewardVolume: { $sum: '$agreedReward' },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 14 },
    ]),
  ]);

  const totalRewardVolume = statusBreakdown.reduce((acc, s) => acc + (s.totalReward || 0), 0);

  return sendSuccess(res, {
    message: 'Admin analytics retrieved',
    data: {
      counts: {
        totalUsers,
        totalTravellers,
        pendingVerifications,
        suspendedAccounts,
        totalRequests,
        totalJourneys,
        totalDeliveries,
        activeDeliveries,
        completedDeliveries,
        disputedDeliveries,
        openComplaints,
        totalRewardVolume,
      },
      statusBreakdown,
      dailyDeliveries,
      recentDeliveries,
    },
  });
});

export const listUsers = asyncHandler(async (req, res) => {
  const { role, verificationStatus, accountStatus, search } = req.query;
  const filter = { role: { $ne: 'admin' } };

  if (role && ['user', 'traveller'].includes(role)) filter.role = role;
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (accountStatus) filter.accountStatus = accountStatus;
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  const users = await User.find(filter).sort({ createdAt: -1 });
  return sendSuccess(res, {
    message: 'Users retrieved',
    data: { users },
  });
});

export const updateUserAccountStatus = asyncHandler(async (req, res) => {
  const { accountStatus, suspensionReason } = req.body;
  if (!['ACTIVE', 'SUSPENDED'].includes(accountStatus)) {
    throw new ApiError(400, 'accountStatus must be ACTIVE or SUSPENDED');
  }

  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  if (user.role === 'admin') {
    throw new ApiError(403, 'Cannot suspend an administrator account');
  }

  user.accountStatus = accountStatus;
  user.suspensionReason = accountStatus === 'SUSPENDED' ? suspensionReason || 'Suspended by administrator' : '';
  await user.save();

  return sendSuccess(res, {
    message: `User account ${accountStatus.toLowerCase()}`,
    data: { user: user.toSafeJSON() },
  });
});

export const listVerifications = asyncHandler(async (req, res) => {
  const status = req.query.status || 'PENDING';
  const filter = status === 'ALL' ? { role: { $ne: 'admin' } } : { verificationStatus: status };
  const users = await User.find(filter).sort({ updatedAt: -1 });

  return sendSuccess(res, {
    message: 'Verification requests retrieved',
    data: { users },
  });
});

export const reviewVerification = asyncHandler(async (req, res) => {
  const { decision, rejectionReason } = req.body;
  if (!['VERIFIED', 'REJECTED'].includes(decision)) {
    throw new ApiError(400, 'Decision must be VERIFIED or REJECTED');
  }

  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');

  user.verificationStatus = decision;
  user.verificationDetails = {
    ...(user.verificationDetails || {}),
    reviewedAt: new Date(),
    rejectionReason: decision === 'REJECTED' ? rejectionReason || 'Verification details could not be validated' : '',
  };
  await user.save();

  await createNotification(req.app, {
    userId: user._id,
    title: `Verification ${decision === 'VERIFIED' ? 'Approved' : 'Rejected'}`,
    message:
      decision === 'VERIFIED'
        ? 'Your RelayDrop verification request has been approved!'
        : `Your verification request was rejected: ${user.verificationDetails.rejectionReason}`,
    type: 'VERIFICATION_UPDATE',
  });

  return sendSuccess(res, {
    message: `User verification marked ${decision}`,
    data: { user: user.toSafeJSON() },
  });
});

export const listAllDeliveriesAndRequests = asyncHandler(async (_req, res) => {
  const [deliveries, requests] = await Promise.all([
    Delivery.find()
      .populate('requestId', 'parcelName pickupAddress deliveryAddress parcelSize parcelWeight reward')
      .populate('journeyId', 'startingLocation destination travelDate departureTime')
      .populate('senderId', 'name email')
      .populate('travellerId', 'name email verificationStatus')
      .sort({ createdAt: -1 }),
    DeliveryRequest.find()
      .populate('senderId', 'name email')
      .sort({ createdAt: -1 }),
  ]);

  return sendSuccess(res, {
    message: 'All deliveries and requests retrieved',
    data: { deliveries, requests },
  });
});

export const listComplaints = asyncHandler(async (_req, res) => {
  const complaints = await Complaint.find()
    .populate('reportedBy', 'name email role')
    .populate('reportedUser', 'name email role accountStatus')
    .populate({
      path: 'deliveryId',
      select: 'status agreedReward requestId',
      populate: { path: 'requestId', select: 'parcelName pickupAddress deliveryAddress' },
    })
    .sort({ createdAt: -1 });

  return sendSuccess(res, {
    message: 'Complaints retrieved',
    data: { complaints },
  });
});

export const respondToComplaint = asyncHandler(async (req, res) => {
  const { status, adminResponse, deliveryResolutionStatus } = req.body;
  if (!['UNDER_REVIEW', 'RESOLVED', 'DISMISSED'].includes(status)) {
    throw new ApiError(400, 'Status must be UNDER_REVIEW, RESOLVED, or DISMISSED');
  }

  const complaint = await Complaint.findById(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  complaint.status = status;
  complaint.adminResponse = adminResponse || complaint.adminResponse;
  complaint.reviewedBy = req.user._id;
  complaint.reviewedAt = new Date();
  await complaint.save();

  if (deliveryResolutionStatus && ['DELIVERED', 'CANCELLED'].includes(deliveryResolutionStatus)) {
    const delivery = await Delivery.findById(complaint.deliveryId);
    if (delivery && delivery.status === 'DISPUTED') {
      delivery.status = deliveryResolutionStatus;
      delivery.statusHistory.push({
        status: deliveryResolutionStatus,
        updatedBy: req.user._id,
        note: `Admin resolved dispute as ${deliveryResolutionStatus}`,
      });
      await delivery.save();
    }
  }

  await Promise.all([
    createNotification(req.app, {
      userId: complaint.reportedBy,
      title: `Complaint ${status.replace(/_/g, ' ')}`,
      message: `Admin update on your complaint: ${complaint.adminResponse || status}`,
      type: 'COMPLAINT_UPDATE',
      relatedDeliveryId: complaint.deliveryId,
    }),
    createNotification(req.app, {
      userId: complaint.reportedUser,
      title: `Complaint Update (${status.replace(/_/g, ' ')})`,
      message: `Admin response on complaint: ${complaint.adminResponse || status}`,
      type: 'COMPLAINT_UPDATE',
      relatedDeliveryId: complaint.deliveryId,
    }),
  ]);

  return sendSuccess(res, {
    message: 'Complaint updated successfully',
    data: { complaint },
  });
});

export const listContactMessages = asyncHandler(async (_req, res) => {
  const messages = await ContactMessage.find().sort({ createdAt: -1 });
  return sendSuccess(res, {
    message: 'Contact inquiries retrieved',
    data: { messages },
  });
});
