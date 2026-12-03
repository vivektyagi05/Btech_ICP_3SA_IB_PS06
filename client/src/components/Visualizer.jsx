import { useEffect, useRef } from 'react';
import { syncPlayer } from '../sync/player.js';

/**
 * Audio Visualizer (P2 VIS-1) using Web Audio API AnalyserNode.
 * Falls back gracefully to a subtle rhythm pulse if CORS restricts frequency capture.
 */
export function Visualizer({ isPlaying, accentColor = '#1ED760' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let rafId = null;
    const barCount = 24;
    const freqData = new Uint8Array(32);

    const draw = (time) => {
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      const analyser = syncPlayer.analyser;
      let hasSignal = false;
      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(freqData);
        hasSignal = freqData.some((v) => v > 0);
      }

      const barWidth = width / barCount - 3;
      for (let i = 0; i < barCount; i += 1) {
        let ratio = 0.08;
        if (isPlaying) {
          if (hasSignal) {
            ratio = Math.max(0.1, freqData[i % freqData.length] / 255);
          } else {
            ratio = 0.2 + 0.55 * Math.abs(Math.sin(time * 0.004 + i * 0.45));
          }
        }
        const barH = Math.max(4, ratio * height);
        const x = i * (barWidth + 3);
        const y = height - barH;
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = isPlaying ? 0.85 : 0.25;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 3);
        ctx.fill();
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, accentColor]);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={36}
      className="block h-9 w-full max-w-full rounded-lg bg-black/25 px-1"
      aria-label="Audio visualizer"
    />
  );
}
