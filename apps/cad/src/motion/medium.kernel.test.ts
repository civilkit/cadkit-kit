// The real kernel on the shipped samples: a distance driver starts at its mated value, and a hinge takes a range on the mate itself.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from '../controller';
import { limitOps } from './limits';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (name: string) => {
  const doc = JSON.parse(readFileSync(`${process.cwd()}/apps/cad/public/samples/${name}.ckpart`, 'utf8')) as PartDoc;
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(doc);
  return c;
};
const drivers = async (c: Controller) => { const r = await c.solvePoses([], { contact: false }); return r && 'drivers' in r ? r.drivers : []; };

describe.skipIf(!process.env.CK_WASM)('motion on the real kernel', () => {
  it('reports the mated distance as the driver\'s value', async () => {
    const c = await open('assembly-pin-distance-mate');
    expect((await drivers(c)).find((d) => d.kind === 'distance')!.value).toBeCloseTo(3, 6);
  }, 600_000);
  it('keeps a range copied onto a hinge mate, without an error', async () => {
    const c = await open('assembly-hinge-door');
    const hinge = c.document()!.features.find((f) => (f as { kind?: string }).kind === 'hinge') as never;
    const r = await c.edit(limitOps(hinge, -20, 45)!);
    expect(r.ok).toBe(true);
    const after = c.document()!.features.find((f) => (f as { kind?: string }).kind === 'hinge') as { min?: number; max?: number };
    expect([after.min, after.max]).toEqual([-20, 45]);
    const id = (await drivers(c))[0]!.mate;
    const sweep = await c.sweepDriver({ driver: id, from: 0, to: 90 });
    console.log('HINGE', JSON.stringify(sweep));
  }, 600_000);
});
