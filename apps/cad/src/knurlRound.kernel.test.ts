// Round diamond and pyramid knurls are one knurlBand: against the real kernel, both build, remove about what the half-circle grooves should and reopen as round.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { DEFAULT_KNURL, knurlHasMethod, knurlOps, type KnurlParams } from './knurl';
import { knurlOwner } from './knurlEdit';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

/** A cylinder of radius 8, 30 long, along Z (sketched on the Front plane). */
async function rod() {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(emptyPart('Rod') as unknown as PartDoc);
  const sk = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'o', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'o', r: 8 }], constraints: [] };
  const r = await c.commit([{ op: 'add', feature: sk }, { op: 'add', feature: { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 30 } }] as never, 'rod');
  if (!r.ok) throw new Error('rod: ' + JSON.stringify(r).slice(0, 300));
  return c;
}
const volume = async (c: Controller) => (await c.massProps() as { volume: number }).volume;
const feats = (c: Controller) => c.document()!.features as unknown as Array<Record<string, unknown> & { id: string; type: string }>;
const P = (o: Partial<KnurlParams>): KnurlParams => ({ ...DEFAULT_KNURL, cosmetic: false, profile: 'round', count: 24, depth: 0.5, helixAngle: 30, range: null,
  target: { axis: 'z', center: [0, 0], radius: 8, from: 0, to: 30 }, ...o });

describe('round knurls are built as one band', { skip: !process.env.CK_WASM }, () => {
  it.each(['diamond', 'pyramid'] as const)('%s: one knurlBand, some material removed, reopened as round, undone to the rod', async (pattern) => {
    const c = await rod();
    const base = await volume(c);
    const t0 = Date.now();
    const made = await c.commit(knurlOps(c.document() as never, P({ pattern, width: 1.4 })), 'knurl');
    console.log(`round ${pattern} band: ${Date.now() - t0} ms`);
    expect(made.ok, JSON.stringify(made).slice(0, 400)).toBe(true);
    const band = feats(c).find((f) => f.type === 'knurlBand')!;
    expect(band).toMatchObject({ profile: 'round', width: 1.4 });
    const cut = await volume(c);
    // 24 grooves 1.4 wide and 0.5 deep along 30: one set takes about 24 x its cross-section x 30; crossing it with a second set (diamond, longer by
    // 1 / cos 30) or with rings takes more than one set and less than both added up
    const rho = (0.5 ** 2 + 0.7 ** 2) / (2 * 0.5), area = rho ** 2 * Math.acos((rho - 0.5) / rho) - (rho - 0.5) * Math.sqrt(2 * rho * 0.5 - 0.25);
    const one = 24 * area * 30, other = pattern === 'diamond' ? one / Math.cos(Math.PI / 6) : Math.floor(30 / (2 * Math.PI * 8 / 24)) * area * 2 * Math.PI * 8;
    expect(base - cut).toBeGreaterThan(one * 0.95);
    expect(base - cut).toBeLessThan((pattern === 'diamond' ? 2 * other : one + other) * 1.02);
    expect(cut).toBeLessThan(base);
    expect(knurlOwner(feats(c), band.id)!.params).toMatchObject({ pattern, profile: 'round', width: 1.4, method: 'faceted' });
    await c.undo();
    expect(await volume(c)).toBeCloseTo(base, 3);
  }, 600000);
  it.each([['five grooves', { count: 5 }], ['a band 0.9 long', { from: 10, to: 10.9 }], ['a band 1.05 long', { from: 10, to: 11.05 }]] as const)(
    'a round pyramid the band cannot build (%s) still builds, as cut grooves', async (_n, o) => {
      const c = await rod();
      const base = await volume(c);
      const p = P({ pattern: 'pyramid', width: 1, ...('count' in o ? o : { range: [o.from, o.to] as [number, number] }) });
      expect(knurlHasMethod(p)).toBe(false);
      const made = await c.commit(knurlOps(c.document() as never, p), 'knurl');
      expect(made.ok, JSON.stringify(made).slice(0, 400)).toBe(true);
      expect(feats(c).some((f) => f.type === 'knurlBand')).toBe(false);
      expect(await volume(c)).toBeLessThan(base);
    }, 600000);
});
