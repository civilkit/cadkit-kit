// A fillet stopped by its time limit comes with the generic "can't be built" cause and a detail that says it was time: the
// detail is what the user needs.
import { describe, expect, it } from 'vitest';
import { reasonOf } from '@kit/viewdata';
import './i18n';

const CAUSE = "This fillet or chamfer can't be built on the selected edges.";
const DETAIL = "the blend's result could not be checked within the time limit; try fewer edges, a smaller radius, or round in separate steps";
const root = (params: Record<string, unknown>) => ({ code: 'blendFailed', params }) as never;

describe('a fillet that ran out of time', () => {
  it('says it was the time limit', () => {
    expect(reasonOf(root({ cause: CAUSE, detail: DETAIL }))).toContain('time limit');
  });
  it('keeps the cause when the kernel says nothing more', () => {
    expect(reasonOf(root({ cause: CAUSE }))).toBe(CAUSE.slice(0, -1));
  });
});
