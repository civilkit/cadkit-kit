// A sky backdrop for the viewport: the two colours of the gradient (top, bottom) at an hour of the day. Used by the Shader menu's "Sky" entries;
// it only changes the background, the lighting stays the chosen preset.
const KEYS: Array<{ h: number; top: string; bottom: string }> = [
  { h: 0, top: '#05070f', bottom: '#141c33' },
  { h: 5, top: '#1d2a4a', bottom: '#6b5a7a' },
  { h: 6.5, top: '#3a5a9a', bottom: '#f2a65a' },
  { h: 9, top: '#4a86e0', bottom: '#cfe4ff' },
  { h: 12, top: '#3d7be0', bottom: '#bcdcff' },
  { h: 16, top: '#4a86e0', bottom: '#d6e6fa' },
  { h: 18, top: '#35457a', bottom: '#f0824a' },
  { h: 19.5, top: '#171d3a', bottom: '#6a4a6a' },
  { h: 21, top: '#0a0e1c', bottom: '#1b2540' },
  { h: 24, top: '#05070f', bottom: '#141c33' },
];
const rgb = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const hex = (v: number[]): string => '#' + v.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('');
const mix = (a: string, b: string, t: number): string => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };

/** Not an hour: the plum-to-magenta backdrop of the classic CATIA V5 part window. It travels in the same number as the hours so saved views keep it. */
export const CATIA_SKY = 100;
const CATIA = { top: '#4e2a5c', bottom: '#a02a82' };

/** Clamp an hour to [0, 24); anything that is not a finite number is noon. CATIA_SKY passes through. */
export function sanitizeHour(h: unknown): number {
  if (h === CATIA_SKY) return CATIA_SKY;
  if (typeof h !== 'number' || !Number.isFinite(h)) return 12;
  return ((h % 24) + 24) % 24;
}

/** The gradient colours at `hour` (0 to 24, wraps). Dark at night, orange at the horizon at dawn and dusk, blue by day. */
export function skyColors(hour: number): { top: string; bottom: string } {
  const h = sanitizeHour(hour);
  if (h === CATIA_SKY) return CATIA;
  let i = 0;
  while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = (h - a.h) / (b.h - a.h);
  return { top: mix(a.top, b.top, t), bottom: mix(a.bottom, b.bottom, t) };
}
