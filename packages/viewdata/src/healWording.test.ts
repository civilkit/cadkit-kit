import { describe, expect, it } from 'vitest';
import { registerCatalog } from '@kit/i18n';
import { adviceOf, reasonOf } from './diagnosticsText';
import { diagStrings } from './strings';

registerCatalog('en', diagStrings);

describe('Delete face with heal refusals', () => {
  it('a heal the kernel cannot do on these faces says why when it gives a plain detail (the 4-face limit), not only the generic sentence', () => {
    const root = { code: 'healUnsupported', params: { detail: 'a heal can close at most 4 runs of faces, and this selection has 5', cause: "The gap can't be healed on these faces.", action: 'Delete the faces without healing, or select a simpler feature.' } } as never;
    expect(reasonOf(root)).toMatch(/at most 4/);
    expect(adviceOf(root)).toMatch(/without healing/);
  });
  it('without a detail the kernel sentence is used', () => {
    const root = { code: 'healUnsupported', params: { cause: "The gap can't be healed on these faces.", action: 'Delete the faces without healing, or select a simpler feature.' } } as never;
    expect(reasonOf(root)).toMatch(/can't be healed/);
  });
});

describe('a wall thickness that is not above 0', () => {
  const root = { code: 'invalidValue', params: { detail: 'The wall of face F2.S.e1 must be greater than 0, not 0', hint: 'Enter a value the field accepts.' } } as never;
  it('names the wall without repeating "face", and says what to type', () => {
    expect(reasonOf(root)).toMatch(/^the wall of the picked face must be greater than 0, not 0/i);
    expect(adviceOf(root)).toBe('Enter a number above 0.');
  });
  it('another invalid value keeps the kernel\'s own advice', () => {
    const other = { code: 'invalidValue', params: { detail: 'unknown mode bogus (delete heal)', hint: 'Enter a value the field accepts.' } } as never;
    expect(adviceOf(other)).toMatch(/value/);
  });
});
