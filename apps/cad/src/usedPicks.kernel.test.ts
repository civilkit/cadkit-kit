// The edges picked inside a Fillet panel are used up by it: committing must not report them as a lost selection.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { withoutUsedPicks } from './usedPicks';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };

const setup = async () => {
  const store = createStore();
  const c = new Controller({ store, view, kernel });
  await c.load(JSON.parse(readFileSync('apps/cad/public/samples/mounting-plate.ckpart', 'utf8')) as PartDoc);
  const edge = c.bodyEdges().find((e) => e.key && e.faces?.length === 2 && e.pts && e.pts.length === 2)!;
  store.select([edge.key!]);
  return { store, c, edge };
};
const fillet = (edge: { faces?: string[]; mid?: number[]; pts?: number[][] }, radius: number) =>
  [{ op: 'add' as const, feature: { type: 'fillet', radius, edges: [{ faces: edge.faces, at: edge.mid ?? edge.pts![0] }] } }];
const lost = (s: ReturnType<typeof createStore>) => s.notices.value.filter((n) => /Selection lost/.test(n.text));

describe('committing a feature that uses up what was picked for it', { skip: !process.env.CK_WASM }, () => {
  it('a fillet leaves no "Selection lost" notice', async () => {
    const { store, c, edge } = await setup();
    const r = await withoutUsedPicks(store, 'fillet', () => c.commit(fillet(edge, 0.5)));
    expect(r.ok).toBe(true);
    expect(store.selection.value).toEqual([]);
    expect(lost(store)).toEqual([]);
  }, 120000);
  it('a refused fillet gives the selection back', async () => {
    const { store, c, edge } = await setup();
    const r = await withoutUsedPicks(store, 'fillet', () => c.commit(fillet(edge, 10000)));
    expect(r.ok).toBe(false);
    expect(store.selection.value).toEqual([edge.key]);
  }, 120000);
  it('other features keep the selection through the commit', async () => {
    const { store, edge } = await setup();
    let during: string[] = [];
    await withoutUsedPicks(store, 'extrude', async () => { during = store.selection.value; return { ok: true }; });
    expect(during).toEqual([edge.key]);
  }, 120000);
});
