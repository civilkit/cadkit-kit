// Mirror half against the real kernel: a closed SubD cube cut in half at a plane and mirrored back builds a closed solid with the volume of the whole.
import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { subd } from '@ck/part-model';
import { halfMirrorOps, deleteFaceOps, type SubdFeatureLike } from './edit';
import { subdPlaneOps } from '../subdCreators';

const WASM = process.env.CK_WASM;
type Kernel = Awaited<ReturnType<typeof createWorkerKernel>>;
let kernel: Kernel | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });

const regen = async (f: Record<string, unknown>, tag: string) => {
  kernel ??= await createWorkerKernel(WASM!);
  const r = await kernel.request({ type: 'regen', tag, part: { format: 'ck-part', version: 1, name: 'half', features: [f] } });
  const res = r.result as { errors: unknown[]; subd?: Array<Record<string, number | boolean>> };
  const m = await kernel.request({ type: 'massProps', tag });
  return { errors: res.errors, report: res.subd?.[0], volume: (m.result as { volume?: number } | undefined)?.volume };
};

describe.skipIf(!WASM)('Mirror half against the real kernel', () => {
  const box = (div: [number, number, number]): SubdFeatureLike & Record<string, unknown> => ({ id: 'F1', type: 'subd', op: 'newBody', level: 1, cage: subd.boxCage([20, 20, 20], div), creases: [], corners: [] } as never);
  const cut = (f: SubdFeatureLike, plane: 'xz' | 'yz' | 'xy') => (halfMirrorOps(f, plane, 1).ops![0] as unknown as { feature: Record<string, unknown> }).feature;

  it('a cube with a loop on the plane, cut in half and mirrored, builds the solid of the whole cube', async () => {
    const whole = await regen(box([2, 2, 2]), 'h-whole');
    expect(whole.errors).toEqual([]);
    const half = await regen(cut(box([2, 2, 2]), 'xz'), 'h-half');
    expect(half.errors).toEqual([]);
    expect(half.volume!).toBeCloseTo(whole.volume!, 0);
  }, 180_000);

  it('a cube with no loop on the plane gets one: it builds, a little fuller than before (more cage on the plane)', async () => {
    const r = await regen(cut(box([1, 1, 1]), 'xz'), 'h-one');
    expect(r.errors).toEqual([]);
    expect(r.volume!).toBeGreaterThan(0);
  }, 180_000);

  it('every plane works, Z = 0 as the front plane, and a crease on the kept half is kept and mirrored', async () => {
    for (const plane of ['yz', 'xy'] as const) {
      const r = await regen(cut(box([2, 2, 2]), plane), `h-${plane}`);
      expect(r.errors).toEqual([]);
      expect(r.volume!).toBeGreaterThan(0);
    }
    const f = box([2, 2, 2]);
    const P = (f.cage as { points: number[][] }).points;
    const e = subd.cageEdges(f.cage as never).find(([a, b]) => P[a][1] > 1 && P[b][1] > 1)!;
    const g = cut({ ...f, creases: [[e[0], e[1]]] as never }, 'xz');
    expect((g.creases as unknown[]).length).toBe(1);
    const r = await regen(g, 'h-crease');
    expect(r.errors).toEqual([]);
  }, 180_000);

  it('the SubD plane builds a sheet, and cut in half and mirrored it builds the same sheet from one half', async () => {
    const plane = (subdPlaneOps({ doc: { features: [] }, box: null } as never)![0] as unknown as { feature: Record<string, unknown> }).feature;
    const whole = await regen({ ...plane, id: 'F1' }, 'p-whole');
    expect(whole.errors).toEqual([]);
    expect(whole.report).toMatchObject({ open: true });
    const half = (halfMirrorOps({ ...plane, id: 'F1' } as never, 'xz', 1).ops![0] as unknown as { feature: Record<string, unknown> }).feature;
    const r = await regen(half, 'p-half');
    expect(r.errors).toEqual([]);
    expect(r.report).toMatchObject({ open: true });
    expect(r.report!.faces).toBe(whole.report!.faces);
  }, 180_000);

  it('deleting a face of a SubD box makes it a sheet the kernel builds (open), and so does a mirrored half (the kernel refuses a hole in a solid)', async () => {
    const f = box([2, 2, 2]);
    const g = (deleteFaceOps(f, [0]).ops![0] as unknown as { feature: Record<string, unknown> }).feature;
    expect(g.op).toBe('surface');
    const r = await regen(g, 'd-sheet');
    expect(r.errors).toEqual([]);
    expect(r.report).toMatchObject({ open: true });
    // cut in half and mirrored, then a face deleted from the half: a hole in the body, so a sheet (the kernel refuses a hole in a solid)
    const half = cut(f, 'xz');
    const h = (deleteFaceOps(half as never, [0]).ops![0] as unknown as { feature: Record<string, unknown> }).feature;
    expect(h.op).toBe('surface');
    const rh = await regen(h, 'd-half');
    expect(rh.errors).toEqual([]);
    expect(rh.report).toMatchObject({ open: true });
  }, 180_000);
});
