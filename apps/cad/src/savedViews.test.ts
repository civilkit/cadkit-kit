import { describe, expect, it } from 'vitest';
import { addView, LAYER_KEYS, cleanName, mergeViewField, nextViewName, readSavedViews, removeView, renameView, sameCamera, sanitizeSnapshot, updateView, viewShortcut, MAX_VIEWS, type ViewSnapshot } from './savedViews';
import { parseViewState, serializeViewState, viewStateKey } from './viewPersist';

const cam = { pos: [10, 20, 30] as [number, number, number], target: [0, 0, 0] as [number, number, number], zoom: 1, ortho: false };
const snap: ViewSnapshot = { camera: cam, up: 'z', look: { style: 'wireframe', light: 'contrast', intensity: 1.2, background: 'dark' }, edges: false, shader: { body: 'metallic', sky: 18 }, hiddenBodies: ['@body:F2.S1'] };

describe('sanitizeSnapshot', () => {
  it('keeps a complete view as it is', () => { expect(sanitizeSnapshot(snap)).toEqual(snap); });
  it('needs a camera; every other field may be missing (an older or hand-made view)', () => {
    expect(sanitizeSnapshot({})).toBeNull();
    expect(sanitizeSnapshot({ camera: { pos: [1, 2], target: [0, 0, 0], zoom: 1 } })).toBeNull();
    expect(sanitizeSnapshot({ camera: { ...cam, zoom: 0 } })).toBeNull();
    expect(sanitizeSnapshot({ camera: cam })).toEqual({ camera: cam });
  });
  it('drops invalid fields instead of guessing, clamps the strength and wraps the sky hour', () => {
    const r = sanitizeSnapshot({ camera: cam, up: 'x', look: { style: 'nope', light: 'flat', intensity: 9 }, edges: 'yes', shader: { body: 'weird', sky: 30 }, hiddenBodies: ['a', 5] })!;
    expect(r.up).toBeUndefined(); expect(r.look).toEqual({ light: 'flat', intensity: 2 }); expect(r.edges).toBeUndefined();
    expect(r.shader).toEqual({ body: 'standard', sky: 6 }); expect(r.hiddenBodies).toEqual(['a']);
  });
});

describe('the saved list', () => {
  it('reads views from the document field, skipping junk and duplicate ids and numbering a missing name', () => {
    const list = readSavedViews({ hiddenBodies: ['x'], saved: [{ id: 'v1', name: 'Front', ...snap }, { id: 'v1', name: 'dup', ...snap }, { name: 'no id', ...snap }, { id: 'v3', camera: 'bad' }, { id: 'v4', ...snap }] });
    expect(list.map((v) => [v.id, v.name])).toEqual([['v1', 'Front'], ['v4', 'View 2']]);
  });
  it('is empty for a document without the field or with something else in it', () => {
    expect(readSavedViews(undefined)).toEqual([]); expect(readSavedViews({ saved: 'x' })).toEqual([]); expect(readSavedViews({ hiddenBodies: [] })).toEqual([]);
  });
  it('adds with the first free default name, renames, updates the state but not the name, and removes', () => {
    let v = addView([], snap); v = addView(v, snap); v = addView(v, snap, '  Side   view ');
    expect(v.map((x) => x.name)).toEqual(['View 1', 'View 2', 'Side view']);
    expect(new Set(v.map((x) => x.id)).size).toBe(3);
    v = removeView(v, v[0].id);
    expect(nextViewName(v)).toBe('View 1');
    v = renameView(v, v[0].id, 'Top');
    expect(v[0].name).toBe('Top');
    expect(renameView(v, v[0].id, '   ')[0].name).toBe('Top');
    v = updateView(v, v[0].id, { camera: { ...cam, zoom: 3 } });
    expect(v[0].camera.zoom).toBe(3); expect(v[0].name).toBe('Top'); expect(v[0].look).toBeUndefined();
  });
  it('stops at the limit and cleans names', () => {
    let v: ReturnType<typeof addView> = [];
    for (let i = 0; i < MAX_VIEWS + 3; i++) v = addView(v, snap);
    expect(v).toHaveLength(MAX_VIEWS);
    expect(cleanName('x'.repeat(100))).toHaveLength(40);
  });
});

describe('the document field', () => {
  it('keeps the hidden bodies when the saved list changes and the other way round', () => {
    const v = addView([], snap);
    const a = mergeViewField({ hiddenBodies: ['b'] }, { saved: v })!;
    expect(a.hiddenBodies).toEqual(['b']); expect((a.saved as unknown[]).length).toBe(1);
    const b = mergeViewField(a, { hiddenBodies: [] })!;
    expect(b.hiddenBodies).toBeUndefined(); expect(b.saved).toBeDefined();
    expect(mergeViewField(b, { saved: [] })).toBeNull();
    expect(mergeViewField(null, { saved: null })).toBeNull();
  });
  it('does not alias the live list', () => {
    const v = addView([], snap); const f = mergeViewField(null, { saved: v })!;
    v[0].name = 'changed'; expect((f.saved as { name: string }[])[0].name).toBe('View 1');
  });
});

describe('shortcuts and camera comparison', () => {
  it('gives Alt+Shift+1..9 to the first nine and nothing after', () => {
    expect(viewShortcut(0)).toBe('Alt+Shift+1'); expect(viewShortcut(8)).toBe('Alt+Shift+9'); expect(viewShortcut(9)).toBeUndefined(); expect(viewShortcut(-1)).toBeUndefined();
  });
  it('compares cameras with a tolerance', () => {
    expect(sameCamera(cam, { ...cam })).toBe(true);
    expect(sameCamera(cam, { ...cam, pos: [10.001, 20, 30] })).toBe(true);
    expect(sameCamera(cam, { ...cam, pos: [11, 20, 30] })).toBe(false);
    expect(sameCamera(cam, { ...cam, ortho: true })).toBe(false);
  });
});

describe('the remembered current view', () => {
  it('round-trips and ignores damaged text', () => {
    expect(parseViewState(serializeViewState(snap))).toEqual(snap);
    expect(parseViewState(null)).toBeNull(); expect(parseViewState('{')).toBeNull(); expect(parseViewState('{"v":2}')).toBeNull();
    expect(parseViewState(JSON.stringify({ v: 1, view: { look: {} } }))).toBeNull();
  });
  it('is keyed by the part name', () => {
    expect(viewStateKey('Dash')).toBe('cad.viewstate.Dash'); expect(viewStateKey('')).toBe('cad.viewstate.(untitled)'); expect(viewStateKey(undefined)).toBe('cad.viewstate.(untitled)');
  });
});

describe('layers in a view', () => {
  const cam = { pos: [1, 2, 3], target: [0, 0, 0], zoom: 1, ortho: false };
  it('keeps the layer toggles it knows, drops unknown keys and non-booleans, never guesses', () => {
    const s = sanitizeSnapshot({ camera: cam, layers: { sketches: false, planes: true, grid: 'yes', bogus: true, tangent: false } })!;
    expect(s.layers).toEqual({ sketches: false, planes: true, tangent: false });
    expect(sanitizeSnapshot({ camera: cam, layers: { nope: true } })!.layers).toBeUndefined();
    expect(sanitizeSnapshot({ camera: cam, layers: 5 })!.layers).toBeUndefined();
  });
  it('a view saved before layers existed has none (restoring it leaves the layers alone)', () => {
    const list = readSavedViews({ saved: [{ id: 'v1', name: 'Old', camera: cam, edges: true }] });
    expect(list[0].layers).toBeUndefined();
  });
  it('covers every layer the Layers tab toggles', () => {
    expect([...LAYER_KEYS].sort()).toEqual(['axes', 'curves', 'dimensions', 'edges', 'grid', 'issues', 'planes', 'relations', 'sketches', 'tangent', 'threads']);
  });
  it('add and update store the layers; they round trip through the document field', () => {
    const layers = { edges: true, sketches: false, curves: true, planes: true, axes: false, grid: true, relations: false, dimensions: true, threads: false, tangent: true, issues: false };
    const a = addView([], { camera: cam as never, layers }, 'Front');
    expect(a[0].layers).toEqual(layers);
    const u = updateView(a, a[0].id, { camera: cam as never, layers: { ...layers, planes: false } });
    expect(u[0].layers!.planes).toBe(false);
    expect(readSavedViews(mergeViewField(null, { saved: u }))[0].layers).toEqual({ ...layers, planes: false });
  });
});
