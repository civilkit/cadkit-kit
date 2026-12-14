import { describe, expect, it } from 'vitest';
import { enterFitPatch, extentOf, fitHex, fitPatch, isFit, suggestFit } from './cellGridFit';

describe('fitHex', () => {
  it('fits 10 x 5 staggered hexagons on an 80 x 50 plate with a 2 mm rim (size 6.36, wall 2.44 before the safety shave)', () => {
    const r = fitHex(80, 50, 2, 10, 5, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fit.size).toBeCloseTo(6.354, 2);
    expect(r.fit.web).toBeCloseTo(2.454, 2);
    // the rim is at least the asked 2 mm at the sides and top and bottom, and within 0.05 mm of it
    expect(r.fit.rimX).toBeGreaterThanOrEqual(2);
    expect(r.fit.rimY).toBeGreaterThanOrEqual(2);
    expect(r.fit.rimX - 2).toBeLessThan(0.05);
    expect(r.fit.rimY - 2).toBeLessThan(0.05);
    expect(r.fat).toBe(false);
  });
  it('gives back the size and wall a grid was made from, staggered and not', () => {
    for (const stagger of [true, false]) {
      const [ex, ey] = extentOf(5, 2, 8, 6, stagger);
      const r = fitHex(ex + 6, ey + 6, 3, 8, 6, stagger);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.fit.size).toBeCloseTo(5 - 0.01, 3);
      expect(r.fit.web).toBeCloseTo(2 + 0.01, 3);
      const [fx, fy] = extentOf(r.fit.size, r.fit.web, 8, 6, stagger);
      expect(fx).toBeLessThanOrEqual(ex + 1e-9);
      expect(fy).toBeLessThanOrEqual(ey + 1e-9);
    }
  });
  it('a grid whose rows are far apart for its columns has no fit when the cells are not staggered', () => {
    expect(fitHex(84, 54, 3, 8, 4, false)).toEqual({ ok: false, problem: 'noFit' });
  });
  it('refuses what cannot fit, with the reason', () => {
    expect(fitHex(80, 50, 30, 10, 5, true)).toEqual({ ok: false, problem: 'rim' });
    expect(fitHex(80, 50, 2, 0, 5, true)).toEqual({ ok: false, problem: 'counts' });
    expect(fitHex(800, 500, 2, 40, 40, true)).toEqual({ ok: false, problem: 'tooMany' });
    expect(fitHex(80, 50, 2, 10, 2, true)).toMatchObject({ ok: false });   // a wall that would be negative
    expect(fitHex(20, 20, 2, 30, 30, true)).toMatchObject({ ok: false });
  });
  it('rim 3 with the same counts gives walls fatter than the cells and says so', () => {
    const r = fitHex(80, 50, 3, 10, 5, true);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.fat).toBe(true);
  });
});

describe('suggestFit', () => {
  it('lists counts near the wanted size whose wall is a sensible fraction of the cell', () => {
    const s = suggestFit(80, 50, 2, true, 6.4);
    expect(s.length).toBeGreaterThan(0);
    for (const x of s) expect(x.web).toBeGreaterThanOrEqual(0.12 * x.size);
    expect(Math.abs(s[0].size - 6.4)).toBeLessThan(1);
  });
});

describe('Fit mode on a feature', () => {
  it('is recognised by an area with counts, and works out size and web from them', () => {
    const eff = { shape: 'hex', stagger: true, margin: 2, rows: 5, columns: 10, area: { width: 80, height: 50, offset: [0, 0] } };
    expect(isFit(eff)).toBe(true);
    expect(isFit({ ...eff, area: null })).toBe(false);
    const f = fitPatch(eff);
    expect('patch' in f && f.patch.size).toBeCloseTo(6.354, 2);
  });
  it('switching a grid to Fit keeps what the grid takes now', () => {
    const p = enterFitPatch({ shape: 'hex', size: 6, web: 2, stagger: true, margin: 3, rows: 4, columns: 6 });
    const a = p.area as { width: number; height: number };
    const [ex, ey] = extentOf(6, 2, 6, 4, true);
    expect(a.width).toBeCloseTo(ex + 6, 2);
    expect(a.height).toBeCloseTo(ey + 6, 2);
    expect(p.rows).toBe(4);
    expect(p.columns).toBe(6);
    expect(Number(p.size)).toBeCloseTo(6, 1);
    expect(Number(p.web)).toBeCloseTo(2, 1);
  });
});

import { buildSeconds } from './cellGrid';
describe('how long a grid takes to build', () => {
  it('says nothing for a quick grid and the measured time for a slow one', () => {
    expect(buildSeconds(50)).toBeNull();
    expect(buildSeconds(100)).toBe(3);
    expect(buildSeconds(400)).toBe(12);
    expect(buildSeconds(1000)).toBe(30);
    expect(buildSeconds(undefined)).toBeNull();
  });
});

import { cellArea, openPercent } from './cellGrid';
describe('the open area of a grid', () => {
  it('circle, hex, rect and slot cell areas', () => {
    expect(cellArea('circle', 4, 4)).toBeCloseTo(Math.PI * 4, 6);
    expect(cellArea('hex', 10, 10)).toBeCloseTo(Math.sqrt(3) / 2 * 100, 6);
    expect(cellArea('rect', 3, 5)).toBe(15);
    expect(cellArea('slot', 10, 4)).toBeCloseTo(6 * 4 + Math.PI * 4, 6);
    expect(cellArea('star', 4, 4)).toBe(0);
  });
  it('uses the kernel pitch when there is one, else works it out from the wall', () => {
    const eff = { shape: 'circle', size: 4, web: 4 };
    expect(openPercent(eff, null)).toBeCloseTo(Math.PI * 4 / 64 * 100, 6);
    expect(openPercent(eff, { cells: 1, columns: 1, rows: 1, shape: 'circle', surface: 'plane', pitch: [10, 10] })).toBeCloseTo(Math.PI * 4 / 100 * 100, 6);
    expect(openPercent({ shape: 'circle', size: 4, pitch: [8, 5] }, null)).toBeCloseTo(Math.PI * 4 / 40 * 100, 6);
  });
  it('a honeycomb of touching-wall hexagons is mostly open, and a bad size says nothing', () => {
    const p = openPercent({ shape: 'hex', size: 10, web: 1, stagger: true }, null)!;
    expect(p).toBeGreaterThan(70); expect(p).toBeLessThan(100);
    expect(openPercent({ shape: 'hex', size: 0 }, null)).toBeNull();
  });
});
