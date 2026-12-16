import { describe, expect, it } from 'vitest';
import { longestAxis, WOOD_DEFAULTS, WOOD_IMAGE_SIZE, WOOD_RINGS_PER_TILE, woodPixels } from './woodTexture';

const rgb = (px: Uint8ClampedArray, i: number) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];

describe('wood grain texture', () => {
  it('contrast 0 leaves the base colour everywhere; contrast 1 mixes towards the tone, never past it', () => {
    const look = { kind: 'wood' as const, contrast: 0, tone: '#3a2616' };
    const flat = woodPixels('#e0b030', look, 64);
    for (let i = 0; i < 64 * 64; i++) expect(rgb(flat, i)).toEqual([0xe0, 0xb0, 0x30]);
    const full = woodPixels('#e0b030', { kind: 'wood', contrast: 1, tone: '#3a2616' }, 128);
    let minG = 255, maxG = 0;
    for (let i = 0; i < 128 * 128; i++) { const g = full[i * 4 + 1]; if (g < minG) minG = g; if (g > maxG) maxG = g; }
    expect(minG).toBeLessThan(0xb0 - 40);   // plenty of the dark latewood rings
    expect(maxG).toBeLessThanOrEqual(0xb0);  // the light wood is the base colour, never brighter
    expect(full[3]).toBe(255);
  });
  it('the defaults are the viewport\'s wood look and the image is a small power-friendly size', () => {
    expect(WOOD_DEFAULTS).toEqual({ scale: 4, contrast: 0.5, tone: '#3a2616' });
    expect(WOOD_RINGS_PER_TILE).toBe(16);
    expect(WOOD_IMAGE_SIZE % WOOD_RINGS_PER_TILE).toBe(0);
    const a = woodPixels('#e0b030', { kind: 'wood' }, WOOD_IMAGE_SIZE);
    expect(a.length).toBe(WOOD_IMAGE_SIZE * WOOD_IMAGE_SIZE * 4);
  });
  it('tiles without a seam: the pattern wraps across the left/right and top/bottom edges (the ring count is whole and the noise is periodic)', () => {
    const n = 192;
    const px = woodPixels('#e0b030', { kind: 'wood', scale: 4, contrast: 0.8, tone: '#3a2616' }, n);
    const meanDiff = (f: (a: number, b: number) => [number, number]) => {
      let sum = 0;
      for (let i = 0; i < n; i++) { const [a, b] = f(i, 0); const p = rgb(px, a), q = rgb(px, b); sum += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); }
      return sum / (n * 3);
    };
    const col = (x: number, i: number) => i * n + x, row = (y: number, i: number) => i * 192 + y;
    const seamU = meanDiff((i) => [col(0, i), col(n - 1, i)]);
    const seamV = meanDiff((i) => [row(0, i), row(n - 1, i)]);
    const apartU = meanDiff((i) => [col(10, i), col(10 + n / 2, i)]);
    const apartV = meanDiff((i) => [row(10, i), row(10 + n / 2, i)]);
    expect(seamU).toBeLessThan(apartU * 0.5);
    expect(seamV).toBeLessThan(apartV * 0.5);
  });
  it('longestAxis picks the largest extent of the bodies', () => {
    const tri = (sx: number, sy: number, sz: number) => ({ positions: new Float32Array([0, 0, 0, sx, 0, 0, 0, sy, sz]) });
    expect(longestAxis([tri(200, 60, 10)])).toBe('x');
    expect(longestAxis([tri(60, 200, 10), tri(10, 10, 10)])).toBe('y');
    expect(longestAxis([tri(10, 60, 300)])).toBe('z');
    expect(longestAxis([])).toBe('x');
  });
});
