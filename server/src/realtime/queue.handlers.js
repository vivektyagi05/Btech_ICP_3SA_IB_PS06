import { z } from 'zod';
import { Room } from '../models/Room.js';
import {
  buildRoomSnapshot,
  findMember,
} from '../services/room.manager.js';
import {
  addTrackToQueue,
  toggleQueueVote,
  removeQueueItem,
  reorderQueue,
} from '../services/queue.service.js';
import { withRoomLock } from '../utils/roomLock.js';

const queueSchema = z.object({
  code: z.string().trim().min(4).max(12).toUpperCase(),
});

const addSchema = queueSchema.extend({
  trackId: z.string().min(1),
});

const voteSchema = queueSchema.extend({
  itemId: z.string().min(1),
});

const reorderSchema = queueSchema.extend({
  orderedIds: z.array(z.string().min(1)).max(200),
});

export function registerQueueHandlers(io, socket) {
  async function handleQueueEvent(event, schema, payload, ack, action) {
    const parsed = schema.safeParse(payload);

    if (!parsed.success) {
      const error = {
        code: 'VALIDATION_ERROR',
        message: 'Invalid queue event payload',
      };

      socket.emit('error:event', error);
      if (typeof ack === 'function') ack({ ok: false, error });
      return;
    }

    const { code } = parsed.data;

    try {
      await withRoomLock(code, async () => {
        const room = await Room.findOne({
          code,
          status: 'ACTIVE',
        });

        if (!room) {
          throw new Error('Room not found or closed');
        }

        const user = socket.data.user;
        const member = findMember(room, user.id);

        if (!member) {
          throw new Error('Not a member of this room');
        }

        await action(room, member, user, parsed.data);

        const snapshot = await buildRoomSnapshot(room);

        io.to(code).emit('queue:updated', {
          queue: snapshot.queue,
          queueVersion: snapshot.room.queueVersion,
        });
      });

      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      const error = {
        code: err.code || 'QUEUE_ERROR',
        message: err.message || 'Queue action failed',
      };

      socket.emit('error:event', error);

      if (typeof ack === 'function') {
        ack({ ok: false, error });
      }
    }
  }

  socket.on('queue:add', (payload, ack) => {
    handleQueueEvent(
      'queue:add',
      addSchema,
      payload,
      ack,
      async (room, member, user, data) => {
        await addTrackToQueue(room, {
          trackId: data.trackId,
          userId: user._id,
          userName: user.name,
          memberRole: member.role,
        });
      }
    );
  });

  socket.on('queue:vote', (payload, ack) => {
    handleQueueEvent(
      'queue:vote',
      voteSchema,
      payload,
      ack,
      async (room, member, user, data) => {
        await toggleQueueVote(room, {
          itemId: data.itemId,
          userId: user._id,
        });
      }
    );
  });

  socket.on('queue:remove', (payload, ack) => {
    handleQueueEvent(
      'queue:remove',
      voteSchema,
      payload,
      ack,
      async (room, member, user, data) => {
        await removeQueueItem(room, {
          itemId: data.itemId,
          userId: user._id,
          memberRole: member.role,
        });
      }
    );
  });

  socket.on('queue:reorder', (payload, ack) => {
    handleQueueEvent(
      'queue:reorder',
      reorderSchema,
      payload,
      ack,
      async (room, member, user, data) => {
        await reorderQueue(room, {
          orderedIds: data.orderedIds,
          memberRole: member.role,
        });
      }
    );
  });
}
