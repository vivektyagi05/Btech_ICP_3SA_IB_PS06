
let offsetMs = 0;
let synced = false;

export function serverNowEst() {
  return Date.now() + offsetMs;
}

export function startPeriodicClockSync(socket, onStats, intervalMs = 5000) {
  let stopped = false;
  let timer = null;

  const sync = () => {
    if (stopped || !socket?.connected) return;

    const t0 = Date.now();

    socket.emit('time:ping', { t0 }, (res) => {
      if (stopped || !res || typeof res.serverNow !== 'number') return;

      const t1 = Date.now();
      const rttMs = t1 - t0;

      // Estimate server time offset using the midpoint of the round trip.
      offsetMs = res.serverNow - (t0 + rttMs / 2);
      synced = true;

      if (typeof onStats === 'function') {
        onStats({
          offsetMs,
          rttMs,
          synced,
          lastSyncAt: t1,
        });
      }
    });
  };

  sync();
  timer = setInterval(sync, intervalMs);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
  };
}
