import { describe, expect, it } from 'vitest';
import { registerCatalog } from '@kit/i18n';
import { diagnose } from './errorSummary';
import { composeMessage } from './diagnosticsText';
import { diagStrings } from './strings';

registerCatalog('en', diagStrings);

// replies shaped like the kernel's insertPartErrors (an inserted part that fails to build keeps its place, partial: true)
const features = [{ id: 'F1', type: 'insertPart', name: 'Bracket' }];
const msg = (params: Record<string, unknown>) => composeMessage(diagnose([{ id: 'F1', code: 'insertPartErrors', params }], features), 'failed');

describe('insertPartErrors wording', () => {
  it('says the part is shown as far as it builds when it is placed (shownFaces)', () => {
    const m = msg({ detail: 'F4: missingSketch', shownFaces: 12 });
    expect(m.cause).toBe("The inserted part has features that don't build; it is shown as far as it builds.");
    expect(m.action).toBe('Open the part and fix its errors.');
  });

  it('says why it is not shown for each of the five reasons', () => {
    const why: Record<string, string> = {
      'what it builds is not a valid solid': 'what it builds is not a valid solid',
      'what it builds is too big to check': 'what it builds is too big to check',
      'a feature of it ran out of time': 'a feature of it ran out of time',
      'its first solid feature did not build': 'its first solid feature did not build',
      "its place can't be found": "its place can't be found",
    };
    for (const [notPlaced, words] of Object.entries(why)) {
      const m = msg({ detail: 'F2: blendFailed', notPlaced, notPlacedDetail: 'F2 failed, so what built is not the part' });
      expect(m.cause).toBe(`The inserted part has features that don't build, and it is not shown: ${words}.`);
    }
  });

  it('says what is wrong inside the inserted part, in words and without ids', () => {
    expect(msg({ detail: 'F4: noClosedProfile', shownFaces: 12 }).cause).toMatch(/\(inside it, [a-z].*\)\.$/);
    const nested = msg({ detail: 'J1: insertPartErrors', innerDetail: 'J1 > F10: blendFailed' }).cause;
    expect(nested).toBe("The inserted part has features that don't build (inside it, the fillet could not be built here).");
    // a code with no words of its own adds nothing
    expect(msg({ detail: 'F2: missingSketch' }).cause).toBe("The inserted part has features that don't build.");
  });

  it('keeps detail, innerDetail, notPlacedDetail and shownFaces out of the sentence', () => {
    for (const p of [
      { detail: 'J1: insertPartErrors', innerDetail: 'J1 > F4: missingSketch', shownFaces: 30 },
      { detail: 'F3: extrudeFailed', notPlaced: 'what it builds is not a valid solid', notPlacedDetail: 'shellopen: loop 3 not closed' },
    ]) {
      const m = msg(p);
      expect(m.cause).not.toMatch(/F\d|J1|missingSketch|shellopen|30/);
      expect(m.action).not.toMatch(/F\d|J1|missingSketch|shellopen/);
    }
  });

  it('uses a newer plain reason as the kernel words it, and the plain sentence when there is neither', () => {
    expect(msg({ notPlaced: 'it is hidden in the part' }).cause).toBe("The inserted part has features that don't build, and it is not shown: it is hidden in the part.");
    expect(msg({ notPlaced: 'refused by workLimited' }).cause).toBe("The inserted part has features that don't build.");
    expect(msg({ detail: 'F4: missingSketch' }).cause).toBe("The inserted part has features that don't build.");
  });
});
