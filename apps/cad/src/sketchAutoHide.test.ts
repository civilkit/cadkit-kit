import { describe, expect, it } from 'vitest';
import { hiddenByDocument, sketchesToHide } from './sketchAutoHide';

const sk = (id: string) => ({ id, type: 'sketch' });
describe('sketchesToHide', () => {
  it('a feature just made from a sketch hides that sketch; sketches nothing used stay', () => {
    const prev = [sk('F1'), { id: 'F2', type: 'extrude', sketch: 'F1' }, sk('F3')];
    const next = [...prev, { id: 'F4', type: 'extrude', op: 'cut', sketch: 'F3' }];
    expect(sketchesToHide(prev, next)).toEqual(['F3']);
    expect(sketchesToHide(prev, [...prev, sk('F5')])).toEqual([]);
  });
  it('a loft names several sketches; each is hidden once', () => {
    const prev = [sk('F1'), sk('F2')];
    expect(sketchesToHide(prev, [...prev, { id: 'F3', type: 'loft', sketches: ['F1', 'F2'] }])).toEqual(['F1', 'F2']);
  });
  it('opening another document, undoing or reordering hides nothing', () => {
    const prev = [sk('F1'), { id: 'F2', type: 'extrude', sketch: 'F1' }];
    expect(sketchesToHide(null, prev)).toEqual([]);
    expect(sketchesToHide(prev, [sk('A'), { id: 'B', type: 'extrude', sketch: 'A' }, sk('C')])).toEqual([]);
    expect(sketchesToHide(prev, prev.slice(0, 1))).toEqual([]);
  });
});

describe('hiddenByDocument', () => {
  it('lists the features the document marks visible:false, and only those', () => {
    expect(hiddenByDocument([{ id: 'F1', type: 'plane', visible: false }, { id: 'F2', type: 'sketch' }, { id: 'F3', type: 'sketch', visible: true }, { id: 'F4', type: 'sketch', visible: false }])).toEqual(['F1', 'F4']);
    expect(hiddenByDocument([])).toEqual([]);
  });
});
