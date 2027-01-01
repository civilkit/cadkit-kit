// The stored shapes of the corpus documents through the kernel: read, measured against FreeCAD's own numbers, written into a part as an
// exact solid; and the comparison refuses shapes that only look the same in numbers.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { zipFile, zipEntries } from './zip';
import { isWhy, StoredShapes, type FcKernel, type PartLike } from './stored';

const GEN = process.cwd() + '/packages/fcstd/corpus/generated/';
const empty = (): PartLike => ({ format: 'ck-part', version: 1, name: 'x', seq: 2, features: [] });

describe('stored shapes', { skip: !process.env.CK_WASM || !existsSync(GEN) }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const open = async (model: string) => {
    const bytes = new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)), files = new Map<string, Uint8Array>();
    for (const e of zipEntries(bytes)) if (/\.brp$/.test(e.name)) files.set(e.name, (await zipFile(bytes, e.name))!);
    return new StoredShapes(k, (f) => files.get(f));
  };

  it('every stored solid of the corpus opens exactly', async () => {
    const wrong: string[] = []; let n = 0;
    for (const f of readdirSync(GEN).filter((x) => /^\d+_[^.]*\.FCStd$/.test(x))) {
      const model = f.replace('.FCStd', ''), shapes = await open(model);
      const dump = JSON.parse(readFileSync(`${GEN}${model}.dump.json`, 'utf8')) as { objects: Array<{ name: string; shape?: { volume?: number; area?: number; solids?: number } }> };
      for (const o of dump.objects) {
        if (!o.shape?.solids || !(o.shape.volume! > 1e-9)) continue;
        const file = `${o.name}.Shape.brp`, m = await shapes.measure(file); n++;
        if (isWhy(m)) { if (m.why !== 'the file holds no shape for it') wrong.push(`${model}/${o.name}: ${m.why}`); continue; }
        // FreeCAD's own numbers are up to 4e-3 off on these (its default integration): the ellipsoid is 80 pi, a fine mesh of the spline pad converges to ours
        const loose = /Ellipsoid$/.test(o.name) || model === '15_sketch_bspline_periodic';
        if (Math.abs(m.volume / o.shape.volume! - 1) > (loose ? 4e-3 : 1e-5) || Math.abs(m.area / o.shape.area! - 1) > (loose ? 4e-3 : 1e-5) || m.solids !== o.shape.solids) wrong.push(`${model}/${o.name}: volume ${m.volume} for ${o.shape.volume}, ${m.solids} solids`);
        const s = await shapes.step(file);
        if (isWhy(s)) wrong.push(`${model}/${o.name}: ${s.why}`);
      }
    }
    console.info(`stored solids of the corpus: ${n}, not exact: ${wrong.length}\n${wrong.join('\n')}`);
    expect(n).toBeGreaterThan(300);
    expect(wrong).toEqual([]);
  }, 600000);

  it('a stored shape becomes a feature, placed where it is asked for', async () => {
    const s = await open('10_sketch_rect_pad'), part = empty(), place = [0, -1, 0, 5, 1, 0, 0, 0, 0, 0, 1, 0];
    const r = await s.feature(part, 'Pad.Shape.brp', { id: 'F1', name: 'Pad', place });
    if (isWhy(r)) throw new Error(r.why);
    part.features.push(r.feature);
    expect(await s.sameSolid(part, 'Pad.Shape.brp', { place })).toMatchObject({ same: true, diff: '' });
    expect((await s.sameSolid(part, 'Pad.Shape.brp')).same).toBe(false);
    expect(await s.measure('Nothing.Shape.brp')).toEqual({ why: 'the file holds no shape for it' });
  }, 60000);

  it('a mirrored place gives the mirror image', async () => {
    const s = await open('12_sketch_slot_arcs'), file = 'Pad.Shape.brp';
    // mirror in x, then a turn about a slanted axis and a shift
    const c = Math.cos(0.7), q = Math.sin(0.7), place = [-c, 0, q, 3, 0, 1, 0, -4, q, 0, c, 5];
    const a = await s.measure(file), b = await s.measure(file, place);
    if (isWhy(a) || isWhy(b)) throw new Error(JSON.stringify([a, b]));
    expect(b.volume).toBeCloseTo(a.volume, 6);
    for (let i = 0; i < 3; i++) expect(b.com![i]).toBeCloseTo(place[i * 4] * a.com![0] + place[i * 4 + 1] * a.com![1] + place[i * 4 + 2] * a.com![2] + place[i * 4 + 3], 6);
    const part = empty(), r = await s.feature(part, file, { id: 'F1', name: 'Pad', place });
    if (isWhy(r)) throw new Error(r.why);
    part.features.push(r.feature);
    expect((await s.sameSolid(part, file, { place })).diff).toBe('');
  }, 60000);

  it('a turned ring of holes with the same volume, area, centre and inertia is not the same solid', async () => {
    const plate = (turn: number): PartLike => {
      const at = (i: number) => { const a = turn + (i * Math.PI) / 2; return { x: 10 * Math.cos(a), y: 10 * Math.sin(a) }; };
      const box = [[-20, -20], [20, -20], [20, 20], [-20, 20]];
      return { ...empty(), features: [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, constraints: [],
        points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...box.map(([x, y], i) => ({ id: `p${i}`, x, y })), ...[0, 1, 2, 3].map((i) => ({ id: `c${i}`, ...at(i) }))],
        entities: [...box.map((_, i) => ({ type: 'line', id: `l${i}`, p1: `p${i}`, p2: `p${(i + 1) % 4}` })), ...[0, 1, 2, 3].map((i) => ({ type: 'circle', id: `h${i}`, c: `c${i}`, r: 2 }))] },
        { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5 }] };
    };
    // the stored side is stood in for by the plate at 0 degrees, held under a stored tag
    const s = new StoredShapes(k, () => undefined);
    await k.request({ type: 'regen', tag: 'plate-0', part: plate(0) });
    const m = (await k.request({ type: 'massProps', tag: 'plate-0', bodies: true })).result as { volume: number; area: number; com: number[]; inertia: number[][] };
    const edges = [0, 1, 2, 3].map((i) => ({ index: i + 1, faces: [], mid: [10 * Math.cos((i * Math.PI) / 2) + 2, 10 * Math.sin((i * Math.PI) / 2), 2.5], start: [20, 20, 0], end: [20, 20, 5], kind: 'line', length: 5, degenerate: false }));
    s.load = async () => ({ tag: 'plate-0', measure: { volume: m.volume, area: m.area, com: m.com, inertia: m.inertia.flat(), solids: 1 }, edges, faces: [], box: null });
    expect((await s.sameSolid(plate(0), 'x')).diff).toBe('');
    expect((await s.sameSolid(plate(Math.PI / 4), 'x')).diff).toMatch(/an edge of it lies/);
  }, 60000);

  it('a small thing that is only here is not the same solid, though every stored edge lies on it and the numbers agree', async () => {
    const box = (id: string, x: number, y: number, a: number) => ({ type: 'sketch', id, plane: { kind: 'std', id: 'front' }, constraints: [],
      points: [[x, y], [x + a, y], [x + a, y + a], [x, y + a]].map(([u, v], i) => ({ id: `p${i}`, x: u, y: v })), entities: [0, 1, 2, 3].map((i) => ({ type: 'line', id: `l${i}`, p1: `p${i}`, p2: `p${(i + 1) % 4}` })) });
    const plate = { ...empty(), seq: 3, features: [box('F1', -50, -50, 100), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 20 }] };
    const pit = { ...plate, seq: 5, features: [...plate.features, box('F3', 7, 8, 0.2), { type: 'extrude', id: 'F4', op: 'cut', sketch: 'F3', end: 'blind', depth: 0.2, flip: true }] };
    const s = new StoredShapes(k, () => undefined), view = (await k.request({ type: 'regen', tag: 'plate', part: plate })).result as { body: { edges: Array<{ pts: number[][]; mid: number[] }> } };
    const m = (await k.request({ type: 'massProps', tag: 'plate', bodies: true })).result as { volume: number; area: number; com: number[]; inertia: number[][] };
    const edges = view.body.edges.map((e, i) => ({ index: i + 1, faces: [], mid: e.mid, start: e.pts[0], end: e.pts[e.pts.length - 1], kind: 'line', length: 1, degenerate: false }));
    s.load = async () => ({ tag: 'plate', measure: { volume: m.volume, area: m.area, com: m.com, inertia: m.inertia.flat(), solids: 1 }, edges, faces: [], box: null });
    expect((await s.sameSolid(plate, 'x')).diff).toBe('');
    const c = await s.sameSolid(pit, 'x'); expect(c.got?.area).toBeCloseTo(m.area + 0.16, 6); expect(c.diff).toMatch(/an edge made here lies 0.20 mm off/);
  }, 60000);
});
