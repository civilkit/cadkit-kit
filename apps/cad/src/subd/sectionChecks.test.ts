// SubD panel from sections: nothing is left out, twisted or missed without a sentence saying so (skipped sketches, ends that do not line up, the miss of the section points).
import { describe, expect, it } from 'vitest';
import type { Ctx } from '../featureCommands';
import { creatorCommands } from '../featureCreators';
import { panelPlan, subdPanelOps } from '../subdCreators';
import { rebuildOps, type SubdFeatureLike } from './edit';
import { checkSectionEnds, chainProblem, DIRECTION_COS_MIN, ENDS_REFUSE, ENDS_WARN, panelCage, residualWarning, sectionsSize } from './sections';

type V = [number, number, number];
type Fr = { o: V; x: V; y: V; z: V };
const flat = (x: number): Fr => ({ o: [x, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] });
// a section: a curve of 5 points 15 mm apart in u, v rising and falling a little; u0 moves both ends along the section
const sketch = (id: string, name: string, u0 = 0, scale = 1) => ({ id, name, type: 'sketch', points: [0, 1, 2, 3, 4].map((i) => ({ id: `p${i + 1}`, x: u0 + i * 15 * scale, y: 20 + 6 * Math.sin((i / 4) * Math.PI) })), entities: [0, 1, 2, 3].map((i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${i + 2}` })) });
const ctx = (features: unknown[], ids: string[], frames: Record<string, Fr>): Ctx => ({ doc: { features } as never, selection: [], mode: 'face', box: null, edges: [], selectedIds: ids, sketchFrame: (id: string) => frames[id] ?? null });
const frames = { S1: flat(0), S2: flat(30), S3: flat(60), S4: flat(90), R: flat(5), E: flat(5), T: flat(5), Y: flat(5) } as Record<string, Fr>;
const rect = { id: 'R', name: 'Hood outline', type: 'sketch', points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }, { id: 'c', x: 10, y: 10 }, { id: 'd', x: 0, y: 10 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'c' }, { id: 'e3', type: 'line', p1: 'c', p2: 'd' }, { id: 'e4', type: 'line', p1: 'd', p2: 'a' }] };
const empty = { id: 'E', name: 'Empty one', type: 'sketch', points: [], entities: [] };
const twoChains = { id: 'T', name: 'Two curves', type: 'sketch', points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }, { id: 'c', x: 0, y: 5 }, { id: 'd', x: 10, y: 5 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'c', p2: 'd' }] };
const yShape = { id: 'Y', name: 'Branching', type: 'sketch', points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }, { id: 'c', x: 20, y: 5 }, { id: 'd', x: 20, y: -5 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'c' }, { id: 'e3', type: 'line', p1: 'b', p2: 'd' }] };

describe('SubD panel: sketches that are left out', () => {
  const feats = [sketch('S1', 'Front section'), sketch('S2', 'Mid section'), sketch('S3', 'Rear section'), rect, empty, twoChains, yShape];
  it('names every picked sketch that is left out, and why, and still makes the panel from the rest', () => {
    const p = panelPlan(ctx(feats, ['S1', 'R', 'S2', 'E', 'T', 'Y', 'S3'], frames));
    expect(p.problem).toBeNull();
    expect(p.ids).toEqual(['S1', 'S2', 'S3']);
    expect(p.skipped.map((x) => x.id)).toEqual(['R', 'E', 'T', 'Y']);
    const w = p.warnings.join('\n');
    expect(w).toContain('Hood outline holds no open curve');
    expect(w).toContain('Empty one holds no open curve');
    expect(w).toContain('Two curves holds 2 separate open curves');
    expect(w).toContain('Branching');
    expect(w).toMatch(/Branching holds a curve that (closes on itself or )?branches/);
    expect(w).toContain('left out');
    expect(subdPanelOps(ctx(feats, ['S1', 'R', 'S2'], frames))).not.toBeNull();
  });
  it('refuses with the reasons when fewer than two sketches remain, and says to pick sketches when none are picked', () => {
    const p = panelPlan(ctx(feats, ['S1', 'R', 'E'], frames));
    expect(p.problem).toContain('1 of the 3 picked can be used');
    expect(p.problem).toContain('Hood outline holds no open curve');
    expect(subdPanelOps(ctx(feats, ['S1', 'R', 'E'], frames))).toBeNull();
    expect(panelPlan(ctx(feats, [], frames)).problem).toContain('Pick two or more section sketches');
  });
  it('a sketch that is not on screen is named too', () => {
    const p = panelPlan(ctx(feats, ['S1', 'S2', 'S3'], { S1: frames.S1, S2: frames.S2 }));
    expect(p.skipped).toHaveLength(1);
    expect(p.warnings.join(' ')).toContain('Rear section is not on screen');
  });
  it('chainProblem explains one sketch', () => {
    expect(chainProblem(sketch('S1', 'a') as never)).toBeNull();
    expect(chainProblem(rect as never)).toContain('no open curve');
    expect(chainProblem(twoChains as never)).toContain('2 separate');
  });
  it('the command says why it is off, and says what is wrong when pressed with ends that do not line up', () => {
    const notes: string[] = [], made: unknown[] = [];
    let c = ctx(feats, ['S1', 'R'], frames);
    const cmd = () => creatorCommands({ context: () => c, notify: (t: string) => notes.push(t), create: (o: unknown) => made.push(o) } as never).find((x) => x.id === 'add-subd-panel')!;
    expect(cmd().enabled?.()).toBe(false);
    expect(cmd().why?.()).toContain('1 of the 2 picked can be used');
    c = ctx(feats, ['S1', 'R', 'S2'], frames);
    cmd().run?.(); expect(made).toHaveLength(1); expect(notes.join(' ')).toContain('Hood outline holds no open curve');
    expect(cmd().why?.()).toBeUndefined();
  });
});

describe('SubD panel: do the section ends line up', () => {
  const along = (u0: number, x: number) => sketch(`X${x}`, 'n', u0);
  it('the thresholds are 60 degrees, 30 % (warn) and 70 % (refuse) of the shorter section', () => {
    expect(DIRECTION_COS_MIN).toBe(0.5); expect(ENDS_WARN).toBe(0.3); expect(ENDS_REFUSE).toBe(0.7);
  });
  const lines = (shift: number): V[][] => [0, 30].map((x, i) => { const s = along(i ? shift : 0, x); const f = flat(x); return s.points.map((p) => [0, 1, 2].map((k) => f.o[k] + f.x[k] * p.x + f.y[k] * p.y) as V); });
  it('ends at the same place: nothing to say', () => { expect(checkSectionEnds(lines(0))).toEqual({ problems: [], warnings: [] }); });
  it('ends 40 % of the section off: a warning that says which end and what to change, the panel is still made', () => {
    const r = checkSectionEnds(lines(24), ['Front', 'Rear']);   // the sections are 60 mm long
    expect(r.problems).toEqual([]);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/start of Rear is 24 mm \(40 % of the shorter section\) away from the start of Front/);
    expect(r.warnings[0]).toContain('Extend or trim');
    const f = [sketch('S1', 'Front'), sketch('S2', 'Rear', 24)];
    const p = panelPlan(ctx(f, ['S1', 'S2'], frames));
    expect(p.problem).toBeNull(); expect(p.warnings.join(' ')).toContain('leans');
    expect(subdPanelOps(ctx(f, ['S1', 'S2'], frames))).not.toBeNull();
  });
  it('ends 80 % of the section off: refused instead of a sheared sheet, with the names', () => {
    const f = [sketch('S1', 'Front'), sketch('S2', 'Rear', 48)];
    const p = panelPlan(ctx(f, ['S1', 'S2'], frames));
    expect(p.problem).toMatch(/Rear is 48 mm \(80 % of the shorter section\) away from the start of Front|sheared/);
    expect(p.problem).toContain('Extend or trim');
    expect(subdPanelOps(ctx(f, ['S1', 'S2'], frames))).toBeNull();
    expect(() => panelCage(lines(48))).toThrow(/sheared/);
  });
  it('a section drawn across the others is refused, with the angle', () => {
    const cross: V[] = [0, 1, 2, 3, 4].map((i) => [30, 0, 20 + i * 15]);   // runs up, the first one runs along y
    const r = checkSectionEnds([lines(0)[0], cross], ['Front', 'Side']);
    expect(r.problems[0]).toMatch(/Side runs a different way from Front \(its ends are turned 9\d degrees/);
  });
  it('a section drawn the other way round is turned like the cage does, not refused', () => {
    const l = lines(0); const r = checkSectionEnds([l[0], l[1].slice().reverse()]);
    expect(r).toEqual({ problems: [], warnings: [] });
  });
  it('fanned and leaning planes do not warn', () => {
    const fan = (x: number, a: number): Fr => ({ o: [x, 0, 0], x: [-Math.sin(a), Math.cos(a), 0], y: [0, 0, 1], z: [Math.cos(a), Math.sin(a), 0] });
    const lean = (x: number, b: number): Fr => ({ o: [x, 0, 0], x: [0, 1, 0], y: [Math.sin(b), 0, Math.cos(b)], z: [Math.cos(b), 0, -Math.sin(b)] });
    const deg = (d: number) => (d * Math.PI) / 180;
    const xs = [0, 30, 60, 90];
    for (const fr of [xs.map((x, i) => fan(x, deg(10 * i))), xs.map((x, i) => lean(x, deg(8 * i)))]) {
      const fs = xs.map((_, i) => sketch(`S${i + 1}`, `S${i + 1}`));
      const p = panelPlan(ctx(fs, ['S1', 'S2', 'S3', 'S4'], Object.fromEntries(fr.map((f, i) => [`S${i + 1}`, f]))));
      expect(p.problem).toBeNull(); expect(p.warnings).toEqual([]);
    }
  });
  it('Rebuild from sections refuses with the same sentence when a sketch was moved so that the ends no longer line up', () => {
    const f = [sketch('S1', 'Front'), sketch('S2', 'Rear')];
    const made = (subdPanelOps(ctx(f, ['S1', 'S2'], frames)) as Array<{ feature: Record<string, unknown> }>)[0].feature as Record<string, unknown> & SubdFeatureLike;
    const moved = [sketch('S1', 'Front'), sketch('S2', 'Rear', 48)];
    const lines2 = panelPlan(ctx(moved, ['S1', 'S2'], frames)).lines;
    expect(() => rebuildOps({ ...made, id: 'F1' } as SubdFeatureLike, lines2)).toThrow(/sheared/);
    const ok = rebuildOps({ ...made, id: 'F1' } as SubdFeatureLike, panelPlan(ctx(f, ['S1', 'S2'], frames)).lines)!;
    expect(ok.warnings).toEqual([]); expect(ok.edited).toBe(false);
  });
});

describe('SubD panel: how far the surface misses the section points', () => {
  it('a residual that is small for the size of the sections says nothing; a large one says how much and what to do', () => {
    const size = 100;
    expect(residualWarning(1e-6, size)).toBeNull();
    expect(residualWarning(0.05, size)).toBeNull();   // 0.05 % of the size
    const w = residualWarning(0.5, size)!;
    expect(w).toContain('up to 0.5 mm'); expect(w).toContain('0.5 %'); expect(w).toContain('add a section');
  });
  it('the size of the sections is the diagonal of the box around them', () => {
    expect(sectionsSize([[[0, 0, 0], [3, 4, 0]], [[0, 0, 12], [3, 4, 12]]])).toBeCloseTo(13);
  });
  it('a smooth panel has a tiny residual and no warning', () => {
    const f = [sketch('S1', 'a'), sketch('S2', 'b'), sketch('S3', 'c')];
    const r = panelCage(panelPlan(ctx(f, ['S1', 'S2', 'S3'], frames)).lines);
    expect(r.residual).toBeLessThan(1e-3); expect(r.warnings).toEqual([]);
  });
});
