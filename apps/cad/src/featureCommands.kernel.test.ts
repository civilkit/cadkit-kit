import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { DEFAULT_SETTINGS, pointTool } from '@kit/sketch';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { chainRefs } from './roundChain';
import { DEFAULT_PREFS } from './holeData';
import { adviceOf } from './diagnosticsText';
import './locales/en';
import { circularPatternOps, featureCommands, holeOps, linearPatternOps, patternSeed, pickValue, revolveOps, revolveSketch, type Ctx, type FeatureActions } from './featureCommands';

const rect = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: x0, y: y0 }, { id: 'p2', x: x1, y: y0 }, { id: 'p3', x: x1, y: y1 }, { id: 'p4', x: x0, y: y1 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })),
  constraints: [],
});
/** A 40 x 25 x 10 box from a sketch and an extrude, or (centred) a 40 x 40 x 10 one. */
const box = (centred = false): PartDoc => ({
  ...emptyPart('Box'),
  features: [centred ? rect('F1', -20, -20, 20, 20) : rect('F1', 0, 0, 40, 25), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }],
  seq: 3,
}) as unknown as PartDoc;

/** The 40 x 25 rectangle with 4 mm rounded corners (4 lines and 4 arcs, e1..e8), extruded 10. */
const rounded = (): PartDoc => {
  const pt = (id: string, x: number, y: number) => ({ id, x, y });
  const points = [{ id: 'O', x: 0, y: 0, fixed: true }, pt('a1', 4, 0), pt('a2', 36, 0), pt('a3', 40, 4), pt('a4', 40, 21), pt('a5', 36, 25), pt('a6', 4, 25), pt('a7', 0, 21), pt('a8', 0, 4), pt('c1', 36, 4), pt('c2', 36, 21), pt('c3', 4, 21), pt('c4', 4, 4)];
  const entities = [
    { id: 'e1', type: 'line', p1: 'a1', p2: 'a2' }, { id: 'e2', type: 'arc', c: 'c1', p1: 'a2', p2: 'a3' }, { id: 'e3', type: 'line', p1: 'a3', p2: 'a4' }, { id: 'e4', type: 'arc', c: 'c2', p1: 'a4', p2: 'a5' },
    { id: 'e5', type: 'line', p1: 'a5', p2: 'a6' }, { id: 'e6', type: 'arc', c: 'c3', p1: 'a6', p2: 'a7' }, { id: 'e7', type: 'line', p1: 'a7', p2: 'a8' }, { id: 'e8', type: 'arc', c: 'c4', p1: 'a8', p2: 'a1' },
  ];
  return { ...emptyPart('Plate'), features: [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points, entities, constraints: [] }, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }], seq: 3 } as unknown as PartDoc;
};

/** A ring of five petals on a hub (radial flank lines from the hub circle of radius 10 out to 30, each petal closed by a round end
 *  tangent to both flanks, the hub arcs between the petals), extruded 10 on the top plane. Entities e1..e20: flank, round end, flank, hub arc. */
const petalRing = (): PartDoc => {
  const N = 5, Rc = 10, tm = 30, rho = 8.83044266165705;
  const alpha = Math.atan2(rho, tm), d = Math.hypot(tm, rho), th0 = Math.PI / 2 - alpha;
  const points: Array<{ id: string; x: number; y: number }> = [], entities: Array<Record<string, unknown>> = [], ids = new Map<string, string>();
  const P = (p: number[]) => { const k = p.map((v) => v.toFixed(7)).join(','); if (!ids.has(k)) { ids.set(k, 'p' + (ids.size + 1)); points.push({ id: ids.get(k)!, x: p[0], y: p[1] }); } return ids.get(k)!; };
  const at = (a: number, r: number) => [r * Math.cos(a), r * Math.sin(a)];
  let n = 0;
  const line = (a: number[], b: number[]) => entities.push({ type: 'line', id: 'e' + ++n, p1: P(a), p2: P(b) });
  const arc = (c: number[], a: number[], b: number[]) => { const cid = 'c' + n; points.push({ id: cid, x: c[0], y: c[1] }); entities.push({ type: 'arc', id: 'e' + ++n, c: cid, p1: P(a), p2: P(b) }); };
  for (let i = 0; i < N; i++) {
    const th = th0 + (2 * Math.PI * i) / N, thn = th + (2 * Math.PI) / N;
    line(at(th - alpha, Rc), at(th - alpha, tm));
    arc(at(th, d), at(th - alpha, tm), at(th + alpha, tm));
    line(at(th + alpha, tm), at(th + alpha, Rc));
    arc([0, 0], at(th + alpha, Rc), at(thn - alpha, Rc));
  }
  return { ...emptyPart('Petals'), features: [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points, entities, constraints: [] }, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }], seq: 3 } as unknown as PartDoc;
};

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

type Body = { mesh: { faceIds: string[] }; box: { min: number[]; max: number[] } } | null;

async function world(doc: PartDoc) {
  const store = createStore();
  let body: Body = null;
  const view: ViewSink = { setBody(b) { body = b as Body; }, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const controller = new Controller({ store, view, kernel });
  await controller.load(doc);
  const pending: Promise<unknown>[] = [];
  const notices: string[] = [];
  let selectedId: string | null = null;
  let chain = false;
  const actions: FeatureActions = {
    context: (): Ctx => ({ doc: controller.document(), selection: store.selection.value, mode: store.mode.value, box: controller.bodyBox(), edges: controller.bodyEdges(), selectedId, tangentChain: chain }),
    create: (ops) => { pending.push(controller.edit(ops)); },
    holeOnFace: () => {},
    addThread: () => {},
    holeFlip: (id) => controller.extrudeFlip(id, 'cut'),
    notify: (text) => { notices.push(text); },
  };
  const cmds = featureCommands(actions);
  const cmd = (id: string) => cmds.find((c) => c.id === id)!;
  /** Run a command and wait for its edit. */
  const run = async (id: string) => { cmd(id).run(); await Promise.all(pending.splice(0)); };
  const stats = async () => {
    const s = sessions.at(-1)!;
    const report = await s.verify();
    const mass = (await s.massProps()) as { volume: number };
    return { errors: report.regen.errors.map(([id, e]) => `${id}:${e.code}`), volume: mass.volume, faces: new Set(body?.mesh.faceIds).size, box: body?.box ?? null };
  };
  return { store, controller, cmd, run, stats, notices, select: (names: string[], mode: 'face' | 'edge') => { store.mode.value = mode; store.select(names); }, setSelected: (id: string | null) => { selectedId = id; }, setChain: (on: boolean) => { chain = on; }, doc: () => controller.document()! };
}

const commonFace = (es: Array<{ faces: string[] }>): string | null => { const c = es.map((e) => new Set(e.faces)).reduce((a, b) => new Set([...a].filter((x) => b.has(x)))); return c.size === 1 ? [...c][0] : null; };
const lastFeature = (w: Awaited<ReturnType<typeof world>>) => w.doc().features.at(-1) as unknown as Record<string, unknown>;
const edgeKey = (w: Awaited<ReturnType<typeof world>>, a: string, b: string) => w.controller.bodyEdges().find((e) => e.faces?.includes(a) && e.faces?.includes(b))!.key!;

describe('feature commands against the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('fillet: needs a selected edge, adds one fillet that rounds it', async () => {
    const w = await world(box());
    const base = await w.stats();
    expect(base.faces).toBe(6);
    expect(w.cmd('add-fillet').enabled!()).toBe(true);   // with nothing selected it opens a draft to pick in
    w.select([edgeKey(w, 'F2.C1', 'F2.S.e1')], 'edge');
    expect(w.cmd('add-fillet').enabled!()).toBe(true);
    const n = w.doc().features.length;
    await w.run('add-fillet');
    expect(w.doc().features.length).toBe(n + 1);
    const f = lastFeature(w);
    expect(f.type).toBe('fillet');
    expect(f.radius).toBe(0.5);   // 5% of the smallest dimension (10), as a nice number
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.faces).toBe(7);
    expect(after.volume).toBeLessThan(base.volume);
    expect(after.box).toEqual(base.box);
  });

  it('fillet works on the top ring of a twisted extrude (a 40 mm square twisted 30 degrees, radius 2)', async () => {
    const twisted = { ...emptyPart('Twisted'), features: [rect('F1', -20, -20, 20, 20), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 40, twist: 30 }], seq: 3 } as unknown as PartDoc;
    const w = await world(twisted);
    const base = await w.stats();
    w.select([1, 2, 3, 4].map((i) => edgeKey(w, 'F2.C1', `F2.S.e${i}`)), 'edge');
    await w.run('add-fillet');
    const f = lastFeature(w);
    expect(f).toMatchObject({ type: 'fillet', radius: 2 });   // 5% of the smallest side (40), as a nice number
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.volume).toBeLessThan(base.volume);
    expect(after.faces).toBeGreaterThan(base.faces);
  });

  it('fillet, shell and press pull with nothing selected add an empty draft the kernel accepts, and leave the body alone', async () => {
    for (const id of ['add-fillet', 'add-chamfer', 'add-shell']) {
      const w = await world(box());
      const base = await w.stats();
      await w.run(id);
      expect(lastFeature(w)).toMatchObject({ suppressed: true, draftNew: true });
      const after = await w.stats();
      expect(after.errors).toEqual([]);
      expect(after.volume).toBeCloseTo(base.volume);
    }
  });

  it('fillet from two selected faces rounds the edge they share', async () => {
    const w = await world(box());
    const base = await w.stats();
    w.select(['F2.C1', 'F2.S.e1'], 'face');
    expect(w.cmd('add-fillet').enabled!()).toBe(true);
    expect(w.cmd('add-chamfer').enabled!()).toBe(true);
    await w.run('add-fillet');
    const f = lastFeature(w);
    expect(f.type).toBe('fillet');
    expect((f.edges as unknown[]).length).toBe(1);
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.faces).toBe(7);
    expect(after.volume).toBeLessThan(base.volume);
  });

  it('tangent chain: one edge of a rounded plate outline brings the other seven; off, it is just the one', async () => {
    const off = await world(rounded());
    off.select([edgeKey(off, 'F2.C1', 'F2.S.e1')], 'edge');
    await off.run('add-fillet');
    expect((lastFeature(off).edges as unknown[]).length).toBe(1);

    const w = await world(rounded());
    w.setChain(true);
    w.select([edgeKey(w, 'F2.C1', 'F2.S.e1')], 'edge');
    await w.run('add-fillet');
    const edges = lastFeature(w).edges as Array<{ faces: string[] }>;
    expect(edges.length).toBe(8);
    expect(new Set(edges.map((e) => e.faces[1])).size).toBe(8);   // one per wall segment
  });

  it('a circular boss: one edge of the top ring is enough to get the whole ring with the chain on', async () => {
    const disc: PartDoc = { ...emptyPart('Disc'), features: [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'c', x: 0, y: 0, fixed: true }], entities: [{ id: 'k1', type: 'circle', c: 'c', r: 10 }], constraints: [] }, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5 }], seq: 3 } as unknown as PartDoc;
    const w = await world(disc);
    w.setChain(true);
    const ring = w.controller.bodyEdges().filter((e) => e.faces?.includes('F2.C1'));
    expect(ring.length).toBeGreaterThan(0);
    w.select([ring[0].key!], 'edge');
    await w.run('add-fillet');
    expect((lastFeature(w).edges as unknown[]).length).toBe(ring.length);
    const after = await w.stats();
    expect(after.errors).toEqual([]);
  });

  it('a refused fillet leaves the structured reason for the editor: plain words, the kernel detail, advice that is not generic', async () => {
    const w = await world(box());
    w.select([edgeKey(w, 'F2.C1', 'F2.S.e1')], 'edge');
    w.cmd('add-fillet').run();
    await w.controller.edit([{ op: 'set', id: 'F3', path: 'radius', value: 50 }]);
    const rej = w.controller.rejection()!;
    expect(rej).not.toBeNull();
    expect(rej.diagnosis.roots[0]).toMatchObject({ id: 'F3', code: 'blendOverflow' });
    expect(rej.summary).toMatch(/^Change not applied\. Your model is unchanged\. The fillet( or chamfer)? (runs off the faces beside it|is wider than the face next to it)\./);
    expect(rej.summary).not.toMatch(/F3\.B0|spring/);   // the kernel's detail is developer text: Details only
    expect(adviceOf(rej.diagnosis.roots[0])).toMatch(/^Set the radius to [\d.]+ mm or less\.$/);   // the kernel names the largest radius that builds
  });

  it('chamfer: same rule, adds a chamfer face', async () => {
    const w = await world(box());
    const base = await w.stats();
    w.select([edgeKey(w, 'F2.C1', 'F2.S.e1'), edgeKey(w, 'F2.C1', 'F2.S.e2')], 'edge');
    expect(w.cmd('add-chamfer').enabled!()).toBe(true);
    await w.run('add-chamfer');
    const f = lastFeature(w);
    expect(f.type).toBe('chamfer');
    expect((f.edges as unknown[]).length).toBe(2);
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.faces).toBe(8);
    expect(after.volume).toBeLessThan(base.volume);
  });

  it('chamfer: two distances and distance and angle build on the rounded plate outline (8 edges)', async () => {
    for (const patch of [{ chamferType: 'distances', distance2: 3 }, { chamferType: 'angle', distance2: null, angle: 45 }] as Array<Record<string, unknown>>) {
      const w = await world(rounded());
      w.setChain(true);
      w.select([edgeKey(w, 'F2.C1', 'F2.S.e1')], 'edge');
      await w.run('add-chamfer');
      const f = lastFeature(w);
      expect((f.edges as unknown[]).length).toBe(8);
      const base = await w.stats();
      const r = await w.controller.commit(Object.entries(patch).map(([path, value]) => ({ op: 'set', id: String(f.id), path, value })) as never, 'chamfer');
      expect({ patch, ok: r.ok, errors: JSON.stringify((r as { errors?: unknown }).errors ?? []).slice(0, 400) }).toEqual({ patch, ok: true, errors: '[]' });
      const after = await w.stats();
      expect(after.errors).toEqual([]);
      expect(after.volume).toBeGreaterThan(0);
      const pv = await w.controller.preview(Object.entries({ chamferType: 'equal' }).map(([path, value]) => ({ op: 'set', id: String(f.id), path, value })) as never, 0);
      expect({ ok: pv.ok, errors: pv.errors.length, hint: pv.hint ?? null }).toEqual({ ok: true, errors: 0, hint: null });
    }
  });

  it('chamfer on the rim of a shelled rounded tray: two distances and distance and angle', async () => {
    const w = await world(rounded());
    w.select(['F2.C1'], 'face');
    await w.run('add-shell');
    const edges = w.controller.bodyEdges();
    const names = [...new Set(edges.map((e) => (e.faces ?? []).join('|')))];
    const top = edges.filter((e) => (e.faces ?? []).some((f) => f === 'F2.C1') && (e.faces ?? []).some((f) => f.startsWith('F2.S.e1~')));
    expect(top.length, JSON.stringify(names).slice(0, 700)).toBeGreaterThan(0);
    w.setChain(true);
    w.select([top[0].key!], 'edge');
    await w.run('add-chamfer');
    const f = lastFeature(w);
    expect(f.type).toBe('chamfer');
    // half the picks list their faces the other way round (what a chain round a rim can give): without a face the kernel refuses, with the rim face every pick agrees
    const mixed = (f.edges as Array<{ faces: string[] }>).map((e, i) => (i % 2 ? { ...e, faces: [...e.faces].reverse() } : e));
    const rim = commonFace(mixed);
    expect(rim).toBe('F2.C1');
    await w.controller.commit([{ op: 'set', id: String(f.id), path: 'edges', value: mixed }, { op: 'set', id: String(f.id), path: 'face', value: rim }] as never, 'chamfer');
    for (const patch of [{ chamferType: 'distances', distance2: 0.4 }, { chamferType: 'angle', distance2: null, angle: 45 }] as Array<Record<string, unknown>>) {
      const pv = await w.controller.preview(Object.entries(patch).map(([path, value]) => ({ op: 'set', id: String(f.id), path, value })) as never, 0);
      expect({ patch, ok: pv.ok, errors: JSON.stringify(pv.errors).slice(0, 300), hint: pv.hint ?? null, n: (f.edges as unknown[]).length }).toEqual({ patch, ok: true, errors: '[]', hint: null, n: (f.edges as unknown[]).length });
    }
  });

  it('shell: needs a selected face, removes it and hollows the body', async () => {
    const w = await world(box());
    const base = await w.stats();
    expect(w.cmd('add-shell').enabled!()).toBe(true);   // with nothing selected it opens a draft to pick in
    w.select(['F2.C1'], 'face');
    expect(w.cmd('add-shell').enabled!()).toBe(true);
    await w.run('add-shell');
    expect(lastFeature(w)).toMatchObject({ type: 'shell', faces: ['F2.C1'], thickness: 1 });
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.faces).toBe(11);
    expect(after.volume).toBeCloseTo(40 * 25 * 10 - 38 * 23 * 9, 1);
    expect(after.box).toEqual(base.box);
  });

  const addPointSketch = async (w: Awaited<ReturnType<typeof world>>, plane: 'front' | { kind: 'face'; id: string }, centreOfBody: boolean) => {
    const view = (await w.controller.beginNewSketch(plane))!;
    expect(view).not.toBeNull();
    const b = w.controller.bodyBox()!;
    const c = [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2);
    const d = (axis: number[]) => axis.reduce((s, a, i) => s + a * (c[i] - view.frame.o[i]), 0);
    const [u, v] = centreOfBody ? [d(view.frame.x), d(view.frame.y)] : [0, 0];
    const out = pointTool.step(pointTool.start(), { type: 'click', at: { x: u, y: v }, mods: { shift: false, ctrl: false, alt: false } }, w.controller.sketchDraft()!, DEFAULT_SETTINGS);
    await w.controller.applySketchDraft(out.draft);
    await w.controller.commitSketch();
    return view.featureId;
  };

  it.each([['F2.C1', 'top face'], ['F2.C0', 'bottom face']])('hole on the %s (%s): drills into the body', async (face) => {
    const w = await world(box());
    const base = await w.stats();
    w.select([face], 'face');
    expect(w.cmd('add-hole').enabled!()).toBe(true);
    const sk = await addPointSketch(w, { kind: 'face', id: face }, true);
    const ops = holeOps(sk, w.controller.extrudeFlip(sk, 'cut'), DEFAULT_PREFS);
    await w.controller.edit(ops);
    const f = lastFeature(w);
    expect(f).toMatchObject({ type: 'hole', sketch: sk, kind: 'simple', size: 'M6', fit: 'normal', end: 'through' });
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.volume).toBeCloseTo(base.volume - Math.PI * 3.3 * 3.3 * 10, 2);
  });

  it('hole on a front-plane sketch with the body on the normal side is flipped; the command uses the last point sketch', async () => {
    try { localStorage.clear(); } catch { /* no storage: the defaults apply anyway */ }
    const w = await world(box());
    const base = await w.stats();
    expect(w.cmd('add-hole').enabled!()).toBe(true);   // no face, no point sketch: it asks for a face
    const sk = await addPointSketch(w, 'front', true);
    w.store.select([]);
    expect(w.cmd('add-hole').enabled!()).toBe(true);
    await w.run('add-hole');
    expect(lastFeature(w)).toMatchObject({ type: 'hole', sketch: sk, flip: true, size: 'M6', end: 'through' });
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.volume).toBeCloseTo(base.volume - Math.PI * 3.3 * 3.3 * 10, 2);
  });

  it('revolve: uses the first construction line as the axis; else a profile edge on the vertical axis; else adds the vertical axis line', async () => {
    const profile = (construction: boolean) => ({
      type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' },
      points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: 0, y: -20 }, { id: 'b', x: 0, y: 20 }, { id: 'c', x: 5, y: 0 }, { id: 'd', x: 15, y: 0 }, { id: 'e', x: 15, y: 10 }, { id: 'f', x: 5, y: 10 }],
      entities: [{ id: 'ax', type: 'line', p1: 'a', p2: 'b', ...(construction ? { construction: true } : {}) }, ...[['l1', 'c', 'd'], ['l2', 'd', 'e'], ['l3', 'e', 'f'], ['l4', 'f', 'c']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b }))],
      constraints: [],
    });
    const make = (construction: boolean) => ({ ...emptyPart('R'), features: [profile(construction)], seq: 2 }) as unknown as PartDoc;
    const w = await world(make(true));
    expect(w.cmd('add-revolve').enabled!()).toBe(true);
    await w.run('add-revolve');
    expect(lastFeature(w)).toMatchObject({ type: 'revolve', sketch: 'F1', axis: 'ax', angle: 360 });
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.volume).toBeCloseTo(Math.PI * (15 * 15 - 5 * 5) * 10, 3);

    // no construction line: a profile edge on the sketch vertical axis is the axis and stays in the profile
    const edgeOnAxis = { ...rect('F1', 0, 0, 15, 10) } as Record<string, unknown>;
    const onAxis = await world({ ...emptyPart('R'), features: [edgeOnAxis], seq: 2 } as unknown as PartDoc);
    await onAxis.run('add-revolve');
    expect(lastFeature(onAxis)).toMatchObject({ type: 'revolve', sketch: 'F1', axis: 'e4' });
    expect((onAxis.doc().features[0] as unknown as { entities: Array<{ construction?: boolean }> }).entities.some((e) => e.construction)).toBe(false);
    const st = await onAxis.stats();
    expect(st.errors).toEqual([]);
    expect(st.volume).toBeCloseTo(Math.PI * 15 * 15 * 10, 3);

    // no axis at all: one edit adds a construction line along the sketch Y axis, and the revolve uses it
    const none = await world({ ...emptyPart('R'), features: [rect('F1', 5, 0, 15, 10)], seq: 2 } as unknown as PartDoc);
    await none.run('add-revolve');
    expect(none.notices).toEqual([]);
    const added = (none.doc().features[0] as unknown as { entities: Array<{ id: string; construction?: boolean }> }).entities.filter((e) => e.construction);
    expect(added.length).toBe(1);
    expect(lastFeature(none)).toMatchObject({ type: 'revolve', axis: added[0].id });
    const st2 = await none.stats();
    expect(st2.errors).toEqual([]);
    expect(st2.volume).toBeCloseTo(Math.PI * (15 * 15 - 5 * 5) * 10, 3);
    await none.controller.undo();
    expect(none.doc().features.length).toBe(1);   // one undo takes both the axis line and the revolve back
    expect((none.doc().features[0] as unknown as { entities: unknown[] }).entities.length).toBe(4);

    // a sketch with no profile: nothing is added and the message says what to do
    const empty = await world({ ...emptyPart('R'), features: [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }], entities: [], constraints: [] }], seq: 2 } as unknown as PartDoc);
    await empty.run('add-revolve');
    expect(empty.doc().features.length).toBe(1);
    expect(empty.notices[0]).toMatch(/draw the profile/);
    expect(revolveOps(revolveSketch({ doc: empty.doc(), selection: [], mode: 'face', box: null, edges: [] })!)).toBeNull();
  });

  const withHole = (): PartDoc => {
    const d = box(true) as unknown as { features: unknown[]; seq: number };
    d.features.push(
      { type: 'sketch', id: 'F3', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: -15, y: 0 }], entities: [{ id: 'e1', type: 'point', p: 'p1' }], constraints: [] },
      { type: 'hole', id: 'F4', sketch: 'F3', kind: 'simple', diameter: 2, end: 'through', flip: true },
    );
    d.seq = 5;
    return d as unknown as PartDoc;
  };

  it('linear pattern of the last feature: three holes in a row', async () => {
    const w = await world(withHole());
    const one = await w.stats();
    expect(one.errors).toEqual([]);
    expect(w.cmd('add-lpattern').enabled!()).toBe(true);
    await w.run('add-lpattern');
    expect(lastFeature(w)).toMatchObject({ type: 'lpattern', seeds: ['F4'], count: 3 });
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    const hole = Math.PI * 1 * 10;
    expect(after.volume).toBeCloseTo(one.volume - 2 * hole, 2);
  });

  it('circular pattern of the last feature: three holes round the thin axis', async () => {
    const w = await world(withHole());
    const one = await w.stats();
    await w.run('add-cpattern');
    expect(lastFeature(w)).toMatchObject({ type: 'cpattern', seeds: ['F4'], count: 3, angle: 360, axis: { kind: 'axis', axis: 'z' } });
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.volume).toBeCloseTo(one.volume - 2 * Math.PI * 1 * 10, 2);
    expect(patternSeed({ doc: w.doc(), selection: [], mode: 'face', box: null, edges: [], selectedId: 'F2' })!.id).toBe('F2');
    expect(linearPatternOps({ id: 'F4', type: 'hole' }, null)[0]).toBeTruthy();
    expect(circularPatternOps({ id: 'F4', type: 'hole' }, null)[0]).toBeTruthy();
  });

  it('a selection picked into the Editor field regenerates: edges and faces', async () => {
    const w = await world(box());
    const base = await w.stats();
    const four = ['e1', 'e2', 'e3', 'e4'].map((e) => edgeKey(w, 'F2.C1', 'F2.S.' + e));
    const value = pickValue('edges', four, w.controller.bodyEdges());
    w.select([four[0]], 'edge');
    await w.run('add-fillet');
    const id = lastFeature(w).id as string;
    expect((value as unknown[]).length).toBe(4);
    const r = await w.controller.edit([{ op: 'set', id, path: 'edges', value }]);
    expect(r.ok).toBe(true);
    const after = await w.stats();
    expect(after.errors).toEqual([]);
    expect(after.faces).toBe(base.faces + 4);

    w.select(['F2.C1', 'F2.C0'], 'face');
    await w.run('add-shell');
    const shell = lastFeature(w).id as string;
    const faces = pickValue('faces', ['F2.C1', 'F2.S.e1'], w.controller.bodyEdges());
    expect(faces).toEqual(['F2.C1', 'F2.S.e1']);
    expect((await w.controller.edit([{ op: 'set', id: shell, path: 'faces', value: faces }])).ok).toBe(true);
    expect((await w.stats()).errors).toEqual([]);
  });

  it('tangent chain switched on for a petal rim fillet picked without it: the round petal ends join the chain and the fillet runs round them', async () => {
    // the rim of every flank and hub arc plus the concave wall edges at the hub, picked with the chain off: the round ends stay sharp
    const isTip = (f: string) => /^F2\.S\.e(\d+)$/.test(f) && Number(f.slice(6)) % 4 === 2;
    const plain = await world(petalRing());
    const base = await plain.stats();
    const edges = plain.controller.bodyEdges();
    const top = edges.filter((e) => e.faces?.includes('F2.C1') && !e.faces.some(isTip));
    const walls = edges.filter((e) => e.faces?.length === 2 && e.faces.every((f) => f.startsWith('F2.S.')) && !e.faces.some(isTip) && e.pts && Math.hypot(e.pts[0][0], e.pts[0][2]) < 10.01);
    expect([top.length, walls.length]).toEqual([15, 10]);
    const picked = [...top, ...walls].map((e) => ({ faces: [...e.faces!], at: [...e.mid!] }));
    const fillet = (list: unknown[]) => ({ type: 'fillet', id: 'F3', radius: 0.8, edges: list });
    const before = await world({ ...petalRing(), features: [...petalRing().features, fillet(picked)], seq: 4 } as unknown as PartDoc);
    const b = await before.stats();
    expect(b.errors).toEqual([]);

    // what the editor's toggle does: the chain read on the body before the fillet adds the five round ends
    const all = chainRefs(picked, await before.controller.edgesBefore('F3')) as Array<{ faces: string[] }>;
    expect(all.length).toBe(30);
    expect(all.slice(25).map((r) => r.faces.find(isTip)).sort()).toEqual(['F2.S.e10', 'F2.S.e14', 'F2.S.e18', 'F2.S.e2', 'F2.S.e6']);
    const after = await world({ ...petalRing(), features: [...petalRing().features, fillet(all)], seq: 4 } as unknown as PartDoc);
    const a = await after.stats();
    expect(a.errors).toEqual([]);
    // the reference result (rim fillets all round, a corner torus at each wall fillet): 62 faces, 22154.417 mm3
    expect(a.faces).toBe(62);
    expect(a.volume).toBeCloseTo(22154.417, 2);
    expect(a.volume).toBeLessThan(b.volume - 15);
    expect(base.faces).toBe(22);
  });
});
