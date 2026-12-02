import { describe, expect, it } from 'vitest';
import { counts, featureSigs, laterIds, summarize } from './timelineDiff';

const set = (id: string) => ({ op: 'set', id, path: 'depth', value: 5 }) as never;

describe('laterIds', () => {
  it('a set counts the features after it, not itself or the ones before', () => {
    expect(laterIds(['F1', 'F2', 'F3', 'F4'], ['F1', 'F2', 'F3', 'F4'], [set('F2')])).toEqual(['F3', 'F4']);
  });
  it('a remove counts from where the removed one stood', () => {
    expect(laterIds(['F1', 'F2', 'F3', 'F4'], ['F1', 'F3', 'F4'], [{ op: 'remove', id: 'F2' } as never])).toEqual(['F3', 'F4']);
  });
  it('removing the last feature leaves nothing later', () => {
    expect(laterIds(['F1', 'F2'], ['F1'], [{ op: 'remove', id: 'F2' } as never])).toEqual([]);
  });
  it('an add at the end has nothing after it; an add in the middle does', () => {
    expect(laterIds(['F1', 'F2'], ['F1', 'F2', 'F3'], [{ op: 'add', feature: { id: 'F3' } } as never])).toEqual([]);
    expect(laterIds(['F1', 'F2'], ['F1', 'F9', 'F2'], [{ op: 'add', feature: { id: 'F9' } } as never])).toEqual(['F2']);
  });
  it('several ops start from the earliest', () => {
    expect(laterIds(['F1', 'F2', 'F3', 'F4'], ['F1', 'F2', 'F3', 'F4'], [set('F3'), set('F2')])).toEqual(['F4']);
  });
});

describe('featureSigs', () => {
  // one triangle per face, owned by the feature in the face name
  const tri = (z: number) => [0, 0, z, 1, 0, z, 0, 1, z];
  const mesh = (zs: Record<string, number>) => ({ positions: Object.values(zs).flatMap(tri), triFace: Object.keys(zs).map((_, i) => i), faceIds: Object.keys(zs) });
  it('the same faces give the same text, a moved face gives another', () => {
    const a = featureSigs(mesh({ 'F2.S.0': 0, 'F3.S.0': 5 }));
    const b = featureSigs(mesh({ 'F2.S.0': 0, 'F3.S.0': 6 }));
    expect(a.get('F2')).toBe(b.get('F2'));
    expect(a.get('F3')).not.toBe(b.get('F3'));
  });
  it('no mesh, no signatures', () => { expect(featureSigs(null).size).toBe(0); });
});

describe('summarize', () => {
  const later = ['F3', 'F4', 'F5', 'F6'];
  const before = new Map([['F3', 'a'], ['F4', 'a'], ['F5', 'a'], ['F6', 'a']]);
  const after = new Map([['F3', 'a'], ['F4', 'a'], ['F5', 'b'], ['F6', 'a']]);
  it('lost beats moved beats changed beats unchanged', () => {
    const w = [
      { code: 'referenceLost', feature: 'F3', reason: 'face gone' },
      { code: 'referenceChanged', feature: 'F4', reason: 'position (a) -> (b)' },
    ];
    const s = summarize(later, w, before, after);
    expect(s.map((x) => x.state)).toEqual(['lost', 'moved', 'changed', 'unchanged']);
    expect(s[1]!.text).toBe('position (a) -> (b)');
    expect(counts(s)).toEqual({ changed: 1, moved: 1, lost: 1, unchanged: 1 });
  });
  it('a warning on a feature before the edit is ignored', () => {
    expect(summarize(['F3'], [{ code: 'referenceLost', feature: 'F1' }], before, before).map((x) => x.state)).toEqual(['unchanged']);
  });
  it('says nothing where it cannot know: no faces of its own (sketch, plane), or a pattern/mirror whose own faces did not change', () => {
    const b = new Map([['F3', 'a'], ['F5', 'a']]);
    const kinds = new Map([['F2', 'sketch'], ['F3', 'mirror'], ['F4', 'plane'], ['F5', 'extrude']]);
    expect(summarize(['F2', 'F3', 'F4', 'F5'], [], b, b, kinds).map((x) => x.id + ':' + x.state)).toEqual(['F5:unchanged']);
    const moved = summarize(['F3'], [], b, new Map([['F3', 'z']]), kinds);
    expect(moved.map((x) => x.state)).toEqual(['changed']);
  });
});
