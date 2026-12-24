import { beforeEach, describe, expect, it } from 'vitest';
import type { ParamDef } from '@kit/plugin';
import { boxesOverlap, cabinets, defaultPlace, forgetPlaces, placeParam, previewOverlapKeys, previewOverlaps, rememberPlace, withPlaceAnchor } from './pluginPlace';
import type { PluginDoc } from './pluginDoc';

const box = (min: number[], max: number[]) => ({ min, max });
const PARAMS: ParamDef[] = [
  { name: 'width', type: 'number', default: 600 },
  { name: 'place', type: 'enum', default: 'origin', options: [{ value: 'origin' }, { value: 'right' }, { value: 'left' }, { value: 'above' }] },
];
// one cabinet "A" from x 0..600 and one "B" from x 600..1200 (they touch)
const cabinet = (name: string, x0: number) => [
  { name: `${name} Side L`, bbox: box([x0, 0, 0], [x0 + 18, 560, 720]), volume: 1 },
  { name: `${name} Side R`, bbox: box([x0 + 582, 0, 0], [x0 + 600, 560, 720]), volume: 1 },
  { name: `${name} Back`, bbox: box([x0, 550, 0], [x0 + 600, 560, 720]), volume: 1 },
];
const doc = (bodies: PluginDoc['bodies'], selection: PluginDoc['selection'] = []): PluginDoc => ({ bodies, selection, parameters: [], components: {} });

beforeEach(() => forgetPlaces());

describe('the overlap test', () => {
  it('boxes overlap only when they share volume in all three axes; touching is not overlapping', () => {
    expect(boxesOverlap(box([0, 0, 0], [10, 10, 10]), box([5, 5, 5], [15, 15, 15]))).toBe(true);
    expect(boxesOverlap(box([0, 0, 0], [10, 10, 10]), box([10, 0, 0], [20, 10, 10]))).toBe(false);
    expect(boxesOverlap(box([0, 0, 0], [10, 10, 10]), box([5, 20, 5], [15, 30, 15]))).toBe(false);
    expect(boxesOverlap(box([0, 0, 0], [10, 10, 10]), box([0, 0, 0], [10, 10, 10]))).toBe(true);
  });
  it('a second cabinet at the origin over the first: every board of the new one is reported, even the exact copies', () => {
    const a = cabinet('A', 0);
    const shown = [...a, ...cabinet('B', 0)].map((b, i) => ({ key: `k${i}`, bbox: b.bbox }));
    expect(previewOverlaps(a, shown)).toEqual(['k3', 'k4', 'k5']);
  });
  it('a cabinet next to the row (touching the last one) is not an overlap', () => {
    const a = cabinet('A', 0);
    const shown = [...a, ...cabinet('B', 600)].map((b, i) => ({ key: `k${i}`, bbox: b.bbox }));
    expect(previewOverlaps(a, shown)).toEqual([]);
  });
  it('a preview that adds no bodies (it edits what is there) reports nothing; bodies without a box are ignored', () => {
    const a = cabinet('A', 0);
    expect(previewOverlaps(a, a.map((b, i) => ({ key: `k${i}`, bbox: b.bbox })))).toEqual([]);
    expect(previewOverlaps([], [{ key: 'x', bbox: null }])).toEqual([]);
    expect(previewOverlaps(a, [...a.map((b, i) => ({ key: `k${i}`, bbox: b.bbox })), { key: 'x', bbox: null }])).toEqual([]);
  });
});

describe('the preview that is on screen', () => {
  it('nothing to compare against gives nothing', () => {
    expect(previewOverlapKeys(null, [], undefined)).toEqual([]);
  });
});

describe('the default Place', () => {
  const AUTO: ParamDef[] = [{ name: 'place', type: 'enum', default: 'auto', options: [{ value: 'auto' }, { value: 'origin' }, { value: 'right' }, { value: 'left' }, { value: 'above' }] }];
  it('only a generator with an enum `place` that has origin and right has one', () => {
    expect(placeParam(PARAMS)?.name).toBe('place');
    expect(placeParam([{ name: 'place', type: 'enum', options: [{ value: 'origin' }] }])).toBeNull();
    expect(defaultPlace('w/cabinet', [{ name: 'width', type: 'number' }], doc(cabinet('A', 0)))).toBeNull();
  });
  it('a document without cabinets keeps the plugin default; one with cabinets starts next to the row', () => {
    expect(defaultPlace('w/cabinet', PARAMS, doc([]))).toBeNull();
    expect(defaultPlace('w/cabinet', AUTO, doc([{ name: 'Bracket', bbox: box([0, 0, 0], [1, 1, 1]), volume: 1 }]))).toBeNull();
    expect(defaultPlace('w/cabinet', PARAMS, doc(cabinet('A', 0)))).toBe('right');
    expect(defaultPlace('w/cabinet', AUTO, doc(cabinet('A', 0)))).toBe('right');
  });
  it("with a cabinet selected, the plugin's auto is left to go by the selection", () => {
    expect(defaultPlace('w/cabinet', AUTO, doc(cabinet('A', 0), [{ type: 'body', name: 'A Back' }]))).toBeNull();
  });
  it('the last choice is remembered per generator for the session: origin stays origin; a cabinet-relative choice needs a cabinet', () => {
    const row = doc(cabinet('A', 0));
    rememberPlace('w/cabinet', 'origin');
    expect(defaultPlace('w/cabinet', PARAMS, row)).toBe('origin');
    expect(defaultPlace('w/corner', PARAMS, row)).toBe('right');
    rememberPlace('w/cabinet', 'above');
    expect(defaultPlace('w/cabinet', PARAMS, row)).toBe('above');
    expect(defaultPlace('w/cabinet', PARAMS, doc([]))).toBeNull();
    rememberPlace('w/cabinet', 'gone');   // no longer an option
    expect(defaultPlace('w/cabinet', PARAMS, row)).toBe('right');
  });
  it('finds cabinets by the bodies sharing a prefix before " Side L", with the box of all their boards', () => {
    expect(cabinets([...cabinet('A', 0), ...cabinet('A 2', 600)]).map((c) => [c.name, c.box?.min[0], c.box?.max[0]])).toEqual([['A', 0, 600], ['A 2', 600, 1200]]);
  });
});

describe('the cabinet a run places next to', () => {
  const row = [...cabinet('A', 0), ...cabinet('B', 600)];
  it('nothing picked: right and above go by the last cabinet of the row, left by the first', () => {
    expect(withPlaceAnchor(PARAMS, { place: 'right' }, doc(row)).selection).toEqual([{ type: 'body', name: 'B Side L' }]);
    expect(withPlaceAnchor(PARAMS, { place: 'above' }, doc(row)).selection).toEqual([{ type: 'body', name: 'B Side L' }]);
    expect(withPlaceAnchor(PARAMS, { place: 'left' }, doc(row)).selection).toEqual([{ type: 'body', name: 'A Side L' }]);
  });
  it('a picked board or face of a cabinet is kept; origin, no cabinets or no Place choice change nothing', () => {
    const picked = doc(row, [{ type: 'face', body: 'A Back', index: 2 }]);
    expect(withPlaceAnchor(PARAMS, { place: 'right' }, picked)).toBe(picked);
    const d = doc(row);
    expect(withPlaceAnchor(PARAMS, { place: 'origin' }, d)).toBe(d);
    expect(withPlaceAnchor([{ name: 'width', type: 'number' }], { place: 'right' }, d)).toBe(d);
    const none = doc([{ name: 'Bracket', bbox: null, volume: 1 }]);
    expect(withPlaceAnchor(PARAMS, { place: 'right' }, none)).toBe(none);
  });
});
