import { validationResult } from 'express-validator';
import { Review } from '../models/Review.js';
import { Delivery } from '../models/Delivery.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createReview = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array()[0]?.msg || 'Validation failed');
  }

  const { deliveryId, rating, comment } = req.body;
  const delivery = await Delivery.findById(deliveryId);
  if (!delivery) throw new ApiError(404, 'Delivery not found');

  if (delivery.status !== 'DELIVERED') {
    throw new ApiError(400, 'Reviews can only be submitted after delivery is DELIVERED');
  }

  const uid = req.user._id.toString();
  const isSender = delivery.senderId.toString() === uid;
  const isTraveller = delivery.travellerId.toString() === uid;

  if (!isSender && !isTraveller) {
    throw new ApiError(403, 'Only participants in this delivery can submit a review');
  }

  const reviewedUserId = isSender ? delivery.travellerId : delivery.senderId;

  const existing = await Review.findOne({ deliveryId, reviewerId: req.user._id });
  if (existing) {
    throw new ApiError(409, 'You have already reviewed this delivery');
  }

  const review = await Review.create({
    deliveryId,
    reviewerId: req.user._id,
    reviewedUserId,
    rating: Number(rating),
    comment: comment || '',
  });

  // Update reviewed user's ratingSummary
  const stats = await Review.aggregate([
    { $match: { reviewedUserId: review.reviewedUserId } },
    {
      $group: {
        _id: '$reviewedUserId',
        avg: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ]);

  if (stats.length) {
    await User.findByIdAndUpdate(reviewedUserId, {
      ratingSummary: {
        average: Number(stats[0].avg.toFixed(2)),
        count: stats[0].count,
      },
    });
  }

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Review submitted successfully',
    data: { review },
  });
});

export const getMyReviews = asyncHandler(async (req, res) => {
  const [received, given] = await Promise.all([
    Review.find({ reviewedUserId: req.user._id })
      .populate('reviewerId', 'name profileImage role')
      .populate({
        path: 'deliveryId',
        select: 'requestId createdAt',
        populate: { path: 'requestId', select: 'parcelName' },
      })
      .sort({ createdAt: -1 }),
    Review.find({ reviewerId: req.user._id })
      .populate('reviewedUserId', 'name profileImage role')
      .populate({
        path: 'deliveryId',
        select: 'requestId createdAt',
        populate: { path: 'requestId', select: 'parcelName' },
      })
      .sort({ createdAt: -1 }),
  ]);

  return sendSuccess(res, {
    message: 'Reviews retrieved',
    data: { received, given },
  });
});

export const getUserReviews = asyncHandler(async (req, res) => {
  const reviews = await Review.find({ reviewedUserId: req.params.userId })
    .populate('reviewerId', 'name profileImage role')
    .sort({ createdAt: -1 });

  return sendSuccess(res, {
    message: 'User reviews retrieved',
    data: { reviews },
  });
});
