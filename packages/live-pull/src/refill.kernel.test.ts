// A pull that makes a part longer leaves its row of copies as it was; the row can then be fitted to the new size.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { valueOf } from './fields';
import { WasmKernel } from './host';
import { refills } from './refill';
import { pullFace } from './plan';
import type { Doc } from './types';

let k: WasmKernel;
beforeAll(() => { k = new WasmKernel(new WebAssembly.Module(readFileSync(process.env.CK_WASM!))); });
const open = (name: string): Doc => JSON.parse(readFileSync(new URL(`../../../apps/try/parts/${name}.ckpart`, import.meta.url), 'utf8'));
const panel = (): Doc => open('vent-panel');
const wide = (doc: Doc, w: number, name = 'width'): Doc => ({ ...doc, variables: doc.variables!.map((v) => (v.name === name ? { ...v, expr: String(w) } : v)) });
const go = (doc: Doc, next: Doc, face = 'F2.S.e2') => refills({ face, request: async (m) => k.call(m), before: { doc, reply: k.call({ type: 'regen', part: doc }).result }, after: { doc: next, reply: k.call({ type: 'regen', part: next }).result } });
const row = (d: Doc) => { const p = d.features.find((f) => f.type === 'lpattern')!; return [valueOf(d, p.count), +valueOf(d, p.spacing)!.toFixed(6), valueOf(d, 'slot_width')]; };

describe('fitting a row to the new size', () => {
  it('offers more slots, or the same number spread out, on a longer panel', async () => {
    const r = (await go(panel(), wide(panel(), 190)))!;
    expect([r.count, r.what]).toEqual([8, 'slots']);
    expect(r.options.map((o) => [o.kind, ...row(o.doc)])).toEqual([['fill', 12, 13.72, 7], ['spread', 8, 21.57, 7]]);
  });
  it('offers fewer on a shorter one, where the row runs past the end', async () => {
    const r = (await go(panel(), wide(panel(), 100)))!;
    expect(r.options.map((o) => [o.kind, ...row(o.doc)])).toEqual([['fill', 5, 15.25, 7], ['spread', 8, 8.71, 7]]);
    for (const o of r.options) for (const v of o.doc.variables!) expect(String(v.expr)).toMatch(/^-?\d+(\.\d{1,3})?$/);                // no 8.249999999999998
  });
  it('keeps the exact spacing when the new size is a whole number of steps longer', async () => {
    const r = (await go(panel(), wide(panel(), 130 + 4 * 13)))!;
    expect(row(r.options[0].doc)).toEqual([12, 13, 7]);
  });
  it('says nothing about a pull across the row', async () => {
    expect(await go(panel(), wide(panel(), 100, 'height'), 'F2.S.e3')).toBeNull();
  });
});

describe('fitting fins that were drawn one by one', () => {
  const pulled = async (face: string, d: number) => {
    const doc = open('bench-heat_sink'), a = await pullFace(doc, face, { reply: k.call({ type: 'regen', part: doc }).result, request: async (m) => k.call(m) });
    return go(doc, a.plans[0].docAt(d), face);
  };
  const fins = (d: Doc) => { const s = d.features.find((f) => f.id === 'F4')!, c = d.features.find((f) => f.id === 'F6')!, y = s.points.map((p: any) => p.y); return [s.entities.length / 4, c.edges.length / 4, +Math.min(...y).toFixed(3), +Math.max(...y).toFixed(3)]; };
  // 7 fins, 12.95 mm apart, from -40.7 to 40.7 on a base that ends at 42.655
  it('offers more fins, chamfered like the others, on a longer base', async () => {
    const r = (await pulled('F2.S.e3', 30))!;
    expect([r.count, r.what]).toEqual([7, 'fins']);
    expect(r.options.map((o) => [o.kind, ...fins(o.doc)])).toEqual([['fill', 9, 9, -40.7, 70.68], ['spread', 7, 7, -40.7, 70.7]]);
    for (const o of r.options) expect(k.call({ type: 'regen', part: o.doc }).result.errors).toEqual([]);
  });
  it('works from the other end too', async () => {
    const r = (await pulled('F2.S.e1', 30))!;
    expect(r.options.map((o) => [o.kind, ...fins(o.doc)])).toEqual([['fill', 9, 9, -70.68, 40.7], ['spread', 7, 7, -70.7, 40.7]]);
  });
  it('offers fewer on a shorter base', async () => {
    const r = (await pulled('F2.S.e3', -20))!;
    expect(r.options.map((o) => [o.kind, ...fins(o.doc).slice(0, 2)])).toEqual([['fill', 5, 5], ['spread', 7, 7]]);
  });
});
