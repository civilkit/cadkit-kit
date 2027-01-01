/** Which number a pulled face stands for, against the real kernel. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { pullOf } from './api';
import { servePort, workerPort } from './browser';
import { factsOf, travel } from './facts';
import { face, part, plate, pocket, rect, square } from './fixtures';
import { WasmKernel } from './host';
import { bufferOf, LivePull, sampleBy, type Port } from './live';
import { planFor, pullFace } from './plan';
import { Pool } from './pool';
import { resolved } from './drives';
import type { Doc, Feat, Plan } from './types';

let k: WasmKernel;
beforeAll(() => { k = new WasmKernel(new WebAssembly.Module(readFileSync(process.env.CK_WASM!))); });
const request = (m: Record<string, unknown>) => k.call(m);

/** Plans for the face, the first one checked at a few travels: straight to the place, nothing added, no errors. */
async function pull(doc: Doc, name: string, ds = [2, -2, 0.5]): Promise<Plan[]> {
  const reply = request({ type: 'regen', part: doc }).result, base = factsOf(reply), f = base.byId.get(name)!;
  expect(base.errors).toEqual([]);
  expect(f, `${name} in ${[...base.byId.keys()].join(' ')}`).toBeTruthy();
  const { plans, reason } = await pullFace(doc, name, { request, reply });
  expect(reason).toBeUndefined();
  for (const d of ds) {
    const next = plans[0].docAt(d), g = factsOf(request({ type: 'regen', part: next }).result);
    expect(next.features.map((x) => x.id)).toEqual(doc.features.map((x) => x.id));
    expect(g.errors).toEqual([]);
    expect(travel(f, g, d)).toBeCloseTo(d, 5);
  }
  expect(plans[0].docAt(0)).toBe(doc);
  return plans;
}
const dims = [...square, { id: 'o', type: 'coincident', refs: ['O', 'a'] }, { id: 'w', type: 'distance', refs: ['a', 'b'], value: 60 }, { id: 'h', type: 'distance', refs: ['b', 'c'], value: 40 }];

describe('planPull', { skip: !process.env.CK_WASM }, () => {
  it('a cap is the depth', async () => {
    const [p] = await pull(part(plate()), 'F2.C1');
    expect([p.kind, p.label, p.labelAt(2)]).toEqual(['size', 'Depth 10 mm', 'Depth 12 mm']);
    expect(p.opsAt(2)).toEqual([{ op: 'set', id: 'F2', path: 'depth', value: 12 }]);
    expect(p.others).toEqual([]);
  });
  it('the start of a block on a fixed plane says why it cannot move', async () => {
    const a = await pullFace(part(plate()), 'F2.C0', { request });
    expect(a.plans).toEqual([]);
    expect(a.reason).toMatch(/Front plane, which does not move/);
  });
  it('the start of a block on an offset plane moves alone, its far end stays', async () => {
    const doc = part([{ type: 'plane', id: 'P1', mode: 'offset', base: { kind: 'std', id: 'front' }, offset: 5 }, rect('F1', 0, 0, 60, 40, { kind: 'feature', id: 'P1' }), plate()[1]]);
    const plans = await pull(doc, 'F2.C0');
    expect(plans[0].kind).toBe('start');
    expect(plans[0].others).toEqual([]);
    expect(plans.some((p) => p.label.startsWith('Move the whole'))).toBe(true);
  });
  it('a mid-plane block stays symmetric', async () => {
    const [f1, f2] = plate();
    const [p] = await pull(part([f1, { ...f2, end: 'mid' }]), 'F2.C1');
    expect(p.labelAt(2)).toBe('Depth 14 mm');
  });
  it('a free side is the width; the whole outline is the other choice', async () => {
    const plans = await pull(part(plate()), 'F2.S.e2');
    expect(plans[0].labelAt(2)).toBe('Width 62 mm');
    expect(plans[1].label).toMatch(/^Move the whole/);
  });
  it('an outline centred on the origin can stay centred', async () => {
    const plans = await pull(part([rect('F1', -30, 0, 30, 40), plate()[1]]), 'F2.S.e2');
    expect(plans[0].label).toBe('Width 60 mm');
    const both = plans.find((p) => p.label === 'Width, both sides')!;
    expect(both.docAt(2).features[0].points.map((p: any) => p.x)).toEqual([0, -32, 32, 32, -32]);
  });
  it('a dimensioned side is its dimension, and one undo step', async () => {
    const [p] = await pull(part(plate(dims)), 'F2.S.e2');
    expect([p.kind, p.label]).toEqual(['dimension', 'Width 60 mm']);
    expect(p.opsAt(3)).toHaveLength(1);
  });
  it('a dimension driven by a formula changes the variable behind it', async () => {
    const con = dims.map((c) => (c.id === 'w' ? { ...c, expr: 'half*2+10' } : c));
    const [p] = await pull(part(plate(con), [{ name: 'half', expr: '25' }]), 'F2.S.e2');
    expect([p.kind, p.label, p.labelAt(4)]).toEqual(['variable', 'half 25 mm', 'half 27 mm']);
    expect(p.opsAt(4)).toEqual([{ op: 'variables', variables: [{ name: 'half', expr: '27' }] }]);
  });
  it('a dimension that places the outline moves it whole; with the one across it, this side only', async () => {
    const con = [...square, { id: 'x', type: 'hdist', refs: ['O', 'a'], value: 10 }, { id: 'y', type: 'vdist', refs: ['O', 'a'], value: 20 }, { id: 'w', type: 'distance', refs: ['a', 'b'], value: 50 }, { id: 'h', type: 'distance', refs: ['b', 'c'], value: 40 }];
    const doc = part([rect('F1', 10, 20, 60, 60, undefined, con), plate()[1]]);
    const plans = await pull(doc, 'F2.S.e4');
    expect(plans.map((p) => p.label)).toEqual(expect.arrayContaining(['Distance 10 mm', 'This side only']));
    const alone = plans.find((p) => p.label === 'This side only')!, sk = alone.docAt(3).features[0];
    expect(alone.others).toEqual([]);
    expect(sk.constraints.filter((c: any) => c.value).map((c: any) => c.value)).toEqual([7, 20, 53, 40]);
    // past zero the outline is on the other side, and stays there when the sketch is solved again
    const p = plans.find((q) => q.label === 'Distance 10 mm')!, next = p.docAt(15);
    expect(next.features[0].constraints.find((c: any) => c.id === 'x').value).toBeCloseTo(5, 9);
    const echo = request({ type: 'regen', part: next, opts: { solveSketches: true } }).result.sketches[0][1].sketch;
    expect(echo.points[1].x).toBeCloseTo(-5, 7);
  });
  it('the end of a dimensioned sweep path is the length there', async () => {
    const path: Feat = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: 0, y: 30 }], entities: [{ type: 'line', id: 'e1', p1: 'O', p2: 'a' }], constraints: [{ id: 'v', type: 'vertical', refs: ['e1'] }, { id: 'l', type: 'distance', refs: ['O', 'a'], value: 30 }] };
    const doc = part([path, rect('F2', -4, -4, 4, 4), { type: 'sweep', id: 'F3', op: 'add', sketch: 'F2', path: { kind: 'sketch', id: 'F1' } }]);
    const base = factsOf(request({ type: 'regen', part: doc }).result), end = base.faces.find((f) => f.id.startsWith('F3.C') && Math.abs(f.off!) > 1)!;
    expect((await pull(doc, end.id))[0].label).toBe('Length 30 mm');
  });
  it('a depth with a square root in its formula still lands', async () => {
    const [f1, f2] = plate();
    await pull(part([f1, { ...f2, depth: '=sqrt(area)' }], [{ name: 'area', expr: '100' }]), 'F2.C1');
  });
  it('the floor of a pocket is its depth, its wall the side', async () => {
    const doc = part([...plate(), ...pocket()]);
    expect((await pull(doc, 'F4.C0'))[0].labelAt(1)).toBe('Depth 3 mm');
    expect((await pull(doc, 'F4.S.e2'))[0].kind).toBe('side');
  });
  it('drafted walls land where asked', async () => {
    const [f1, f2] = plate();
    await pull(part([f1, { ...f2, draft: 5 }]), 'F2.S.e2');
  });
  it('a shell wall is the width; from inside the thickness of every wall is offered too', async () => {
    const doc = part([...plate(), { type: 'shell', id: 'F3', faces: ['F2.C1'], thickness: 3 }]);
    const base = factsOf(request({ type: 'regen', part: doc }).result);
    const walls = base.byStem.get('F2.S.e2')!, out = walls.find((f) => f.n![0] > 0)!, inn = walls.find((f) => f.n![0] < 0)!;
    const plans = await pull(doc, inn.id, [1, -1]);
    expect(plans[0].others).toHaveLength(1);                          // the outside goes along; the thickness would move five
    expect(plans.map((p) => p.label)).toContain('Wall thickness 3 mm');
    expect((await pull(doc, out.id))[0].label).toBe('Width 60 mm');
  });
  it('a copy offers the seed and the spacing', async () => {
    const doc = part([...plate(), ...pocket(), { type: 'lpattern', id: 'F5', seeds: ['F4'], dir: { kind: 'axis', axis: 'x' }, spacing: 20, count: 2 }]);
    const plans = await pull(doc, 'F4.S.e2@F5.1', [1, -1]);
    expect(plans.map((p) => p.kind)).toEqual(expect.arrayContaining(['spacing', 'side']));
    expect((await pull(doc, 'F4.C0@F5.1', [1, -1]))[0].label).toBe('Depth 4 mm');
  });
  it('a mirrored copy edits its seed', async () => {
    const doc = part([...plate(), ...pocket(), { type: 'plane', id: 'P1', mode: 'offset', base: { kind: 'std', id: 'right' }, offset: 30 }, { type: 'mirror', id: 'F5', seeds: ['F4'], plane: { kind: 'feature', id: 'P1' } }]);
    expect((await pull(doc, 'F4.S.e2@F5.1', [1, -1]))[0].kind).toBe('side');
  });
  it('a blind hole is its depth', async () => {
    const pts: Feat = { type: 'sketch', id: 'F3', plane: face('F2.C1'), points: [{ id: 'c', x: 30, y: 20 }], entities: [{ type: 'point', id: 'h', p: 'c' }], constraints: [] };
    const doc = part([...plate(), pts, { type: 'hole', id: 'F4', sketch: 'F3', kind: 'simple', diameter: 6, end: 'blind', depth: 5 }]);
    expect((await pull(doc, 'F4.S.h2'))[0].label).toBe('Hole depth 5 mm');
  });
  it('one chamfer is its size; of several, the side they lie on moves first', async () => {
    const pick = (a: string, b: string, at: number[]) => ({ faces: [a, b], at });
    const one = part([...plate(), { type: 'chamfer', id: 'F3', chamferType: 'equal', distance: 4, edges: [pick('F2.C1', 'F2.S.e2', [60, 20, 10])] }]);
    expect((await pull(one, 'F3.B0', [1, -1]))[0].label).toBe('Chamfer 4 mm');
  });
  it('a part inside an assembly changes its own history', async () => {
    const doc = part([{ type: 'insertPart', id: 'F1', part: part(plate()), fixed: true }]);
    const [p] = await pull(doc, 'F2.C1@F1.1');
    expect(p.label).toBe('Depth 10 mm');
    expect(p.docAt(2).features[0].part.features[1].depth).toBe(12);
  });
  it('an imported body says so', async () => {
    const step = request({ type: 'regen', tag: 'main', part: part(plate()) }).ok && request({ type: 'step', tag: 'main' }).result;
    const text = typeof step === 'string' ? step : step?.step ?? step?.text;
    const doc = part([{ type: 'importStep', id: 'F1', step: text }]);
    const base = factsOf(request({ type: 'regen', part: doc }).result);
    const a = await pullFace(doc, base.faces[0].id, { request });
    expect(a.plans).toEqual([]);
    expect(a.reason).toMatch(/imported/);
  });
  it('a known travel puts a plan that gets there first; planFor hands over', async () => {
    const doc = part([...plate(), ...pocket()]);
    const near = (await pullFace(doc, 'F4.S.e4', { request })).plans, far = (await pullFace(doc, 'F4.S.e4', { request, travel: 14 })).plans;
    expect(near[0].range[1]).toBeCloseTo(10, 2);
    expect(far[0].label).toMatch(/^Move the whole/);
    expect(planFor(near, 14).label).toMatch(/^Move the whole/);
  });
  it('quick answers with the certain plan and finds the rest later', async () => {
    const doc = part([...plate(), ...pocket()]);
    const a = await pullFace(doc, 'F4.C0', { request, quick: true });
    expect(a.plans.map((p) => p.label)).toEqual(['Depth 4 mm']);
    expect(a.trials).toBeLessThan(5);
    expect((await a.more!()).map((p) => p.label)).toEqual(expect.arrayContaining(['Depth 4 mm']));
  });
  it('solves a sketch the way the kernel does', async () => {
    const con = dims.map((c) => (c.id === 'w' ? { ...c, expr: 'w' } : c));
    const doc = part(plate(con), [{ name: 'w', expr: '71.5' }]);
    const echo = request({ type: 'regen', part: doc }).result.sketches[0][1].sketch, mine = resolved(doc, 'F1')!;
    echo.points.forEach((p: any, i: number) => { expect(mine.points[i].x).toBeCloseTo(p.x, 7); expect(mine.points[i].y).toBeCloseTo(p.y, 7); });
  });
});

describe('a pool', { skip: !process.env.CK_WASM }, () => {
  it('compares plans on several kernels and keeps the trials as samples', async () => {
    const doc = part([...plate(), ...pocket()]), mod = new WebAssembly.Module(readFileSync(process.env.CK_WASM!));
    if (!k.call({ type: 'liveNeed', path: 'x', lo: 0, hi: 1, s: 0 }).ok) return;
    const pool = new Pool([1, 2, 3].map(() => { const w = new WasmKernel(mod); return { call: async (m: Record<string, unknown>) => w.call(m) }; }));
    const first = await pool.warm(doc), lead: Plan[] = [];
    const a = await pullFace(doc, 'F4.S.e2', { request: pool.call, reply: first.result, width: 3, onFirst: (p) => lead.push(p), hold: async (_p, more) => { await more(3); } });
    const one = await pullFace(doc, 'F4.S.e2', { request });
    expect(a.plans.map((p) => p.id)).toEqual(one.plans.map((p) => p.id));
    expect(lead).toHaveLength(1);
    const seeds = a.plans[0].seeds.map(({ d, part }) => ({ s: d, ...pool.sampleOf(part)! }));
    expect(seeds.length).toBeGreaterThan(1);
    const front = new WasmKernel(mod), live = new LivePull({ front, workers: pool.seats(), plan: a.plans[0], seeds: [{ s: 0, ...pool.sampleOf(doc)! }, ...seeds] });
    const f = await live.frame(0.4);                                 // no build since the plan was made
    expect(f.kind).toBe('replay');
    live.close();
  });
});

describe('a worker port', { skip: !process.env.CK_WASM }, () => {
  it('answers with the reply and its bytes, and with the reason after a crash', async () => {
    const a: any = { onmessage: null }, b: any = { onmessage: null };
    a.postMessage = (m: unknown) => queueMicrotask(() => b.onmessage({ data: m }));
    b.postMessage = (m: unknown) => queueMicrotask(() => a.onmessage({ data: m }));
    servePort(b);
    const port = workerPort(a, new WebAssembly.Module(readFileSync(process.env.CK_WASM!)));
    const r = await port.call({ type: 'regen', part: part(plate()) });
    expect(factsOf(r.result).byId.has('F2.C1')).toBe(true);
    expect(r.bytes!.length).toBeGreaterThan(100);
    expect((await port.call({ type: 'no such request' })).ok).toBe(false);
    const open = port.call({ type: 'regen', part: part(plate()) });
    port.close!();
    expect((await open).ok).toBe(false);
  });
});

describe('LivePull', { skip: !process.env.CK_WASM }, () => {
  it('shows a proven frame between samples, equal to a rebuild', async () => {
    const doc = part([...plate(), ...pocket()]);
    const [plan] = (await pullFace(doc, 'F2.S.e2', { request })).plans;
    const port: Port = { call: async (m) => k.call(m) };
    const front = new WasmKernel(new WebAssembly.Module(readFileSync(process.env.CK_WASM!)));
    if (!front.call({ type: 'liveNeed', path: 'x', lo: 0, hi: 1, s: 0 }).ok) return;     // a kernel without the live requests
    const live = new LivePull({ front, workers: [port], plan, reach: 5 });
    await live.grab(); await live.ready();
    const f = await live.frame(1.7, { props: true });
    expect([f.kind, f.proven]).toEqual(['replay', true]);
    k.call({ type: 'regen', tag: 'm', part: plan.docAt(1.7) });
    expect(f.reply.volume).toBeCloseTo(k.call({ type: 'massProps', tag: 'm' }).result.volume, 5);
    expect(bufferOf(f, f.reply.mesh.positions).byteLength).toBeGreaterThan(0);
    live.close();
  });
  it('goes on building when the hand is still after the press', async () => {
    // a front kernel that wants the two ends and then one place more
    const have = new Set<unknown>(), next = (): number[] => (have.has(-5) && have.has(5) ? [2] : [-5, 5]);
    const front = { call: (m: Record<string, unknown>) => { if (m.type === 'liveImport') have.add(m.s); return { ok: true, result: m.type === 'liveNeed' ? { need: next() } : {} }; } };
    const port: Port = { call: async () => ({ ok: true }), make: async () => ({ errors: [], data: new Uint8Array(1) }) };
    const plan = { can: () => true, range: [-100, 100], docAt: () => part([]) } as unknown as Plan;
    const live = new LivePull({ front, workers: [port], plan, reach: 5 });
    await live.grab(); await live.ready();
    expect(live.samples).toContain(2);
    live.close();
  });
  it('builds the part for the picture itself when that is quick enough', async () => {
    const [plan] = (await pullFace(part(plate()), 'F2.C1', { request })).plans;
    const front = new WasmKernel(new WebAssembly.Module(readFileSync(process.env.CK_WASM!))), port: Port = { call: async (m) => k.call(m) };
    if (!front.call({ type: 'liveNeed', path: 'x', lo: 0, hi: 1, s: 0 }).ok) return;
    const live = new LivePull({ front, workers: [port], plan });
    live.steer(0);
    await live.hover(1); await live.ready();
    live.quick = 1e9;
    const f = await live.frame(1.3), late = await live.sure(f, performance.now() + 5000, port);
    expect([f.proven, late]).toEqual([false, f]);                     // nobody knows yet how long a build takes: not tried
    live.quick = 1;
    const g = await live.sure(f, performance.now() + 5000, port, { props: true });
    expect([g.kind, g.proven, g.d]).toEqual(['exact', true, 1.3]);
    expect(live.samples).toContain(1.3);
    live.close();
  });
  it('holds a picture with a face that has no triangles, which only the picture itself can tell', async () => {
    const asked: unknown[] = [];
    const front = { call: (m: Record<string, unknown>) => { asked.push(m.mesh); return { ok: true, result: m.mesh === false ? { kind: 'replay', proven: true, frame: 1 } : { kind: 'replay', proven: false, why: 'a face has no triangles', frame: 2 } }; } };
    const live = new LivePull({ front, workers: [], plan: { can: () => true, range: [-9, 9], docAt: () => part([]) } as unknown as Plan });
    const f = await live.frame(1);
    expect([f.kind, f.proven, asked]).toEqual(['held', false, [false, undefined]]);
    live.close();
  });
  it('closes in on a change of structure from both sides', async () => {
    const front = { call: (m: Record<string, unknown>) => ({ ok: true, result: m.type === 'liveNeed' ? { need: [-5, 5] } : {} }) };
    const at = (d: number) => part([], [{ name: 'd', expr: String(d) }]), topo = (d: number): string => (d < -2 ? 'c' : d < 2 ? 'a' : 'b');
    const port: Port = { call: async () => ({ ok: true }), make: async (doc) => ({ errors: [], data: new Uint8Array(1), topo: topo(Number(doc.variables![0].expr)) }) };
    const plan = { can: () => true, range: [-100, 100], docAt: at } as unknown as Plan;
    const live = new LivePull({ front, workers: [port, port], plan, reach: 5 });
    live.steer(0);
    await live.grab(); await live.ready();
    for (const [a, b] of [[1.9, 2], [2, 2.1], [-2.1, -2], [-2, -1.9]]) expect(live.samples.some((s) => s >= a && s <= b)).toBe(true);
    expect(live.built).toBeLessThan(30);
    live.close();
  });
  it('a kernel that does not answer ends in a refusal', async () => {
    const doc = part(plate()), reply = request({ type: 'regen', part: doc }).result, dead: Port = { call: () => new Promise(() => {}) };
    let stuck = false;
    const x = await pullOf({ part: doc, sheets: [], base: factsOf(reply), front: k, pool: new Pool([dead, dead]), all: [], early: new Map(), open: true, stuck: () => { stuck = true; }, face: 'F2.C1' }, { patienceMs: 40 }, false);
    expect([x.movable, x.reason, stuck]).toEqual([false, 'This part takes too long to rebuild to be pulled.', true]);
  });
  it('a build that lost a feature is no side of a picture: not next to it and not between two of them', async () => {
    // a block on a plate that has no height at 4 and at 6: the kernel reports it and leaves it out, both times the same way
    const at = (d: number): Doc => part([...plate(), rect('F3', 5, 5, 15, 15, face('F2.C1')), { type: 'extrude', id: 'F4', op: 'add', sketch: 'F3', end: 'blind', depth: '=2 * abs(abs(d - 5) - 1)' }], [{ name: 'd', expr: String(d) }]);
    const high = (d: number): number => 24000 + 200 * Math.abs(Math.abs(d - 5) - 1), mod = new WebAssembly.Module(readFileSync(process.env.CK_WASM!));
    if (!k.call({ type: 'liveNeed', path: 'x', lo: 0, hi: 1, s: 0 }).ok) return;
    const w = new WasmKernel(mod), port: Port = { call: async (m) => w.call(m) }, plan = { face: 'F4.C1', range: [-9, 9], can: () => true, docAt: at } as unknown as Plan;
    for (const way of ['worker', 'seed', 'direct']) {
      const front = new WasmKernel(mod), live = new LivePull({ front, workers: way === 'worker' ? [port] : [], plan, reach: 9, direct: way === 'direct' });
      let drawn = 0;
      const failed: number[] = [], made = sampleBy((m) => k.call(m), at(0))!;
      (live as any).o.onFail = (s: number, e: string[]): void => { failed.push(s); if (e.length) expect(e).toEqual(['F4:booleanFailed']); };
      live.seed({ ...made, s: 0 });
      if (way === 'direct') { await live.grab(); live.own = 0.01; await live.sure(await live.frame(6, {}), performance.now() + 1000, port); } else for (const d of [4, 6]) live.offer(d, Promise.resolve(sampleBy((m) => k.call(m), at(d))));
      for (const d of [7, 3]) live.offer(d, Promise.resolve(sampleBy((m) => k.call(m), at(d))));
      await live.grab();
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 2));
      expect(failed.length, way).toBeGreaterThan(0);
      expect(live.samples).not.toContain(4);
      expect(live.samples).not.toContain(6);
      expect(live.range[1], way).toBeLessThan(way === 'direct' ? 6 : 4);
      for (const d of [4, 6]) expect(front.call({ type: 'liveFrame', path: live.path, s: d, mesh: false }).result.kind, `${way} ${d}`).not.toBe('exact');
      for (const d of [1, 2.5, 3.9, 4, 4.5, 5, 5.5, 6, 6.5]) {
        const f = await live.frame(d, { props: true });
        if (f.kind === 'held' || f.kind === 'none') continue;
        live.numbers(f);
        drawn++;
        expect(Math.abs(f.reply.volume - high(f.d)) < 1 || !f.proven, `${way} ${d}`).toBe(true);
        expect(f.reply.volume, `${way} ${d}`).toBeGreaterThan(24000.5);
      }
      expect(drawn, way).toBeGreaterThan(1);
      live.close();
    }
  });
  it('ends the range where a build fails', async () => {
    const doc = part([...plate(), ...pocket(), { type: 'fillet', id: 'F5', radius: 1.5, edges: [{ faces: ['F4.S.e1', 'F4.S.e2'], at: [15, 5, 8] }] }]);
    const plans = (await pullFace(doc, 'F4.S.e2', { request })).plans, plan = plans.find((p) => p.kind === 'side')!;
    const front = new WasmKernel(new WebAssembly.Module(readFileSync(process.env.CK_WASM!)));
    if (!front.call({ type: 'liveNeed', path: 'x', lo: 0, hi: 1, s: 0 }).ok) return;
    const live = new LivePull({ front, workers: [{ call: async (m) => k.call(m) }], plan, reach: 12 });
    await live.grab(); await live.ready();
    expect(live.bad.length).toBeGreaterThan(0);
    expect(live.range[1]).toBeLessThan(10);                          // the pocket is 10 wide; the round corner does not fit before it closes
    expect(live.range[1]).toBeGreaterThan(8);
    expect(live.built).toBeLessThan(25);
    expect(live.clamp(11)).toBe(live.range[1]);
    expect(live.samples).toContain(live.range[1]);                  // the last place has a real build
    live.close();
  });
});
