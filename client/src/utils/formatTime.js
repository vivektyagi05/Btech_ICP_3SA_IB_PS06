import { Vibrant } from 'node-vibrant/browser';

export function formatMs(ms) {
  const safe = Math.max(0, Math.floor((ms || 0) / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Extracts a dominant hex color from album artwork using node-vibrant
 * for the "night-club calm" dynamic glow.
 */
export async function extractAlbumGlowColor(imageUrl, fallback = '#8B5CF6') {
  if (!imageUrl) return fallback;
  try {
    const palette = await Vibrant.from(imageUrl).getPalette();
    return (
      palette?.Vibrant?.hex ||
      palette?.LightVibrant?.hex ||
      palette?.Muted?.hex ||
      fallback
    );
  } catch {
    return fallback;
  }
}
