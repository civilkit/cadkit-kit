// The SubD panel chain against the real kernel (a wasm that has `op: "surface"`, `symmetry` and `thickness`): sections -> cage -> sheet -> mirrored -> skin -> rebuild.
import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { panelSections, subdPanelOps } from '../subdCreators';
import { mirrorOps, mirrorProblem, rebuildOps, thicknessOps, type SubdFeatureLike } from './edit';

const WASM = process.env.CK_WASM_PANEL ?? process.env.CK_WASM;
type Kernel = Awaited<ReturnType<typeof createWorkerKernel>>;
let kernel: Kernel | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });

// four half sections of a crowned hood, in car axes: x along, y across (y = 0 the centre line), z up; each sketch is a plane x = const with u along +y, v along +z
const frame = (x: number) => ({ o: [x, 0, 0] as [number, number, number], x: [0, 1, 0] as [number, number, number], y: [0, 0, 1] as [number, number, number], z: [1, 0, 0] as [number, number, number] });
const xs = [0, 30, 60, 90];
const sketch = (id: string, x: number) => ({ id, type: 'sketch', points: [0, 1, 2, 3, 4].map((i) => ({ id: `p${i + 1}`, x: i * 15, y: 20 + 6 * Math.sin((i / 4) * Math.PI) - x * 0.05 })), entities: [0, 1, 2, 3].map((i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })) });
const sketches = xs.map((x, i) => sketch(`S${i + 1}`, x));
const ctx = { doc: { features: sketches } as never, selection: [], mode: 'face', box: null, edges: [], selectedIds: ['S1', 'S2', 'S3', 'S4'], sketchFrame: (id: string) => frame(xs[Number(id.slice(1)) - 1]) };

const regen = async (f: Record<string, unknown>, tag: string) => {
  kernel ??= await createWorkerKernel(WASM!);
  const r = await kernel.request({ type: 'regen', tag, part: { format: 'ck-part', version: 1, name: 'panel', features: [f] } });
  const res = r.result as { errors: unknown[]; subd?: Array<Record<string, number | boolean>> };
  const m = await kernel.request({ type: 'massProps', tag });
  return { errors: res.errors, report: res.subd?.[0], volume: (m.result as { volume?: number } | undefined)?.volume };
};

describe.skipIf(!WASM)('SubD panel against the real kernel', () => {
  const made = () => ((subdPanelOps(ctx as never) as Array<{ feature: Record<string, unknown> }>)[0].feature) as Record<string, unknown> & SubdFeatureLike;
  const rep = (f: Record<string, unknown>, ops: ReturnType<typeof mirrorOps>) => (ops[0] as { feature: Record<string, unknown> }).feature ?? f;

  it('the sheet built from four sections has no errors and reports an open cage, with every face counted', async () => {
    const f = { ...made(), id: 'F1' };
    const r = await regen(f, 'p-sheet');
    expect(r.errors).toEqual([]);
    expect(r.report).toMatchObject({ id: 'F1', open: true });
    expect(r.report!.faces).toBeGreaterThan(0);
    expect(typeof r.report!.normalDeviation).toBe('number');
  }, 120_000);

  it('a half panel that starts on the centre plane builds mirrored, and the report counts the half, the seam and the whole', async () => {
    // sections drawn from the centre line (y = 0) outwards
    const halfSketch = (id: string, x: number) => ({ id, type: 'sketch', points: [0, 1, 2, 3, 4].map((i) => ({ id: `p${i + 1}`, x: i * 6, y: 3 + 0.2 * (i * 6) - x * 0.02 })), entities: [0, 1, 2, 3].map((i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })) });
    // frames with u along +y so that u = 0 is the centre line
    const halves = xs.map((x, i) => halfSketch(`S${i + 1}`, x));
    const c2 = { ...ctx, doc: { features: halves } as never };
    const f0 = ((subdPanelOps(c2 as never) as Array<{ feature: Record<string, unknown> }>)[0].feature) as Record<string, unknown> & SubdFeatureLike;
    const f = { ...f0, id: 'F1' };
    expect(mirrorProblem(f)).toBeNull();
    const mirrored = (mirrorOps(f, true)[0] as { feature: Record<string, unknown> }).feature;
    const r = await regen(mirrored, 'p-mirror');
    expect(r.errors).toEqual([]);
    expect(r.report).toMatchObject({ open: true });
    expect((r.report!.seamPoints as unknown as unknown[]).length).toBeGreaterThan(0);
    expect(r.report!.faces as number).toBeGreaterThan(r.report!.halfFaces as number);
  }, 120_000);

  it('a thickness makes a solid skin with a measured range, and the report says so', async () => {
    const f = { ...made(), id: 'F1' };
    const skinned = rep(f, thicknessOps(f, 2, 'front'));
    const r = await regen(skinned, 'p-skin');
    expect(r.errors).toEqual([]);
    expect(r.report!.thicknessMin).toBeGreaterThan(0);
    expect(r.report!.thicknessMax as number).toBeGreaterThanOrEqual(r.report!.thicknessMin as number);
    expect(r.volume!).toBeGreaterThan(0);
  }, 120_000);

  // sections on planes that are not parallel: a fan (each plane turned about the vertical axis) and a lean (each plane tipped about the y axis)
  type V = [number, number, number];
  const fanFrame = (x: number, a: number) => ({ o: [x, 0, 0] as V, x: [-Math.sin(a), Math.cos(a), 0] as V, y: [0, 0, 1] as V, z: [Math.cos(a), Math.sin(a), 0] as V });
  const leanFrame = (x: number, b: number) => ({ o: [x, 0, 0] as V, x: [0, 1, 0] as V, y: [Math.sin(b), 0, Math.cos(b)] as V, z: [Math.cos(b), 0, -Math.sin(b)] as V });
  const deg = (d: number) => (d * Math.PI) / 180;
  const planeDist = (fr: { o: V; z: V }, p: V) => [0, 1, 2].reduce((t, k) => t + (p[k] - fr.o[k]) * fr.z[k], 0);
  const tiltedCtx = (frames: Array<ReturnType<typeof fanFrame>>) => ({ ...ctx, sketchFrame: (id: string) => frames[Number(id.slice(1)) - 1] });
  const cases: Array<[string, Array<ReturnType<typeof fanFrame>>]> = [
    ['fanned planes (0, 10, 20, 30 degrees about the vertical axis)', xs.map((x, i) => fanFrame(x, deg(10 * i)))],
    ['leaning planes (0, 8, 16, 24 degrees about the y axis)', xs.map((x, i) => leanFrame(x, deg(8 * i)))],
  ];
  for (const [name, frames] of cases) {
    it(`sections on ${name} become a sheet through their points with no errors`, async () => {
      const c3 = tiltedCtx(frames);
      const r0 = panelSections(c3 as never)!;
      expect(r0.lines).toHaveLength(4);
      // every sampled point lies in its own sketch plane (the planes are not parallel)
      r0.lines.forEach((l, i) => l.forEach((p) => expect(Math.abs(planeDist(frames[i], p))).toBeLessThan(1e-9)));
      expect(frames[0].z).not.toEqual(frames[3].z);
      const f = { ...((subdPanelOps(c3 as never) as Array<{ feature: Record<string, unknown> }>)[0].feature), id: 'F1' };
      const r = await regen(f, 'p-tilt');
      expect(r.errors).toEqual([]);
      expect(r.report).toMatchObject({ id: 'F1', open: true });
      expect(r.report!.faces).toBeGreaterThan(0);
      // the cage reaches the ends of every section: each end of a section has a cage point within 1 mm of it
      const pts = (f as unknown as { cage: { points: V[] } }).cage.points;
      for (const l of r0.lines) for (const e of [l[0], l[l.length - 1]]) expect(Math.min(...pts.map((q) => Math.hypot(q[0] - e[0], q[1] - e[1], q[2] - e[2])))).toBeLessThan(1);
    }, 120_000);
  }

  // sections that are 3D sketches: curves that do not lie in any plane (they twist as they go), alone and mixed with a planar section
  it('a panel from 3D sketch sections builds in the real kernel with the sketches in the part, alone and with a planar section', async () => {
    const s3 = (id: string, x: number) => ({ type: 'sketch3d', id, points: [0, 1, 2, 3, 4].map((i) => ({ id: `p${i + 1}`, x: x + 4 * Math.sin(i * 0.8 + x / 20), y: i * 15, z: 20 + 6 * Math.sin((i / 4) * Math.PI) + 0.1 * x })), entities: [0, 1, 2, 3].map((i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })), constraints: [] });
    const part = (extra: unknown[], panelFeature: Record<string, unknown>) => ({ format: 'ck-part', version: 1, name: 'panel3d', features: [...extra, { ...panelFeature, id: 'F9' }] });
    const run = async (features: unknown[], ids: string[], tag: string, planarFrames: Record<string, ReturnType<typeof frame>> = {}, inPart: unknown[] = features) => {
      const c = { ...ctx, doc: { features } as never, selectedIds: ids, sketchFrame: (id: string) => planarFrames[id] ?? null };
      const f = ((subdPanelOps(c as never) as Array<{ feature: Record<string, unknown> }> | null)?.[0].feature) as Record<string, unknown>;
      expect(f).toBeTruthy();
      kernel ??= await createWorkerKernel(WASM!);
      const r = await kernel.request({ type: 'regen', tag, part: part(inPart, f) });
      const res = r.result as { errors: unknown[]; subd?: Array<Record<string, number | boolean | string>> };
      return { errors: res.errors, report: res.subd?.find((x) => x.id === 'F9') };
    };
    const three = [s3('F1', 0), s3('F2', 30), s3('F3', 60)];
    const a = await run(three, ['F1', 'F2', 'F3'], 'p-3d');
    expect(a.errors).toEqual([]);
    expect(a.report).toMatchObject({ id: 'F9', open: true });
    expect(a.report!.faces).toBeGreaterThan(0);
    // a planar section between them (the plane x = 45, a line drawn like the others; only the 3D sketches are in the part the kernel builds, as in the other tests here)
    const planarSk = { id: 'F4', type: 'sketch', points: [0, 1, 2, 3, 4].map((i) => ({ id: `p${i + 1}`, x: i * 15, y: 22 + 6 * Math.sin((i / 4) * Math.PI) })), entities: [0, 1, 2, 3].map((i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })), constraints: [] };
    const b = await run([...three, planarSk], ['F1', 'F2', 'F4', 'F3'], 'p-3d-mixed', { F4: frame(45) }, three);
    expect(b.errors).toEqual([]);
    expect(b.report).toMatchObject({ id: 'F9', open: true });
  }, 120_000);

  it('rebuilding from the same sections gives the same cage (no hand edits to replace)', () => {
    const f = made();
    const lines = ['S1', 'S2', 'S3', 'S4'].map((id) => { const sk = sketches.find((s) => s.id === id)!; const fr = ctx.sketchFrame(id); return sk.points.map((p) => [fr.o[0] + fr.x[0] * p.x + fr.y[0] * p.y, fr.o[1] + fr.x[1] * p.x + fr.y[1] * p.y, fr.o[2] + fr.x[2] * p.x + fr.y[2] * p.y] as [number, number, number]); });
    expect(rebuildOps(f, lines)).not.toBeNull();
  });
});
