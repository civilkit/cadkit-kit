// Editing a wizard's part so that it has FEWER features: the live preview and the commit, against the real kernel. A cascading remove takes the
// features built on the removed one, and the session refuses a later replace of one of those in the same edit.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { DEFAULT_GEAR, gearOps, gearOwner, type GearParams } from '@kit/catalog';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { DEFAULT_PROP, propOps, propOwner, propPlan, type PropParams } from './propData';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function world() {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const controller = new Controller({ store: createStore(), view, kernel });
  await controller.load(emptyPart('Shrink') as unknown as PartDoc);
  return controller;
}
const P = (o: Partial<PropParams> = {}): PropParams => ({ ...DEFAULT_PROP, sections: 7, blades: 2, ...o });

describe('a wizard edit that removes features', { skip: !process.env.CK_WASM }, () => {
  const props: Array<[string, Partial<PropParams>]> = [['fewer blade sections', { sections: 5 }], ['no bore', { boreDia: 0 }], ['both', { sections: 5, boreDia: 0 }]];
  for (const [name, change] of props) {
    it(`propeller, ${name}: the preview builds and Apply commits`, async () => {
      const c = await world();
      expect((await c.applyDocPatch(propPlan(c.document() as never, P()).patch as never, 'propeller')).ok).toBe(true);
      const owner = propOwner(c.document()!.features as unknown[], 'F1')!;
      const next = { ...owner.params, ...change };
      const prev = await c.preview(propOps(c.document() as never, next, owner.roles), 0);
      expect(prev.ok, JSON.stringify(prev).slice(0, 400)).toBe(true);
      await c.cancelPreview();
      const plan = propPlan(c.document() as never, next, owner.roles);
      expect((await c.edit(plan.before)).ok).toBe(true);
      const r = await c.applyDocPatch(plan.patch as never, 'propeller');
      expect(r.ok, JSON.stringify(r).slice(0, 400)).toBe(true);
    }, 300000);
  }

  const gear = (o: Partial<GearParams> = {}): GearParams => ({ ...DEFAULT_GEAR, hubDia: 12, hubLength: 6, boreDia: 6, keyway: true, ...o });
  const gears: Array<[string, GearParams, Partial<GearParams>]> = [
    ['no keyway', gear(), { keyway: false }], ['no bore', gear(), { boreDia: 0 }], ['no hub', gear(), { hubLength: 0 }],
    ['a pair to a single gear', gear({ mate: { teeth: 30, hubDia: 12, hubLength: 6, boreDia: 6 } as never }), { mate: undefined }],
    ['herringbone to spur', gear({ type: 'herringbone', helixAngle: 25, grooveWidth: 2 }), { type: 'spur' }],
  ];
  for (const [name, from, change] of gears) {
    it(`gear, ${name}: the edit applies as one`, async () => {
      const c = await world();
      const made = await c.edit(gearOps(c.document() as never, from));
      expect(made.ok, JSON.stringify(made).slice(0, 400)).toBe(true);
      const owner = gearOwner(c.document()!.features as unknown[], 'F1')!;
      const ops = gearOps(c.document() as never, { ...owner.params, ...change }, owner.roles);
      const prev = await c.preview(ops, 0);
      expect(prev.ok, JSON.stringify(prev).slice(0, 400)).toBe(true);
      await c.cancelPreview();
      const r = await c.edit(ops);
      expect(r.ok, JSON.stringify(r).slice(0, 400)).toBe(true);
    }, 300000);
  }
});
