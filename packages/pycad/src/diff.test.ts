import { describe, expect, it } from 'vitest';
import { diffFeatures, type Feat } from './diff';
import { importPyCad } from './index';

const f = (id: string, v = 0): Feat => ({ type: 'box', id, v });

describe('diffFeatures', () => {
  it('nothing changed: no operations, all kept', () => {
    expect(diffFeatures([f('F1'), f('F2')], [f('F1'), f('F2')])).toEqual({ ops: [], kept: 2, changed: 0 });
  });
  it('a change in the last feature is one replacement and the earlier ones are kept', () => {
    const d = diffFeatures([f('F1'), f('F2'), f('F3')], [f('F1'), f('F2'), f('F3', 9)]);
    expect(d.kept).toBe(2);
    expect(d.ops).toEqual([{ op: 'replace', id: 'F3', feature: f('F3', 9) }]);
  });
  it('a feature added at the end, and one removed from the end', () => {
    expect(diffFeatures([f('F1')], [f('F1'), f('F2')]).ops).toEqual([{ op: 'add', feature: f('F2') }]);
    expect(diffFeatures([f('F1'), f('F2')], [f('F1')]).ops).toEqual([{ op: 'remove', id: 'F2' }]);
  });
  it('two features changed in different places are two replacements', () => {
    const d = diffFeatures([f('F1'), f('F2'), f('F3')], [f('F1', 1), f('F2'), f('F3', 3)]);
    expect(d.kept).toBe(0);
    expect(d.ops.map((o) => o.op + (o as { id?: string }).id)).toEqual(['replaceF1', 'replaceF3']);
  });
  it('an inserted feature renumbers the rest: the tail is removed and added again, in an order that applies', () => {
    const d = diffFeatures([f('F1'), f('F2'), f('F3')], [f('F1'), f('F2'), f('F3', 1), f('F4')]);
    // F3 changed in place (same id), F4 is new
    expect(d.ops.map((o) => o.op)).toEqual(['replace', 'add']);
    const e = diffFeatures([f('F1'), f('F2')], [f('F1'), f('X'), f('F2')]);
    expect(e.ops.map((o) => o.op)).toEqual(['remove', 'add', 'add']);
    expect(e.ops[0]).toEqual({ op: 'remove', id: 'F2' });
  });
  it('a real program: changing the last size touches only the last feature', () => {
    const a = importPyCad('import sand3d as s3d\nb = s3d.box("B", 10, 20, 5)\nc = s3d.cylinder("C", 4, 30)\n').part.features as Feat[];
    const b = importPyCad('import sand3d as s3d\nb = s3d.box("B", 10, 20, 5)\nc = s3d.cylinder("C", 4, 35)\n').part.features as Feat[];
    const d = diffFeatures(a, b);
    expect(d.ops.length).toBeGreaterThan(0);
    expect(d.kept).toBeGreaterThan(0);
    expect(d.ops.every((o) => o.op === 'replace')).toBe(true);
  });
});

import { runPyCadLive } from './live';
describe('runPyCadLive', () => {
  const P = 'import sand3d as s3d\n';
  it('a first run has no diff; a rerun with one number changed reports only that', () => {
    const a = runPyCadLive(P + 'b = s3d.box("B", 10, 20, 5)\nc = s3d.cylinder("C", 4, 30)\n', 'T');
    expect(a.ok).toBe(true); expect(a.diff).toBeNull();
    const b = runPyCadLive(P + 'b = s3d.box("B", 10, 20, 5)\nc = s3d.cylinder("C", 4, 35)\n', 'T', a.part!.features as Feat[]);
    expect(b.diff!.changed).toBeGreaterThan(0);
    expect(b.diff!.kept).toBeGreaterThan(0);
    const same = runPyCadLive(P + 'b = s3d.box("B", 10, 20, 5)\nc = s3d.cylinder("C", 4, 35)\n', 'T', b.part!.features as Feat[]);
    expect(same.diff).toEqual({ ops: [], kept: (b.part!.features as Feat[]).length, changed: 0 });
  });
  it('a syntax error comes back as a line and a message, not thrown', () => {
    const r = runPyCadLive(P + 'b = s3d.box("B", 10, 20\n', 'T');
    expect(r.ok).toBe(false);
    expect(r.errors[0].line).toBeGreaterThan(0);
  });
  it('an empty program says nothing was built', () => {
    expect(runPyCadLive(P, 'T').errors[0].message).toMatch(/nothing/);
  });
});
