import { describe, it, expect } from 'vitest';
import { appearanceTarget, selectedBodies } from './appearanceTarget';
import type { BodyRow } from './bodies';

const row = (key: string, faces: string[], look: BodyRow['look'] = {}): BodyRow => ({ key, name: key, named: false, faces, edges: [key + '.E1'], origin: null, volume: 1, look, hidden: false });
const rows = [row('@body:F1.S1', ['F1.S1', 'F1.S2'], { color: '#ff0000' }), row('@body:F2.S1', ['F2.S1'], { color: '#ff0000' }), row('@body:F3.S1', ['F3.S1'], { color: '#00ff00', opacity: 0.5 })];

describe('appearance target', () => {
  it('maps faces, edges and body keys to distinct bodies', () => {
    expect(selectedBodies(rows, ['F1.S1', 'F1.S2', '@body:F2.S1']).map((r) => r.key)).toEqual(['@body:F1.S1', '@body:F2.S1']);
    expect(selectedBodies(rows, ['@body:F3.S1.E1']).map((r) => r.key)).toEqual(['@body:F3.S1']);   // an edge of a body
    expect(selectedBodies(rows, ['nothing']).length).toBe(0);
  });
  it('no selection is the whole part', () => {
    const t = appearanceTarget(rows, []);
    expect(t.count).toBe(0); expect(t.keys).toEqual([]); expect(t.color).toBeUndefined();
  });
  it('bodies that agree show the shared value', () => {
    const t = appearanceTarget(rows, ['F1.S1', 'F2.S1']);
    expect(t.count).toBe(2); expect(t.color).toBe('#ff0000'); expect(t.opacity).toBeUndefined();
  });
  it('bodies that differ show mixed', () => {
    const t = appearanceTarget(rows, ['F1.S1', 'F3.S1']);
    expect(t.color).toBe('mixed'); expect(t.opacity).toBe('mixed'); expect(t.finish).toBeUndefined();
  });
});
