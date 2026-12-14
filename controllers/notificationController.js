import { Notification } from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getMyNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(100);

  const unreadCount = await Notification.countDocuments({
    userId: req.user._id,
    isRead: false,
  });

  return sendSuccess(res, {
    message: 'Notifications retrieved',
    data: { notifications, unreadCount },
  });
});

export const markAsRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { isRead: true },
    { new: true }
  );
  if (!notification) throw new ApiError(404, 'Notification not found');

  const unreadCount = await Notification.countDocuments({
    userId: req.user._id,
    isRead: false,
  });

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${req.user._id.toString()}`).emit('notification:unreadCount', { unreadCount });
  }

  return sendSuccess(res, {
    message: 'Notification marked as read',
    data: { notification, unreadCount },
  });
});

export const markAllAsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${req.user._id.toString()}`).emit('notification:unreadCount', { unreadCount: 0 });
  }

  return sendSuccess(res, {
    message: 'All notifications marked as read',
    data: { unreadCount: 0 },
  });
});
