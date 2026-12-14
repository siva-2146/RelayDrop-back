import mongoose from 'mongoose';

const coordinatesSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
  },
  { _id: false }
);

const journeySchema = new mongoose.Schema(
  {
    travellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    startingLocation: { type: String, required: true, trim: true },
    startingCoordinates: { type: coordinatesSchema, required: true },
    destination: { type: String, required: true, trim: true },
    destinationCoordinates: { type: coordinatesSchema, required: true },
    travelDate: { type: Date, required: true, index: true },
    departureTime: { type: String, required: true, trim: true },
    arrivalTime: { type: String, required: true, trim: true },
    availableCapacity: {
      type: Number,
      required: true,
      min: [0, 'Available capacity cannot be negative'],
      max: [50, 'Capacity limit is 50 kg'],
    },
    totalCapacity: {
      type: Number,
      required: true,
      min: [1, 'Total capacity must be at least 1 kg'],
    },
    maxParcelSize: {
      type: String,
      enum: ['Small', 'Medium', 'Large'],
      default: 'Medium',
    },
    vehicleMode: {
      type: String,
      enum: ['Car', 'SUV', 'Bike', 'Train', 'Bus', 'Flight', 'Other'],
      default: 'Car',
    },
    routeGeometry: {
      type: [[Number]],
      default: [],
    },
    routeDistanceKm: { type: Number, default: 0 },
    routeDurationMinutes: { type: Number, default: 0 },
    notes: { type: String, trim: true, maxlength: 400, default: '' },
    status: {
      type: String,
      enum: ['ACTIVE', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
      default: 'ACTIVE',
      index: true,
    },
  },
  { timestamps: true }
);

journeySchema.index({ status: 1, travelDate: 1 });
journeySchema.index({ travellerId: 1, createdAt: -1 });

export const Journey = mongoose.model('Journey', journeySchema);
