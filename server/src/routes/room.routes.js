import { Router } from 'express';
import {
  banMember,
  createRoomHandler,
  createRoomSchema,
  endRoom,
  getRoomByCode,
  getRoomHistory,
  getRoomMessages,
  getVibeSuggestions,
  joinRoomHttp,
  kickMember,
  leaveRoomHttp,
  listPublicRooms,
  listRecentRooms,
  memberRoleSchema,
  muteMember,
  muteSchema,
  transferHost,
  transferHostSchema,
  updateMemberRole,
  updateRoomSettings,
  updateSettingsSchema,
} from '../controllers/room.controller.js';
import { uploadRoomTrack } from '../controllers/track.controller.js';
import { authenticate, requireRegisteredUser } from '../middlewares/auth.js';
import { audioUpload } from '../middlewares/upload.js';
import { validateBody } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/apiResponse.js';

const router = Router();

router.get('/public', asyncHandler(listPublicRooms));
router.get('/recent', authenticate, requireRegisteredUser, asyncHandler(listRecentRooms));
router.post('/', authenticate, requireRegisteredUser, validateBody(createRoomSchema), asyncHandler(createRoomHandler));
router.get('/:code', authenticate, asyncHandler(getRoomByCode));
router.post('/:code/join', authenticate, asyncHandler(joinRoomHttp));
router.post('/:code/leave', authenticate, asyncHandler(leaveRoomHttp));
router.patch('/:code/settings', authenticate, validateBody(updateSettingsSchema), asyncHandler(updateRoomSettings));
router.patch('/:code/members/:userId/role', authenticate, validateBody(memberRoleSchema), asyncHandler(updateMemberRole));
router.post('/:code/members/:userId/kick', authenticate, asyncHandler(kickMember));
router.post('/:code/members/:userId/ban', authenticate, asyncHandler(banMember));
router.patch('/:code/members/:userId/mute', authenticate, validateBody(muteSchema), asyncHandler(muteMember));
router.post('/:code/transfer-host', authenticate, validateBody(transferHostSchema), asyncHandler(transferHost));
router.delete('/:code', authenticate, asyncHandler(endRoom));
router.get('/:code/history', authenticate, asyncHandler(getRoomHistory));
router.get('/:code/messages', authenticate, asyncHandler(getRoomMessages));
router.get('/:code/vibe-suggestions', authenticate, asyncHandler(getVibeSuggestions));
router.post('/:code/tracks', authenticate, requireRegisteredUser, audioUpload.single('audio'), asyncHandler(uploadRoomTrack));

export default router;
