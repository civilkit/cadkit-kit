import { describe, expect, it } from 'vitest';
import { restRegionTarget } from './restRegion';
import { planeHidden } from '@kit/viewport';

const P = (id: string, x: number, y: number) => ({ id, x, y });
const L = (id: string, a: string, b: string) => ({ id, type: 'line', p1: a, p2: b });
const rect = (k: string, x0: number, y0: number, w: number, h: number) => ({
  points: [P(k + 'a', x0, y0), P(k + 'b', x0 + w, y0), P(k + 'c', x0 + w, y0 + h), P(k + 'd', x0, y0 + h)],
  entities: [L(k + '1', k + 'a', k + 'b'), L(k + '2', k + 'b', k + 'c'), L(k + '3', k + 'c', k + 'd'), L(k + '4', k + 'd', k + 'a')],
});
const two = (() => { const a = rect('a', 0, 0, 30, 30), b = rect('b', 50, 0, 30, 30); return { id: 'F3', type: 'sketch', points: [...a.points, ...b.points], entities: [...a.entities, ...b.entities], constraints: [] }; })();
const one = { id: 'F1', type: 'sketch', ...rect('a', 0, 0, 30, 30), constraints: [] };

describe('click a sketch region to extrude it', () => {
  it('a click inside one of two squares takes only that square', () => {
    const r = restRegionTarget(two as never, null, 60, 10);
    expect(r?.regions).toHaveLength(1);
    expect(r?.entityIds.every((e) => e.startsWith('b'))).toBe(true);
  });
  it('a sketch with one shape: the whole sketch (no regions)', () => {
    expect(restRegionTarget(one as never, null, 10, 10)).toMatchObject({ regions: null });
  });
  it('outside every shape, or in a shape already used: nothing', () => {
    expect(restRegionTarget(two as never, null, 40, 10)).toBeNull();
    const firstId = restRegionTarget(two as never, null, 10, 10)!.regions![0];
    const secondId = restRegionTarget(two as never, null, 60, 10)!.regions![0];
    expect(restRegionTarget(two as never, [secondId], 10, 10)).toBeNull();
    expect(firstId).not.toBe(secondId);
  });
  it('a body in front of the sketch plane takes the click; one behind it does not', () => {
    const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as never;
    const o = [0, 0, 100], d = [0, 0, -1];   // the plane is 100 away
    expect(planeHidden(o, d, frame, 40)).toBe(true);
    expect(planeHidden(o, d, frame, 100)).toBe(false);   // a sketch lying on a face
    expect(planeHidden(o, d, frame, 150)).toBe(false);
    expect(planeHidden(o, d, frame, null)).toBe(false);
    expect(planeHidden(o, [0, 0, 1], frame, null)).toBe(true);   // the plane is behind the camera
  });
});
