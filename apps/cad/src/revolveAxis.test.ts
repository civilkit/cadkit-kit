import { describe, expect, it } from 'vitest';
import './locales/en';
import { axisChoices, axisLabel, defaultAxis, revolveEdit, withSketchAxisLine, SKETCH_X } from './revolveAxis';

const sk = (pts: Array<[string, number, number]>, lines: Array<[string, string, string, boolean?]>) => ({
  id: 'F1', type: 'sketch',
  points: pts.map(([id, x, y]) => ({ id, x, y })),
  entities: lines.map(([id, p1, p2, construction]) => ({ id, type: 'line', p1, p2, ...(construction ? { construction: true } : {}) })),
});
const RECT0 = sk([['a', 0, 0], ['b', 10, 0], ['c', 10, 5], ['d', 0, 5]], [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']]);
const RECT5 = sk([['a', 5, 0], ['b', 10, 0], ['c', 10, 5], ['d', 5, 5]], [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']]);

describe('default revolve axis', () => {
  it('uses a profile edge on the sketch vertical axis without changing the sketch', () => {
    expect(defaultAxis(RECT0)).toEqual({ axis: 'e4' });
    expect(revolveEdit(RECT0)).toEqual([{ op: 'add', feature: { type: 'revolve', op: 'add', sketch: 'F1', axis: 'e4', end: 'blind', angle: 360 } }]);
  });
  it('prefers an existing construction line', () => {
    const s = sk([['a', 0, 0], ['b', 0, 9], ['c', 3, 0], ['d', 6, 0], ['e', 6, 4]], [['ax', 'a', 'b', true], ['l1', 'c', 'd'], ['l2', 'd', 'e'], ['l3', 'e', 'c']]);
    expect(defaultAxis(s)).toEqual({ axis: 'ax' });
  });
  it('adds a construction line along the vertical axis when there is none, in the same edit', () => {
    const ops = revolveEdit(RECT5)!;
    expect(ops.map((o) => o.op)).toEqual(['replace', 'add']);
    const rep = (ops[0] as unknown as { feature: { entities: Array<{ id: string; construction?: boolean; p1: string; p2: string }>; points: Array<{ id: string; x: number; y: number }> } }).feature;
    const line = rep.entities.at(-1)!;
    expect(line.construction).toBe(true);
    const ends = [line.p1, line.p2].map((id) => rep.points.find((p) => p.id === id)!);
    expect(ends.map((p) => p.x)).toEqual([0, 0]);
    expect((ops[1] as unknown as { feature: { axis: string } }).feature.axis).toBe(line.id);
    expect(RECT5.entities.length).toBe(4);   // the input is not changed
  });
  it('has nothing to revolve in an empty sketch', () => {
    expect(revolveEdit(sk([], []))).toBeNull();
  });
});

describe('axis in words', () => {
  it('names the sketch axes and other lines, never a bare id', () => {
    expect(axisLabel(RECT0, 'e4')).toBe('Sketch vertical axis (profile edge)');
    expect(axisLabel(RECT0, 'e1')).toBe('Sketch horizontal axis (profile edge)');
    expect(axisLabel(RECT5, 'e2', { addAxes: true })).toBe('Profile edge, vertical at x = 10');
    expect(axisLabel(RECT5, 'e2')).toBe('Line, vertical at x = 10');
    const c = sk([['a', 0, 0], ['b', 0, 9]], [['ax', 'a', 'b', true]]);
    expect(axisLabel(c, 'ax')).toBe('Sketch vertical axis');
  });
});

describe('axis list order and new axis lines', () => {
  // a tyre section below a centre point: a construction line from the centre down, the section's edges, nothing on the sketch axes
  const TYRE = sk([['c', 127.5, 0], ['d', 127.5, -310], ['p', 10, -310], ['q', 245, -310], ['r', 245, -260], ['s', 10, -260], ['u', 0, 50], ['v', 9, 60]],
    [['cl', 'c', 'd', true], ['b1', 'p', 'q'], ['b2', 'q', 'r'], ['b3', 'r', 's'], ['b4', 's', 'p'], ['sl', 'u', 'v']]);
  it('lists construction lines first, then the sketch axes (adding a line), then profile edges', () => {
    expect(axisChoices(TYRE, { addAxes: true })).toEqual([
      ['cl', 'Construction line, vertical at x = 127.5'],
      ['@sketchX', 'Sketch horizontal axis (adds a construction line)'],
      ['@sketchY', 'Sketch vertical axis (adds a construction line)'],
      ['b1', 'Profile edge, horizontal at y = -310'],
      ['b2', 'Profile edge, vertical at x = 245'],
      ['b3', 'Profile edge, horizontal at y = -260'],
      ['b4', 'Profile edge, vertical at x = 10'],
      ['sl', 'Profile edge, from (0, 50) to (9, 60)'],
    ]);
  });
  it('a line already on a sketch axis is listed instead of the add choice', () => {
    expect(axisChoices(RECT0).map(([id]) => id)).toEqual(['e1', 'e4', 'e2', 'e3']);
  });
  it('the horizontal axis choice adds a construction line along y = 0', () => {
    const r = withSketchAxisLine(TYRE, SKETCH_X);
    const line = (r.sketch.entities as Array<{ id: string; p1: string; p2: string; construction?: boolean }>).find((e) => e.id === r.axis)!;
    expect(line.construction).toBe(true);
    const ys = [line.p1, line.p2].map((id) => (r.sketch.points as Array<{ id: string; y: number }>).find((p) => p.id === id)!.y);
    expect(ys).toEqual([0, 0]);
    expect(axisChoices(r.sketch, { addAxes: true }).map(([id]) => id)).not.toContain('@sketchX');
    expect(axisChoices(TYRE).map(([id]) => id)).not.toContain('@sketchX');   // only the revolve's list offers to add a line
  });
});
