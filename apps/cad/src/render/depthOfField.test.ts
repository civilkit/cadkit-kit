import { describe, expect, it } from 'vitest';
import { focusDepth, lensSettings } from './depthOfField';
import { sanitizePhotoSettings } from './photoSettings';

const cam = { pos: [0, -1000, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number] };

describe('depth of field', () => {
  it('focuses at the depth of the clicked point, measured along the view, not along the ray to it', () => {
    expect(focusDepth(cam, [300, -200, 400])).toBeCloseTo(800);
  });
  it('focuses on the middle of the view with nothing clicked, or a point behind the camera', () => {
    expect(focusDepth(cam, null)).toBeCloseTo(1000);
    expect(focusDepth(cam, [0, -2000, 0])).toBeCloseTo(1000);
  });
  it('gives the tracer metres and its look mode, and turns itself off when not asked for', () => {
    expect(lensSettings({ blur: 0.08, focusMm: 800 })).toEqual({ enableDOF: true, dofMode: 'look', dofBlur: 0.08, focusDistance: 0.8 });
    expect(lensSettings(undefined)).toEqual({ enableDOF: false });
  });
  it('is off by default, and keeps the blur in range', () => {
    expect(sanitizePhotoSettings(null)).toMatchObject({ dof: false, dofBlur: 0.02 });   // a far background 2% soft: the whole part stays readable
    expect(sanitizePhotoSettings({ dof: true, dofBlur: 9 })).toMatchObject({ dof: true, dofBlur: 0.2 });
  });
});
