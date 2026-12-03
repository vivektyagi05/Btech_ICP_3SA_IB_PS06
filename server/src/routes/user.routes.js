import { Router } from 'express';
import { getMyStats } from '../controllers/user.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/apiResponse.js';

const router = Router();

router.get('/me/stats', authenticate, asyncHandler(getMyStats));

export default router;
