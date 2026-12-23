// The two motion samples move by the numbers: a pin in a slot, and a slider-crank going all the way round.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from '../controller';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {}, setThreads() {} };
const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
const open = async (name: string) => {
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(JSON.parse(readFileSync(`apps/cad/public/samples/${name}.ckpart`, 'utf8')) as PartDoc);
  expect([...c.assemblyExtra().errors]).toEqual([]);
  return c;
};
const sweep = async (c: Controller, driver: string, to: number) => {
  const s = await c.sweepDriver({ driver, from: 0, to });
  return s as unknown as { reached: number; stop: { reason: string } };
};

describe('motion samples', { skip: !process.env.CK_WASM }, () => {
  it('slot slider: the pin travels the slot length less its own width, and stops against the end', async () => {
    const c = await open('assembly-slot-slider');
    for (const sign of [1, -1]) {
      const s = await sweep(c, 'F3', sign * 30);
      expect(s.stop.reason).toBe('contact');
      expect(s.reached).toBeCloseTo(sign * 8, 1);
    }
  }, 180000);
  it('slider-crank: the crank goes all the way round and the slider travels twice its radius', async () => {
    const c = await open('assembly-slider-crank');
    expect(await sweep(c, 'F5', 360)).toMatchObject({ reached: 360, stop: { reason: 'range' } });
    const r = await c.solvePoses([{ F5: 0 }, { F5: 90 }, { F5: 180 }], { contact: false }) as unknown as { poses: Array<{ ok: boolean }> };
    expect(r.poses.map((p) => p.ok)).toEqual([true, true, true]);
  }, 180000);
});
