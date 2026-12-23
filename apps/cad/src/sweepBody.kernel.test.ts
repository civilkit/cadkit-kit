// Sweep body on the real kernel: the ops the command makes, and each motion the editor can set.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { sweepBodyOps } from './featureCreators';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
/** A 10 x 20 x 5 block on the top plane. */
const block = (y0 = 0): PartDoc => ({ format: 'ck-part', version: 1, features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 5, y: y0 }, { id: 'b', x: 15, y: y0 }, { id: 'c', x: 15, y: y0 + 20 }, { id: 'd', x: 5, y: y0 + 20 }],
    entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5 },
] }) as unknown as PartDoc;
async function swept(patch: Record<string, unknown>, y0 = 0) {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(block(y0));
  const [op] = sweepBodyOps({ doc: c.document() } as never)! as Array<{ op: 'add'; feature: Record<string, unknown> }>;
  const feature: Record<string, unknown> = { ...op!.feature, ...patch };
  for (const k of Object.keys(feature)) if (feature[k] === null) delete feature[k];
  const r = await c.edit([{ op: 'add', feature } as never]);
  return { ok: r.ok, errors: c.buildErrors(), volume: (await c.massProps())?.volume ?? NaN };
}

describe.skipIf(!process.env.CK_WASM)('sweep body', () => {
  it('slides: the command\'s own values give the block stretched by 20 mm', async () => {
    const r = await swept({});
    expect(r.errors).toEqual([]);
    expect(r.volume).toBeCloseTo(30 * 20 * 5, 3);
  }, 600_000);
  it('turns about a named axis', async () => {
    const r = await swept({ translate: null, rotate: { axis: 'z', angle: 90 } });
    expect(r.errors).toEqual([]);
    expect(r.volume).toBeGreaterThan(1000);
  }, 600_000);
  // the kernel refuses many screws of even a plain block (sweepBodyFailed, 23 Dec); this one it builds
  it('screws', async () => {
    const r = await swept({ translate: null, rotate: { axis: 'z', angle: 30, rise: 40 } }, -10);
    expect(r.errors).toEqual([]);
    expect(r.volume).toBeGreaterThan(4000);
  }, 600_000);
});
