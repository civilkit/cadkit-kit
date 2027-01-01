// A pull means the same on every machine: the guesses are ranked before anything is built, and answers that come in another order change nothing.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { factsOf } from './facts';
import { face, part, plate, pocket, rect, square } from './fixtures';
import { WasmKernel } from './host';
import { pullFace } from './plan';
import type { Doc, Plan } from './types';

let k: WasmKernel;
beforeAll(() => { k = new WasmKernel(new WebAssembly.Module(readFileSync(process.env.CK_WASM!))); });

/** The answer with every build taking as long as `ms(n)` says, on a clock of its own. */
async function slowly(doc: Doc, face: string, width: number, ms: (n: number) => number, refuse: (part: Doc) => boolean = () => false): Promise<{ first: Plan; plans: Plan[] }> {
  let clock = 0, n = 0, first!: Plan;
  const waiting: Array<{ at: number; go: () => void }> = [], reply = k.call({ type: 'regen', part: doc }).result;
  let over = false;
  const a = pullFace(doc, face, { reply, width, now: () => clock, onFirst: (p) => { first ??= p; },
    request: (m) => new Promise((r) => waiting.push({ at: clock + ms(n++), go: () => r(refuse(m.part as Doc) ? { ok: false, error: 'no' } : k.call(m)) })) }).finally(() => { over = true; });
  while (!over) {
    await new Promise((r) => setImmediate(r));
    const next = waiting.sort((x, y) => x.at - y.at).shift();
    if (next) { clock = Math.max(clock, next.at); next.go(); }
  }
  return { first, plans: (await a).plans };
}

/** A cut that starts `reach` before the end of a plate `w` long: its side moves with either number, but `w` takes the end of the plate along. */
const grip = (): Doc => {
  const at = [{ id: 'o', type: 'coincident', refs: ['O', 'a'] }], cut = rect('F3', 48, -10, 90, 50, face('F2.C1'), [...square, { id: 'r', type: 'hdist', refs: ['O', 'a'], value: 48, expr: 'w - reach' }]);
  return part([rect('F1', 0, 0, 60, 40, undefined, [...square, ...at, { id: 'w', type: 'distance', refs: ['a', 'b'], value: 60, expr: 'w' }, { id: 'h', type: 'distance', refs: ['b', 'c'], value: 40 }]), plate()[1], cut, { ...pocket()[1] }], [{ name: 'w', expr: '60' }, { name: 'reach', expr: '12' }]);
};

describe('the leading plan', { skip: !process.env.CK_WASM }, () => {
  const cases: Array<[string, Doc, string]> = [['a pocket side', part([...plate(), ...pocket()]), 'F4.S.e2'], ['a pocket floor', part([...plate(), ...pocket()]), 'F4.C0'], ['a grip', grip(), 'F4.S.e4']];
  it.each(cases)('is the same whatever order the builds come back in: %s', async (_n, doc, name) => {
    const calm = await slowly(doc, name, 1, () => 1);
    expect(calm.first.id).toBe(calm.plans[0].id);
    for (const width of [1, 2, 3, 4]) for (const ms of [(n: number) => n, (n: number) => 100 - n, (n: number) => [900, 5, 400, 30, 2000][n % 5], (n: number) => [5, 9000, 5][n % 3], () => 20000]) {
      const x = await slowly(doc, name, width, ms);
      expect([x.first.id, x.plans[0].id]).toEqual([calm.first.id, calm.first.id]);
    }
  });
  it('is the number that moves the fewest other faces', async () => {
    const { plans } = await slowly(grip(), 'F4.S.e4', 1, () => 1);
    expect(plans.map((p) => p.id)).toEqual(['var.reach', 'var.w']);
    expect(plans[1].others.length).toBeGreaterThan(plans[0].others.length);
  });
  it('is the second only when the first was built and refused', async () => {
    const doc = part([...plate(), ...pocket()]), calm = await slowly(doc, 'F4.S.e2', 1, () => 1), lead = calm.plans[0], base = factsOf(k.call({ type: 'regen', part: doc }).result);
    const same = (a: Doc, b: Doc): boolean => JSON.stringify(a) === JSON.stringify(b);
    const tried = [1, -1, 0.1, -0.1].map((s) => lead.docAt(s * Math.min(1, Math.max(0.02, base.size * 0.01))));
    for (const width of [1, 3]) for (const ms of [(n: number) => n, (n: number) => 100 - n, (n: number) => (n ? 1 : 9000)]) {
      const x = await slowly(doc, 'F4.S.e2', width, ms, (p) => tried.some((t) => same(t, p)));
      expect([x.first.id, x.plans[0].id]).toEqual([calm.plans[1].id, calm.plans[1].id]);
    }
  });
});
