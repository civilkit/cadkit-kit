// What a pull would try, worked out before the press, is what it would have worked out itself.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { factsOf } from './facts';
import { part, plate, pocket } from './fixtures';
import { WasmKernel } from './host';
import { listFor, pullFace } from './plan';

it('the numbers to try, worked out ahead, lead to the same plans', async () => {
  const k = new WasmKernel(new WebAssembly.Module(readFileSync(process.env.CK_WASM!))), request = (m: Record<string, unknown>) => k.call(m);
  const doc = part([...plate(), ...pocket()]), facts = factsOf(request({ type: 'regen', part: doc }).result);
  let n = 0;
  for (const f of facts.faces.filter((x) => x.planar)) {
    const list = (await listFor(doc, facts, f, 1))!, set = { request, facts, probe: 1 };
    const a = await pullFace(doc, f.id, set), b = await pullFace(doc, f.id, { ...set, list });
    expect(b.plans.map((p) => [p.id, p.docAt(2)])).toEqual(a.plans.map((p) => [p.id, p.docAt(2)]));
    n += b.plans.length;
  }
  expect(n).toBeGreaterThan(5);
});
