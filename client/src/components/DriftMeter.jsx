import { Activity } from 'lucide-react';

/**
 * On-screen Drift Meter (PS06 SYNC-5)
 * Colour thresholds:
 * - Green: |drift| < 100 ms
 * - Amber: 100 ms <= |drift| < 300 ms
 * - Red:   |drift| >= 300 ms
 */
export function DriftMeter({ driftInfo, clockStats, isBuffering }) {
  const driftMs = driftInfo?.driftMs ?? 0;
  const absDrift = Math.abs(driftMs);
  const mode = driftInfo?.mode || 'IDLE';

  let badgeClass = 'border-[#1ED760]/40 bg-[#1ED760]/15 text-[#1ED760]';
  let statusText = 'In Sync';

  if (mode === 'IDLE' || mode === 'PAUSED') {
    badgeClass = 'border-white/15 bg-white/5 text-[#A1A1AA]';
    statusText = mode === 'PAUSED' ? 'Paused' : 'Standby';
  } else if (isBuffering) {
    badgeClass = 'border-amber-400/40 bg-amber-400/15 text-amber-300';
    statusText = 'Buffering';
  } else if (absDrift >= 300) {
    badgeClass = 'border-rose-500/50 bg-rose-500/15 text-rose-300';
    statusText = mode === 'HARD_SEEK' ? 'Seeking' : 'High Drift';
  } else if (absDrift >= 100) {
    badgeClass = 'border-amber-400/50 bg-amber-400/15 text-amber-300';
    statusText = `Nudge ${driftInfo?.rate || 1.0}×`;
  } else if (mode === 'SOFT_RATE') {
    statusText = `Nudge ${driftInfo?.rate || 1.0}×`;
  }

  const sign = driftMs > 0 ? '+' : '';

  return (
    <div
      className="flex flex-wrap items-center gap-2 text-xs"
      title={`Clock offset: ${clockStats?.offsetMs ?? 0} ms | RTT: ${clockStats?.rttMs ?? 0} ms | Rate: ${driftInfo?.rate ?? 1}×`}
    >
      <div className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono-sync ${badgeClass}`}>
        <Activity className="h-3.5 w-3.5" />
        <span>
          {mode === 'IDLE' || mode === 'PAUSED' ? statusText : `${sign}${driftMs} ms`}
        </span>
        {mode !== 'IDLE' && mode !== 'PAUSED' && (
          <span className="hidden sm:inline opacity-80">· {statusText}</span>
        )}
      </div>

      <span className="hidden md:inline-flex items-center rounded-full border border-white/10 bg-[#15151F] px-2.5 py-1 font-mono-sync text-[11px] text-[#A1A1AA]">
        offset {clockStats?.offsetMs >= 0 ? '+' : ''}
        {clockStats?.offsetMs ?? 0} ms
      </span>
    </div>
  );
}
