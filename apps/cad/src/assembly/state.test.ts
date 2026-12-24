import { describe, expect, it } from 'vitest';
import { createAssemblyState } from './state';

describe('opening an assembly', () => {
  // an imported SolidWorks assembly marks the components it had hidden (alternative variants would otherwise overlap)
  it('starts with the components the document marks hidden hidden', () => {
    const s = createAssemblyState();
    s.reset({ features: [
      { type: 'insertPart', id: 'F1' }, { type: 'insertPart', id: 'F2', hidden: true },
      { type: 'insertPart', id: 'F3', hidden: false }, { type: 'sketch', id: 'F4', hidden: true },
    ] });
    expect(s.hidden.value).toEqual(['F2']);
    s.toggleHidden('F2');
    expect(s.hidden.value).toEqual([]);
  });
  it('forgets the last document: nothing marked, nothing hidden', () => {
    const s = createAssemblyState();
    s.toggleHidden('F9');
    s.reset(null);
    expect(s.hidden.value).toEqual([]);
  });
});
