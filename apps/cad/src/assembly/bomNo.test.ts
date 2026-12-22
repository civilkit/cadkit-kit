import { describe, expect, it } from 'vitest';
import { bomItems, deleteComponentOps, insertFeature, NO_PLACEMENT } from './model';

const part = (name: string) => ({ format: 'ck-part', version: 1, name, features: [] });
const comp = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, type: 'insertPart', name, part: part(name), ...extra });
const nos = (features: unknown[]) => bomItems({ features } as never, () => null).map((i) => [i.part, i.no]);

describe('BOM item numbers stay when parts come and go', () => {
  it('a new component takes the next free number, a repeat of a part takes that part\'s number', () => {
    const doc = { features: [comp('F1', 'A', { bomNo: 1 }), comp('F2', 'B', { bomNo: 4 })] };
    expect(insertFeature(part('C'), NO_PLACEMENT, { doc: doc as never }).bomNo).toBe(5);
    expect(insertFeature(part('A'), NO_PLACEMENT, { doc: doc as never }).bomNo).toBe(1);
  });
  it('removing a part leaves a gap instead of renumbering', () => {
    expect(nos([comp('F2', 'B', { bomNo: 2 }), comp('F3', 'C', { bomNo: 3 })])).toEqual([['B', 2], ['C', 3]]);
  });
  it('an older assembly (no stored numbers) pins them when its first component is deleted', () => {
    const features = [comp('F1', 'A'), comp('F2', 'B'), comp('F3', 'C'), comp('F4', 'B')];
    const ops = deleteComponentOps({ features } as never, 'F1');
    expect(ops).toEqual([
      { op: 'set', id: 'F2', path: 'bomNo', value: 2 }, { op: 'set', id: 'F3', path: 'bomNo', value: 3 }, { op: 'set', id: 'F4', path: 'bomNo', value: 2 },
      { op: 'remove', id: 'F1', detach: true },
    ]);
  });
  it('unnumbered parts keep their old numbers when a numbered one joins them', () => {
    expect(nos([comp('F1', 'A'), comp('F2', 'B'), comp('F3', 'C', { bomNo: 3 })])).toEqual([['A', 1], ['B', 2], ['C', 3]]);
  });
  it('never gives two parts one number (an instance whose part was updated takes a new one), and lists by number', () => {
    expect(nos([comp('F1', 'B', { bomNo: 2 }), comp('F2', 'B2', { bomNo: 2 }), comp('F3', 'A', { bomNo: 1 })])).toEqual([['A', 1], ['B', 2], ['B2', 3]]);
  });
});

describe('deleting a component whose parts reuse the assembly\'s feature ids', () => {
  // every part numbers its features F1, F2 ..., so an embedded part "mentions" the assembly's F2 without referring to it
  const inner = { format: 'ck-part', version: 1, name: 'P', features: [{ id: 'F1', type: 'sketch' }, { id: 'F2', type: 'extrude', sketch: 'F1' }] };
  const c = (id: string) => ({ id, type: 'insertPart', part: inner, bomNo: 1 });
  const mate = { id: 'F3', type: 'mate', a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' };
  it('detaches what only the embedded parts seem to refer to', () => {
    expect(deleteComponentOps({ features: [c('F1'), c('F2'), mate] } as never, 'F2')).toEqual([{ op: 'remove', id: 'F3', detach: true }, { op: 'remove', id: 'F2', detach: true }]);
  });
  it('leaves a real reference for the kernel to refuse', () => {
    const other = { id: 'F4', type: 'transform', feature: 'F2' };
    const ops = deleteComponentOps({ features: [c('F1'), c('F2'), other] } as never, 'F2');
    expect(ops).toEqual([{ op: 'remove', id: 'F2' }]);   // the transform still uses it
  });
});
