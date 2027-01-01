// Which copy of a stored shape is taken, with a stand-in for the kernel: the right numbers are not enough, every face must be drawn.
import { describe, expect, it } from 'vitest';
import { isWhy, nearTriangles, StoredShapes, undrawn } from './stored';

const STEP = `ISO-10303-21;
DATA;
#1=CARTESIAN_POINT('',(0.,0.,0.));
#2=DIRECTION('',(0.,1.,0.));
#3=DIRECTION('',(0.,0.,1.));
#4=AXIS2_PLACEMENT_3D('',#1,#2,#3);
#5=CIRCLE('',#4,2.);
#8=AXIS1_PLACEMENT('',#1,#3);
#9=SURFACE_OF_REVOLUTION('',#5,#8);
#10=ADVANCED_FACE('',(#20),#9,.T.);
ENDSEC;
`;
const mass = { volume: 10, area: 20, com: [0, 0, 0], inertia: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], bodies: [{ volume: 10, area: 20, com: [0, 0, 0] }] };
/** `draws(text)`: the faces of that copy without triangles */
function kernel(draws: (text: string) => string[]) {
  const held = new Map<string, string>();
  return { request: async (m: any) => {
    if (m.type === 'importBrep') return { ok: true, result: { body: {}, import: { parts: [{ outcome: 'solid' }], sourceIndex: { edges: [], faces: [] } } } };
    if (m.type === 'step') return { ok: true, result: STEP };
    if (m.type === 'regen') { const text = Object.values(m.part.blobs)[0] as string; held.set(m.tag, text); return { ok: true, result: { errors: text.includes('SURFACE_OF_REVOLUTION') ? [['F1', { code: 'refused' }]] : [] } }; }
    if (m.type === 'massProps') return { ok: true, result: mass };
    if (m.type === 'exportMesh') return { ok: true, result: { triangles: 5, failed: draws(held.get(m.tag) ?? '') } };
    return { ok: false };
  } };
}
const brep = `DBRep_DrawableShape\n\nCASCADE Topology V1, (c) Matra-Datavision\nLocations 0\n`;

describe('the copy of a stored shape', () => {
  it('of two that measure the same, the one that is drawn whole', async () => {
    const s = new StoredShapes(kernel((t) => (t.includes('#9,.F.)') ? [] : ['F1.I1F1'])), () => brep), t = await s.step('a.brp');
    if (isWhy(t)) throw new Error(t.why);
    expect(t).toContain('SPHERICAL_SURFACE'); expect(t).toContain('#9,.F.)');
  });
  it('a shape asked for with a place that moves nothing is read once', async () => {
    let read = 0; const k = kernel(() => []), s = new StoredShapes({ request: (m: any) => { if (m.type === 'importBrep') read++; return k.request(m); } }, () => brep);
    await s.load('a.brp'); await s.load('a.brp', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); await s.step('a.brp', [1, -0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    expect(read).toBe(1);
  });
  it('when none is, the first; the finished part is looked at again', async () => {
    const t = await new StoredShapes(kernel(() => ['F1.I1F1']), () => brep).step('a.brp');
    expect(t).toContain('#9,.T.)');
  });
  it('a solid that only counts as one far from the origin is copied there and put back', async () => {
    const line = 'Curve2ds 0\nCurves 0\nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 0\nTriangulations 0\n\nTShapes 1\nSo\n\n0101000\n*\n\n+1 0\n', seen: string[] = [];
    const run = async (off: number) => {
      const base = kernel(() => []), s = new StoredShapes({ request: async (m: any) => {
        if (m.type === 'importBrep') { const far = /0 1 (\S+)\n/.exec(m.data)?.[1] ?? '0'; seen.push(far); return { ok: true, result: { errors: [], body: {}, import: { parts: [far === '-1000' ? { outcome: 'solid' } : { outcome: 'surface', reasons: [{ code: 'VOLUME_NONPOSITIVE', message: 'no volume' }] }], sourceIndex: { edges: [{ mid: [1, 2, 3], start: [1, 2, 3], end: [1, 2, 3] }], faces: [] } } } }; }
        if (m.type === 'regen') return { ok: true, result: { errors: [] } };
        if (m.type === 'closestPoint') return { ok: true, result: { results: m.points.map((p: number[]) => ({ distance: p[2] === 3 ? off : 0 })) } };
        return base.request(m);
      } }, () => brep + line);
      return s.load('a.brp');
    };
    expect(await run(0)).toMatchObject({ measure: { volume: 10 }, edges: [{ mid: [1, 2, 3] }] }); expect(seen).toEqual(['0', '1000', '-1000']);
    expect(await run(1)).toEqual({ why: 'no volume' }); // not back in its place: the reason of the first reading
  });
  it('a closed shape that comes in as surfaces, because its volume does not add up, is taken from its copy when that is right in every way', async () => {
    const V = [[0, 0, 0], [3, 0, 0], [0, 3, 0], [0, 0, 3]], mesh = (s: number) => ({ positions: { data: Float32Array.from([[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].flatMap((x) => x.flatMap((i) => V[i].map((v) => v * s)))) } });
    const area = 13.5 + (Math.sqrt(3) / 4) * 18, one = { volume: 4.5, area, com: [0.75, 0.75, 0.75] };
    const run = async (x: { read?: number; copy?: number; off?: number; valid?: boolean; code?: string }) => {
      const s = new StoredShapes({ request: async (m: any) => {
        const ok = (result: unknown) => ({ ok: true, result });
        if (m.type === 'importBrep') return ok({ errors: [], body: { mesh: { positions: { data: new Float32Array() } } }, surfaces: [['I1', { mesh: mesh(x.read ?? 1) }]], import: { parts: [{ outcome: 'surface', reasons: [{ code: x.code ?? 'volumeUnverified', message: 'not trusted' }] }], sourceIndex: { faces: [], edges: [{ faces: [1, 2], mid: [1, 0, 0], start: [0, 0, 0], end: [3, 0, 0], degenerate: false }] } } });
        if (m.type === 'step') return ok(STEP);
        if (m.type === 'regen') return ok({ errors: [] });
        if (m.type === 'massProps') return ok({ ...one, inertia: mass.inertia, bodies: [one] });
        if (m.type === 'exportMesh') return ok({ triangles: 4, failed: [], ...mesh(x.copy ?? 1) });
        if (m.type === 'validate') return ok({ ok: x.valid ?? true });
        if (m.type === 'closestPoint') return ok({ results: m.points.map(() => ({ distance: x.off ?? 0 })) });
        return { ok: false };
      } }, () => brep), l = await s.load('a.brp');
      return isWhy(l) ? l.why : [l.measure.volume, l.edges.length, await s.step('a.brp') === STEP];
    };
    expect(await run({})).toEqual([4.5, 1, true]);
    expect(await run({ code: 'VOLUME_NONPOSITIVE' })).toEqual([4.5, 1, true]);
    for (const wrong of [{ read: 1.1 }, { copy: 1.1 }, { off: 1 }, { valid: false }, { code: 'EULER' }]) expect(await run(wrong), JSON.stringify(wrong)).toBe('not trusted');
  });
  it('a face that only the coarse mesh leaves out is drawn', async () => {
    const by = (failed: Record<string, string[]>) => undrawn({ request: async (m) => ({ ok: true, result: { triangles: 9, failed: failed[m.quality as string] } }) });
    expect(await by({ coarse: ['a', 'b', 'c'], normal: [] })).toBe(0); expect(await by({ coarse: ['a', 'b'], normal: ['b', 'd'] })).toBe(1);
  });
  it('counts the faces without triangles; no answer is not "none"', async () => {
    const one = (result: unknown, ok = true) => undrawn({ request: async () => ({ ok, result }) });
    expect(await one({ triangles: 9, failed: [] })).toBe(0); expect(await one({ triangles: 9, failed: ['a', 'b'] })).toBe(2);
    expect(await one({ triangles: 0, failed: [] })).toBe(Infinity); expect(await one({ triangles: 9 })).toBe(Infinity); expect(await one(null, false)).toBe(Infinity);
  });
  it('a body whose triangles leave a hole is not drawn, the skin of a closed one is', async () => {
    const V = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], F = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]], data = (f: number[][]) => Float32Array.from(f.flatMap((t) => t.flatMap((i) => V[i])));
    const by = (coarse: number[][], normal: number[][]) => undrawn({ request: async (m) => ({ ok: true, result: { triangles: 4, failed: [], positions: { data: data(m.quality === 'coarse' ? coarse : normal) } } }) });
    expect(await by(F, F)).toBe(0); expect(await by(F.slice(1), F)).toBe(0); expect(await by(F.slice(1), F.slice(1))).toBe(1); expect(await by([...F, F[3]], [...F, F[3]])).toBe(1);
  });
  it('tells whether a triangle comes near a point: over it, beside a side, at a corner', () => {
    const t = [0, 0, 0, 4, 0, 0, 0, 4, 0];
    for (const [p, d] of [[[1, 1, 0.5], 0.5], [[1, 1, -0.5], 0.5], [[2, -0.5, 0], 0.5], [[3, 3, 0], Math.SQRT2], [[-3, -4, 0], 5], [[5, 0, 0], 1]] as Array<[number[], number]>) { expect(nearTriangles(p, t, d + 1e-6)).toBe(true); expect(nearTriangles(p, t, d - 1e-6)).toBe(false); }
    expect(nearTriangles([1, 0, 0], [0, 0, 0, 2, 0, 0, 4, 0, 0], 1e-6)).toBe(true); // (one without an area)
  });
  it('the points of many results are asked for in portions the kernel takes; one far point on either side, or no answer, is not the same', async () => {
    const run = async (far: number, ok = true, mine: number[][] | null = [[0, 0, 0], [5, 0, 0]], skin: number[] = [], box = (_: number): { min: number[]; max: number[] } | null => null, time = Infinity) => {
      const asked: Array<[string, number]> = [];
      const s = new StoredShapes({ request: async (m: any) => {
        if (m.type === 'closestPoint') { asked.push([m.tag, m.points.length]); return m.points.length > 2000 || !ok ? { ok: false } : { ok, result: { results: m.points.map((p: number[]) => ({ distance: p[0] === far ? 1 : 0 })).map((x: unknown, i: number) => (i >= time ? null : x)) } }; }
        if (m.type === 'exportMesh') return { ok: true, result: { chord: 0.01, positions: { data: Float32Array.from(skin) } } };
        if (m.type === 'regen' && !m.opts?.noView) return { ok: true, result: { errors: [], body: mine ? { faces: [{ id: 'a' }], edges: [{ pts: mine, mid: [7.5, 0, 0], faces: ['a'] }] } : null } };
        return m.type === 'massProps' ? { ok: true, result: { ...mass, volume: 100, area: 200, bodies: Array.from({ length: 10 }, () => mass.bodies[0]), inertia: undefined } } : { ok: true, result: { errors: [] } };
      } }, () => undefined);
      s.load = async (file) => ({ tag: file, measure: { ...mass, inertia: mass.inertia.flat(), solids: 1 }, faces: [], box: box(Number(file)), edges: Array.from({ length: 300 }, (_, i) => ({ index: i, faces: [], mid: [Number(file) * 1000 + i, 0, 1], start: [-1, 0, 0], end: [-2, 0, 0], kind: 'line', length: 1, degenerate: false })) });
      return { asked, ...(await s.sameAll({ features: [] }, Array.from({ length: 10 }, (_, i) => ({ file: String(i) })))) };
    };
    // every point of the stored edges (each once for its shape), then those made here on the stored shapes until each has been on one
    expect(await run(-5)).toMatchObject({ same: true, asked: [['fc-part', 2000], ['fc-part', 1020], ['0', 3]] });
    expect((await run(9100)).diff).toMatch(/an edge of it lies 1.0 mm off/); expect(await run(-5, false)).toMatchObject({ same: false, diff: 'its surface could not be compared' });
    const other = await run(7.5); expect(other.diff).toMatch(/an edge made here lies 1.0 mm off/); expect(other.asked.slice(2)).toEqual([['0', 3], ...Array.from({ length: 9 }, (_, i) => [String(i + 1), 1])]);
    // (the triangles pass right by it: the kernel missed the place; or they are as far off as it says)
    expect(await run(7.5, true, undefined, [7, -1, 0.01, 9, -1, 0.01, 7, 3, 0.01])).toMatchObject({ same: true }); expect((await run(7.5, true, undefined, [7, -1, 1, 9, -1, 1, 7, 3, 1])).same).toBe(false);
    // a point is asked for only of the shapes whose box it is in; one that is in none is off by the way to the nearest
    const at = (i: number) => ({ min: [i * 5 - 1, -1, -1], max: [i * 5 + 1, 1, 1] });
    expect((await run(-5, true, [[0, 0, 0], [15, 0, 0]], [], at)).asked.slice(2)).toEqual([['0', 1], ['3', 1]]);
    expect(await run(-5, true, [[0, 0, 0], [0, 0, 5]], [], at)).toMatchObject({ same: false, diff: 'an edge made here lies 4.0 mm off' });
    // (when the time for a question is over, the points that are left are asked for again; no answer to any of them is none)
    expect(await run(-5, true, undefined, [], undefined, 1500)).toMatchObject({ same: true, asked: [['fc-part', 2000], ['fc-part', 1500], ['fc-part', 20], ['0', 3]] });
    expect((await run(9100, true, undefined, [], undefined, 700)).diff).toMatch(/an edge of it lies 1.0 mm off/);
    expect(await run(-5, true, undefined, [], undefined, 0)).toMatchObject({ same: false, diff: 'its surface could not be compared' });
    expect((await run(-5, true, null)).diff).toBe('its edges could not be compared');
  });
});
