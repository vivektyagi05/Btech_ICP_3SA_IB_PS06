import { Router } from 'express';
import {
  closeAdminRoom,
  deleteAdminTrack,
  getPlatformStats,
  listAdminRooms,
  listAdminTracks,
  listAdminUsers,
  toggleBanUser,
  updateAdminTrack,
  updateTrackSchema,
  uploadGlobalTrack,
} from '../controllers/admin.controller.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';
import { audioUpload } from '../middlewares/upload.js';
import { validateBody } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/apiResponse.js';

const router = Router();

router.use(authenticate, requireAdmin);

router.get('/stats', asyncHandler(getPlatformStats));
router.get('/tracks', asyncHandler(listAdminTracks));
router.post('/tracks', audioUpload.single('audio'), asyncHandler(uploadGlobalTrack));
router.patch('/tracks/:id', validateBody(updateTrackSchema), asyncHandler(updateAdminTrack));
router.delete('/tracks/:id', asyncHandler(deleteAdminTrack));
router.get('/rooms', asyncHandler(listAdminRooms));
router.delete('/rooms/:code', asyncHandler(closeAdminRoom));
router.get('/users', asyncHandler(listAdminUsers));
router.patch('/users/:id/ban', asyncHandler(toggleBanUser));

export default router;
