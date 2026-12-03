const roomQueues = new Map();

/**
 * Serializes mutations per room code so simultaneous DJ commands or queue votes
 * are processed strictly one-by-one without Mongoose version conflicts or race conditions.
 */
export function withRoomLock(roomCode, task) {
  const key = String(roomCode).toUpperCase();
  const previous = roomQueues.get(key) || Promise.resolve();
  const next = previous.then(task, task);
  const cleanup = next
    .catch(() => {})
    .finally(() => {
      if (roomQueues.get(key) === cleanup) {
        roomQueues.delete(key);
      }
    });
  roomQueues.set(key, cleanup);
  return next;
}
