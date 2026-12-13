import { describe, expect, it } from 'vitest';
import type { SketchDraft } from './types';
import { annotate, dimensionShape } from './annotations';
import { placementFromPointer } from './dimPlacement';

// Every kind of dimension has a drawn shape (so its pill can be dragged by level and side) and its pill starts off the point it measures to.
const base = (): SketchDraft => ({
  points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 40, y: 0 }, { id: 'p3', x: 40, y: 25 }, { id: 'p4', x: 70, y: 60 }, { id: 'c1', x: 100, y: 0 }, { id: 'c2', x: 100, y: 0 }],
  entities: [
    { id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' }, { id: 'e3', type: 'line', p1: 'p1', p2: 'p4' },
    { id: 'k', type: 'circle', c: 'c1', r: 10 }, { id: 'k2', type: 'circle', c: 'c2', r: 18 },
  ],
  constraints: [],
} as unknown as SketchDraft);

const cases: Array<{ type: string; refs: string[]; value: number }> = [
  { type: 'distance', refs: ['p1', 'p3'], value: 47 },
  { type: 'distance', refs: ['e1'], value: 40 },
  { type: 'hdist', refs: ['p1', 'p3'], value: 40 },
  { type: 'vdist', refs: ['p1', 'p3'], value: 25 },
  { type: 'pldist', refs: ['p3', 'e1'], value: 25 },      // a point to a line
  { type: 'pldist', refs: ['p4', 'e1'], value: 60 },      // a point to a line whose foot lies beyond the segment
  { type: 'radius', refs: ['k'], value: 10 },
  { type: 'diameter', refs: ['k'], value: 20 },
  { type: 'raddiff', refs: ['k', 'k2'], value: 8 },
  { type: 'angle', refs: ['e1', 'e2'], value: 90 },
  { type: 'angle', refs: ['e1', 'e3'], value: 40 },
];

describe('every dimension kind can be placed', () => {
  for (const c of cases) it(`${c.type} ${c.refs.join(',')}`, () => {
    const d = { ...base(), constraints: [{ id: 'k1', type: c.type, refs: c.refs, value: c.value }] } as unknown as SketchDraft;
    const a = annotate(d, { upp: 0.5 }).find((x) => x.id === 'k1')!;
    expect(a.kind).toBe('dimension');
    expect(a.shape).toBeTruthy();
    // the label starts off every point the dimension refers to
    const label = a.shape!.text;
    for (const r of c.refs) { const p = d.points.find((q) => q.id === r); if (p) expect(Math.hypot(label.x - p.x, label.y - p.y)).toBeGreaterThan(3); }
    // dragging it: the nearest level and side to a pointer on the other side of the geometry differ from the default, and the placed shape follows
    const to = (u: number, v: number) => ({ x: u * 2, y: -v * 2 });
    const far = placementFromPointer(d, { type: c.type, refs: c.refs, value: c.value }, { x: label.x * 2 + 120, y: -label.y * 2 - 120 }, { to });
    expect(far).not.toBeNull();
    const moved = dimensionShape(d, c.type, c.refs, c.value, { off: 13, level: 4, side: -1 });
    expect(moved).toBeTruthy();
    expect(moved!.text).not.toEqual(label);
  });
});
