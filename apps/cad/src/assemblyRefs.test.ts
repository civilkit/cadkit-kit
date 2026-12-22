import { describe, expect, it } from 'vitest';
import type { PartDoc } from '@ck/part-model';
import { usersOf } from '../../../packages/agent-tools/src/agent-session';
import { planExtract } from './folderExport';
import { blockingFeatures, deleteOps, dependentsOf } from './treeActions';

// every part numbers its features F1, F2 ...: the inner ids of an inserted part are not the assembly's
const inner = { format: 'ck-part', version: 1, name: 'P', features: [{ id: 'F1', type: 'sketch' }, { id: 'F2', type: 'extrude', sketch: 'F1' }, { id: 'F3', type: 'fillet', edges: ['F2.C0|F2.C1'] }] };
const comp = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'insertPart', name: id, part: inner, sourcePart: inner, ...extra });
const mate = (id: string, a: string, b: string) => ({ id, type: 'mate', kind: 'coincident', a, b });
const asm = () => [comp('F1'), comp('F2'), mate('F3', 'F2.C0@F2.1', 'F2.C1@F1.1'), comp('F4')];

describe('references in an assembly', () => {
  it('an inserted part\'s own ids do not make it depend on an assembly feature', () => {
    expect(dependentsOf(asm(), 'F3')).toEqual([]);   // F1's part has a feature F3, F2 uses F1 inside: neither is the mate or the component
  });
  it('a face of a component belongs to the insert named after the @, not to the inner id before it', () => {
    expect(dependentsOf(asm(), 'F2')).toEqual(['F3']);
    expect(dependentsOf([comp('F1'), comp('F2'), comp('F5'), mate('F6', 'F2.C0@F5.1', 'F1.C0@F1.1')], 'F2')).toEqual([]);
    expect(dependentsOf([comp('F1'), comp('F2'), comp('F5'), mate('F6', 'F2.C0@F5.1', 'F1.C0@F1.1')], 'F5')).toEqual(['F6']);
  });
  it('a connector reference names its component, not a root feature with the connector\'s id', () => {
    const f = [comp('F1'), comp('F2'), mate('F7', '' , '')];
    Object.assign(f[2]!, { a: { kind: 'connector', id: 'F1', component: 'F2' }, b: 'F1.C0@F1.1' });
    expect(dependentsOf(f, 'F2')).toEqual(['F7']);
    expect(dependentsOf(f, 'F1')).toEqual(['F7']);   // through the face name @F1.1 only
    Object.assign(f[2]!, { b: 'F2.C1@F2.1' });
    expect(dependentsOf(f, 'F1')).toEqual([]);
  });
  it('delete never cascades in an assembly: it detaches when every user goes too, else leaves the refusal to the session', () => {
    expect(deleteOps(asm(), ['F2', 'F3'])).toEqual([{ op: 'remove', id: 'F2', detach: true }, { op: 'remove', id: 'F3', detach: true }]);
    expect(deleteOps(asm(), ['F2'])).toEqual([{ op: 'remove', id: 'F2' }]);
  });
  it('a refusal naming a component that only its embedded part explains does not offer to delete it', () => {
    expect(blockingFeatures('F3 is still referenced by F1, F2, F4 (use cascade to remove them too)', ['F3'], asm())).toEqual([]);
    expect(blockingFeatures('F2 is still referenced by F1, F3 (use cascade to remove them too)', ['F2'], asm())).toEqual(['F3']);
  });
  it('a part without components deletes as before', () => {
    const part = [{ id: 'F1', type: 'sketch' }, { id: 'F2', type: 'extrude', sketch: 'F1' }];
    expect(deleteOps(part, ['F1', 'F2'])).toEqual([{ op: 'remove', id: 'F1', cascade: true }, { op: 'remove', id: 'F2' }]);
  });
  it('a folder of components can be taken out as a part: their inner ids are not outside features', () => {
    const doc = { format: 'ck-part', version: 1, name: 'A', features: [comp('F2'), comp('F6', { group: 'G' })], seq: 9 } as unknown as PartDoc;
    const r = planExtract(doc, 'G', ['F6'], false);
    expect(r.ok, JSON.stringify(r)).toBe(true);
  });
  it('the agent tools find the users of a feature the same way', () => {
    const doc = { features: asm() } as unknown as PartDoc;
    expect(usersOf(doc, 'F3')).toEqual([]);
    expect(usersOf(doc, 'F2')).toEqual(['F3']);
  });
});
