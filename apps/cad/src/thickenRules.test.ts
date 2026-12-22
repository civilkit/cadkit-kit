// The Thicken panel: its list of surfaces (one Thicken feature each), the start thickness and the smaller ones tried after it.
import { describe, expect, it } from 'vitest';
import { onePerCode, findMax, findThickness, thickenGroupOps, thickenLadder, thickenStart, thickenSurfaceOf, toggleSurface } from './thickenRules';
import { FeatureMemory } from './featureMemory';

const sheet = (id: string) => ({ type: 'surfaceExtrude', id });
const thk = (id: string, surface: string, extra: object = {}) => ({ type: 'thicken', id, surface, thickness: 1, side: 'front', ...extra });
const doc = [sheet('F1'), sheet('F2'), sheet('F3'), thk('F4', 'F1'), thk('F5', 'F2')];

describe('start thickness', () => {
  const box = { min: [0, 0, 0], max: [150, 80, 40] };
  it('is 1 mm on a large part, not a tenth of it', () => expect(thickenStart(box, new FeatureMemory(() => null))).toBe(1));
  it('is smaller on a small part', () => expect(thickenStart({ min: [0, 0, 0], max: [4, 4, 4] }, new FeatureMemory(() => null))).toBeLessThan(1));
  it('is the last accepted thickness', () => {
    const m = new FeatureMemory(() => null);
    m.remember(thk('F4', 'F1', { thickness: 2.5 }));
    expect(thickenStart(box, m)).toBe(2.5);
  });
  it('is followed by halves of it', () => expect(thickenLadder(1)).toEqual([1, 0.5, 0.25, 0.125]));
});

describe('picking surfaces', () => {
  it('a face of a sheet names its surface; a face of a previewed wall names the surface it was made from', () => {
    expect(thickenSurfaceOf('F3.S.e1', doc)).toBe('F3');
    expect(thickenSurfaceOf('F4.front', doc)).toBe('F1');
    expect(thickenSurfaceOf('F9.x', doc)).toBeNull();
  });
  it('a click adds a surface and a second click takes it out', () => {
    expect(toggleSurface(['F1'], 'F3')).toEqual(['F1', 'F3']);
    expect(toggleSurface(['F1', 'F3'], 'F1')).toEqual(['F3']);
  });
});

describe('the edits', () => {
  it('a thickness goes to every Thicken of the group', () => {
    expect(thickenGroupOps(doc, ['F4', 'F5'], { thickness: 2 })).toEqual([
      { op: 'set', id: 'F4', path: 'thickness', value: 2 }, { op: 'set', id: 'F5', path: 'thickness', value: 2 }]);
  });
  it('an added surface gets a Thicken of its own with the same options', () => {
    const ops = thickenGroupOps(doc, ['F4'], { surfaces: ['F1', 'F3'], thickness: 2 });
    expect(ops).toContainEqual({ op: 'add', feature: { type: 'thicken', surface: 'F3', thickness: 2, side: 'front' } });
  });
  it('a removed surface takes its Thicken with it, keeping the one being edited', () => {
    expect(thickenGroupOps(doc, ['F4', 'F5'], { surfaces: ['F2'] })).toEqual([
      { op: 'set', id: 'F4', path: 'surface', value: 'F2' }, { op: 'remove', id: 'F5' }]);
  });
  it('a draft kept after a refusal becomes real', () => {
    const d = [sheet('F1'), thk('F4', 'F1', { suppressed: true, draftNew: true })];
    const ops = thickenGroupOps(d, ['F4'], { thickness: 0.2 });
    expect(ops).toEqual([{ op: 'replace', id: 'F4', feature: { type: 'thicken', id: 'F4', surface: 'F1', thickness: 0.2, side: 'front' } }]);
  });
  it('no surfaces, no edits', () => expect(thickenGroupOps(doc, ['F4'], { surfaces: [] })).toEqual([]));
});

describe('finding a thickness', () => {
  const over = (max: number) => async (t: number) => (t <= max ? { ok: true } : { ok: false, errors: [{ code: 'offsetTooLarge', params: { maxThickness: max, face: 'F1.S.e1' } }] });
  it('keeps a start that builds', async () => expect(await findThickness(over(5), 1)).toEqual({ value: 1, limit: null }));
  it('takes the kernel limit rounded down', async () => expect(await findThickness(over(0.77), 1)).toEqual({ value: 0.7, limit: { max: 0.77, face: 'F1.S.e1' } }));
  it('halves when no limit is named', async () => {
    const tried: number[] = [];
    const r = await findThickness(async (t) => { tried.push(t); return { ok: t < 0.3 }; }, 1);
    expect(r.value).toBe(0.25);
    expect(tried).toEqual([1, 0.5, 0.25]);
  });
  it('gives no value when nothing builds', async () => expect((await findThickness(async () => ({ ok: false }), 1)).value).toBeNull());
});

describe('the largest wall', () => {
  it('is the kernel\'s when it names one', async () => expect(await findMax(async () => ({ ok: false, errors: [['F4', { params: { maxThickness: 3, face: 'F1.S.e1' } }]] }), 1, 50)).toEqual({ max: 3, face: 'F1.S.e1' }));
  it('is found by halving when it does not', async () => {
    const r = await findMax(async (t) => ({ ok: t < 5 }), 1, 40);
    expect(r!.max).toBeGreaterThan(4.6);
    expect(r!.max).toBeLessThan(5);
  });
  it('is not said when a very thick wall builds', async () => expect(await findMax(async () => ({ ok: true }), 1, 40)).toBeNull());
});

describe('one refused value', () => {
  it('is one problem however many features it refuses', () => expect(onePerCode([{ code: 'offsetTooLarge', id: 'F4' }, { code: 'offsetTooLarge', id: 'F5' }, { code: 'thickenFailed', id: 'F6' }])).toEqual([{ code: 'offsetTooLarge', id: 'F4' }, { code: 'thickenFailed', id: 'F6' }]));
});
