// Parts that take long to rebuild: a pull opens on its guess, before the first trial is there.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { pullOf } from './api';
import { factsOf } from './facts';
import { WasmKernel } from './host';
import { Pool } from './pool';
import type { Doc } from './types';

let mod: WebAssembly.Module;
beforeAll(() => { if (process.env.CK_WASM) mod = new WebAssembly.Module(readFileSync(process.env.CK_WASM)); });
const part = JSON.parse(readFileSync(new URL('../../../apps/cad/public/samples/bench-heat_sink.ckpart', import.meta.url), 'utf8')) as Doc;
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `spoil`: which builds fail once the part is open. */
async function open(face: string, wait: number, spoil?: (m: any) => boolean) {
  const built: Doc[] = [];
  let slow = 0;
  const port = () => { const w = new WasmKernel(mod); return { call: async (m: any) => { if (m.type === 'regen' || m.type === 'liveSample') { built.push(m.part); await later(slow); if (slow && spoil?.(m)) return { ok: false, error: 'no' }; } return w.call(m); } }; };
  const pool = new Pool([port(), port(), port()]), first = await pool.warm(part), base = factsOf(first.result);
  slow = wait;
  built.length = 0;
  pool.took = wait;
  const x = await pullOf({ part, base, sheets: [], zero: pool.sampleOf(part), front: new WasmKernel(mod), pool, all: [], early: new Map(), open: true, stuck: () => {}, face }, { budgetMs: 200 }, false);
  return { x, built };
}

describe('a part that takes long to rebuild', { skip: !process.env.CK_WASM }, () => {
  it('opens at once, says how long the first picture takes, and builds where the hand goes', async () => {
    const t = performance.now(), { x, built } = await open('F5.S.e14', 400);
    if (!x.movable) throw new Error(x.reason);
    expect(x.samples).toEqual([]);                               // the part as it lies there is read in pieces
    expect(x.wait).toBeGreaterThan(200);
    x.grab();
    for (let i = 1; i < 8; i++) { expect(await x.move(-0.02 * i)).toMatchObject({ shown: false, kind: 'none' }); await later(16); }
    expect(performance.now() - t).toBeGreaterThan(100);
    expect(built.length).toBe(3);
    expect(x.samples).toEqual([0]);
    await x.opened;
    for (let i = 0; i < 100 && x.samples.length < 4; i++) { await x.move(-0.15); await later(20); }
    expect(x.samples.filter((s) => s < 0).length).toBeGreaterThan(1);
    expect(x.wait).toBe(0);
    expect((await x.move(-0.2)).shown).toBe(true);
    x.close();
  }, 20000);
  it('lets go of a face that nothing moves after all', async () => {
    const { x } = await open('F5.S.e14', 250, () => true);
    expect(x.movable).toBe(true);
    if (!x.movable) return;
    x.grab();
    await x.move(0.1);
    for (let i = 0; i < 400 && x.movable; i++) await later(20);
    expect(x.movable).toBe(false);
    expect(await x.move(0.2)).toMatchObject({ shown: false });
    x.close();
  }, 20000);
});
