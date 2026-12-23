import { describe, expect, it } from 'vitest';
import { sweepMotion, sweepMotionPatch } from './optionRules';

describe('sweep body motion', () => {
  it('reads which motion the feature has', () => {
    expect(sweepMotion({ translate: [1, 0, 0] })).toBe('slide');
    expect(sweepMotion({ rotate: { axis: 'z', angle: 90 } })).toBe('turn');
    expect(sweepMotion({ rotate: { axis: 'z', angle: 360, rise: 10 } })).toBe('screw');
  });
  it('changing it leaves only one motion, keeping the axis and angle between turn and screw', () => {
    expect(sweepMotionPatch('turn', { translate: [1, 0, 0] })).toEqual({ translate: null, rotate: { axis: 'z', angle: 90 } });
    expect(sweepMotionPatch('screw', { rotate: { axis: 'x', angle: 45 } })).toEqual({ translate: null, rotate: { axis: 'x', angle: 45, rise: 10 } });
    expect(sweepMotionPatch('turn', { rotate: { axis: 'x', angle: 45, rise: 4 } })).toEqual({ translate: null, rotate: { axis: 'x', angle: 45 } });
    expect(sweepMotionPatch('slide', { rotate: { axis: 'x', angle: 45 } })).toEqual({ rotate: null, translate: [20, 0, 0] });
  });
});
