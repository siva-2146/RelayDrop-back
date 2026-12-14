import mongoose from 'mongoose';

const coordinatesSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
  },
  { _id: false }
);

export const PERMITTED_CATEGORIES = [
  'Documents & Books',
  'Clothing & Accessories',
  'Electronics Accessories',
  'Household & Personal Items',
  'Packaged Non-Perishable Food',
  'Gifts & Crafts',
  'Other Permitted',
];

export const PROHIBITED_KEYWORDS = [
  'weapon',
  'gun',
  'ammo',
  'ammunition',
  'explosive',
  'firework',
  'narcotic',
  'cocaine',
  'heroin',
  'marijuana',
  'drug',
  'flammable',
  'gasoline',
  'acid',
  'poison',
  'toxic',
  'radioactive',
  'cash',
  'currency',
];

const deliveryRequestSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    receiverName: { type: String, trim: true, default: '' },
    receiverEmail: { type: String, trim: true, lowercase: true, default: '' },
    receiverPhone: { type: String, trim: true, default: '' },
    pickupAddress: { type: String, required: true, trim: true },
    pickupCoordinates: { type: coordinatesSchema, required: true },
    deliveryAddress: { type: String, required: true, trim: true },
    deliveryCoordinates: { type: coordinatesSchema, required: true },
    parcelName: { type: String, required: true, trim: true, maxlength: 120 },
    parcelCategory: {
      type: String,
      enum: PERMITTED_CATEGORIES,
      required: true,
      default: 'Documents & Books',
    },
    permittedDeclaration: {
      type: Boolean,
      required: true,
      validate: {
        validator: (v) => v === true,
        message: 'Sender must confirm parcel contains only permitted items',
      },
    },
    parcelDescription: { type: String, required: true, trim: true, maxlength: 1000 },
    parcelImage: { type: String, default: '' },
    parcelSize: {
      type: String,
      enum: ['Small', 'Medium', 'Large'],
      required: true,
    },
    parcelWeight: {
      type: Number,
      required: true,
      min: [0.1, 'Weight must be at least 0.1 kg'],
      max: [30, 'Maximum permitted parcel weight is 30 kg'],
    },
    preferredDate: { type: Date, required: true },
    deliveryDeadline: { type: Date, required: true },
    reward: {
      type: Number,
      required: true,
      min: [1, 'Proposed reward must be positive'],
    },
    status: {
      type: String,
      enum: ['OPEN', 'MATCHED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
      default: 'OPEN',
      index: true,
    },
  },
  { timestamps: true }
);

deliveryRequestSchema.index({ status: 1, preferredDate: 1, deliveryDeadline: 1 });
deliveryRequestSchema.index({ senderId: 1, createdAt: -1 });

export const DeliveryRequest = mongoose.model('DeliveryRequest', deliveryRequestSchema);
