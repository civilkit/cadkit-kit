/**
 * Proves the `refs` convention of every constraint type against the real kernel (see CONSTRAINTS.md).
 *
 * The kernel only re-solves a sketch at regen when a constraint carries an `expr` whose value differs from its
 * stored `value` (a missing value counts as changed); otherwise the reply echoes the coordinates it was given and
 * only reports the solver `status`. These tests use that as a solving oracle: `solve` puts an `expr` on the
 * constraint under test, so the reply holds the SOLVED coordinates. Points marked `fixed` are constants for the
 * solver, which is how the scenes pin the geometry that must not move (everything else moves minimum-norm).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc, type SketchSolverStatus } from '@ck/part-model';
import type { SketchDraft } from '../index';
import { appendSpec, reportStatus } from './constraints';
import { dimensionTool } from './dimension';
import { DEFAULT_SETTINGS, type Modifiers, type SnapHit, type Tool, type ToolEvent, type ToolOutput } from './types';

type Raw = Record<string, unknown>;
interface Solved { pts: Record<string, [number, number]>; ents: Record<string, Raw>; status: Raw }

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

const P = (id: string, x: number, y: number, fixed = false): Raw => ({ id, x, y, ...(fixed ? { fixed: true } : {}) });
const L = (id: string, p1: string, p2: string): Raw => ({ id, type: 'line', p1, p2 });
const C = (id: string, c: string, r: number): Raw => ({ id, type: 'circle', c, r });
const A = (id: string, c: string, p1: string, p2: string): Raw => ({ id, type: 'arc', c, p1, p2 });
const K = (id: string, type: string, refs: string[], extra: Raw = {}): Raw => ({ id, type, refs, ...extra });

/** A far-away closed square so the part has a solid and the reply carries `body.sketches`. */
const ANCHOR = { type: 'sketch', id: 'F2', plane: { kind: 'std', id: 'front' },
  points: [P('a', 100, 100), P('b', 110, 100), P('c', 110, 110), P('d', 100, 110)],
  entities: [L('e1', 'a', 'b'), L('e2', 'b', 'c'), L('e3', 'c', 'd'), L('e4', 'd', 'a')], constraints: [] };

/** Regenerate with the solver status on. `solveAll` makes the kernel re-solve (see header); `raw` skips that. */
async function regen(points: Raw[], entities: Raw[], constraints: Raw[], solveAll = true): Promise<Solved> {
  const cs = constraints.map((c, i) => {
    if (!solveAll) return c;
    if (typeof c.value === 'number') return { ...c, expr: String(c.value), value: c.value + 1 }; // stale value, expr is the truth
    return i === constraints.length - 1 ? { ...c, expr: '0' } : c;                              // no value: counts as changed
  });
  const sketch = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points, entities, constraints: cs };
  const doc = { ...emptyPart('C'), features: [sketch, ANCHOR, { type: 'extrude', op: 'add', sketch: 'F2', end: 'blind', depth: 2, id: 'F3' }], seq: 4 } as unknown as PartDoc;
  const s = await Session.open(doc);
  sessions.push(s);
  const r = await s.preview([], { sketchStatus: true });
  expect(r.errors).toEqual([]);
  const out = (r.body as unknown as { sketches: Array<{ sketch: { points: Raw[]; entities: Raw[] }; status: Raw }> }).sketches[0];
  return {
    pts: Object.fromEntries(out.sketch.points.map((p) => [p.id as string, [p.x as number, p.y as number]])),
    ents: Object.fromEntries(out.sketch.entities.map((e) => [e.id as string, e])),
    status: out.status,
  };
}

const near = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);
const sub = (a: [number, number], b: [number, number]): [number, number] => [a[0] - b[0], a[1] - b[1]];
const len = (v: [number, number]) => Math.hypot(v[0], v[1]);
const deg = (v: [number, number], w: [number, number]) => (Math.atan2(v[0] * w[1] - v[1] * w[0], v[0] * w[0] + v[1] * w[1]) * 180) / Math.PI;


// helpers copied from the neighbouring suite
const hit = (snap: SnapHit): ToolEvent => ({ type: 'click', at: snap.at, snap, mods: { shift: false, ctrl: false, alt: false } as Modifiers });
const entity = (id: string) => hit({ kind: 'grid', at: { x: 0, y: 0 }, entityId: id });
const axis = (name: 'x' | 'y') => hit({ kind: 'axis', at: name === 'y' ? { x: 0, y: 20 } : { x: 20, y: 0 }, axisName: name });
const typed = (v: number): ToolEvent => ({ type: 'field', id: 'value', value: v, commit: true });
const drive = <S>(tool: Tool<S>, draft: SketchDraft, events: ToolEvent[]): ToolOutput<S> => {
  let out: ToolOutput<S> = { state: tool.start(), draft, preview: [], fields: [] };
  for (const ev of events) out = tool.step(out.state, ev, out.draft, DEFAULT_SETTINGS);
  return out;
};
const draftOf = (points: Raw[], entities: Raw[], constraints: Raw[] = []): SketchDraft =>
  ({ id: 'F1', plane: { kind: 'std', id: 'right' }, points: points as SketchDraft['points'], entities: entities as SketchDraft['entities'], constraints: constraints as SketchDraft['constraints'], temp: [] });
const solveDraft = (d: SketchDraft) => regen(d.points as Raw[], d.entities as Raw[], d.constraints as Raw[]);

/** The owner's profile: bottom edge, vertical left side on the Y axis, horizontal top (10 wide), slanted right side (27.25 long, one free degree). */
function profile(variant: 'origin' | 'axisLine'): SketchDraft {
  const pts = [P('A', 0, 0, variant === 'origin'), P('B', 7, 0), P('C', 10, 71.79), P('D', 0, 71.79)];
  const ents = [L('bot', 'A', 'B'), L('right', 'B', 'C'), L('top', 'C', 'D'), L('left', 'D', 'A')];
  const cons = [K('k1', 'horizontal', ['bot']), K('k2', 'horizontal', ['top']), K('k3', 'vertical', ['left']),
    K('k4', 'distance', ['C', 'D'], { value: 10 }), K('k5', 'distance', ['B', 'C'], { value: 27.25 })];
  return draftOf(pts, ents, cons);
}

describe('the owner\'s slanted side gets an angle dimension', { skip: !process.env.CK_WASM }, () => {
  it('control: the profile is one degree short of defined', async () => {
    const r = await solveDraft(profile('origin'));
    expect(r.status).toMatchObject({ solved: true, dof: 1, conflicts: [] });
  });
  it('slanted line then the horizontal bottom edge (they share a corner): the angle is offered, accepted and solves to 0 DOF', async () => {
    const d = profile('origin');
    const o = drive(dimensionTool, d, [entity('right'), entity('bot')]);
    expect(o.hint, 'hint after the second click').not.toMatch(/invalid|none|same/);
    expect(o.state.pending?.spec.type).toBe('angle');
    const done = drive(dimensionTool, d, [entity('right'), entity('bot'), typed(80)]);
    expect(done.hint).not.toMatch(/exists|redundant|conflict/);
    const added = done.draft.constraints.at(-1)!;
    expect(added).toMatchObject({ type: 'angle', value: 80 });
    const r = await solveDraft(done.draft);
    expect(r.status).toMatchObject({ solved: true, dof: 0, conflicts: [], redundant: [] });
    const a = r.pts.A, b = r.pts.B, c = r.pts.C;
    near(Math.abs(deg(sub(a, b), sub(c, b))), 80, 1e-4);
  });
  it('the other click order (bottom edge first) works too', async () => {
    const done = drive(dimensionTool, profile('origin'), [entity('bot'), entity('right'), typed(80)]);
    expect(done.draft.constraints.at(-1)).toMatchObject({ type: 'angle', value: 80 });
    const r = await solveDraft(done.draft);
    expect(r.status).toMatchObject({ solved: true, dof: 0, conflicts: [] });
  });
  it('slanted line then the vertical origin axis (kit-axisdim): the angle to the axis, 0 DOF', async () => {
    const done = drive(dimensionTool, profile('origin'), [entity('right'), axis('y'), typed(10)]);
    expect(done.hint).not.toMatch(/exists|redundant|conflict|invalid/);
    expect(done.draft.constraints.at(-1)).toMatchObject({ type: 'angle', value: 10 });
    const r = await solveDraft(done.draft);
    expect(r.status).toMatchObject({ solved: true, dof: 0, conflicts: [] });
  });
});
