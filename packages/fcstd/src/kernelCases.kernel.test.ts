// For the kernel: small parts of our own on which it refuses, or builds something else than, what FreeCAD builds. The importer never works
// around them (it holds FreeCAD's solid and says why). Each case states what the kernel does today; when one of these tests fails, the kernel
// has learned it: put the case into partwb.kernel.test.ts or the corpus expectations and take it out here.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';

type F = Record<string, unknown>;
const poly = (id: string, plane: unknown, pts: number[][]): F => ({
  type: 'sketch', id, plane, points: pts.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: pts.map((_, i) => ({ type: 'line', id: `e${i}`, p1: `p${i}`, p2: `p${(i + 1) % pts.length}` })), constraints: [],
});
const std = (id: string) => ({ kind: 'std', id });

describe('what the kernel does not build as FreeCAD does', { skip: !process.env.CK_WASM }, () => {
  let k: WorkerKernel;
  beforeAll(async () => { k = await createWorkerKernel(process.env.CK_WASM!); });
  afterAll(() => k?.close());
  const ask = async (m: unknown) => ((await k.request(m as never)) as { result: any }).result;
  const regen = (features: F[]) => ask({ type: 'regen', tag: 'c', part: { format: 'ck-part', version: 1, name: 'x', features, seq: 99 } });
  const edges = async (features: F[], pts: number[][]) => { await regen(features); return (await ask({ type: 'resolve', tag: 'c', descriptions: pts.map((p) => ({ kind: 'edge', near: p.slice(0, 3), within: p[3] ?? 1e-3 })) })).results.map((r: any) => r.matches[0].ref); };
  /** the error of the last feature, or the volume, the area and the number of faces */
  const outcome = async (features: F[]) => {
    const r = await regen(features);
    if (r.errors.length) return { error: r.errors[0][1].params?.detail ?? r.errors[0][1].code };
    const m = await ask({ type: 'massProps', tag: 'c', bodies: true });
    return { volume: m.volume as number, area: m.area as number, faces: (await ask({ type: 'resolve', tag: 'c', descriptions: [{ kind: 'face' }] })).results[0].count as number };
  };

  it('three equal chamfers at a corner: FreeCAD cuts the corner by the triangle through the three points where the chamfers meet on the faces', async () => {
    const block = [poly('F1', std('front'), [[0, 0], [20, 0], [20, 30], [0, 30]]), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }];
    const mid = [0, 10].flatMap((z) => [[10, 0, z], [10, 30, z], [0, 15, z], [20, 15, z]]).concat([[0, 0, 5], [20, 0, 5], [0, 30, 5], [20, 30, 5]]);
    const r = await outcome([...block, { type: 'chamfer', id: 'F3', chamferType: 'equal', distance: 1, edges: await edges(block, mid) }]);
    const freecad = 6000 - 4 * (18 + 28 + 8) * 0.5 - 8 * (5 / 6); // corpus 36_chamfer, ChAll: a corner of 1 loses 5/6 of its cube, 3/4 without the triangle
    expect(r.faces).toBe(18); // FreeCAD: 26
    expect(r.volume! - freecad).toBeCloseTo(8 / 12, 6);
  });

  describe('a wedge with its thin corners rounded', () => {
    const wedge = async () => {
      const f: F[] = [poly('F1', std('right'), [[0, 0], [0, 40], [-3, 40], [-40, 3], [-40, 0]]), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'mid', depth: 50 }];
      return [...f, { type: 'fillet', id: 'F3', radius: 3, edges: await edges(f, [[25, 1.5, 40], [-25, 1.5, 40], [25, 40, 1.5], [-25, 40, 1.5]]) }];
    };
    const slope = [[25, 21.5, 21.5], [-25, 21.5, 21.5]], outer = [[25, 0, 18.5], [-25, 0, 18.5], [25, 18.5, 0], [-25, 18.5, 0], [0, 0, 0]];
    it('a rounding along the rim of the slanted face, round the ellipses at its corners', async () => {
      const w = await wedge();
      const r = await outcome([...w, { type: 'fillet', id: 'F4', radius: 1, propagate: true, edges: await edges(w, slope) }]) as { volume: number; area: number; faces: number };
      // Built since January 2027. The values are not read off the kernel: the wedge, the quarter cylinders and the surface that a ball of 1 sweeps
      // along the rim were integrated face by face from the sizes above. The kernel's own points on the round lie within 1e-5 of that ball.
      expect(Math.abs(r.volume - 45723.786203)).toBeLessThan(1e-3);
      expect(Math.abs(r.area - 8669.959065)).toBeLessThan(1e-3);
      expect(r.faces).toBe(21); // 11 of the wedge, and the round in 10 pieces
    });
    it('the same together with the rims of the other two faces', async () => {
      const w = await wedge();
      const r = await outcome([...w, { type: 'fillet', id: 'F4', radius: 1, propagate: true, edges: await edges(w, [...outer, ...slope]) }]) as { volume: number; area: number; faces: number };
      // Every edge is rounded, so the part is the wedge moved in by 1 on all its faces and grown again by a ball of 1: Steiner's formula gives
      // the volume and the area. For a while the kernel built the box corners as three rounds crossing in creases, 0.12 too much in all.
      expect(Math.abs(r.volume - 45659.000922529)).toBeLessThan(1e-3);
      expect(Math.abs(r.area - 8538.388504416)).toBeLessThan(1e-3);
      expect(r.faces).toBe(34);
    });
  });

  it('a pattern of a pocket and the chamfer on its rim', async () => {
    const f: F[] = [
      poly('F1', std('front'), [[0, 0], [60, 0], [60, 20], [0, 20]]), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
      { type: 'sketch', id: 'F3', plane: std('front'), points: [{ id: 'c', x: 10, y: 10 }], entities: [{ type: 'circle', id: 'e1', c: 'c', r: 4 }], constraints: [] }, { type: 'extrude', id: 'F4', op: 'cut', sketch: 'F3', end: 'throughBoth' }];
    f.push({ type: 'chamfer', id: 'F5', chamferType: 'equal', distance: 1, edges: await edges(f, [[10, 10, 10, 5]]) });
    const r = await outcome([...f, { type: 'lpattern', id: 'F6', seeds: ['F4', 'F5'], dir: { kind: 'axis', axis: 'x' }, count: 3, spacing: 20 }]) as { error?: string };
    expect(r.error).toBeDefined();
  });

  it('a sweep along a closed outline (a groove round a lid)', async () => {
    const f: F[] = [poly('F1', std('front'), [[0, 0], [40, 0], [40, 30], [0, 30]]), poly('F2', { kind: 'std', id: 'right' }, [[-1, -1], [1, -1], [1, 1], [-1, 1]])];
    expect(await outcome([...f, { type: 'sweep', id: 'F3', op: 'add', sketch: 'F2', path: { kind: 'sketch', id: 'F1' } }])).toHaveProperty('error');
  });

  it('a sweep along a spline: too small by some 1e-4', async () => {
    // the path begins and ends in the same direction, so the solid is the area times the length of the path wherever the section lies
    const P = [[0, 0], [0, -40], [25, -40], [25, -90]], d = (t: number) => Math.hypot(...[0, 1].map((i) => 3 * ((1 - t) ** 2 * (P[1][i] - P[0][i]) + 2 * t * (1 - t) * (P[2][i] - P[1][i]) + t * t * (P[3][i] - P[2][i]))));
    let length = 0;
    for (let i = 0; i < 20000; i++) length += d((i + 0.5) / 20000) / 20000;
    const path: F = { type: 'sketch', id: 'F1', plane: std('top'), points: P.map(([x, y], i) => ({ id: `p${i}`, x, y })), entities: [{ type: 'cvspline', id: 'e1', pts: ['p0', 'p1', 'p2', 'p3'], degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] }], constraints: [] };
    const r = await outcome([path, poly('F2', std('front'), [[-30, -10], [-10, -10], [-10, 10], [-30, 10]]), { type: 'compositeCurve', id: 'F3', sketch: 'F1' }, { type: 'sweep', id: 'F4', op: 'add', sketch: 'F2', path: { kind: 'curve', id: 'F3' } }]) as { volume: number };
    const off = r.volume / (400 * length) - 1;
    expect([off < -5e-5, off > -5e-3, off]).toEqual([true, true, expect.any(Number)]);
  });

  it('a smooth loft through three squares: FreeCAD measures 6 % less', async () => {
    const sq = (id: string, p: string, s: number) => poly(id, { kind: 'feature', id: p }, [[-s, -s], [s, -s], [s, s], [-s, s]]), pl = (id: string, offset: number) => ({ type: 'plane', id, mode: 'offset', base: std('front'), offset });
    const r = await outcome([pl('P1', 0), sq('F1', 'P1', 10), pl('P2', 15), sq('F2', 'P2', 5), pl('P3', 30), sq('F3', 'P3', 10), { type: 'loft', id: 'F4', op: 'add', sketches: ['F1', 'F2', 'F3'] }]);
    // FreeCAD's sides run through the sections as one parabola: 20 - 40 t + 40 t² wide, 5600 mm³ (corpus 66_part_loft, LoftThreeSmooth)
    expect((r as { volume: number }).volume / 5600).toBeCloseTo(1.064, 2);
  });
});
