import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      minlength: 7,
      maxlength: 20,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: 6,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'traveller', 'admin'],
      default: 'user',
      index: true,
    },
    profileImage: {
      type: String,
      default: '',
    },
    verificationStatus: {
      type: String,
      enum: ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED'],
      default: 'UNVERIFIED',
      index: true,
    },
    verificationDetails: {
      documentType: { type: String, trim: true, default: '' },
      documentLast4: { type: String, trim: true, default: '' },
      vehicleInfo: { type: String, trim: true, default: '' },
      notes: { type: String, trim: true, default: '' },
      submittedAt: { type: Date },
      reviewedAt: { type: Date },
      rejectionReason: { type: String, trim: true, default: '' },
    },
    travellerProfile: {
      vehicleType: {
        type: String,
        enum: ['Car', 'SUV', 'Bike', 'Train', 'Bus', 'Flight', 'Other', ''],
        default: '',
      },
      bio: { type: String, trim: true, maxlength: 400, default: '' },
      preferredRoutes: { type: String, trim: true, maxlength: 200, default: '' },
    },
    ratingSummary: {
      average: { type: Number, default: 0 },
      count: { type: Number, default: 0 },
    },
    accountStatus: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
    suspensionReason: {
      type: String,
      default: '',
    },
    resetPasswordOtpHash: {
      type: String,
      select: false,
      default: '',
    },
    resetPasswordOtpExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },
    resetPasswordOtpAttempts: {
      type: Number,
      select: false,
      default: 0,
    },
  },
  {
    timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
  }
);

userSchema.index({ role: 1, verificationStatus: 1, accountStatus: 1 });

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toSafeJSON = function toSafeJSON() {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

export const User = mongoose.model('User', userSchema);
