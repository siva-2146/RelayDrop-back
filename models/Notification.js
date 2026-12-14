import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'MATCH_FOUND',
        'DELIVERY_REQUESTED',
        'DELIVERY_ACCEPTED',
        'DELIVERY_REJECTED',
        'PICKUP_CONFIRMED',
        'STATUS_UPDATE',
        'DELIVERY_COMPLETED',
        'COMPLAINT_UPDATE',
        'VERIFICATION_UPDATE',
        'SYSTEM',
      ],
      default: 'SYSTEM',
    },
    relatedDeliveryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Delivery',
      default: null,
    },
    isRead: { type: Boolean, default: false, index: true },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
