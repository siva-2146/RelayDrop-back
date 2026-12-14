import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { DeliveryRequest } from '../models/DeliveryRequest.js';
import { Journey } from '../models/Journey.js';
import { Notification } from '../models/Notification.js';

async function seedDatabase() {
  await connectDB();

  console.log('[Seed] Seeding RelayDrop development sample dataset...');

  // Clear existing dev sample users if re-running seed
  const sampleEmails = [
    'admin@relaydrop.local',
    'sender@relaydrop.local',
    'receiver@relaydrop.local',
    'traveller1@relaydrop.local',
    'traveller2@relaydrop.local',
  ];

  await User.deleteMany({ email: { $in: sampleEmails } });

  const admin = await User.create({
    name: 'RelayDrop Admin',
    email: 'admin@relaydrop.local',
    phone: '+91 90000 00001',
    password: 'AdminPassword123!',
    role: 'admin',
    verificationStatus: 'VERIFIED',
  });

  const sender = await User.create({
    name: 'Aarav Mehta',
    email: 'sender@relaydrop.local',
    phone: '+91 98111 22334',
    password: 'Password123!',
    role: 'user',
    verificationStatus: 'VERIFIED',
  });

  const receiver = await User.create({
    name: 'Neha Kapoor',
    email: 'receiver@relaydrop.local',
    phone: '+91 98222 33445',
    password: 'Password123!',
    role: 'user',
    verificationStatus: 'VERIFIED',
  });

  const traveller1 = await User.create({
    name: 'Rohan Nair',
    email: 'traveller1@relaydrop.local',
    phone: '+91 98333 44556',
    password: 'Password123!',
    role: 'traveller',
    verificationStatus: 'VERIFIED',
    travellerProfile: {
      vehicleType: 'Car',
      bio: 'Frequent weekend commuter along Bengaluru–Mysuru corridor.',
      preferredRoutes: 'Bengaluru -> Mysuru',
    },
    ratingSummary: { average: 4.8, count: 12 },
  });

  const traveller2 = await User.create({
    name: 'Kavya Iyer',
    email: 'traveller2@relaydrop.local',
    phone: '+91 98444 55667',
    password: 'Password123!',
    role: 'traveller',
    verificationStatus: 'PENDING',
    verificationDetails: {
      documentType: 'National ID / Driving License',
      documentLast4: '7391',
      vehicleInfo: 'Compact Hatchback - KA01',
      notes: 'Commutes twice weekly',
      submittedAt: new Date(),
    },
    travellerProfile: {
      vehicleType: 'SUV',
      bio: 'Highway traveller with spacious boot capacity.',
      preferredRoutes: 'Bengaluru -> Hosur -> Salem',
    },
  });

  // Sample coordinates (real city coordinates for dev seed demonstration only)
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
  const inThreeDays = new Date(Date.now() + 72 * 3600 * 1000);

  await DeliveryRequest.create({
    senderId: sender._id,
    receiverId: receiver._id,
    receiverName: receiver.name,
    receiverEmail: receiver.email,
    receiverPhone: receiver.phone,
    pickupAddress: 'Indiranagar, Bengaluru, Karnataka',
    pickupCoordinates: { lat: 12.9784, lng: 77.6408 },
    deliveryAddress: 'Vijayanagar, Mysuru, Karnataka',
    deliveryCoordinates: { lat: 12.3338, lng: 76.6184 },
    parcelName: 'Signed University Transcripts',
    parcelCategory: 'Documents & Books',
    permittedDeclaration: true,
    parcelDescription: 'Sealed A4 waterproof envelope containing academic transcripts.',
    parcelSize: 'Small',
    parcelWeight: 0.8,
    preferredDate: tomorrow,
    deliveryDeadline: inThreeDays,
    reward: 18,
    status: 'OPEN',
  });

  await Journey.create({
    travellerId: traveller1._id,
    startingLocation: 'Koramangala, Bengaluru, Karnataka',
    startingCoordinates: { lat: 12.9352, lng: 77.6245 },
    destination: 'Mysuru City Centre, Karnataka',
    destinationCoordinates: { lat: 12.2958, lng: 76.6394 },
    travelDate: tomorrow,
    departureTime: '08:30',
    arrivalTime: '11:45',
    availableCapacity: 10,
    totalCapacity: 10,
    maxParcelSize: 'Medium',
    vehicleMode: 'Car',
    routeDistanceKm: 146,
    routeDurationMinutes: 195,
    status: 'ACTIVE',
  });

  await Notification.create({
    userId: sender._id,
    title: 'Welcome to RelayDrop',
    message: 'Your development sample sender account is ready. Try running Smart Match on your sample parcel request!',
    type: 'SYSTEM',
  });

  console.log('[Seed] Done!');
  console.log('--- Development Sample Accounts ---');
  console.log(`Admin:      ${admin.email} / AdminPassword123!`);
  console.log(`Sender:     ${sender.email} / Password123!`);
  console.log(`Receiver:   ${receiver.email} / Password123!`);
  console.log(`Traveller1: ${traveller1.email} / Password123! (VERIFIED)`);
  console.log(`Traveller2: ${traveller2.email} / Password123! (PENDING verification)`);

  await disconnectDB();
}

seedDatabase().catch((err) => {
  console.error('[Seed] Error:', err);
  process.exit(1);
});
