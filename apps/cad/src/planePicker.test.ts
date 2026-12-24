import { describe, expect, it } from 'vitest';
import './i18n';
import { hoverRefOf, planeListOptions } from './planePicker';
import { planeBaseChoices } from './optionRules';

describe('planePicker', () => {
  it('maps a choice value to what the viewport can light, and nothing else', () => {
    expect(hoverRefOf('std:front')).toEqual({ kind: 'std', id: 'front' });
    expect(hoverRefOf('feature:F3')).toEqual({ kind: 'feature', id: 'F3' });
    for (const v of ['', null, 'face:F2.S.f1', 'connector:C1', 'body:Main', 'point', 'frame']) expect(hoverRefOf(v)).toBeNull();
  });

  it('a generated plane name is the secondary text behind its F-id; a user name stays the main text with the F-id behind it; stored values are untouched', () => {
    const doc = { features: [
      { id: 'F3', type: 'plane', mode: 'offset', offset: '-(X)*(Y)', base: { kind: 'std', id: 'right' } },
      { id: 'F4', type: 'plane', name: 'Mounting face', mode: 'offset', offset: 5, base: { kind: 'std', id: 'top' } },
      { id: 'F5', type: 'plane', mode: 'offset', offset: 1, base: { kind: 'std', id: 'front' } },
    ] };
    const choices = planeBaseChoices(doc, 'F5', { kind: 'std', id: 'front' });
    const o = planeListOptions(doc, choices);
    const f3 = o.find((x) => x.value === 'feature:F3')!;
    expect(f3.label).toBe('F3');
    expect(f3.secondary).toMatch(/^Plane .* from Right$/);
    const f4 = o.find((x) => x.value === 'feature:F4')!;
    expect(f4.label).toBe('Mounting face');
    expect(f4.secondary).toBe('F4');
    const std = o.find((x) => x.value.startsWith('std:'))!;
    expect(std.secondary).toBeUndefined();
    expect(o.map((x) => x.value)).toEqual(choices.map((c) => c[0]));
  });
});
