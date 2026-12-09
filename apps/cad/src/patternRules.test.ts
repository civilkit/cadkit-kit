import { describe, expect, it } from 'vitest';
import './i18n';
import { clearSkipPatch, copyCountOf, lastCopyOf, parseSkip, reconcileSkip, skipOf, skipText, toggleSkipPatch, axisFor, axisStateOf, dirChoiceOf, patchAxisPart, patchDir2, patchDirChoice, patchDirVector, patchDistanceType, toPatch, toValue } from './patternRules';
import { chainLength, pathPatternOps } from './featureCreators';
import type { Ctx } from './featureCommands';

describe('pattern rules', () => {
  it('distance types carry the span over and drop what the new type does not read', () => {
    expect(patchDistanceType({ count: 5, spacing: 15 }, '', 'extent')).toEqual({ distanceType: 'extent', extent: 60, to: null, toOffset: null });
    expect(patchDistanceType({ count: 5, distanceType: 'extent', extent: 60 }, '', 'spacing')).toEqual({ distanceType: null, extent: null, spacing: 15, to: null, toOffset: null });
    expect(patchDistanceType({ count2: 3, spacing2: 4 }, '2', 'toObject')).toEqual({ distanceType2: 'toObject', extent2: null });
  });
  it('direction 2 on and off', () => {
    expect(patchDir2({ spacing: 7 }, 'z')).toEqual({ dir2: { kind: 'axis', axis: 'z' }, count2: 2, spacing2: 7 });
    expect(patchDir2({ dir2: { kind: 'axis', axis: 'z' }, count2: 4 }, 'y')).toEqual({ dir2: { kind: 'axis', axis: 'y' } });
    expect(Object.values(patchDir2({}, ''))).toEqual(Array(8).fill(null));
  });
  it('To object values', () => {
    expect(toValue({ kind: 'feature', id: 'F3' })).toBe('feature:F3');
    expect(toValue([1, 2, 3])).toBe('point');
    expect(toValue(undefined)).toBe('');
    expect(toPatch('2', 'face:F2.S.e2', null)).toEqual({ to2: { kind: 'face', id: 'F2.S.e2' } });
    expect(toPatch('', 'point', [1, 2, 3])).toEqual({ to: [1, 2, 3] });
    expect(toPatch('', '', null)).toEqual({ to: null });
  });
});

describe('pattern on path command', () => {
  const pts = [{ id: 'a', x: 10, y: 10 }, { id: 'b', x: 50, y: 10 }, { id: 'c', x: 50, y: 50 }, { id: 'd', x: 90, y: 50 }];
  const path = { type: 'sketch', id: 'F5', points: pts, entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'arc', id: 'e2', c: 'c', p1: 'b', p2: 'd' }] };
  it('measures a chain of lines and arcs', () => {
    expect(chainLength(path)).toBeCloseTo(40 + 20 * Math.PI, 9);
    expect(chainLength({ ...path, entities: [{ type: 'spline', id: 'e1', pts: ['a', 'b', 'c'] }] })).toBeNull();
  });
  it('repeats the last feature 3 times over the whole newest open sketch', () => {
    const doc = { features: [{ type: 'extrude', id: 'F2' }, { type: 'hole', id: 'F4' }, path] };
    const c = { doc, selection: [], mode: 'face', box: { min: [0, 0, 0], max: [100, 100, 10] }, edges: [] } as unknown as Ctx;
    expect(pathPatternOps(c)).toEqual([{ op: 'add', feature: { type: 'curvepattern', seeds: ['F4'], path: { kind: 'sketch', id: 'F5' }, count: 3, distanceType: 'extent', extent: +(40 + 20 * Math.PI).toFixed(6) } }]);
    expect(pathPatternOps({ ...c, doc: { features: doc.features.slice(0, 2) } } as unknown as Ctx)).toBeNull();
  });
});

describe('direction and axis rules', () => {
  it('direction choice reads a world axis, a vector or a picked reference', () => {
    expect(dirChoiceOf({ dir: { kind: 'axis', axis: 'y' } })).toBe('y');
    expect(dirChoiceOf({ dir: { kind: 'vector', dir: [1, 1, 0] } })).toBe('vector');
    expect(dirChoiceOf({ dir: { kind: 'edge', faces: ['a', 'b'] } })).toBe('ref');
    expect(dirChoiceOf({ dir: { kind: 'face', id: 'F1.C1' } })).toBe('ref');
    expect(dirChoiceOf({})).toBe('');
    expect(patchDirChoice({ dir: { kind: 'axis', axis: 'y' } }, '', 'vector')).toEqual({ dir: { kind: 'vector', dir: [0, 1, 0] } });
    expect(patchDirVector({ dir: { kind: 'vector', dir: [1, 0, 0] } }, '', 1, 2)).toEqual({ dir: { kind: 'vector', dir: [1, 2, 0] } });
    expect(patchDirVector({ dir: { kind: 'vector', dir: [1, 0, 0] } }, '', 1, '=a')).toEqual({});
    expect(patchDirVector({ dir: { kind: 'vector', dir: [1, 0, 0] } }, '', 1, '')).toEqual({});
  });
  it('a world axis through the origin writes the old form; away from it, a point and a direction', () => {
    expect(axisFor('z', [0, 0, 0], [0, 0, 1])).toEqual({ kind: 'axis', axis: 'z' });
    expect(axisFor('z', [40, 0, 0], [0, 0, 1])).toEqual({ kind: 'axis', point: [40, 0, 0], dir: [0, 0, 1] });
    expect(axisFor('custom', [0, 0, 0], [1, 1, 0])).toEqual({ kind: 'axis', point: [0, 0, 0], dir: [1, 1, 0] });
    expect(axisStateOf({})).toMatchObject({ choice: 'z' });
    expect(axisStateOf({ axis: { kind: 'axis', point: [5, 0, 0], dir: [0, 2, 0] } })).toMatchObject({ choice: 'y', point: [5, 0, 0] });
    expect(axisStateOf({ axis: { kind: 'axis', point: [5, 0, 0], dir: [0, 0, -1] } }).choice).toBe('custom');
    expect(axisStateOf({ axis: { kind: 'edge', faces: ['a', 'b'] } }).choice).toBe('ref');
    expect(patchAxisPart({ axis: { kind: 'edge', faces: ['a', 'b'] } }, 'point', 0, 3)).toEqual({});
  });
});

describe('leaving copies out of a pattern (skip)', () => {
  const lp = (over: Record<string, unknown> = {}) => ({ type: 'lpattern', dir: { kind: 'axis', axis: 'x' }, spacing: 10, count: 5, ...over });
  it('the copies are numbered from 1 (the seed is 0): a one-direction pattern has count - 1, a grid has count x count2 x count3 - 1', () => {
    expect(copyCountOf(lp())).toBe(5);
    expect(lastCopyOf(lp())).toBe(4);
    expect(lastCopyOf(lp({ dir2: { kind: 'axis', axis: 'y' }, count2: 3 }))).toBe(14);
    expect(lastCopyOf(lp({ dir2: { kind: 'axis', axis: 'y' }, count2: 3, dir3: { kind: 'axis', axis: 'z' }, count3: 2 }))).toBe(29);
    expect(lastCopyOf({ type: 'cpattern', count: 6, angle: 360 })).toBe(5);
    expect(lastCopyOf({ type: 'curvepattern', count: 4 })).toBe(3);
    // a count that cannot be told here: nothing to leave out
    for (const c of [{ count: 'N' }, { count: undefined }, { count: 0 }, { count: 2.5 }]) expect(lastCopyOf(lp(c))).toBe(0);
    expect(lastCopyOf(lp({ dir2: { kind: 'axis', axis: 'y' }, count2: 'M' }))).toBe(0);
    expect(copyCountOf(lp({ count: '4' }))).toBe(4);   // a typed number that was kept as text
  });
  it('the list keeps only what means something, sorted and once; toggling adds, removes and clears (null = no field)', () => {
    expect(skipOf(lp({ skip: [4, 2, 2, 0, 9, 1.5, 'x', -1] }))).toEqual([2, 4]);
    expect(skipOf(lp())).toEqual([]);
    expect(toggleSkipPatch(lp(), 3)).toEqual({ skip: [3] });
    expect(toggleSkipPatch(lp({ skip: [3] }), 1)).toEqual({ skip: [1, 3] });
    expect(toggleSkipPatch(lp({ skip: [1, 3] }), 3)).toEqual({ skip: [1] });
    expect(toggleSkipPatch(lp({ skip: [3] }), 3)).toEqual({ skip: null });
    expect(clearSkipPatch()).toEqual({ skip: null });
  });
  it('when the count drops, the numbers past the new last copy go (null when nothing is out of range or the count is unknown)', () => {
    expect(reconcileSkip(lp({ count: 3, skip: [1, 2, 4] }))).toEqual({ skip: [1, 2] });
    expect(reconcileSkip(lp({ count: 2, skip: [3, 4] }))).toEqual({ skip: null });
    expect(reconcileSkip(lp({ count: 5, skip: [1, 4] }))).toBeNull();
    expect(reconcileSkip(lp({ count: 'N', skip: [9] }))).toBeNull();
    expect(reconcileSkip(lp())).toBeNull();
    expect(reconcileSkip({ type: 'mirror', skip: [9], count: 2 })).toBeNull();
    expect(reconcileSkip(lp({ count: 4, skip: [0, 2] }))).toEqual({ skip: [2] });   // the seed cannot be left out
  });
  it('a typed list: numbers, ranges, commas or spaces; what is outside 1..last or not a number is reported', () => {
    expect(parseSkip('2, 5-7', 9)).toEqual({ skip: [2, 5, 6, 7], bad: [] });
    expect(parseSkip('3 3  1', 9)).toEqual({ skip: [1, 3], bad: [] });
    expect(parseSkip('0, 10, x, 4-2, 8', 9)).toEqual({ skip: [8], bad: ['0', '10', 'x', '4-2'] });
    expect(parseSkip('', 9)).toEqual({ skip: [], bad: [] });
    expect(skipText([2, 5])).toBe('2, 5');
  });
});
