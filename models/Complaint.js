import mongoose from 'mongoose';

const complaintSchema = new mongoose.Schema(
  {
    deliveryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Delivery',
      required: true,
      index: true,
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reportedUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reason: {
      type: String,
      required: true,
      enum: [
        'Damaged Parcel',
        'Delayed Delivery',
        'Lost or Missing Parcel',
        'Prohibited Item Suspected',
        'Unresponsive User',
        'OTP Handover Issue',
        'Safety Concern',
        'Other',
      ],
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    evidence: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'],
      default: 'OPEN',
      index: true,
    },
    adminResponse: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: '',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

complaintSchema.index({ status: 1, createdAt: -1 });

export const Complaint = mongoose.model('Complaint', complaintSchema);
