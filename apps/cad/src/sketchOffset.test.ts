import { describe, expect, it } from 'vitest';
import { offsetDistance, offsetPlaneFeature } from './sketchOffset';

describe('sketch on a face at an offset', () => {
  it('reads the typed distance: a comma is a decimal point, 0 and anything that is not a number are no offset', () => {
    expect(offsetDistance('-5')).toBe(-5);
    expect(offsetDistance(' 2,5 ')).toBe(2.5);
    for (const bad of ['', '  ', '0', '0.0', 'abc', '5mm', 'NaN', 'Infinity']) expect(offsetDistance(bad)).toBeNull();
  });
  it('the plane is an offset plane whose base is the face, with the signed distance', () => {
    expect(offsetPlaneFeature('F2.C1', -5)).toEqual({ type: 'plane', mode: 'offset', base: { kind: 'face', id: 'F2.C1' }, offset: -5 });
  });
});
