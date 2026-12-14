import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { User } from '../models/User.js';

let mongod;
let app;

test.before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.OTP_PROVIDER = 'mock';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('relaydrop_test'));
  app = createApp();
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('RelayDrop End-to-End Integration Suite', async () => {
  // 1. Health & Contact
  const healthRes = await request(app).get('/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.body.success, true);

  const contactRes = await request(app).post('/api/contact').send({
    name: 'Test Visitor',
    email: 'visitor@example.com',
    topic: 'General Inquiry',
    message: 'Testing whether RelayDrop supports intercity document delivery.',
  });
  assert.equal(contactRes.status, 201);

  // 2. Security: Public registration cannot create admin
  const badAdminReg = await request(app).post('/api/auth/register').send({
    name: 'Fake Admin',
    email: 'fakeadmin@example.com',
    phone: '9999999999',
    password: 'Password123!',
    role: 'admin',
  });
  assert.equal(badAdminReg.status, 400);

  // Create real admin directly in DB (as done by seed/CLI)
  await User.create({
    name: 'Platform Admin',
    email: 'admin@test.local',
    phone: '9000000001',
    password: 'AdminPassword123!',
    role: 'admin',
    verificationStatus: 'VERIFIED',
  });

  // Register sender, receiver, and traveller
  const senderReg = await request(app).post('/api/auth/register').send({
    name: 'Sender One',
    email: 'sender1@example.com',
    phone: '9811111111',
    password: 'Password123!',
    role: 'user',
  });
  assert.equal(senderReg.status, 201);
  const senderToken = senderReg.body.data.token;

  const receiverReg = await request(app).post('/api/auth/register').send({
    name: 'Receiver One',
    email: 'receiver1@example.com',
    phone: '9822222222',
    password: 'Password123!',
    role: 'user',
  });
  assert.equal(receiverReg.status, 201);
  const receiverToken = receiverReg.body.data.token;

  const travellerReg = await request(app).post('/api/auth/register').send({
    name: 'Traveller One',
    email: 'traveller1@example.com',
    phone: '9833333333',
    password: 'Password123!',
    role: 'traveller',
  });
  assert.equal(travellerReg.status, 201);
  const travellerToken = travellerReg.body.data.token;
  const travellerId = travellerReg.body.data.user._id;

  // Admin login rejects regular users and accepts admin
  const deniedAdminLogin = await request(app).post('/api/auth/admin-login').send({
    email: 'sender1@example.com',
    password: 'Password123!',
  });
  assert.equal(deniedAdminLogin.status, 401);

  const adminLoginRes = await request(app).post('/api/auth/admin-login').send({
    email: 'admin@test.local',
    password: 'AdminPassword123!',
  });
  assert.equal(adminLoginRes.status, 200);
  const adminToken = adminLoginRes.body.data.token;

  // 3. Traveller submits verification & Admin approves
  const verifyReqRes = await request(app)
    .post('/api/users/verification-request')
    .set('Authorization', `Bearer ${travellerToken}`)
    .send({
      documentType: 'Driving License',
      documentLast4: '4321',
      vehicleInfo: 'Sedan KA-01',
    });
  assert.equal(verifyReqRes.status, 200);
  assert.equal(verifyReqRes.body.data.user.verificationStatus, 'PENDING');

  const approveRes = await request(app)
    .patch(`/api/admin/verifications/${travellerId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ decision: 'VERIFIED' });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.body.data.user.verificationStatus, 'VERIFIED');

  // 4. Delivery Request validation (reject prohibited keyword)
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const in3Days = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

  const prohibitedRes = await request(app)
    .post('/api/deliveries/requests')
    .set('Authorization', `Bearer ${senderToken}`)
    .send({
      pickupAddress: 'Bengaluru',
      pickupCoordinates: { lat: 12.9716, lng: 77.5946 },
      deliveryAddress: 'Mysuru',
      deliveryCoordinates: { lat: 12.2958, lng: 76.6394 },
      parcelName: 'Small Explosive Kit',
      parcelCategory: 'Other Permitted',
      permittedDeclaration: true,
      parcelDescription: 'Restricted item test',
      parcelSize: 'Small',
      parcelWeight: 1,
      preferredDate: tomorrow,
      deliveryDeadline: in3Days,
      reward: 20,
    });
  assert.equal(prohibitedRes.status, 400);

  // Create valid Delivery Request
  const createReqRes = await request(app)
    .post('/api/deliveries/requests')
    .set('Authorization', `Bearer ${senderToken}`)
    .send({
      pickupAddress: 'Indiranagar, Bengaluru',
      pickupCoordinates: { lat: 12.9784, lng: 77.6408 },
      deliveryAddress: 'Vijayanagar, Mysuru',
      deliveryCoordinates: { lat: 12.3338, lng: 76.6184 },
      parcelName: 'University Transcripts',
      parcelCategory: 'Documents & Books',
      permittedDeclaration: true,
      parcelDescription: 'Sealed A4 waterproof envelope',
      parcelSize: 'Small',
      parcelWeight: 1.5,
      preferredDate: tomorrow,
      deliveryDeadline: in3Days,
      reward: 22,
      receiverName: 'Receiver One',
      receiverEmail: 'receiver1@example.com',
    });
  assert.equal(createReqRes.status, 201);
  const requestId = createReqRes.body.data.request._id;

  // 5. Traveller publishes Journey
  const journeyRes = await request(app)
    .post('/api/journeys')
    .set('Authorization', `Bearer ${travellerToken}`)
    .send({
      startingLocation: 'Koramangala, Bengaluru',
      startingCoordinates: { lat: 12.9352, lng: 77.6245 },
      destination: 'Mysuru City Centre',
      destinationCoordinates: { lat: 12.2958, lng: 76.6394 },
      travelDate: tomorrow,
      departureTime: '08:30',
      arrivalTime: '11:30',
      availableCapacity: 10,
      maxParcelSize: 'Medium',
      vehicleMode: 'Car',
    });
  assert.equal(journeyRes.status, 201);
  const journeyId = journeyRes.body.data.journey._id;

  // 6. Smart Matching finds the compatible journey
  const matchRes = await request(app)
    .get(`/api/matching/request/${requestId}`)
    .set('Authorization', `Bearer ${senderToken}`);
  assert.equal(matchRes.status, 200);
  assert.equal(matchRes.body.data.matches.length, 1);
  assert.ok(matchRes.body.data.matches[0].matchScore > 40);

  // 7. Sender selects traveller -> REQUESTED
  const proposeRes = await request(app)
    .post('/api/deliveries')
    .set('Authorization', `Bearer ${senderToken}`)
    .send({
      requestId,
      journeyId,
      matchScore: matchRes.body.data.matches[0].matchScore,
      matchExplanation: matchRes.body.data.matches[0].explanation,
    });
  assert.equal(proposeRes.status, 201);
  const deliveryId = proposeRes.body.data.delivery._id;
  assert.equal(proposeRes.body.data.delivery.status, 'REQUESTED');

  // Traveller cannot edit/cancel journey with active proposal or accepted delivery;
  // First accept delivery -> ACCEPTED + Pickup OTP generated
  const acceptRes = await request(app)
    .patch(`/api/deliveries/${deliveryId}/respond`)
    .set('Authorization', `Bearer ${travellerToken}`)
    .send({ action: 'accept' });
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.body.data.delivery.status, 'ACCEPTED');

  // Cannot cancel journey while accepted delivery exists
  const cancelJourneyBlocked = await request(app)
    .patch(`/api/journeys/${journeyId}/cancel`)
    .set('Authorization', `Bearer ${travellerToken}`);
  assert.equal(cancelJourneyBlocked.status, 400);

  // 8. Two-stage OTP Verification
  // Sender sees Pickup OTP; Traveller does NOT
  const senderOtpView = await request(app)
    .get(`/api/otp/status/${deliveryId}`)
    .set('Authorization', `Bearer ${senderToken}`);
  const pickupOtp = senderOtpView.body.data.pickupOtp;
  assert.match(pickupOtp, /^\d{6}$/);

  const travellerOtpView = await request(app)
    .get(`/api/otp/status/${deliveryId}`)
    .set('Authorization', `Bearer ${travellerToken}`);
  assert.equal(travellerOtpView.body.data.pickupOtp, null);

  // Wrong Pickup OTP fails
  const wrongPickup = await request(app)
    .post(`/api/otp/verify-pickup/${deliveryId}`)
    .set('Authorization', `Bearer ${travellerToken}`)
    .send({ otp: '000000' });
  assert.equal(wrongPickup.status, 400);

  // Valid Pickup OTP succeeds -> PICKED_UP
  const okPickup = await request(app)
    .post(`/api/otp/verify-pickup/${deliveryId}`)
    .set('Authorization', `Bearer ${travellerToken}`)
    .send({ otp: pickupOtp });
  assert.equal(okPickup.status, 200);
  assert.equal(okPickup.body.data.status, 'PICKED_UP');

  // Update status to IN_TRANSIT
  const inTransitRes = await request(app)
    .patch(`/api/deliveries/${deliveryId}/status`)
    .set('Authorization', `Bearer ${travellerToken}`)
    .send({ status: 'IN_TRANSIT' });
  assert.equal(inTransitRes.status, 200);

  // Receiver sees Delivery OTP; Sender & Traveller do NOT (since receiverId is distinct)
  const senderDeliveryOtpCheck = await request(app)
    .get(`/api/otp/status/${deliveryId}`)
    .set('Authorization', `Bearer ${senderToken}`);
  assert.equal(senderDeliveryOtpCheck.body.data.deliveryOtp, null);

  const receiverOtpView = await request(app)
    .get(`/api/otp/status/${deliveryId}`)
    .set('Authorization', `Bearer ${receiverToken}`);
  const deliveryOtp = receiverOtpView.body.data.deliveryOtp;
  assert.match(deliveryOtp, /^\d{6}$/);

  // Traveller verifies Delivery OTP -> DELIVERED
  const okDelivery = await request(app)
    .post(`/api/otp/verify-delivery/${deliveryId}`)
    .set('Authorization', `Bearer ${travellerToken}`)
    .send({ otp: deliveryOtp });
  assert.equal(okDelivery.status, 200);
  assert.equal(okDelivery.body.data.status, 'DELIVERED');

  // 9. Review & Notification Persistence
  const reviewRes = await request(app)
    .post('/api/reviews')
    .set('Authorization', `Bearer ${senderToken}`)
    .send({ deliveryId, rating: 5, comment: 'Smooth and punctual handover!' });
  assert.equal(reviewRes.status, 201);

  const notifRes = await request(app)
    .get('/api/notifications')
    .set('Authorization', `Bearer ${senderToken}`);
  assert.equal(notifRes.status, 200);
  assert.ok(notifRes.body.data.notifications.length >= 2);

  // 10. Complaint & Admin Analytics
  const complaintRes = await request(app)
    .post('/api/complaints')
    .set('Authorization', `Bearer ${senderToken}`)
    .send({
      deliveryId,
      reason: 'Other',
      description: 'Minor outer envelope scuffing reported for record check.',
    });
  assert.equal(complaintRes.status, 201);
  const complaintId = complaintRes.body.data.complaint._id;

  const adminResolveRes = await request(app)
    .patch(`/api/admin/complaints/${complaintId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'RESOLVED', adminResponse: 'Reviewed and closed with both parties.' });
  assert.equal(adminResolveRes.status, 200);

  const analyticsRes = await request(app)
    .get('/api/admin/analytics')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(analyticsRes.status, 200);
  assert.equal(analyticsRes.body.data.counts.completedDeliveries, 1);

  // 11. Forgot Password with Nodemailer Email OTP
  const forgotRes = await request(app).post('/api/auth/forgot-password').send({
    email: 'sender1@example.com',
  });
  assert.equal(forgotRes.status, 200);
  const resetOtp = forgotRes.body.data.devOtpPreview;
  assert.match(resetOtp, /^\d{6}$/);

  const wrongResetOtpRes = await request(app).post('/api/auth/verify-reset-otp').send({
    email: 'sender1@example.com',
    otp: '000000',
  });
  assert.equal(wrongResetOtpRes.status, 400);

  const okResetOtpRes = await request(app).post('/api/auth/verify-reset-otp').send({
    email: 'sender1@example.com',
    otp: resetOtp,
  });
  assert.equal(okResetOtpRes.status, 200);
  assert.equal(okResetOtpRes.body.data.verified, true);

  const doResetRes = await request(app).post('/api/auth/reset-password').send({
    email: 'sender1@example.com',
    otp: resetOtp,
    newPassword: 'NewPassword456!',
  });
  assert.equal(doResetRes.status, 200);

  const oldPwLogin = await request(app).post('/api/auth/login').send({
    email: 'sender1@example.com',
    password: 'Password123!',
  });
  assert.equal(oldPwLogin.status, 401);

  const newPwLogin = await request(app).post('/api/auth/login').send({
    email: 'sender1@example.com',
    password: 'NewPassword456!',
  });
  assert.equal(newPwLogin.status, 200);
});
