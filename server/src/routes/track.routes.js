import { Router } from 'express';
import { getStreamToken, listTracks, streamTrack } from '../controllers/track.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/apiResponse.js';

const router = Router();

router.get('/', authenticate, asyncHandler(listTracks));
router.get('/:id/stream-token', authenticate, asyncHandler(getStreamToken));
router.get('/:id/stream', asyncHandler(streamTrack));

export default router;
