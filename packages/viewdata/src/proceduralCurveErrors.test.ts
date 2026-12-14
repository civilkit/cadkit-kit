import { describe, expect, it } from 'vitest';
import { registerCatalog } from '@kit/i18n';
import { adviceOf, reasonOf } from './diagnosticsText';
import { diagStrings } from './strings';

registerCatalog('en', diagStrings);

const CODES = [
  'offsetCurveCorner', 'offsetCurveFold', 'offsetCurveDirection', 'offsetCurvePlane', 'offsetCurveNoInput', 'compositeCurveNoInput', 'offsetCurveFailed', 'compositeCurveFailed',
  'projectCurveGap', 'offsetCurveGap', 'compositeCurveGap', 'projectCurveNotChain', 'offsetCurveNotChain', 'compositeCurveNotChain', 'projectCurveMisses', 'projectCurveSeveral', 'projectCurveFailed',
  'fillNotClosed', 'fillContinuity', 'fillContinuityNotReached', 'fillFailed', 'fillInvalid',
  'boundarySurfaceNoInput', 'boundarySurfaceSides', 'boundarySurfaceGap', 'boundarySurfaceNotChain', 'boundarySurfaceNotClosed', 'boundarySurfaceCrossing', 'boundarySurfaceCorner', 'boundarySurfaceContinuity', 'boundarySurfaceCurveType', 'boundarySurfaceDeviation', 'boundarySurfaceFolds', 'boundarySurfaceTooDetailed',
  'sweepSurfaceNoInput', 'sweepSurfaceFrame', 'sweepSurfaceDegenerate', 'sweepSurfaceFold', 'sweepSurfaceCaps', 'sweepSurfaceFailed', 'sweepSurfaceGap', 'sweepSurfaceNotChain',
  'loftGuideInvalid', 'loftCentreLineInvalid', 'loftCentreLineKink', 'loftCentreLineTight', 'loftCentreLineGuides',
  'blendSurfaceNoInput', 'blendSurfaceSpan', 'blendSurfaceSides', 'blendSurfaceNoContact', 'blendSurfaceRadius', 'blendSurfaceFailed',
];

describe('curve, fill and procedural surface refusals of the kernel', () => {
  it.each(CODES)('%s has its own reason and its own advice', (code) => {
    const root = { code } as never;
    expect(diagStrings['diag.reason.' + code]).toBeTruthy();
    expect(diagStrings['diag.advice.' + code]).toBeTruthy();
    expect(reasonOf(root)).toBe(diagStrings['diag.reason.' + code]);
    expect(adviceOf(root)).toBe(diagStrings['diag.advice.' + code]);
  });
  it('the kernel\'s own detail and hint lead the reason when it gives them', () => {
    const root = { code: 'offsetCurveFold', params: { detail: 'the offset reverses at 3 mm', hint: 'use a distance below the radius' } } as never;
    expect(reasonOf(root)).toBe('the offset reverses at 3 mm; use a distance below the radius');
  });
  it('a pipe on a bad path says which case it is: the kernel\'s sweepPathInvalid message, then its hint', () => {
    const root = { code: 'sweepPathInvalid', params: { message: 'the path has 2 splines', supported: 'one spline, or lines and arcs', hint: 'use one spline or a compositeCurve' } } as never;
    expect(reasonOf(root)).toBe('the path has 2 splines; use one spline or a composite curve')   // the API word is said in words;
    expect(reasonOf({ code: 'sweepPathInvalid' } as never)).toBe(reasonOf({ code: 'sweepPathInvalid', params: {} } as never));   // no message: the plain phrase as before
  });
  it('a boundary surface refusal leads with the kernel\'s cause and hint for the exact case', () => {
    const root = { code: 'boundarySurfaceGap', params: { cause: 'Two boundaries don\'t quite meet at a corner.', detail: 'boundary 2 is 0.4 mm from the start of boundary 3', hint: 'Join their ends, or allow a larger gap.' } } as never;
    expect(reasonOf(root).toLowerCase()).toBe("two boundaries don't quite meet at a corner");   // the kernel's one plain sentence for this case; the detail with the 0.4 mm stays in Details
    expect(adviceOf(root)).toMatch(/^Join their ends/);
  });
  it('a blend radius that does not fit says the largest radius that does', () => {
    const root = { code: 'blendSurfaceRadius', params: { radius: 12, maxRadius: 10 } } as never;
    expect(adviceOf(root)).toBe('Set the radius to 10 mm or less.');
  });
  it('a counterbore, countersink or cut the kernel refuses says so and passes its hint on as the advice', () => {
    const hint = 'make the counterbore narrower than the face it sits on';
    for (const code of ['holeCboreInvalid', 'holeCskDiameter', 'cutRemovedBody']) {
      expect(reasonOf({ code } as never)).toBe(diagStrings['diag.reason.' + code]);
      const got = adviceOf({ code, params: { hint } } as never);
      expect(got).toMatch(/^[A-Z]/);   // a sentence: the kernel's hint starts in lower case
      expect(got.toLowerCase()).toBe(hint);
      expect(adviceOf({ code } as never)).toBe(diagStrings['diag.advice.' + code + '.fallback']);   // no hint: our one plain line
    }
  });
  it('a refused expression (a decimal comma, an unknown name) says what is accepted', () => {
    expect(reasonOf({ code: 'badExpression' } as never)).toBe('a value could not be read as a number or an expression');
    expect(adviceOf({ code: 'badExpression' } as never)).toContain('write 1.5, not 1,5');
  });
});
