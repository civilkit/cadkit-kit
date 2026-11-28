import { describe, expect, it } from 'vitest';
import { planNutPocket, nutPocketScript } from './nutPocket';
import { planHole, defaultParams, type FastenParams } from './fasten';
import type { FastenHole } from './fastenHole';

const hole = (over: Partial<FastenHole> = {}): FastenHole => ({
  face: 'F4.S.h1', diameter: 5.5, kind: 'plain', out: [0, 0, 1], mouth: [20, 15, 12], seat: [20, 15, 12], exit: [20, 15, 0], through: true, thickness: 12, grip: 12, seatDepth: 0,
  recessDiameter: null, openFace: 'P.C1', exitFace: 'P.C0', bothOpen: false, farRecess: false, ...over,
});

describe('planNutPocket', () => {
  it('cuts an M5 hex pocket from the far face: across flats + clearance, nut thickness + extra, against the outward normal', () => {
    const r = planNutPocket(hole(), 'M5');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.flats).toBeCloseTo(8.3, 6);
    expect(r.plan.depth).toBeCloseTo(5.1, 6);
    expect(r.plan.normal).toEqual([0, 0, -1]);   // out of the material at the far (bottom) face
    expect(r.plan.origin).toEqual([20, 15, 0]);
    expect(r.plan.polygon).toHaveLength(6);
    const R = 8.3 / Math.sqrt(3);
    for (const [x, y] of r.plan.polygon) expect(Math.hypot(x, y)).toBeCloseTo(R, 3);
    expect(Math.abs(r.plan.xdir[0] * r.plan.normal[0] + r.plan.xdir[1] * r.plan.normal[1] + r.plan.xdir[2] * r.plan.normal[2])).toBeLessThan(1e-9);
  });
  it('refuses a blind hole, a far recess, an unknown size, and a part too thin to keep a floor', () => {
    expect(planNutPocket(hole({ through: false, exit: null }), 'M5')).toEqual({ ok: false, issue: 'blind' });
    expect(planNutPocket(hole({ farRecess: true }), 'M5')).toEqual({ ok: false, issue: 'farRecess' });
    expect(planNutPocket(hole(), 'M99')).toEqual({ ok: false, issue: 'size' });
    expect(planNutPocket(hole({ thickness: 6 }), 'M5')).toEqual({ ok: false, issue: 'thin' });
  });
  it('the script is one sketch and cut per plan', () => {
    const r = planNutPocket(hole(), 'M5');
    if (!r.ok) throw new Error('plan');
    const code = nutPocketScript([r.plan, r.plan]);
    expect(code.match(/\.cut\(5\.1\)/g)).toHaveLength(2);
    expect(code).toContain('part("Nut pocket")');
  });
});

describe('the nut in a pocket', () => {
  const base = (h: FastenHole, over: Partial<FastenParams> = {}): FastenParams => ({ ...defaultParams(h), nut: true, ...over });
  it('lies inside the part with its far face on the exit, and drops the washer under it', () => {
    const h = hole();
    const sunk = planHole(h, base(h, { washer: 'both', pocket: true }));
    const nut = sunk.parts.find((p) => p.role === 'nut')!;
    expect(nut.origin[2]).toBeCloseTo(4.7, 3);   // exit z 0, nut thickness 4.7 back into the part (toward +z)
    expect(sunk.parts.some((p) => p.role === 'washerNut')).toBe(false);
  });
  it('is an issue when the part is too thin', () => {
    const h = hole({ thickness: 6, grip: 6 });
    expect(planHole(h, base(h, { pocket: true })).issues[0]?.code).toBe('pocketThin');
  });
});
