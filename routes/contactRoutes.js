import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import { ContactMessage } from '../models/ContactMessage.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { ApiError } from '../utils/ApiError.js';

const router = Router();

router.post(
  '/',
  [
    body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 100 }),
    body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('topic')
      .optional()
      .isIn(['General Inquiry', 'Delivery Support', 'Traveller Onboarding', 'Safety & Compliance']),
    body('message').trim().isLength({ min: 10, max: 2000 }).withMessage('Message must be 10–2000 characters'),
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new ApiError(
        400,
        'Please correct the form fields',
        errors.array().map((e) => ({ field: e.path, message: e.msg }))
      );
    }

    const created = await ContactMessage.create({
      name: req.body.name,
      email: req.body.email,
      topic: req.body.topic || 'General Inquiry',
      message: req.body.message,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Your inquiry has been received. Our support team will respond shortly.',
      data: { id: created._id, createdAt: created.createdAt },
    });
  })
);

export default router;
