// Bodies next to each other: what the copies of a pattern touch, and a body that was saved with another shape than its last step.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import type { Feat } from './ctx';
import type { FcImport, FcStep } from './import';
import { type FcKernel, isWhy, measurePart, type PartLike, type StoredShapes } from './stored';
import { verifySteps } from './verify';

const rect = (id: string, plane: unknown, x0: number, y0: number, x1: number, y1: number): Feat => {
  const p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  return { type: 'sketch', id, plane, points: p.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: p.map((_, i) => ({ type: 'line', id: `e${i}`, p1: `p${i}`, p2: `p${(i + 1) % 4}` })), constraints: [] };
};
const front = { kind: 'std', id: 'front' }, extrude = (id: string, sketch: string, depth: number, more: Feat = {}): Feat => ({ type: 'extrude', id, name: id, op: 'add', sketch, end: 'blind', depth, ...more });

describe('bodies next to each other', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const measured = async (part: unknown) => { const m = await measurePart(k, part as PartLike); return isWhy(m) ? m.why : { volume: m.volume, solids: m.solids }; };
  /** stored shapes that are known by their volumes only, each one solid when nothing else is said; put in the place of a body it is a ball of that volume */
  const known = (v: Record<string, number>, solids: Record<string, number> = {}) => {
    const same = async (part: PartLike, files: string[], bodies?: string[]) => {
      const m = await measurePart(k, part, bodies), want = files.reduce((n, f) => n + v[f], 0);
      return isWhy(m) ? { same: false, diff: m.why } : { same: m.solids === files.reduce((n, f) => n + (solids[f] ?? 1), 0) && Math.abs(m.volume - want) < 1e-6 * want, diff: `the volume differs: ${m.volume}, not ${want}, in ${m.solids} solids` };
    };
    return {
      sameSolid: (part: PartLike, file: string, o: { bodies?: string[] } = {}) => same(part, [file], o.bodies),
      sameAll: (part: PartLike, list: Array<{ file: string }>) => same(part, list.map((q) => q.file)),
      load: async () => ({ why: 'not drawn' }),
      feature: async (_: unknown, file: string, o: { id: string; name: string }) => ({ feature: { type: 'sphere', op: 'add', id: o.id, name: o.name, center: [0, 0, 500], radius: Math.cbrt(v[file] * 0.75 / Math.PI) } }),
    } as unknown as StoredShapes;
  };
  const imp = (features: Feat[], steps: FcStep[]): FcImport => ({
    name: 'x', part: { format: 'ck-part', version: 1, name: 'x', features, seq: 90 }, warnings: [], skipped: [], edgeRequests: [], faceRequests: [], steps,
    plan: { bodyOf: new Map(steps.flatMap((s) => s.features.map((f) => [f, s.body!] as const))), beside: new Map(), names: new Map([['b', 'Wall'], ['a', 'Plate']]), shown: new Map([['Wall', 'b'], ['Plate', 'a']]), face: new Map(), more: new Map(), other: new Map() },
  }) as unknown as FcImport;
  const row = (id: string, seed: string, spacing: number): Feat => ({ type: 'lpattern', id, name: id, seeds: [seed], dir: { kind: 'axis', axis: 'x' }, count: 3, spacing });
  /** a wall that stands on a plate, against the second of three studs or slots of it, with a row of holes of its own */
  const wall = () => [rect('F1', front, 21, 0, 30, 10), extrude('F2', 'F1', 10, { op: 'newBody' }), rect('F8', front, 22, 8, 23, 9), extrude('F9', 'F8', 10, { op: 'cut', end: 'mid' }), row('F10', 'F9', 2)];
  const wallSteps = (): FcStep[] => [{ fc: 'WallPad', type: 'Pad', features: ['F1', 'F2'], shape: 'wall', body: 'b' }, { fc: 'Hole', type: 'Pocket', features: ['F8', 'F9'], shape: 'hole', body: 'b' }, { fc: 'Holes', type: 'LinearPattern', features: ['F10'], shape: 'holes', body: 'b' }];
  const plate = (stud: Feat, x: number): Feat[] => [rect('F3', front, 0, 0, 40, 10), extrude('F4', 'F3', 5, { op: 'newBody', flip: true }), rect('F5', front, x, 3, x + 4, 7), stud, row('F7', 'F6', 15)];
  const plateSteps = (): FcStep[] => [{ fc: 'Pad', type: 'Pad', features: ['F3', 'F4'], shape: 'pad', body: 'a' }, { fc: 'Stud', type: 'Pad', features: ['F5', 'F6'], shape: 'one', body: 'a' }, { fc: 'Row', type: 'LinearPattern', features: ['F7'], shape: 'row', body: 'a' }];

  it('studs that touch a wall do not become one with it', async () => {
    const shapes = known({ wall: 900, hole: 895, holes: 885, pad: 2000, one: 2080, row: 2240 }), feats = () => [...wall(), ...plate(extrude('F6', 'F5', 5), 2)];
    const r = await verifySteps(k, shapes, imp(feats(), [...wallSteps(), ...plateSteps()]));
    expect(r.steps.filter((s) => s.held)).toEqual([]);
    expect(r.part.features.filter((f) => f.type === 'combine').map((f) => f.op)).toEqual(['cut', 'union']);
    expect(r.warnings.map((w) => [w.object, w.code])).toContainEqual(['Row', 'patternOnItsOwn']);
    expect(await measured(r.part)).toEqual({ volume: expect.closeTo(3125, 4), solids: 2 });
  }, 60000);

  it('slots are cut into the plate and not into the wall above them', async () => {
    const cut = extrude('F6', 'F5', 5, { op: 'cut' });
    // the cut runs both ways out of the plate: its copies meet the wall
    const r = await verifySteps(k, known({ wall: 900, hole: 895, holes: 885, pad: 2000, one: 1920, row: 1760 }), imp([...wall(), ...plate({ ...cut, end: 'mid', depth: 10 }, 5)], [...wallSteps(), ...plateSteps()]));
    expect(r.steps.filter((s) => s.held)).toEqual([]);
    expect(r.part.features.filter((f) => f.type === 'combine').map((f) => f.op)).toEqual(['cut', 'cut']);
    expect(await measured(r.part)).toEqual({ volume: expect.closeTo(2645, 4), solids: 2 });
  }, 60000);

  it('a body that the file shows with another shape than its last step has is held, the other keeps its history', async () => {
    const shapes = known({ wall: 900, hole: 895, holes: 885, pad: 2000, one: 2080, row: 2240, old: 700 });
    const r = await verifySteps(k, shapes, imp([...plate(extrude('F6', 'F5', 5), 2), rect('F1', front, 60, 0, 69, 10), extrude('F2', 'F1', 10, { op: 'newBody' })], [...plateSteps(), { fc: 'WallPad', type: 'Pad', features: ['F1', 'F2'], shape: 'wall', body: 'b' }]), [{ object: 'Plate', file: 'row' }, { object: 'Wall', file: 'old' }]);
    expect(r.steps.filter((s) => s.held).map((s) => [s.fc, s.held])).toEqual([['WallPad', expect.stringMatching(/saved before/)]]);
    expect(r.steps.find((s) => s.fc === 'WallPad')!.held).toMatch(/it was saved before it was computed again/);
    expect(await measured(r.part)).toEqual({ volume: expect.closeTo(2940, 4), solids: 2 });
  }, 60000);

  it('a tool of two solids is used whole, and pieces that a later one connects are one solid', async () => {
    const block = [rect('F1', front, 0, 0, 40, 10), extrude('F2', 'F1', 5, { op: 'newBody' })], pins = [rect('F3', front, 5, 3, 9, 7), extrude('F4', 'F3', 5, { op: 'newBody' }), rect('F5', front, 25, 3, 29, 7), extrude('F6', 'F5', 5)];
    const cut = imp([...block, ...pins, { type: 'combine', id: 'F7', name: 'F7', op: 'cut', target: {}, tools: [] }], [{ fc: 'Pad', type: 'Box', features: ['F1', 'F2'], shape: 'pad', body: 'a' }, { fc: 'Pins', type: 'MultiFuse', features: ['F3', 'F4', 'F5', 'F6'], shape: 'pins', body: 'b' }, { fc: 'Pins', type: 'combine', features: ['F7'], body: 'a', tool: true }, { fc: 'Cut', type: 'Cut', features: [], shape: 'cut', body: 'a' }]);
    cut.plan!.bodyOf.set('F7.tool', 'b');
    const r = await verifySteps(k, known({ pad: 2000, pins: 160, cut: 1840 }, { pins: 2 }), cut);
    expect(r.steps.filter((s) => s.held)).toEqual([]);
    expect(await measured(r.part)).toEqual({ volume: expect.closeTo(1840, 4), solids: 1 });
    // a slot across both pins reaches each of them
    const slot = [rect('F8', front, 0, 4, 30, 6), extrude('F9', 'F8', 2, { op: 'cut', flip: true })], slotted = imp([...block, ...pins, ...slot, { type: 'combine', id: 'F7', name: 'F7', op: 'cut', target: {}, tools: [] }], [{ fc: 'Pad', type: 'Box', features: ['F1', 'F2'], shape: 'pad', body: 'a' }, { fc: 'Pins', type: 'Cut', features: ['F3', 'F4', 'F5', 'F6', 'F8', 'F9'], shape: 'pins', body: 'b' }, { fc: 'Pins', type: 'combine', features: ['F7'], body: 'a', tool: true }, { fc: 'Cut', type: 'Cut', features: [], shape: 'cut', body: 'a' }]);
    slotted.plan!.bodyOf.set('F7.tool', 'b');
    const z = await verifySteps(k, known({ pad: 2000, pins: 128, cut: 1872 }, { pins: 2 }), slotted);
    expect(z.steps.filter((q) => q.held)).toEqual([]);
    expect(await measured(z.part)).toEqual({ volume: expect.closeTo(1872, 4), solids: 1 });
    // two feet, a third one, and the board that lies on all of them
    const feet = [0, 20, 40].flatMap((x, i) => [rect(`F${2 * i + 1}`, front, x, 0, x + 5, 10), extrude(`F${2 * i + 2}`, `F${2 * i + 1}`, 5, i ? {} : { op: 'newBody' })]), all = [...feet, rect('F7', front, 0, 0, 45, 10), extrude('F8', 'F7', 2, { flip: true })];
    const j = await verifySteps(k, known({ all: 750 + 900 }), imp(all, [{ fc: 'Fusion', type: 'MultiFuse', features: all.map((f) => f.id as string), shape: 'all', body: 'a' }]));
    expect(j.steps.filter((s) => s.held)).toEqual([]);
    expect(await measured(j.part)).toEqual({ volume: expect.closeTo(1650, 4), solids: 1 });
  }, 60000);

  it('a line where a face closes on itself, or runs on smoothly into the next, is passed over by a round', async () => {
    const make = async (points: Feat[], entities: Feat[], picks: number[][], sharp: Feat): Promise<void> => {
      const base = [{ type: 'sketch', id: 'F1', plane: front, points, entities, constraints: [] }, extrude('F2', 'F1', 10)] as Feat[], round = (more: Feat): Feat => ({ type: 'fillet', id: 'F3', name: 'F3', radius: 1, edges: [], ...more });
      const plain = await measured(imp(base, []).part), want = await measured(imp([...base, round({ edges: [sharp], propagate: true })], []).part);
      expect([plain, want].every((m) => typeof m === 'object')).toBe(true);
      const i = imp([...base, round({})], [{ fc: 'Pad', type: 'Pad', features: ['F1', 'F2'], shape: 'pad', body: 'a' }, { fc: 'Round', type: 'Fillet', features: ['F3'], shape: 'round', body: 'a' }]);
      i.edgeRequests.push({ feature: 'F3', fc: 'Round', names: picks.map((_, n) => `Edge${n + 1}`), points: picks as Array<[number, number, number]>, shape: 'pad' });
      const r = await verifySteps(k, known({ pad: (plain as { volume: number }).volume, round: (want as { volume: number }).volume }), i);
      expect(r.steps.filter((s) => s.held)).toEqual([]);
      expect(r.part.features.find((f) => f.type === 'fillet')!.edges).toHaveLength(1);
    };
    // a cylinder: its rim, and the line on its side where it begins
    await make([{ id: 'c', x: 0, y: 0 }], [{ type: 'circle', id: 'e1', c: 'c', r: 10 }], [[0, 10, 10], [10, 0, 5]], { faces: ['F2.C1', 'F2.S.e1'], at: [0, 10, 10] });
    // a slot: a straight edge of its rim, and an upright line where a flat side goes over into a round one
    const slot = [[0, -5], [20, -5], [20, 5], [0, 5], [0, 0], [20, 0]].map(([x, y], n) => ({ id: `p${n}`, x, y }));
    await make(slot, [{ type: 'line', id: 'e1', p1: 'p0', p2: 'p1' }, { type: 'arc', id: 'e2', c: 'p5', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e3', p1: 'p2', p2: 'p3' }, { type: 'arc', id: 'e4', c: 'p4', p1: 'p3', p2: 'p0' }], [[10, -5, 10], [20, -5, 5]], { faces: ['F2.C1', 'F2.S.e1'], at: [10, -5, 10] });
  }, 60000);
});
