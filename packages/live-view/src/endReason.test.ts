import { expect, it } from 'vitest';
import { endReason } from './endReason';

const part = { features: [{ id: 'F1', type: 'chamfer' }, { id: 'F2', type: 'fillet' }, { id: 'F3', type: 'fillet' }, { id: 'F4', type: 'extrude', op: 'cut', name: 'Slot' }] } as never;
it('says why a pull ends with the names of the history', () => {
  expect(endReason(part, ['F1:blendOverflow'])).toBe('past this there is no room left for the chamfer');
  expect(endReason(part, ['F3:missingEdge'])).toBe('past this an edge that fillet 2 runs along is gone');
  expect(endReason(part, ['F4:cutNoEffect'])).toBe('past this "Slot" no longer cuts into the part');
  expect(endReason(part, ['F2:other'])).toBe('past this fillet 1 cannot be built');
  expect(endReason(part, [])).toBeUndefined();
});
