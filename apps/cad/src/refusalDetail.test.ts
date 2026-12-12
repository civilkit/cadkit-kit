import { describe, expect, it } from 'vitest';
import { detailLines, problemDetails, withDetail } from './refusalDetail';

describe('the kernel detail and hint of a refusal', () => {
  const shell = { params: { detail: 'a shell of a freeform solid is not built yet' }, hint: 'Shell a body made of planes and cylinders, or thicken a face.' };
  it('detail first, then hint, each once', () => {
    expect(detailLines(shell)).toEqual(['a shell of a freeform solid is not built yet', 'Shell a body made of planes and cylinders, or thicken a face.']);
    expect(detailLines({ params: { hint: 'Pick a face.' }, hint: 'Pick a face.' })).toEqual(['Pick a face.']);
  });
  it('says nothing when the kernel said nothing, or only pointed at the field table', () => {
    expect(detailLines(undefined)).toEqual([]);
    expect(detailLines({ params: {} })).toEqual([]);
    expect(detailLines({ hint: 'see the features field table' })).toEqual([]);
    expect(detailLines({ params: { detail: 7 as never } })).toEqual([]);
  });
  it('the Details text keeps the code and the feature as its first line', () => {
    expect(problemDetails('shellUnsupported', 'shell', shell).split('\n')).toEqual(['shellUnsupported · shell', ...detailLines(shell)]);
    expect(problemDetails('x', 'y', {})).toBe('x · y');
  });
  it('the toast text gets what it does not say yet, and is left alone otherwise', () => {
    expect(withDetail('The shell is refused.', shell)).toBe('A shell of a freeform solid is not built yet. The shell is refused. Shell a body made of planes and cylinders, or thicken a face.');
    expect(withDetail('Shell a body made of planes and cylinders, or thicken a face.', { hint: shell.hint })).toBe('Shell a body made of planes and cylinders, or thicken a face.');
    expect(withDetail('Plain.', null)).toBe('Plain.');
  });
  it('a detail that says what the cause already says is shown once, whatever the apostrophes and case', () => {
    const e = { params: { detail: 'The surfaces do not cut each other.' }, hint: 'Move or extend one surface so they cross.' };
    const text = "The surfaces don't cut each other. Move or extend one surface so they cross.";
    expect(withDetail(text, e)).toBe(text);
    expect(withDetail("The surfaces don\u2019t cut each other.", { params: { detail: 'the surfaces do not cut each other' } })).toBe("The surfaces don\u2019t cut each other.");
    // a different detail still leads, then the cause, then a hint the cause lacks
    expect(withDetail('The cut is refused.', { params: { detail: 'The tool body is a single face' }, hint: 'Use a closed body.' })).toBe('The tool body is a single face. The cut is refused. Use a closed body.');
  });
});

describe('withDetail when the kernel wrote the cause and the action', () => {
  const e = { params: { detail: 'the centre line F3 has a corner where two of its pieces meet', hint: 'join the pieces tangentially (a tangent arc or a blend between them) or split the loft at the corner', cause: "The centre line has a corner where its pieces don't meet smoothly.", action: 'Make the pieces meet tangentially.' } };
  it('leaves the text alone: the detail and hint (ids, lower case, the same point twice) stay in Details', () => {
    expect(withDetail("The centre line has a corner where its pieces don't meet smoothly. Make the pieces meet tangentially.", e)).toBe("The centre line has a corner where its pieces don't meet smoothly. Make the pieces meet tangentially.");
    expect(detailLines(e).length).toBe(2);
  });
});
