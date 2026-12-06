import { Router } from 'express';
import {
  guestJoin,
  guestJoinSchema,
  login,
  loginSchema,
  logout,
  me,
  register,
  registerSchema,
} from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { authLimiter } from '../middlewares/rateLimit.js';
import { validateBody } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/apiResponse.js';

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), asyncHandler(register));
router.post('/login', authLimiter, validateBody(loginSchema), asyncHandler(login));
router.post('/logout', authenticate, asyncHandler(logout));
router.get('/me', authenticate, asyncHandler(me));
router.post('/guest', authLimiter, validateBody(guestJoinSchema), asyncHandler(guestJoin));

export default router;
