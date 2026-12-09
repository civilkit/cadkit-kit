import { describe, it, expect } from 'vitest';
import { DEFAULT_WIRE, defaultWireDiameter, helixData, helixEnd, helixShape, nextIds, normalPlane, wireOps, wireWarnings, type HelixData, type V3 } from './helixWire';

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const frame = { o: [0, 0, 0] as V3, x: [1, 0, 0] as V3, y: [0, 0, -1] as V3, z: [0, 1, 0] as V3 };   // the Top plane: Y up
const feat = { definedBy: 'pitchRevs', pitch: 6, revolutions: 5, startAngle: 0, leftHand: false };

describe('helix data and its ends', () => {
  it('rebuilds the kernel helix: origin at the circle centre, axis the sketch normal, y by the hand', () => {
    const r = helixData(feat, frame, [2, 3], 10)!, l = helixData({ ...feat, leftHand: true }, frame, [2, 3], 10)!;
    expect(r.o).toEqual([2, 0, -3]); expect(r.a).toEqual([0, 1, 0]); expect(r.x).toEqual([1, 0, 0]);
    expect(r.y).toEqual([0, 0, -1]); expect(l.y).toEqual([-0, -0, 1]);
    expect(r.k).toBeCloseTo(6 / (2 * Math.PI), 12); expect(r.angle).toBeCloseTo(10 * Math.PI, 12);
    expect(helixData({ ...feat, reverse: true }, frame, [0, 0], 10)!.a).toEqual([-0, -1, -0]);
    const s = helixData({ ...feat, startAngle: 90 }, frame, [0, 0], 10)!;
    expect(s.x[0]).toBeCloseTo(0, 12); expect(s.x[2]).toBeCloseTo(-1, 12);
  });
  it('end points and tangents, both hands, both ends', () => {
    for (const left of [false, true]) {
      const h = helixData({ ...feat, leftHand: left }, frame, [0, 0], 10)!;
      const s = helixEnd(h, false), e = helixEnd(h, true);
      expect(s.point).toEqual([10, 0, 0]);
      expect(e.point[1]).toBeCloseTo(30, 9);                       // 5 turns of pitch 6
      expect(e.point[0]).toBeCloseTo(10, 9); expect(e.point[2]).toBeCloseTo(0, 9);   // a whole number of turns comes back to the start side
      const lead = Math.hypot(2 * Math.PI * 10, 6);
      for (const t of [s.tangent, e.tangent]) {
        expect(Math.hypot(...t)).toBeCloseTo(1, 12);
        expect(t[1]).toBeCloseTo(6 / lead, 9);                      // rises with the pitch whichever the hand
        expect(Math.abs(t[2])).toBeCloseTo((2 * Math.PI * 10) / lead, 9);
      }
      expect(s.tangent[2]).toBeCloseTo(left ? 1 * (2 * Math.PI * 10) / lead : -(2 * Math.PI * 10) / lead, 9);   // the hand turns the other way round
    }
  });
  it('a half turn ends on the far side', () => {
    const h = helixData({ ...feat, revolutions: 0.5 }, frame, [0, 0], 10)!;
    const e = helixEnd(h, true);
    expect(e.point[0]).toBeCloseTo(-10, 9); expect(e.point[1]).toBeCloseTo(3, 9);
  });
  it('the normal plane is square to the tangent, passes through the end and keeps x radial', () => {
    for (const left of [false, true]) for (const end of [false, true]) {
      const h = helixData({ ...feat, leftHand: left, revolutions: 3.3 }, frame, [1, 2], 8)!;
      const p = normalPlane(h, end), e = helixEnd(h, end);
      expect(p.origin).toEqual(e.point);
      const z = [p.xDir[1] * p.yDir[2] - p.xDir[2] * p.yDir[1], p.xDir[2] * p.yDir[0] - p.xDir[0] * p.yDir[2], p.xDir[0] * p.yDir[1] - p.xDir[1] * p.yDir[0]] as V3;
      expect(z[0]).toBeCloseTo(e.tangent[0], 9); expect(z[1]).toBeCloseTo(e.tangent[1], 9); expect(z[2]).toBeCloseTo(e.tangent[2], 9);
      expect(dot(p.xDir, e.tangent)).toBeCloseTo(0, 9);
    }
  });
  it('shape from the three ways to define a helix; an expression gives none', () => {
    expect(helixShape({ definedBy: 'pitchRevs', pitch: 4, revolutions: 5 }, 3)).toEqual({ pitch: 4, radius: 3, revolutions: 5, height: 20 });
    expect(helixShape({ definedBy: 'heightRevs', height: 30, revolutions: 5 }, 3)).toEqual({ pitch: 6, radius: 3, revolutions: 5, height: 30 });
    expect(helixShape({ definedBy: 'heightPitch', height: 30, pitch: 5 }, 3)).toEqual({ pitch: 5, radius: 3, revolutions: 6, height: 30 });
    expect(helixShape({ definedBy: 'pitchRevs', pitch: 'p', revolutions: 5 }, 3)).toBeNull();
    expect(helixShape({ pitch: 4, revolutions: 5 }, null)).toBeNull();
  });
});

describe('wire diameter and warnings', () => {
  it('defaults to about 40 percent of the pitch, never above the helix radius', () => {
    expect(defaultWireDiameter(6, 10)).toBeCloseTo(2.4, 9);
    expect(defaultWireDiameter(20, 3)).toBe(3);
    expect(defaultWireDiameter(1, 10)).toBeCloseTo(0.4, 9);
  });
  it('warns when the wire touches the next coil or is thicker than the helix radius', () => {
    expect(wireWarnings(2.4, 6, 10)).toEqual([]);
    expect(wireWarnings(6, 6, 10)).toEqual(['touch']);
    expect(wireWarnings(7, 6, 10)).toEqual(['touch']);
    expect(wireWarnings(11, 20, 10)).toEqual(['radius']);
    expect(wireWarnings(12, 6, 10)).toEqual(['touch', 'radius']);
  });
});

describe('the ops emitted', () => {
  const h: HelixData = helixData(feat, frame, [0, 0], 10)!;
  const plane = normalPlane(h, true);
  const ids = { plane: 'F7', sketch: 'F8', sweep: 'F9' }, names = { plane: 'Wire plane', sketch: 'Wire profile', sweep: 'Spring' };
  const feats = (o: object, withPlane = true) => wireOps({ ...DEFAULT_WIRE, on: true, ...o }, 'F2', 2.4, withPlane ? plane : null, ids, names).map((x) => (x as unknown as { feature: Record<string, unknown> }).feature);
  it('a round solid spring is one pipe along the helix, as a new body by default', () => {
    expect(feats({})).toEqual([{ type: 'pipe', id: 'F9', name: 'Spring', op: 'newBody', path: { kind: 'curve', id: 'F2' }, radius: 1.2 }]);
    expect((feats({ body: 'join' })[0] as { op: string }).op).toBe('add');
  });
  it('a hexagon solid spring: plane, sketch on it, then a sweep along the helix curve', () => {
    const f = feats({ profile: 'polygon' });
    expect(f.map((x) => x.type)).toEqual(['plane', 'sketch', 'sweep']);
    expect(f[0]).toMatchObject({ mode: 'frame', origin: plane.origin });
    expect(f[1]).toMatchObject({ plane: { kind: 'feature', id: 'F7' } });
    expect((f[1] as { entities: unknown[] }).entities).toHaveLength(6);
    expect(f[2]).toMatchObject({ sketch: 'F8', path: { kind: 'curve', id: 'F2' }, op: 'newBody' });
  });
  it('profile only: the plane and the profile sketch, no sweep and no pipe', () => {
    expect(feats({ result: 'profile' }).map((x) => x.type)).toEqual(['plane', 'sketch']);
    expect((feats({ result: 'profile' })[1] as { entities: Array<{ type: string; r: number }> }).entities[0]).toMatchObject({ type: 'circle', r: 1.2 });
  });
  it('unused ids follow the highest F number', () => {
    expect(nextIds([{ id: 'F1' }, { id: 'F5' }, { id: 'c6_F9' }], 3)).toEqual(['F6', 'F7', 'F8']);
    expect(DEFAULT_WIRE).toMatchObject({ on: false, profile: 'circle', at: 'end', result: 'solid', body: 'new' });
  });
});
