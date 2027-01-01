// Parts with surface bodies: they stay in the picture, and one that is pulled is built anew each time.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { pullOf } from './api';
import { factsOf } from './facts';
import { WasmKernel } from './host';
import { Pool } from './pool';
import type { Doc } from './types';
import { sheetFaces } from './whole';

let mod: WebAssembly.Module, k: WasmKernel;
beforeAll(() => { mod = new WebAssembly.Module(readFileSync(process.env.CK_WASM!)); k = new WasmKernel(mod); });
const doc = JSON.parse(readFileSync(new URL('../../../apps/cad/public/samples/surface-patch.ckpart', import.meta.url), 'utf8')) as Doc;

describe('a part with surfaces', { skip: !process.env.CK_WASM }, () => {
  it.each(['F2.S.e4', 'F8.P'])('is shown whole while %s is pulled', async (face) => {
    const w = new WasmKernel(mod), pool = new Pool([{ call: async (m) => w.call(m) }]), first = await pool.warm(doc), base = factsOf(first.result);
    const x = await pullOf({ part: doc, base, sheets: sheetFaces(first.result), zero: pool.sampleOf(doc), front: new WasmKernel(mod), pool, all: [], early: new Map(), open: true, stuck: () => {}, face }, {}, false);
    if (!x.movable) throw new Error(x.reason);
    x.grab();
    await x.ready;
    for (const d of [0.7, 1.9, -1.3]) {
      let f = await x.move(d);
      for (let i = 0; i < 60 && !f.shown; i++) f = await x.move(d);           // a busy machine is too slow at times
      const there = factsOf(k.call({ type: 'regen', part: f.part }).result), mass = k.call({ type: 'massProps', part: f.part }).result;
      expect([f.shown, f.proven, [...f.names].sort()]).toEqual([true, true, there.faces.map((q) => q.id).sort()]);
      expect(f.volume).toBeCloseTo(mass.volume, 5);
      expect(f.area).toBeCloseTo(mass.area, 5);
      expect(Math.abs(f.planeOffset! - base.byId.get(face)!.off!)).toBeCloseTo(Math.abs(d), 5);
    }
    x.close();
  });
});

describe('a second pull', { skip: !process.env.CK_WASM }, () => {
  it('of the same number has the samples of the first', async () => {
    const part = { ...doc, features: doc.features.slice(0, 2) }, w = new WasmKernel(mod), pool = new Pool([{ call: async (m) => w.call(m) }]), first = await pool.warm(part), base = factsOf(first.result);
    const set = { part, base, sheets: [], zero: pool.sampleOf(part), front: new WasmKernel(mod), pool, all: [], early: new Map(), open: true, stuck: () => {}, face: 'F2.S.e4' };
    const pull = async () => { const x = await pullOf(set, {}, false); if (!x.movable) throw new Error(x.reason); x.grab(); return x; };
    const a = await pull();
    await a.move(3); await a.ready;
    const had = a.samples;
    a.close();
    const b = await pull();
    expect(had.length).toBeGreaterThan(2);
    expect(b.samples).toEqual(expect.arrayContaining(had));
    expect((await b.move(2.2)).proven).toBe(true);
    b.close();
  });
});

describe('the pool', { skip: !process.env.CK_WASM }, () => {
  it('builds the same part once, for whoever asks', async () => {
    let n = 0;
    const w = new WasmKernel(mod), pool = new Pool([{ call: async (m) => { if (m.type === 'regen') n++; return w.call(m); } }]), a = structuredClone(doc), b = structuredClone(doc);
    const [x, y] = await Promise.all([a, b].map((part) => pool.call({ type: 'regen', tag: 'pull', part })));
    expect([n, x.ok, y.ok]).toEqual([1, true, true]);
    expect(pool.sampleOf(b)).toBe(pool.sampleOf(a));
    expect(pool.sampleOf(b)).toBeTruthy();
  });
});
