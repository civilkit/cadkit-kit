// Sketches put on a face of the body: flat on it, above it, leaning to it, and taken off again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import type { Stand } from './attach';
import type { Feat } from './ctx';
import { type V3, cross, dot, unit } from './fcdoc';
import { followTools } from './follow';
import { ordered, type BodyPlan } from './plan';
import type { FcImport } from './import';
import type { FcKernel } from './stored';

const rect = (id: string, plane: unknown, x0: number, y0: number, x1: number, y1: number): Feat => {
  const p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  return { type: 'sketch', id, plane, points: p.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: p.map((_, i) => ({ type: 'line', id: `e${i}`, p1: `p${i}`, p2: `p${(i + 1) % 4}` })), constraints: [{ id: 'k1', type: 'horizontal', refs: ['e0'] }, { id: 'k2', type: 'vertical', refs: ['e1'] }, { id: 'k3', type: 'hdist', refs: ['p0', 'p1'], value: Math.abs(x1 - x0) }] };
};
const extrude = (id: string, sketch: string, depth: number, op = 'add'): Feat => ({ type: 'extrude', id, op, sketch, end: 'blind', depth });

describe('sketches that follow a face', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const part = (features: Feat[]) => ({ format: 'ck-part', version: 1, name: 'x', features, seq: 90, bodyRules: 2 }) as unknown as FcImport['part'];
  const volume = async (features: Feat[]) => {
    const r = await k.request({ type: 'regen', tag: 'q', part: part(features) } as never);
    expect((r.result as { errors: unknown[] }).errors).toEqual([]);
    return ((await k.request({ type: 'massProps', tag: 'q' } as never)).result as { volume: number }).volume;
  };
  const tools = () => { let n = 50; return followTools({ kernel: k, part: async (f) => part(f), nextId: () => `F${n++}` }); };
  /** a block of 40 x 30 x 10 on z = 0 */
  const block = () => [rect('F1', { kind: 'std', id: 'front' }, 0, 0, 40, 30), extrude('F2', 'F1', 10)];
  const front = (h: number): Stand['fr'] => ({ o: [0, 0, h], u: [1, 0, 0], v: [0, 1, 0], z: [0, 0, 1], n: [0, 0, 1], flipSame: true });
  const top: Pick<Stand, 'normal' | 'at' | 'rim'> = { normal: [0, 0, 1], at: [20, 15, 10], rim: [[0, 0, 10], [40, 0, 10], [40, 30, 10], [0, 30, 10], [20, 0, 10], [0, 15, 10]] };

  for (const h of [10, 14]) it(`flat at ${h}: a thicker block lifts it, and it can be taken off again`, async () => {
    const plane: Feat = { type: 'plane', id: 'F3', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: h };
    const feats = [...block(), plane, rect('F4', { kind: 'feature', id: 'F3' }, 5, 5, 15, 12), { ...extrude('F5', 'F4', 6), end: 'blind' }], was = structuredClone(feats), v = await volume(feats.slice(0, 4).concat(extrude('F5', 'F4', 6)));
    const t = tools(), a = await t.attach(feats, [], { sketch: 'F4', obj: 'Pad', sub: 'Face6', fr: front(h), ...top, plane: 'F3' }, [{ upTo: 3 }], 'Pad');
    expect(typeof a).toBe('object');
    expect(await volume(feats)).toBeCloseTo(v, 6);
    expect(feats.some((f) => f.type === 'plane')).toBe(h !== 10);
    (feats[1] as { depth: number }).depth = 25;
    expect(await volume(feats)).toBeCloseTo(v + 40 * 30 * 15, 4);
    (feats[1] as { depth: number }).depth = 10;
    t.detach(feats, [], a as Exclude<typeof a, string>);
    expect(feats).toEqual(was);
  }, 60000);

  it('leaning to the side it is attached to: it goes with that side', async () => {
    // drawn on a plane that rises 30 degrees from the side x = 40, along y
    const s = Math.sin(Math.PI / 6), c = Math.cos(Math.PI / 6), u: V3 = [0, 1, 0], v: V3 = [s, 0, c], z = unit(cross(u, v))!, o: V3 = [40, 0, 0];
    const feats = [...block(), { type: 'plane', id: 'F3', mode: 'frame', origin: o, xDir: u, yDir: v } as Feat, rect('F4', { kind: 'feature', id: 'F3' }, 5, 2, 15, 6), { ...extrude('F5', 'F4', 3, 'newBody'), body: 'Rib' }];
    const middle = async () => { await k.request({ type: 'regen', tag: 'q', part: part(feats) } as never); return ((await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)).result as { bodies: Array<{ com: number[]; volume: number }> }).bodies.find((b) => Math.abs(b.volume - 120) < 1e-6)!.com; };
    const before = await middle(), side: Pick<Stand, 'normal' | 'at' | 'rim'> = { normal: [1, 0, 0], at: [40, 15, 5], rim: [[40, 0, 0], [40, 30, 0], [40, 30, 10], [40, 0, 10]] };
    const a = await tools().attach(feats, [], { sketch: 'F4', obj: 'Pad', sub: 'Face2', fr: { o, u, v, z, n: z, flipSame: true }, ...side, plane: 'F3' }, [{ upTo: 3 }], 'Pad');
    expect(typeof a).toBe('object');
    (await middle()).forEach((q, i) => expect(q).toBeCloseTo(before[i], 6));
    for (const p of (feats[0] as unknown as { points: Array<{ x: number }>; constraints: Array<{ value?: number }> }).points) if (p.x === 40) p.x = 55;
    (feats[0] as unknown as { constraints: Array<{ value?: number }> }).constraints[2].value = 55;
    (await middle()).forEach((q, i) => expect(q).toBeCloseTo(before[i] + (i ? 0 : 15), 6));
    expect(dot(z, z)).toBeCloseTo(1, 12);
  }, 60000);

  it('a face that is cut away just before is looked up after the step that made it; one that was never there is said', async () => {
    const cut = [{ type: 'plane', id: 'F8', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: 6 } as Feat, rect('F3', { kind: 'feature', id: 'F8' }, -5, -5, 45, 35), { ...extrude('F4', 'F3', 30, 'cut'), flip: true }];
    const make = () => [...block(), ...cut.map((f) => structuredClone(f)), { type: 'plane', id: 'F5', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: 10 } as Feat, rect('F6', { kind: 'feature', id: 'F5' }, 5, 5, 15, 12), { ...extrude('F7', 'F6', 4, 'newBody'), body: 'Top' }];
    const stand: Stand = { sketch: 'F6', obj: 'Pad', sub: 'Face6', fr: front(10), ...top, plane: 'F5' }, feats = make();
    expect(await volume(feats.slice(0, 5))).toBeCloseTo(40 * 30 * 6, 6);
    expect(await tools().attach(make(), [], { ...stand, at: [20, 15, 11], rim: top.rim.map(([x, y]) => [x, y, 11] as V3), fr: front(11) }, [{ upTo: 6 }, { upTo: 2 }], 'Pad')).toBe('Face6 of Pad is not a face of the body here');
    expect(await tools().attach(feats, [], stand, [{ upTo: 6 }, { upTo: 2 }], 'Pad')).toMatchObject({ sketch: 'F6' });
    expect(feats[2]).toMatchObject({ mode: 'offset', offset: 0, base: { kind: 'face' } });
  }, 60000);
});

describe('the order of the bodies', () => {
  const plan = (of: Record<string, string>): BodyPlan => ({ bodyOf: new Map(Object.entries(of)), beside: new Map(), names: new Map(), face: new Map(), more: new Map(), other: new Map() });
  const s = (fc: string, body: string, ...features: string[]) => ({ fc, body, features });
  it('a body comes before the one with a sketch on its face, with the bodies that go into it', () => {
    const steps = [s('A', 'a', 'F2'), s('T', 't', 'F4'), s('B', 'b', 'F6'), s('J', 'b', 'F7')], feats: Feat[] = [{ type: 'extrude', id: 'F2', sketch: 'F1' }, { type: 'extrude', id: 'F4' }, { type: 'extrude', id: 'F6' }, { type: 'combine', id: 'F7' }];
    const p = plan({ F2: 'a', F4: 't', F6: 'b', F7: 'b', 'F7.tool': 't' });
    steps[0].features.unshift('F1');
    expect(ordered(p, feats, steps, []).map((x) => x.fc)).toEqual(['A', 'T', 'B', 'J']);
    expect(ordered(p, feats, steps, [{ sketch: 'F1', obj: 'B' }]).map((x) => x.fc)).toEqual(['T', 'B', 'J', 'A']);
  });
  it('two bodies that stand on each other stay as they are', () => {
    const steps = [s('A', 'a', 'F1', 'F2'), s('B', 'b', 'F4')], feats: Feat[] = [{ type: 'sketch', id: 'F1' }, { type: 'extrude', id: 'F2', sketch: 'F1' }, { type: 'extrude', id: 'F4', sketch: 'F1' }];
    expect(ordered(plan({ F1: 'a', F2: 'a', F4: 'b' }), feats, steps, [{ sketch: 'F1', obj: 'B' }]).map((x) => x.fc)).toEqual(['A', 'B']);
  });
});
