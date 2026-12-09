// Camera maths for the sheet stage: two-finger pinch (zoom about the midpoint, pan with it) and zoom about a point. Points are stage-relative pixels.
export interface Cam { x: number; y: number; k: number }
export interface Pt { x: number; y: number }
export const MIN_K = 0.1;
export const MAX_K = 20;
const clampK = (k: number): number => Math.min(MAX_K, Math.max(MIN_K, k));

/** Zoom by `factor` keeping the sheet point under (mx, my) where it is. */
export function zoomAbout(c: Cam, factor: number, mx: number, my: number): Cam {
  const k = clampK(c.k * factor);
  return { k, x: mx - ((mx - c.x) / c.k) * k, y: my - ((my - c.y) / c.k) * k };
}

/** The camera for two fingers now, given the camera and the two fingers when the pinch began: the sheet point that was under the first midpoint
 *  stays under the current midpoint, and the scale follows the distance between the fingers. */
export function pinchCam(start: Cam, a0: Pt, b0: Pt, a1: Pt, b1: Pt): Cam {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const k = clampK(start.k * (d1 / d0));
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  const wx = (m0.x - start.x) / start.k, wy = (m0.y - start.y) / start.k;
  return { k, x: m1.x - wx * k, y: m1.y - wy * k };
}

/** Two taps close in time and place. */
export function isDoubleTap(prev: { t: number; x: number; y: number } | null, now: { t: number; x: number; y: number }, ms = 320, px = 30): boolean {
  return !!prev && now.t - prev.t <= ms && Math.hypot(now.x - prev.x, now.y - prev.y) <= px;
}

/** How far from a point a tap still picks something, in sheet mm. A finger is blunter than a mouse, but on a small sheet (a phone) the same pixels would cover most of it
 *  and a tap in the middle would grab a dimension instead of the view, so the reach is capped to a share of the sheet's shorter side on screen. */
export function hitTolMm(pointerType: string, size: [number, number], k: number, pxPerMm: number): number {
  const base = pointerType === 'touch' || pointerType === 'pen' ? 10 : 8;
  const sheetPx = Math.min(size[0], size[1]) * pxPerMm * k;
  const px = Math.min(base, Math.max(2, sheetPx * 0.03));
  return px / (pxPerMm * k);
}
