import mongoose from 'mongoose';

export const DELIVERY_STATUSES = [
  'REQUESTED',
  'ACCEPTED',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELLED',
  'DISPUTED',
];

export const VALID_STATUS_TRANSITIONS = {
  REQUESTED: ['ACCEPTED', 'CANCELLED', 'DISPUTED'],
  ACCEPTED: ['PICKED_UP', 'CANCELLED', 'DISPUTED'],
  PICKED_UP: ['IN_TRANSIT', 'DELIVERED', 'DISPUTED'],
  IN_TRANSIT: ['DELIVERED', 'DISPUTED'],
  DELIVERED: ['DISPUTED'],
  CANCELLED: [],
  DISPUTED: ['DELIVERED', 'CANCELLED'],
};

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: DELIVERY_STATUSES, required: true },
    timestamp: { type: Date, default: Date.now },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const deliverySchema = new mongoose.Schema(
  {
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DeliveryRequest',
      required: true,
      index: true,
    },
    journeyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Journey',
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    travellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    pickupOtpHash: { type: String, select: false, default: '' },
    pickupOtpExpiresAt: { type: Date, default: null },
    pickupOtpVerifiedAt: { type: Date, default: null },
    deliveryOtpHash: { type: String, select: false, default: '' },
    deliveryOtpExpiresAt: { type: Date, default: null },
    deliveryOtpVerifiedAt: { type: Date, default: null },
    // Dev-mode mock OTP inbox fields (never exposed to unauthorized roles)
    mockPickupOtpPreview: { type: String, select: false, default: '' },
    mockDeliveryOtpPreview: { type: String, select: false, default: '' },
    agreedReward: { type: Number, required: true, min: 1 },
    matchScore: { type: Number, default: 0 },
    matchExplanation: { type: [String], default: [] },
    status: {
      type: String,
      enum: DELIVERY_STATUSES,
      default: 'REQUESTED',
      index: true,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
  },
  { timestamps: true }
);

deliverySchema.index({ senderId: 1, status: 1 });
deliverySchema.index({ travellerId: 1, status: 1 });

export const Delivery = mongoose.model('Delivery', deliverySchema);
