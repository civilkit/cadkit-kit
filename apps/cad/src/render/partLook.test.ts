import { describe, expect, it } from 'vitest';
import { copiedLook, faceAreas, identicalRows, pickedPart } from './partLook';
import type { BodyRow } from '../bodies';

const row = (key: string, faces: string[], volume: number | null, extra: Partial<BodyRow> = {}): BodyRow => ({ key, name: key, named: true, faces, edges: [], origin: null, volume, look: {}, hidden: false, ...extra });

// one right triangle per face, legs a and b
const mesh = (faces: Array<[string, number, number]>) => ({
  positions: faces.flatMap(([, a, b], i) => [i * 100, 0, 0, i * 100 + a, 0, 0, i * 100, b, 0]),
  triFace: faces.map((_, i) => i),
  faceIds: faces.map(([f]) => f),
});

describe('the part clicked in Photo preview', () => {
  const rows = [row('a', ['a1', 'a2'], 100), row('b', ['b2', 'b1'], 100.01), row('c', ['c1', 'c2'], 100), row('d', ['d1'], 100)];
  const areas = faceAreas(mesh([['a1', 10, 10], ['a2', 4, 5], ['b1', 4, 5.001], ['b2', 10, 10], ['c1', 10, 10], ['c2', 8, 8], ['d1', 10, 10]]));

  it('is the body holding the clicked face, and none for empty space', () => {
    expect(pickedPart(rows, 'b1')).toBe('b');
    expect(pickedPart(rows, 'nothing')).toBeNull();
    expect(pickedPart(rows, null)).toBeNull();
  });
  it('measures each face from the display mesh', () => {
    expect(areas.get('a1')).toBeCloseTo(50);
    expect(areas.get('a2')).toBeCloseTo(10);
  });
  it('counts as identical the bodies with the same volume and the same face areas, itself included', () => {
    expect(identicalRows(rows, 'a', areas).map((r) => r.key)).toEqual(['a', 'b']);
    expect(identicalRows(rows, 'c', areas).map((r) => r.key)).toEqual(['c']);   // same volume and face count, one face differs
    expect(identicalRows(rows, 'd', areas).map((r) => r.key)).toEqual(['d']);
    expect(identicalRows(rows, 'gone', areas)).toEqual([]);
  });
  it('never calls a sheet identical to a solid', () => {
    const two = [row('a', ['a1', 'a2'], 100), row('s', ['b1', 'b2'], null, { surface: true })];
    expect(identicalRows(two, 'a', areas).map((r) => r.key)).toEqual(['a']);
  });
  it('copies the whole look, clearing what the source does not set', () => {
    expect(copiedLook({ color: '#ff0000', finish: 'chrome' })).toEqual({ color: '#ff0000', finish: 'chrome', opacity: undefined, metallic: undefined, roughness: undefined, clearcoat: undefined, texture: undefined });
  });
});
