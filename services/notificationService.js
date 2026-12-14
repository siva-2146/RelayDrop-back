import { Notification } from '../models/Notification.js';

export async function createNotification(
  appOrIo,
  { userId, title, message, type = 'SYSTEM', relatedDeliveryId = null }
) {
  if (!userId) return null;

  const notification = await Notification.create({
    userId,
    title,
    message,
    type,
    relatedDeliveryId,
  });

  const io = typeof appOrIo?.get === 'function' ? appOrIo.get('io') : appOrIo;
  if (io) {
    io.to(`user:${userId.toString()}`).emit('notification:new', {
      notification: notification.toObject(),
    });
  }

  return notification;
}
