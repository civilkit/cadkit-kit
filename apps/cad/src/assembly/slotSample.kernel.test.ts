// The bundled "Centred pin in a slot" sample against the real kernel: the Center between mate puts the pin midway between the slot walls and keeps it there when the
// slot-width variable changes, where a Distance mate from one wall does not; a floor mate after the centring needs Flip (the kernel's note), and says so plainly if not.
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from '../controller';
import { mateFeature, newDraft } from './mateKinds';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const sample = (): PartDoc => JSON.parse(readFileSync('apps/cad/public/samples/assembly-centred-pin.ckpart', 'utf8')) as PartDoc;
async function open() {
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await c.load(sample());
  return c;
}
const pinX = (c: Controller): number => (c.components().find((x) => x.id === 'F2')?.place?.o ?? [NaN])[0]!;   // the pin is 10 wide from its origin
async function setSlot(c: Controller, width: number) {
  const block = (c.document()!.features[0] as unknown as { part: { variables: Array<{ name: string; expr: string }> } }).part;
  const part = { ...block, variables: block.variables.map((v) => (v.name === 'slot' ? { ...v, expr: String(width) } : v)) };
  const r = await c.edit([{ op: 'set', id: 'F1', path: 'part', value: part }] as never);
  expect(r.ok, JSON.stringify(r).slice(0, 300)).toBe(true);
}
const walls = { a: 'F4.S.e2@F1.1', b: 'F4.S.e4@F1.1' };   // the right and the left wall of the slot (the left wall is fixed at x = 20; the right one moves with the width)
const pinSides = { c: 'F2.S.e4@F2.1', d: 'F2.S.e2@F2.1' };

describe('centred pin sample', { skip: !process.env.CK_WASM }, () => {
  it('Center between keeps the pin midway when the slot width changes', async () => {
    const c = await open();
    const m = newDraft('center'); m.refs = { ...walls, ...pinSides };
    expect((await c.edit([{ op: 'add', feature: mateFeature(m) }])).ok).toBe(true);
    expect(pinX(c) + 5).toBeCloseTo(20 + 16 / 2, 3);
    await setSlot(c, 30);
    expect(pinX(c) + 5).toBeCloseTo(20 + 30 / 2, 3);
  });
  it('a Distance mate from one wall keeps that one gap, so the pin ends up off centre', async () => {
    const c = await open();
    const m = newDraft('distance'); m.refs = { a: walls.a, b: pinSides.c }; m.params.distance = 3;
    const r = await c.edit([{ op: 'add', feature: mateFeature(m) }]);
    expect(r.ok, JSON.stringify(r).slice(0, 300)).toBe(true);
    const x16 = pinX(c);
    await setSlot(c, 30);
    expect(pinX(c) - x16).toBeCloseTo(14, 3);   // it follows the right wall by the 14 mm the slot grew
    expect(pinX(c) + 5 - (20 + 30 / 2)).toBeGreaterThan(5);   // and sits well off the middle
  });
  it('a pin-on-the-floor mate after the centring: with and without Flip', async () => {
    const c = await open();
    const m = newDraft('center'); m.refs = { ...walls, ...pinSides };
    await c.edit([{ op: 'add', feature: mateFeature(m) }]);
    const out: Record<string, unknown> = {};
    for (const flip of [false, true]) {
      const f = newDraft('coincident'); f.refs = { a: 'F2.S.e1@F2.1', b: 'F4.S.e1@F1.1' }; f.flip = flip;
      const r = await c.edit([{ op: 'add', feature: mateFeature(f) }]);
      out[String(flip)] = r.ok ? 'ok' : JSON.stringify(r.errors).slice(0, 200);
      if (r.ok) await c.edit([{ op: 'remove', id: c.document()!.features.at(-1)!.id }]);
    }
    console.log('FLIP', JSON.stringify(out));
    expect(Object.values(out).includes('ok')).toBe(true);
  });
});
