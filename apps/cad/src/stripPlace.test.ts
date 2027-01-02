import { describe, it, expect } from 'vitest';
import { clearOf, stripPlace, STRIP_GAP } from './SelectionStrip';

const bounds = { left: 0, top: 0, right: 1000, bottom: 800 };
const size = { w: 300, h: 34 };
const usual = stripPlace(400, 300, size.w, size.h, bounds);
/** a handle drawn as an upright bar of the given extent at x 390..410 */
const bar = (top: number, bottom: number) => (left: number, y: number, w: number, h: number) => left <= 410 && left + w >= 390 && y <= bottom && y + h >= top;

describe('the tool strip and the drag handles', () => {
  it('stays where it is when it covers none', () => {
    expect(clearOf(usual, size, { x: 400, y: 300 }, bounds, () => false)).toEqual(usual);
    expect(clearOf(usual, size, { x: 400, y: 300 }, bounds, bar(100, 200))).toEqual(usual);
  });
  it('goes above the pick when a handle is below it', () => {
    expect(clearOf(usual, size, { x: 400, y: 300 }, bounds, bar(300, 380))).toEqual({ left: usual.left, top: 300 - STRIP_GAP - 34 });
  });
  it('goes further down when there are handles both above and below', () => {
    const p = clearOf(usual, size, { x: 400, y: 300 }, bounds, bar(230, 360));
    expect(p.top).toBeGreaterThan(360);
  });
  it('steps sideways when a handle takes every height at its usual place', () => {
    const post = (left: number, _y: number, w: number) => left <= 410 && left + w >= 390;
    const p = clearOf(usual, size, { x: 400, y: 300 }, bounds, post);
    expect(post(p.left, p.top, size.w)).toBe(false);
    expect(p.left).toBeGreaterThanOrEqual(bounds.left + 8);
    expect(p.left + size.w).toBeLessThanOrEqual(bounds.right - 8);
  });
  it('stays put when there is nowhere clear', () => {
    expect(clearOf(usual, size, { x: 400, y: 300 }, bounds, () => true)).toEqual(usual);
  });
});

describe('a crowded short screen: none of the usual spots is clear', () => {
  const size = { w: 429, h: 33 }, pick = { x: 730, y: 380 }, bounds = { left: 0, top: 155, right: 1280, bottom: 535 };
  // the only room is right of the arrows at x 812, above the selection card at y 455
  const covered = (l: number, t: number, w: number, h: number) => !(l >= 820 && t >= 360 && t + h <= 455 && l + w <= bounds.right);
  it('finds the nearest clear spot instead of lying on the handles', () => {
    const at = { left: 706, top: 398 }, to = clearOf(at, size, pick, bounds, covered);
    expect(covered(to.left, to.top, size.w, size.h)).toBe(false);
    expect(Math.abs(to.top - at.top)).toBeLessThanOrEqual(40);
    expect(to.left - at.left).toBeLessThanOrEqual(150);
  });
  it('stays put when there is no room anywhere', () => {
    const at = { left: 706, top: 398 };
    expect(clearOf(at, size, pick, bounds, () => true)).toBe(at);
  });
});
