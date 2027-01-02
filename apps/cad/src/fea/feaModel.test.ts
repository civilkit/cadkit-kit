import { describe, it, expect } from 'vitest';
import { bboxDiagonal, buildSetup, checkInput, defaultMaterial, faceGeometry, nodeValues, ramp, REFUSAL_CODES, refusalKey, resultMesh, retryFactor, usableMaterials, type FeaInput } from './feaModel';
import { BUILTIN_MATERIALS } from '../materials';
import { feaStrings } from '../locales/stress';
import { boxSurface, fakeResult } from './fakeFea';

const all = [...BUILTIN_MATERIALS];
const input = (o: Partial<FeaInput> = {}): FeaInput => ({ supports: ['left'], loads: [{ id: 1, kind: 'force', faces: ['top'], value: 100, dir: 'into' }], material: defaultMaterial(undefined, all), meshSize: null, ...o });
const setupOf = (i: FeaInput) => { const s = buildSetup(boxSurface(), i, 1); if ('ok' in s) throw new Error(s.error.code); return s; };

describe('materials', () => {
  it('takes the part material when it has the constants, else mild steel', () => {
    expect(defaultMaterial(undefined, all).name).toBe('Mild steel');
    expect(defaultMaterial('stainless steel 304', all).name).toBe('Stainless steel 304');
    expect(defaultMaterial('no such thing', all).name).toBe('Mild steel');
  });
  it('offers no woods and nothing without Young modulus and Poisson ratio', () => {
    const l = usableMaterials(all);
    expect(l.length).toBeGreaterThan(5);
    expect(l.every((m) => m.category !== 'Wood' && m.youngs! > 0 && m.poisson !== undefined)).toBe(true);
  });
});

describe('set-up', () => {
  it('knows face areas and outward normals', () => {
    const g = faceGeometry(boxSurface());
    expect(g.get('top')).toEqual({ area: 100, normal: [0, 0, 1] });
    expect(g.get('left')!.area).toBeCloseTo(10);
    expect(g.get('left')!.normal).toEqual([-1, 0, 0]);
    expect(bboxDiagonal(boxSurface())).toBeCloseTo(Math.hypot(10, 10, 1));
  });
  it('pushes a force into the face and converts GPa to MPa', () => {
    const s = setupOf(input());
    expect(s.loads).toEqual([{ face: 'top', force: [-0, -0, -100] }]);
    expect(s.supports).toEqual([{ face: 'left' }]);
    expect(s.material.youngsModulus).toBe(defaultMaterial(undefined, all).youngs! * 1000);
    expect(s.maxSize).toBe(1);
    expect(s.maxNodes).toBeGreaterThan(0);
  });
  it('shares a force over faces by area, and takes an axis direction', () => {
    const s = setupOf(input({ loads: [{ id: 1, kind: 'force', faces: ['top', 'right'], value: 110, dir: '+y' }] }));
    expect(s.loads!.map((l) => l.force![1])).toEqual([100, 10]);
  });
  it('sends a pressure as it is', () => {
    expect(setupOf(input({ loads: [{ id: 1, kind: 'pressure', faces: ['top', 'right'], value: 2, dir: 'into' }] })).loads).toEqual([{ face: 'top', pressure: 2 }, { face: 'right', pressure: 2 }]);
  });
  it('refuses a face that is gone, and an into-the-face force on a face with no single direction', () => {
    expect(buildSetup(boxSurface(), input({ supports: ['gone'] }), 1)).toMatchObject({ ok: false, error: { code: 'unknown_face', faces: ['gone'] } });
    const s = boxSurface();
    s.faces = s.faces.map(() => 'skin');   // every triangle on one closed face: the normals cancel
    expect(buildSetup(s, input({ supports: [], loads: [{ id: 1, kind: 'force', faces: ['skin'], value: 1, dir: 'into' }] }), 1)).toMatchObject({ ok: false, error: { code: 'curved_direction' } });
  });
  it('refuses early what cannot work', () => {
    const code = (o: Partial<FeaInput>) => checkInput(input(o))?.error.code ?? null;
    expect(code({})).toBeNull();
    expect(code({ supports: [] })).toBe('no_supports');
    expect(code({ loads: [] })).toBe('no_loads');
    expect(code({ loads: [{ id: 1, kind: 'force', faces: ['top'], value: NaN, dir: 'into' }] })).toBe('bad_value');
    expect(code({ meshSize: 0 })).toBe('bad_size');
    expect(code({ supports: ['top'] })).toBe('load_on_support');
  });
  it('retries only a size problem, and only a few times', () => {
    expect(retryFactor('too_large', 0)).toBeGreaterThan(1);
    expect(retryFactor('too_large', 4)).toBeNull();
    expect(retryFactor('poor_quality', 0)).toBeLessThan(1);
    expect(retryFactor('under_constrained', 0)).toBeNull();
  });
  it('has plain words for every refusal code', () => {
    for (const c of REFUSAL_CODES) expect(feaStrings[refusalKey(c)], c).toBeTruthy();
    expect(feaStrings[refusalKey('something new')]).toBeTruthy();
  });
});

describe('result', () => {
  it('colours each six-node triangle as four, from blue at zero to red at the peak', () => {
    const r = fakeResult();
    const m = resultMesh(r, 'stress');
    expect(m.indices).toHaveLength(12);
    expect(m.positions).toHaveLength(36);
    expect(m.colors).toHaveLength(36);
    expect(ramp(0)[2]).toBeGreaterThan(ramp(0)[0]);
    expect(ramp(1)[0]).toBeGreaterThan(ramp(1)[2]);
    expect(nodeValues(r, 'displacement')[5]).toBeCloseTo(0.005);
  });
});

describe('colour scales and limits', () => {
  const colourOf = (m: ReturnType<typeof resultMesh>, i: number) => m.colors.slice(3 * i, 3 * i + 3);
  it('has a second scale that starts green and ends red', () => {
    const [r0, g0] = ramp(0, 'heat'), [r1, g1] = ramp(1, 'heat');
    expect(g0!).toBeGreaterThan(r0!);
    expect(r1!).toBeGreaterThan(g1!);
  });
  it('colours between fixed limits, and holds the end colours beyond them', () => {
    const r = fakeResult({ vonMises: [0, 10, 20, 30, 40, 50] });
    const at = (range: [number, number]) => resultMesh(r, 'stress', 0, { range });
    const low = at([25, 45]), all = at([100, 200]);
    // every value under the lowest limit has the one bottom colour (up to shading)
    const hue = (c: number[]) => c.map((v) => v / Math.max(...c)).map((v) => v.toFixed(3)).join();
    expect(new Set(Array.from({ length: all.positions.length / 3 }, (_, i) => hue(colourOf(all, i)))).size).toBe(1);
    expect(new Set(Array.from({ length: low.positions.length / 3 }, (_, i) => hue(colourOf(low, i)))).size).toBeGreaterThan(1);
  });
  it('gives the element edges on request', () => {
    const r = fakeResult();
    expect(resultMesh(r, 'stress').edges).toBeUndefined();
    // one six-node triangle: its three sides, each through its mid node
    expect(resultMesh(r, 'stress', 0, { edges: true }).edges).toHaveLength(6 * 2 * 3);
  });
});

describe('the colours on the part are the legend’s', () => {
  it('are handed to the view in linear light, so they show as the legend shows them', () => {
    // one triangle lying flat: its shading is the same everywhere
    const r = fakeResult({ vonMises: [50, 50, 50, 50, 50, 50] });
    const m = resultMesh(r, 'stress', 0, { scale: 'heat', range: [0, 50] });
    const shown = m.colors.slice(0, 3).map((c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
    const red = ramp(1, 'heat'), shade = shown[0]! / red[0];
    expect(shade).toBeGreaterThan(0.7);
    expect(shade).toBeLessThanOrEqual(1.001);
    for (const k of [1, 2]) expect(shown[k]!).toBeCloseTo(red[k]! * shade, 4);
  });
});
