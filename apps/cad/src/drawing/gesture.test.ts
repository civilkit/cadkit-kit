import { describe, expect, it } from 'vitest';
import { hitTolMm, isDoubleTap, MAX_K, MIN_K, pinchCam, zoomAbout } from './gesture';

const sheetAt = (c: { x: number; y: number; k: number }, p: { x: number; y: number }) => ({ x: (p.x - c.x) / c.k, y: (p.y - c.y) / c.k });

describe('pinchCam', () => {
  const start = { x: 20, y: 30, k: 1 };
  it('spreading the fingers zooms in and the sheet point under the midpoint stays under it', () => {
    const a0 = { x: 100, y: 200 }, b0 = { x: 200, y: 200 };
    const a1 = { x: 50, y: 200 }, b1 = { x: 250, y: 200 };
    const c = pinchCam(start, a0, b0, a1, b1);
    expect(c.k).toBeCloseTo(2);
    const before = sheetAt(start, { x: 150, y: 200 }), after = sheetAt(c, { x: 150, y: 200 });
    expect(after.x).toBeCloseTo(before.x); expect(after.y).toBeCloseTo(before.y);
  });
  it('moving both fingers together pans without changing the scale', () => {
    const c = pinchCam(start, { x: 100, y: 100 }, { x: 200, y: 100 }, { x: 130, y: 90 }, { x: 230, y: 90 });
    expect(c.k).toBeCloseTo(1);
    expect(c.x).toBeCloseTo(50); expect(c.y).toBeCloseTo(20);
  });
  it('the scale is clamped', () => {
    expect(pinchCam(start, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }, { x: 1000, y: 0 }).k).toBe(MAX_K);
    expect(pinchCam(start, { x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }).k).toBe(MIN_K);
  });
  it('two fingers on one spot do not divide by zero', () => {
    const c = pinchCam(start, { x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 });
    expect(Number.isFinite(c.k) && Number.isFinite(c.x)).toBe(true);
  });
});

describe('zoomAbout and isDoubleTap', () => {
  it('keeps the point under the pointer', () => {
    const c0 = { x: 10, y: 10, k: 1.5 };
    const c = zoomAbout(c0, 2, 120, 80);
    const a = sheetAt(c0, { x: 120, y: 80 }), b = sheetAt(c, { x: 120, y: 80 });
    expect(b.x).toBeCloseTo(a.x); expect(b.y).toBeCloseTo(a.y);
    expect(c.k).toBeCloseTo(3);
  });
  it('a double tap is close in time and place', () => {
    const p = { t: 1000, x: 100, y: 100 };
    expect(isDoubleTap(p, { t: 1200, x: 110, y: 105 })).toBe(true);
    expect(isDoubleTap(p, { t: 1500, x: 100, y: 100 })).toBe(false);
    expect(isDoubleTap(p, { t: 1100, x: 200, y: 100 })).toBe(false);
    expect(isDoubleTap(null, { t: 1100, x: 0, y: 0 })).toBe(false);
  });
});

describe('hitTolMm', () => {
  const PX = 3.7795, A3: [number, number] = [420, 297];
  it('a finger reaches further than a mouse on a sheet that fills the screen', () => {
    expect(hitTolMm('touch', A3, 1, PX) * PX).toBeCloseTo(10);
    expect(hitTolMm('mouse', A3, 1, PX) * PX).toBeCloseTo(8);
  });
  it('on a thumbnail sheet the reach shrinks with it: a tap never covers most of the sheet', () => {
    const k = 90 / (297 * PX);   // the shorter side is 90 px on screen
    expect(hitTolMm('touch', A3, k, PX) * PX * k).toBeLessThan(3);
    expect(hitTolMm('touch', A3, k, PX)).toBeLessThan(297 * 0.05);
  });
});
