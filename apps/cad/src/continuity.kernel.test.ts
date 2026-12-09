// The continuity request against the real kernel (skipped without CK_WASM): a box with its four vertical edges filleted has eight tangent edges
// (fillet against plane) that meet in position and angle but not in curvature, and four sharp corners that are not tangent anywhere.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { edgeRefs } from './featureCommands';
import { DEFAULT_TOL, achievedLevel, metricsOf, pickEdges, planFor, polylineOf, worstEdge } from './continuity';

const W = 40, H = 30, T = 10, R = 4;
const pt = (id: string, x: number, y: number) => ({ id, x, y });
const sketch = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, pt('p1', 0, 0), pt('p2', W, 0), pt('p3', W, H), pt('p4', 0, H)],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] };
const doc = { ...emptyPart('Box'), features: [sketch, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: T }], seq: 3 } as unknown as PartDoc;

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function filleted() {
  const view = { setBody() {}, setHighlight() {}, setSelection() {}, setSketchEdit() {} } as ViewSink;
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(doc);
  const keys = c.bodyEdges().filter((e) => e.faces?.length === 2 && e.faces.every((f) => f.startsWith('F2.S.'))).map((e) => e.key!);
  const r = await c.edit([{ op: 'add', feature: { type: 'fillet', id: 'F3', edges: edgeRefs(keys, c.bodyEdges()), radius: R } } as never]);
  expect(r.ok).toBe(true);
  return c;
}

describe('continuity against the kernel', () => {
  it('the whole body: fillet seams are G1 (gap and angle in tolerance, curvature far off), sharp edges are not judged', async () => {
    const c = await filleted();
    const rep = await c.continuity([], { required: 'G2', whole: true });
    expect(rep).not.toBeNull();
    const judged = rep!.edges.filter((e) => e.kind === 'judged');
    expect(judged.length).toBe(8);
    for (const e of judged) {
      expect(e.max[0]!).toBeLessThan(DEFAULT_TOL.gap);
      expect(e.max[1]!).toBeLessThan(DEFAULT_TOL.angle);
      expect(e.max[2]!).toBeGreaterThan(0.5);   // a plane next to a cylinder of radius 4: the curvature differs completely
      expect(achievedLevel(e, rep!.tol)).toBe('G1');
      const line = polylineOf(e, rep!.tol, 'G2')!;
      expect(line.points.length).toBeGreaterThan(10);
      expect(Math.max(...line.ratios)).toBeGreaterThan(2);   // red along the seam
      expect(metricsOf(e, rep!.tol, 'G2')).toHaveLength(3);
    }
    expect(worstEdge(rep!.edges, rep!.tol, 'G2')).not.toBeNull();
    // required G1: curvature is not judged, so the same seams are fully green
    const g1 = await c.continuity([], { required: 'G1', whole: true });
    for (const e of g1!.edges.filter((x) => x.kind === 'judged')) expect(Math.max(...polylineOf(e, g1!.tol, 'G1')!.ratios)).toBeLessThan(1);
  }, 60000);

  it('two faces: only the edge they share; one face: all its edges; a picked edge name finds its edge', async () => {
    const c = await filleted();
    const fillets = c.bodyEdges().filter((e) => e.faces?.length === 2 && e.faces.some((f) => f.startsWith('F3.'))).filter((e) => e.faces!.some((f) => f.startsWith('F2.S.')));
    expect(fillets.length).toBeGreaterThan(0);
    const edge = fillets[0];
    const [a, b] = edge.faces!;
    const planPair = planFor([a, b], false)!;
    const rep = (await c.continuity(planPair.faces, { required: 'G2', whole: false }))!;
    const got = pickEdges(rep, planPair);
    expect(got.length).toBeGreaterThanOrEqual(1);
    expect(got.every((e) => e.faces.includes(a) && e.faces.includes(b))).toBe(true);
    const planEdge = planFor([edge.key!], false)!;
    const rep2 = (await c.continuity(planEdge.faces, { required: 'G2', whole: false }))!;
    const one = pickEdges(rep2, planEdge);
    expect(one).toHaveLength(1);
    expect(one[0].kind).toBe('judged');
  }, 60000);
});
