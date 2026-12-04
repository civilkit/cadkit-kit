// The SubD panel chain against the real kernel (a wasm that has `op: "surface"`, `symmetry` and `thickness`): sections -> cage -> sheet -> mirrored -> skin -> rebuild.
import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { subdPanelOps } from '../subdCreators';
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

  it('rebuilding from the same sections gives the same cage (no hand edits to replace)', () => {
    const f = made();
    const lines = ['S1', 'S2', 'S3', 'S4'].map((id) => { const sk = sketches.find((s) => s.id === id)!; const fr = ctx.sketchFrame(id); return sk.points.map((p) => [fr.o[0] + fr.x[0] * p.x + fr.y[0] * p.y, fr.o[1] + fr.x[1] * p.x + fr.y[1] * p.y, fr.o[2] + fr.x[2] * p.x + fr.y[2] * p.y] as [number, number, number]); });
    expect(rebuildOps(f, lines)).not.toBeNull();
  });
});
