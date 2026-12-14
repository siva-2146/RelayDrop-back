import mongoose from 'mongoose';

const contactMessageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true },
    topic: {
      type: String,
      enum: ['General Inquiry', 'Delivery Support', 'Traveller Onboarding', 'Safety & Compliance'],
      default: 'General Inquiry',
    },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ['NEW', 'REVIEWED'], default: 'NEW' },
  },
  { timestamps: true }
);

export const ContactMessage = mongoose.model('ContactMessage', contactMessageSchema);
