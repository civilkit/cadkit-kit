import { describe, it, expect } from 'vitest';
import { pressRequest, pressPeak, pressCurve, pickedPoint, type Joints, type Press } from './model';

const joints: Joints = {
  bodies: [{ name: 'F2', components: ['F2'], origin: [0, 0, 0] }, { name: 'F3+F4', components: ['F3', 'F4'], origin: [10, 0, 0] }],
  joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F8' }, { type: 'slider', a: 1, b: null, at: [10, 0, 5], axis: [0, 0, 2], mate: 'F9' }],
  unmapped: [],
};
const press: Press = { joint: 'F8', from: -10, to: 20, weight: { component: 'F4', at: [1, 2, 3], kg: 10 } };

describe('the request for a press', () => {
  it('drives the chosen hinge over its range and hangs the weight on the body that holds the part', () => {
    const q = pressRequest(joints, press, 'z');
    if (!q.ok) throw new Error(q.why);
    expect(q.request.joints).toHaveLength(3);
    expect(q.request.joints[2]).toEqual({ type: 'drive', joint: 0 });
    expect(q.request.sweep).toEqual([{ joint: 2, from: -10, to: 20 }]);
    expect(q.request.loads[0]).toMatchObject({ body: 1, at: [1, 2, 3] });
    expect(q.request.loads[0]!.force[2]).toBeCloseTo(-98.0665);
    expect(q.request.bodies.map((b) => b.mass)).toEqual([0, 0]);
  });
  it('drives a slider by the position of its point along the axis', () => {
    const q = pressRequest(joints, { ...press, joint: 'F9', from: 0, to: 30 }, 'y');
    if (!q.ok) throw new Error(q.why);
    expect(q.request.joints[2]).toEqual({ type: 'drive', body: 1, at: [10, 0, 5], dir: [0, 0, 1] });
    expect(q.request.sweep).toEqual([{ joint: 2, from: 5, to: 35 }]);
    expect(q.request.loads[0]!.force[1]).toBeCloseTo(-98.0665);
  });
  it('says what is missing', () => {
    expect(pressRequest(joints, { ...press, joint: 'F1' }, 'z')).toEqual({ ok: false, why: 'noJoint' });
    expect(pressRequest(joints, { ...press, weight: undefined }, 'z')).toEqual({ ok: false, why: 'noWeight' });
    expect(pressRequest(joints, { ...press, weight: { ...press.weight!, component: 'F1' } }, 'z')).toEqual({ ok: false, why: 'weightOnGround' });
    expect(pressRequest(joints, { ...press, to: -10 }, 'z')).toEqual({ ok: false, why: 'noRange' });
  });
  it('the peak is the largest force either way, with its share of the weight', () => {
    const peak = pressPeak([{ x: 0, effort: 1, handle: 20 }, { x: 1, effort: 2, handle: -49.03325 }], press)!;
    expect([peak.value, peak.at, peak.unit]).toEqual([49.03325, 1, 'N']);
    expect(peak.share).toBeCloseTo(0.5);
    expect(pressPeak([{ x: 0, effort: 5000 }], press)).toEqual({ value: 5, at: 0, unit: 'Nm', share: null });
    expect(pressPeak([], press)).toBeNull();
  });
});

/** Frames of the two-body fixture: body 1 carries the weight and handle; `x(i)` is how far it has slid. */
const slid = (x: (i: number) => number, determined: boolean[] = [true, true]) => ({ error: null, frames: Array.from({ length: 41 }, (_, i) => ({ balanced: true, determined: false,
  bodies: [{ pos: [0, 0, 0], rot: [1, 0, 0, 0], determined: determined[0] }, { pos: [10 + x(i), 0, 0], rot: [1, 0, 0, 0], determined: determined[1] }],
  joints: [{}, {}, { effort: 100 }] })) }) as never;
const onSlider: Press = { joint: 'F9', from: 0, to: 40, weight: { component: 'F4', at: [0, 0, 0], kg: 10 }, handle: { component: 'F3', at: [10, 0, 0] } };

describe('answers that must not be shown as numbers', () => {
  it('a body left free where the force is read gives no point; a free body elsewhere does not matter', () => {
    expect(pressCurve(joints, onSlider, slid((i) => i, [true, false]))).toEqual([]);
    expect(pressCurve(joints, onSlider, slid((i) => i, [false, true]))).toHaveLength(41);
  });
  it('the force at the handle has a direction: along the path, towards the effort', () => {
    const p = pressCurve(joints, onSlider, slid((i) => i))[20]!;
    expect(p.handle).toBeCloseTo(100);
    expect(p.dir).toEqual([1, 0, 0]);
  });
  it('a dead centre is a gap with no limit, not zero and not a number that depends on the sampling', () => {
    const points = pressCurve(joints, onSlider, slid((i) => 20 - Math.abs(i - 20)));
    expect(points[20]).toMatchObject({ dead: true });
    expect(points[20]!.handle).toBeUndefined();
    expect(pressPeak(points, onSlider, true)).toMatchObject({ value: Infinity, at: 20, unit: 'N' });
  });
  it('a mass of nothing says so', () => {
    expect(pressRequest(joints, { ...onSlider, weight: { ...onSlider.weight!, kg: 0 } }, 'z')).toEqual({ ok: false, why: 'noMass' });
  });
  it('a picked face gives the point clicked, a picked corner the corner', () => {
    expect(pickedPoint('F2.top', [1, 2, 3], [4, 5, 6])).toEqual([4, 5, 6]);
    expect(pickedPoint('F2.top', [1, 2, 3], null)).toEqual([1, 2, 3]);
    expect(pickedPoint('v:1,2,3', [1, 2, 3], [4, 5, 6])).toEqual([1, 2, 3]);
  });
});

describe('a dead centre at an end of the range', () => {
  // the handle stands still at one end, where there is no frame beyond to see it turn back
  for (const [name, x, at] of [['first', (i: number) => i * i * 0.01, 0], ['last', (i: number) => (40 - i) * (40 - i) * 0.01, 40]] as const) {
    it(`is found at the ${name} frame, and nowhere else`, () => {
      const points = pressCurve(joints, onSlider, slid(x));
      expect(points.filter((p) => p.dead).map((p) => p.x)).toEqual([at]);
      expect(pressPeak(points, onSlider, true)!.value).toBe(Infinity);
    });
  }
  it('is not seen in a handle that moves evenly to the ends', () => {
    expect(pressCurve(joints, onSlider, slid((i) => i)).some((p) => p.dead)).toBe(false);
  });
});
describe('a dead centre less than half a step inside an end of the range', () => {
  for (const [name, x, at] of [['first', (i: number) => (i - 0.3) ** 2 * 0.01, 0], ['last', (i: number) => (39.7 - i) ** 2 * 0.01, 40]] as const) {
    it(`marks the ${name} frame`, () => {
      expect(pressCurve(joints, onSlider, slid(x)).filter((p) => p.dead).map((p) => p.x)).toEqual([at]);
    });
  }
});
