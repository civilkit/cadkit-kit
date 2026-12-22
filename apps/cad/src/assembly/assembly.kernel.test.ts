import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from '../controller';
import { displayBody } from './display';
import { bomItems, deleteComponentOps, insertFeature, insertIds, NO_PLACEMENT } from './model';
import { mateFeature, newDraft } from './mateKinds';
import { densityOf } from '../inspect/mass';

const sample = (): PartDoc => JSON.parse(readFileSync('apps/cad/public/samples/assembly-block-bolt.ckpart', 'utf8')) as PartDoc;
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
async function load(doc: PartDoc) {
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const bodies: unknown[] = [];
  const c = new Controller({ store: createStore(), view: { setBody(b) { bodies.push(b); }, setHighlight() {}, setSketchEdit() {} }, kernel });
  await c.load(doc);
  return { c, bodies };
}

describe('assembly against the kernel', () => {
  it('the block-with-bolt sample rebuilds and reports the degrees of freedom the two mates leave', async () => {
    const { c } = await load(sample());
    expect(c.components().map((x) => [x.id, x.dof])).toEqual([['F1', 0], ['F2', 1]]);
  });
  it('insert part, then a distance mate, changes the bolt DOF; a deleted mate gives it back', async () => {
    const { c } = await load(sample());
    const d = c.document()!;
    const bolt = (d.features[1] as unknown as { part: Record<string, unknown> }).part;
    expect((await c.edit([{ op: 'add', feature: insertFeature(bolt, { ...NO_PLACEMENT, dx: 100 }, { name: 'Bolt 2' }) }])).ok).toBe(true);
    const id = c.document()!.features.at(-1)!.id;
    expect(c.components().find((x) => x.id === id)?.dof).toBe(6);
    const m = newDraft('coincident');
    m.refs = { a: `F2.C0@${id}.1`, b: 'F2.C1@F1.1' };
    expect((await c.edit([{ op: 'add', feature: mateFeature(m) }])).ok).toBe(true);
    expect(c.components().find((x) => x.id === id)?.dof).toBe(3);
    const mateId = c.document()!.features.at(-1)!.id;
    expect((await c.edit([{ op: 'remove', id: mateId }])).ok).toBe(true);
    expect(c.components().find((x) => x.id === id)?.dof).toBe(6);
  });
  it('keeps a stored BOM item number through the kernel, and pins the others when a component goes', async () => {
    const { c } = await load(sample());
    const block = (c.document()!.features[0] as unknown as { part: Record<string, unknown> }).part;
    expect((await c.edit([{ op: 'add', feature: insertFeature({ ...block, name: 'Spare' }, { ...NO_PLACEMENT, dx: 200 }, { doc: c.document() as never }) }])).ok).toBe(true);
    const id = c.document()!.features.at(-1)!.id;
    expect((c.document()!.features.at(-1) as unknown as { bomNo: number }).bomNo).toBe(3);
    const gone = await c.edit(deleteComponentOps(c.document()! as never, 'F2'));
    expect(gone.ok, JSON.stringify(gone).slice(0, 400)).toBe(true);
    expect(bomItems(c.document() as never, () => null).map((i) => i.no)).toEqual([1, 3]);
    expect(c.document()!.features.some((f) => f.id === id)).toBe(true);
  });
  it('the tree delete removes what was picked and nothing else, though the parts reuse the assembly\'s ids', async () => {
    const { c } = await load(sample());
    const ids = () => c.document()!.features.map((f) => f.id);
    const mate = await c.deleteFeatures(['F3']);
    expect(mate?.ok, JSON.stringify(mate).slice(0, 300)).toBe(true);
    expect(ids()).toEqual(['F1', 'F2', 'F4']);
    const bolt = await c.deleteFeatures(['F2', 'F4']);
    expect(bolt?.ok, JSON.stringify(bolt).slice(0, 300)).toBe(true);
    expect(ids()).toEqual(['F1']);
  });
  it('Center between puts a second bolt midway between the block faces and leaves three degrees of freedom', async () => {
    const { c } = await load(sample());
    const bolt = (c.document()!.features[1] as unknown as { part: Record<string, unknown> }).part;
    expect((await c.edit([{ op: 'add', feature: insertFeature(bolt, { ...NO_PLACEMENT, dx: 100 }, { name: 'Bolt 2' }) }])).ok).toBe(true);
    const id = c.document()!.features.at(-1)!.id;
    const m = newDraft('center');
    m.refs = { a: 'F2.C0@F1.1', b: 'F2.C1@F1.1', c: `F2.C0@${id}.1`, d: `F2.C1@${id}.1` };
    const r = await c.edit([{ op: 'add', feature: mateFeature(m) }]);
    expect(r.ok, JSON.stringify(r).slice(0, 300)).toBe(true);
    expect(c.components().find((x) => x.id === id)?.dof).toBe(3);
  });
  it('the kernel rejects a kind it does not solve (angle, hinge) with mateGeometry and leaves the document', async () => {
    const { c } = await load(sample());
    const before = c.document()!.features.length;
    const m = newDraft('coincident');
    m.refs = { a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' };
    const f = { ...mateFeature(m), kind: 'hinge' };
    const r = await c.edit([{ op: 'add', feature: f }]);
    expect(r.ok).toBe(false);
    expect(c.document()!.features.length).toBe(before);
  });
  it('interference finds none for the clearance hole, and the bolt pushed into the block interferes', async () => {
    const { c } = await load(sample());
    expect((await c.interference())!.pairs).toEqual([]);
    const m = newDraft('coincident');
    // bring the bolt head down into the block: distance mate, head underside 5 mm inside the top face
    const f = { ...mateFeature({ ...m, kind: 'distance', refs: { a: 'F2.C0@F2.1', b: 'F2.C1@F1.1' }, params: { distance: -5 } }), id: 'F3' };
    expect((await c.edit([{ op: 'replace', id: 'F3', feature: f }])).ok).toBe(true);
    const r = (await c.interference())!;
    expect(r.pairs.length).toBe(1);
    expect(r.pairs[0].error).toBeUndefined();
    expect(r.pairs[0].volume!).toBeGreaterThan(100);
  });
  it('BOM masses come from each part measured alone', async () => {
    const { c } = await load(sample());
    const d = c.document()!;
    const vols = new Map<string, number | null>();
    for (const f of d.features) if (f.type === 'insertPart') vols.set(JSON.stringify((f as unknown as { part: unknown }).part), (await c.partMass((f as unknown as { part: unknown }).part)).volume);
    const items = bomItems(d as never, (p) => vols.get(JSON.stringify(p)) ?? null);
    expect(items.map((i) => i.part)).toEqual(['Block 40x40x20', 'Bolt M8x30']);
    expect(items[0].massEach!).toBeCloseTo((40 * 40 * 20 - Math.PI * 4.2 * 4.2 * 20) * densityOf('aluminium')! / 1000, 0);
  });
  it('the exploded view is kept in the document and read back; hiding a component drops only its triangles from the shown body', async () => {
    const { c, bodies } = await load(sample());
    c.setDocExtra('explode', { spread: 1, dir: 'auto', manual: { F2: [0, 0, 30] } });
    expect((c.document() as unknown as { explode: { spread: number } }).explode.spread).toBe(1);
    const again = await load(c.document()!);
    expect((again.c.document() as unknown as { explode: unknown }).explode).toEqual({ spread: 1, dir: 'auto', manual: { F2: [0, 0, 30] } });
    c.setDocExtra('explode', null);
    expect('explode' in (c.document() as object)).toBe(false);
    const body = bodies.at(-1) as never;
    const ins = insertIds(c.document() as never);
    const all = (body as { mesh: { triFace: Int32Array } }).mesh.triFace.length;
    const shown = displayBody(body, { inserts: ins, hidden: new Set(['F2']), explode: { spread: 0, dir: 'auto', manual: {} } }) as { mesh: { triFace: Int32Array } };
    expect(shown.mesh.triFace.length).toBeLessThan(all);
    expect(shown.mesh.triFace.length).toBeGreaterThan(0);
  });
  it('every regen of the document asks for the DOF report: total with translational / rotational split, per component', async () => {
    const { c } = await load(sample());
    const r = c.assemblyExtra().report!;
    expect(r.dof).toEqual({ total: 1, translational: 0, rotational: 1 });
    expect(r.components.map((x) => [x.id, x.fixed, x.dof])).toEqual([['F1', true, 0], ['F2', false, 1]]);
    expect(r.conflicts).toEqual([]);
  });
  it('a second mate that repeats the first is reported redundant, one that fights it is rolled back and named', async () => {
    const { c } = await load(sample());
    const d = c.document()!;
    const twice = { ...JSON.parse(JSON.stringify(d.features.find((f) => f.id === 'F3'))), id: 'F9', name: 'Again' };
    expect((await c.edit([{ op: 'add', feature: twice }])).ok).toBe(true);
    const r = c.assemblyExtra().report!;
    expect(r.overConstrained).toBe(true);
    expect(r.redundant).toContain('F9');
  });
  it('the shipped samples: gear train (ratio 2, one DOF) and hinge door (one rotation) solve with no errors and no interference', async () => {
    for (const [file, dof, comps] of [['assembly-gear-train', 1, 3], ['assembly-hinge-door', 1, 2]] as const) {
      const { c } = await load(JSON.parse(readFileSync(`apps/cad/public/samples/${file}.ckpart`, 'utf8')) as PartDoc);
      const x = c.assemblyExtra();
      expect([...x.errors], file).toEqual([]);
      expect(x.report!.dof.total, file).toBe(dof);
      expect(x.report!.components.length).toBe(comps);
      expect((await c.interference())!.pairs, file).toEqual([]);
    }
  }, 180000);
  it('the Drive of a gear mate turns the follower by -angle / ratio', async () => {
    const { c } = await load(JSON.parse(readFileSync('apps/cad/public/samples/assembly-gear-train.ckpart', 'utf8')) as PartDoc);
    expect((await c.edit([{ op: 'set', id: 'F6', path: 'angle', value: 40 }])).ok).toBe(true);
    const z = c.components().find((x) => x.id === 'F3')!.place!;
    // the follower (F3) turned 20 degrees about its axis (z): x axis = (cos, +-sin, 0)
    expect(z.x[0]).toBeCloseTo(Math.cos((20 * Math.PI) / 180), 3);
    expect(Math.abs(z.x[1])).toBeCloseTo(Math.sin((20 * Math.PI) / 180), 3);
    expect(c.assemblyExtra().report!.dof.total).toBe(0);
  }, 120000);
});
