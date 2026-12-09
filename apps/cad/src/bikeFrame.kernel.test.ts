// The Bicycle frame wizard's features against the real kernel: the sketch and the frame build, every member is a valid solid, and the report
// lists the 11 members with their cut angles. What still cuts wrong today (round tubes joined with planar cuts, two ends on one tube) is the kernel's: see frame/frameBike.kernel.test.ts.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { DEFAULT_BIKE_FRAME, bikeFrameOps } from './bikeFrame';
import { cutList, readFrames } from './frame/frameLib';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('bicycle frame wizard against the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('builds the default frame: 11 members, each a valid solid, a cut list with the stays and tubes', async () => {
    const store = createStore();
    const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(emptyPart('Bike') as unknown as PartDoc);
    const t0 = Date.now();
    const r = await c.commit(bikeFrameOps(c.document() as never, DEFAULT_BIKE_FRAME), 'bike frame');
    expect(r.ok, JSON.stringify(r).slice(0, 600)).toBe(true);
    const fr = readFrames(await c.frameReports())[0];
    console.log('BIKEFRAME ms', Date.now() - t0, fr.members.map((m) => `${m.segment}:${m.ends.join('/')}:${m.angles.map((a) => a.toFixed(0)).join('/')}:${m.length.toFixed(0)}`).join('  '));
    expect(fr.members.map((m) => m.segment)).toEqual(['shell', 'dropL', 'dropR', 'seat', 'down', 'head', 'top', 'csL', 'csR', 'ssL', 'ssR']);
    expect(cutList([fr]).length).toBeGreaterThan(5);
    const hits = ((await c.interference())?.pairs ?? []);
    console.log('BIKEFRAME overlaps', hits.length, hits.slice(0, 8).map((h) => `${h.a}~${h.b}`).join(','));
    expect(hits.map((h) => `${h.a}~${h.b}`), 'members overlap').toEqual([]);
  }, 300000);
});
