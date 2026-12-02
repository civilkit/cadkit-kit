// Knurl on a cone or frustum against the real kernel: the face is read from the view edges, diamond and pyramid are cut as one knurlBand with radius2, the
// band is edited in place, and what a cone cannot take is refused. The cylinder path is covered by knurl.kernel.test.ts and knurlEdit.kernel.test.ts.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { DEFAULT_KNURL, knurlIssue, knurlOps, knurlTarget, type KnurlParams } from './knurl';
import { knurlOwner, knurlReplaceOps } from './knurlEdit';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

/** A frustum turned about the part's Y axis: radius r0 at the bottom, r1 at height h. */
async function frustum(r0: number, r1: number, h: number, plane: 'front' | 'top' = 'front') {
  const sg = plane === 'top' ? -1 : 1;   // on the Top plane the sketch's y runs down the part's Z axis: negate it to stand the cone up
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store, view, kernel });
  await c.load(emptyPart('Taper') as unknown as PartDoc);
  const sk = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: plane }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: r0, y: 0 }, { id: 'b', x: r1, y: sg * h }, { id: 'c', x: 0, y: sg * h }, { id: 'up', x: 0, y: sg * (h + 5) }],
    entities: [['e1', 'O', 'a'], ['e2', 'a', 'b'], ['e3', 'b', 'c'], ['e4', 'c', 'O'], ['e5', 'O', 'up']].map(([i, p, q]) => ({ id: i, type: 'line', p1: p, p2: q })), constraints: [] };
  const rev = { type: 'revolve', id: 'F2', op: 'add', sketch: 'F1', axis: 'e5', angle: 360, end: 'blind' };
  const r = await c.commit([{ op: 'add', feature: sk }, { op: 'add', feature: rev }] as never, 'cone');
  if (!r.ok) throw new Error('frustum: ' + JSON.stringify(r).slice(0, 300));
  return c;
}
const volume = async (c: Controller) => (await c.massProps() as { volume: number }).volume;
function coneTargetOf(c: Controller) {
  const edges = c.bodyEdges() as Array<{ faces?: string[]; pts?: number[][] }>;
  for (const f of new Set(edges.flatMap((e) => e.faces ?? []))) { const t = knurlTarget(f, edges as never); if ('target' in t && t.target.radius2 !== undefined) return t.target; }
  return null;
}
const P = (target: NonNullable<ReturnType<typeof coneTargetOf>>, o: Partial<KnurlParams> = {}): KnurlParams => ({ ...DEFAULT_KNURL, cosmetic: false, pattern: 'diamond', count: 24, depth: 0.5, helixAngle: 30, target, ...o });
const feats = (c: Controller) => c.document()!.features as unknown as Array<Record<string, unknown> & { id: string; type: string }>;

describe('knurl on a cone whose axis is Z (a Z-up part)', { skip: !process.env.CK_WASM }, () => {
  it('reads the axis, cuts a diamond then a pyramid along it, undo restores the part', async () => {
    const c = await frustum(12, 6, 14, 'top');
    const base = await volume(c);
    const target = coneTargetOf(c);
    expect(target).toMatchObject({ axis: 'z' });
    expect(target!.to - target!.from).toBeCloseTo(14, 3);
    const made = await c.commit(knurlOps(c.document() as never, P(target!)), 'knurl');
    expect(made.ok, JSON.stringify(made).slice(0, 400)).toBe(true);
    const band = feats(c).find((f) => f.type === 'knurlBand')!;
    expect(band).toMatchObject({ axis: 'z', pattern: 'diamond' });
    const vDiamond = await volume(c);
    expect(vDiamond).toBeLessThan(base);
    expect(vDiamond).toBeGreaterThan(base * 0.9);
    const owner = knurlOwner(feats(c), band.id)!;
    expect(owner.params.target!.radius2).toBeDefined();
    const r = await c.commit(knurlReplaceOps(c.document() as never, { ...owner.params, pattern: 'pyramid' }, owner), 'knurl');
    expect(r.ok, JSON.stringify(r).slice(0, 400)).toBe(true);
    expect(await volume(c)).toBeLessThan(base);
    await c.undo(); await c.undo();
    expect(await volume(c)).toBeCloseTo(base, 3);
  }, 600000);
});

describe('knurl on a cone against the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('reads the frustum, cuts a diamond and a pyramid band that wraps the taper, edits it in place, undo restores the part', async () => {
    const c = await frustum(12, 6, 14);
    const base = await volume(c);
    const target = coneTargetOf(c);
    expect(target, 'the cone face is read from the view edges').not.toBeNull();
    expect(Math.min(target!.radius, target!.radius2!)).toBeCloseTo(6, 3);
    expect(Math.max(target!.radius, target!.radius2!)).toBeCloseTo(12, 3);
    const diamond = P(target!);
    expect(knurlIssue(diamond)).toBeNull();
    const ops = knurlOps(c.document() as never, diamond);
    const pre = await c.preview(ops, 0);
    expect(pre.ok, JSON.stringify(pre).slice(0, 400)).toBe(true);
    await c.cancelPreview();
    const made = await c.commit(ops, 'knurl');
    expect(made.ok, JSON.stringify(made).slice(0, 400)).toBe(true);
    const band = feats(c).find((f) => f.type === 'knurlBand');
    expect(band, 'one faceted band').toBeTruthy();
    expect(band).toMatchObject({ pattern: 'diamond' });
    expect(typeof band!.radius2).toBe('number');
    const vDiamond = await volume(c);
    expect(vDiamond).toBeLessThan(base);
    expect(vDiamond).toBeGreaterThan(base * 0.9);   // grooves 0.5 mm deep, not a different body
    // edit in place: pyramid, one undo step
    const owner = knurlOwner(feats(c), band!.id)!;
    expect(owner.kind).toBe('band');
    expect(owner.params.target!.radius2, 'the reopened band is still a cone').toBeDefined();
    const history = c.history().length;
    const r = await c.commit(knurlReplaceOps(c.document() as never, { ...owner.params, pattern: 'pyramid' }, owner), 'knurl');
    expect(r.ok, JSON.stringify(r).slice(0, 400)).toBe(true);
    expect(c.history().length).toBe(history + 1);
    expect(feats(c).find((f) => f.type === 'knurlBand')).toMatchObject({ pattern: 'pyramid' });
    const vPyramid = await volume(c);
    expect(vPyramid).toBeLessThan(base);
    expect(vPyramid).toBeLessThan(base - (base - vDiamond) * 0.3);   // a pyramid cut over the whole taper, not a nick at the large end
    await c.undo();
    expect(feats(c).find((f) => f.type === 'knurlBand')).toMatchObject({ pattern: 'diamond' });
    await c.undo();
    expect(await volume(c)).toBeCloseTo(base, 3);
  }, 600000);

  it('a 45 degree cone builds, and a depth past the small end is refused by the wizard check with a plain message (nothing is sent to the kernel)', async () => {
    const steep = await frustum(14, 6, 8);   // half angle 45 degrees
    const t = coneTargetOf(steep);
    expect(t).not.toBeNull();
    const p = P(t!);
    expect(knurlIssue(p)).toBeNull();
    const r = await steep.commit(knurlOps(steep.document() as never, p), 'knurl');
    expect(r.ok, JSON.stringify(r).slice(0, 300)).toBe(true);
    expect(feats(steep).some((f) => f.type === 'knurlBand')).toBe(true);
    const gentle = await frustum(12, 6, 14);
    const g = coneTargetOf(gentle)!;
    expect(knurlIssue(P(g, { depth: 6 }))?.code).toBe('depth');   // as deep as the small end
    const overlap = knurlIssue(P(g, { depth: 5.5 }));              // grooves that overlap on the 6 mm end
    expect(overlap?.code).toBe('kernel');
    expect(overlap?.message).toMatch(/overlap/);
    expect(feats(gentle).length).toBe(2);
  }, 600000);
});
