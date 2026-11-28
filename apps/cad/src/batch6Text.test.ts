import { describe, expect, it } from 'vitest';
import { reasonOf, adviceOf } from '@kit/viewdata';
import { warningText, INFO_WARNING } from './featureWarnings';
import './i18n';

// the kernel puts its own plain cause and action on the error (params.cause / params.action); the kit shows those words as they are
describe('batch6 kernel messages in the app', () => {
  it('shell: opening a face that would leave loose plates keeps the kernel sentence', () => {
    const r = { code: 'shellUnsupported', params: { cause: 'Opening this face would leave the rest of the body as loose plates.', action: 'Leave a flat end face open instead, or open a cap that does not hold the body together.' } } as never;
    expect(reasonOf(r)).toMatch(/loose plates/);
    expect(adviceOf(r)).toMatch(/flat end face/);
  });
  it('the heal gap refusal has plain words and an action', () => {
    const r = { code: 'healGap', params: { cause: "The faces around the deleted ones don't meet, so the gap can't be closed.", action: "Select the whole feature together, such as a hole's wall and floor." } } as never;
    expect(reasonOf(r)).toMatch(/gap/);
    expect(adviceOf(r)).toMatch(/whole feature/);
  });
  it('the new validate and wrap warnings read calmly, and a known approximation is an info line, not an alert', () => {
    for (const code of ['resultInvalid', 'resultSuspect', 'wrapApproximated']) {
      const w = warningText({ code });
      expect(w.text, code).not.toMatch(/warning|diag\./i);
      expect(w.advice.length, code).toBeGreaterThan(15);
      expect(w.text, code).not.toMatch(/failed|error|broken/i);
    }
    expect(INFO_WARNING.test('wrapApproximated')).toBe(true);
    expect(INFO_WARNING.test('resultInvalid')).toBe(false);
  });
});
