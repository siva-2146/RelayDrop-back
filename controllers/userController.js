import { validationResult } from 'express-validator';
import { User } from '../models/User.js';
import { uploadImageFile } from '../config/cloudinary.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getProfile = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    message: 'Profile retrieved',
    data: { user: req.user.toSafeJSON() },
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array()[0]?.msg || 'Validation failed');
  }

  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found');

  const { name, phone, vehicleType, bio, preferredRoutes } = req.body;
  if (name) user.name = name;
  if (phone) user.phone = phone;

  if (req.file) {
    user.profileImage = await uploadImageFile(req.file, 'relaydrop/profiles');
  }

  if (vehicleType !== undefined || bio !== undefined || preferredRoutes !== undefined) {
    user.travellerProfile = {
      vehicleType: vehicleType ?? user.travellerProfile?.vehicleType ?? '',
      bio: bio ?? user.travellerProfile?.bio ?? '',
      preferredRoutes: preferredRoutes ?? user.travellerProfile?.preferredRoutes ?? '',
    };
  }

  await user.save();

  return sendSuccess(res, {
    message: 'Profile updated successfully',
    data: { user: user.toSafeJSON() },
  });
});

export const requestVerification = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ApiError(400, errors.array()[0]?.msg || 'Validation failed');
  }

  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found');

  const { documentType, documentLast4, vehicleInfo, notes } = req.body;

  user.verificationStatus = 'PENDING';
  user.verificationDetails = {
    documentType,
    documentLast4,
    vehicleInfo: vehicleInfo || '',
    notes: notes || '',
    submittedAt: new Date(),
    reviewedAt: null,
    rejectionReason: '',
  };

  await user.save();

  return sendSuccess(res, {
    message: 'Verification request submitted for admin review',
    data: { user: user.toSafeJSON() },
  });
});

export const getPublicUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select(
    'name role profileImage verificationStatus travellerProfile ratingSummary createdAt'
  );
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  return sendSuccess(res, {
    message: 'Public user profile fetched',
    data: { user },
  });
});
