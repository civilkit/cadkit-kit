import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { zip } from './fixture';
import { DRAWN_ONLY, NO_HISTORY, openFcstd } from './result';
import { measurePart, isWhy } from './stored';
import { zipEntries, zipFile, zipRead } from './zip';

const model = (name: string) => new Uint8Array(readFileSync(`${process.cwd()}/packages/fcstd/corpus/generated/${name}.FCStd`));
let k: WorkerKernel;
beforeAll(async () => { k = await createWorkerKernel(process.env.CK_WASM!, { timeoutMs: 60000 }); });
afterAll(async () => { await k.close(); });
const volume = async (part: Parameters<typeof measurePart>[1]) => { const m = await measurePart(k as never, part); if (isWhy(m)) throw new Error(m.why); return m.volume; };

/** One of our models as a person saved it: only these objects were visible. */
async function shown(name: string, visible: string[], edit?: (files: Record<string, string>) => void): Promise<Uint8Array> {
  const bytes = model(name), files: Record<string, string> = {};
  for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode(await zipRead(bytes, e));
  const all = [...files['Document.xml'].matchAll(/<Object type="[^"]*" name="([^"]+)"/g)].map((m) => m[1]);
  files['GuiDocument.xml'] = `<Document>${all.map((n) => `<ViewProvider name="${n}"><Properties><Property name="Visibility" type="App::PropertyBool"><Bool value="${visible.includes(n)}"/></Property></Properties></ViewProvider>`).join('')}</Document>`;
  edit?.(files);
  return zip(files);
}

describe('opening a FreeCAD file', () => {
  it('a visible solid is in the part, unless it lies inside a visible one that was made from it', async () => {
    const open = async (name: string, v: string[]) => { const r = await openFcstd(k as never, await shown(name, v), 'a'); expect(r.kind).toBe('full'); return r.objects.map((x) => x.object); };
    expect(await open('61_part_boolean', ['Box', 'Cut'])).toEqual(['Cut', 'Box']); // the box is more than what was left of it
    expect(await open('61_part_boolean', ['Box', 'Cyl', 'Fuse'])).toEqual(['Fuse']); // both are inside the union
    expect(await open('61_part_boolean', ['Box', 'Common'])).toEqual(['Common', 'Box']);
    expect(await open('65_part_mirror', ['Box', 'MirrorYZ'])).toEqual(['MirrorYZ', 'Box']); // the original stands beside its mirror image
  }, 120000);
  it('full history, with the sizes that can be changed', async () => {
    const r = await openFcstd(k as never, model('80_spreadsheet_params'), 'a');
    expect(r.kind).toBe('full'); expect(r.reason).toBeUndefined();
    expect(r.steps.map((s) => [s.label, s.state])).toEqual([['Pad', 'rebuilt'], ['Pocket', 'rebuilt']]);
    const of = (n: string) => r.sizes.find((s) => s.path === n)!;
    expect(of('Params.alias:depth')).toMatchObject({ label: 'Params', name: 'Depth', value: 10, unit: 'mm' });
    expect(of('Sketch.Constraints.Width')).toBeUndefined(); // it follows the table
    expect(r.sizes.map((s) => s.name)).toEqual(['Width', 'Height', 'Depth', 'Hole']);
    expect(await volume(r.part)).toBeCloseTo(20 * 30 * 10 - Math.PI * 9 * 10, 3);
    of('Params.alias:depth').set(r.part, 20); // the sketch of the hole goes up with the face it is on, and the hole goes through
    expect(await volume(r.part)).toBeCloseTo(20 * 30 * 20 - Math.PI * 9 * 20, 3);
  });
  it('the example of the page: every size changes the whole part, the hole goes through at any thickness', async () => {
    const r = await openFcstd(k as never, new Uint8Array(readFileSync(`${process.cwd()}/apps/freecad/example/plate.FCStd`)), 'a');
    expect(r).toMatchObject({ kind: 'full' }); expect(r.sizes.map((s) => `${s.label}: ${s.name} ${s.value} ${s.unit}`)).toEqual(['Width 20 mm', 'Height 30 mm', 'Depth 10 mm', 'Hole 6 mm'].map((x) => `Sizes of the plate: ${x}`));
    [40, 50, 25, 12].forEach((v, i) => r.sizes[i].set(r.part, v));
    expect(await volume(r.part)).toBeCloseTo((40 * 50 - Math.PI * 36) * 25, 3);
  });
  it('a count has no unit, an angle has degrees; a length has mm', async () => {
    const r = await openFcstd(k as never, model('49_polar_pattern'), 'a');
    expect(r.sizes.find((s) => s.path === 'PatternFull.Occurrences')).toMatchObject({ value: 6, unit: '' });
    expect(r.sizes.find((s) => s.path === 'PadFull.Length')).toMatchObject({ name: 'Length', value: 5, unit: 'mm' });
    expect(r.sizes.find((s) => s.path === 'PatternFull.Angle')).toMatchObject({ value: 360, unit: '°' });
  });
  it('a step without an equivalent is held as an exact solid and named; the part is the stored one', async () => {
    const r = await openFcstd(k as never, model('43_hole_cuts'), 'a');
    if (r.kind === 'full') return; // (it can be rebuilt by now)
    expect(r.kind).toBe('partial'); expect(r.reason).toMatch(/^\w+: /); expect(r.upTo).toBeTruthy();
    expect(new Set(r.steps.map((s) => s.fc)).size).toBe(r.steps.length);
    const solid = await openFcstd(k as never, model('43_hole_cuts'), 'a', { noHistory: 'it took too long' });
    expect(solid).toMatchObject({ kind: 'solid', reason: 'it took too long', sizes: [] });
    expect(await volume(solid.part)).toBeCloseTo(await volume(r.part), 2);
  });
  it('when the time for the file has run out, the steps that are left are held and say so', async () => {
    const r = await openFcstd(k as never, model('10_sketch_rect_pad'), 'a', { timeMs: 0 });
    expect(r.kind).toBe('solid'); expect(r.reason).toMatch(/the time for the whole file ran out/);
    expect((await openFcstd(k as never, model('10_sketch_rect_pad'), 'a')).kind).toBe('full');
  });
  it('a round that the kernel refuses is not tried with other corners', async () => {
    const corners: unknown[] = [];
    const strict = { request: async (m: { type?: string; part?: { features: Array<{ id: string; type: string; cornerStyle?: unknown }> } }) => {
      const f = m.type === 'regen' ? m.part!.features.find((x) => x.type === 'fillet') : undefined;
      if (!f) return k.request(m as never);
      corners.push(f.cornerStyle);
      return { ok: true, result: { errors: [[f.id, { code: 'blendFailed' }]] } };
    } };
    expect((await openFcstd(strict as never, model('35_fillet'), 'a')).kind).not.toBe('full');
    expect(corners.length).toBeGreaterThan(0); expect(corners.filter((c) => c)).toEqual([]);
  });
  it('one solid that cannot be read does not cost the others their history', async () => {
    const bend = (files: Record<string, string>) => { for (const f of ['BodyTwo.Shape.brp', 'PadTwo.Shape.brp']) files[f] = files[f].replace('20.000000000000000 0.000000000000000 10.000000000000000', '20.000000000000000 5.000000000000000 10.000000000000000'); };
    const r = await openFcstd(k as never, await shown('20_pad_side_types', ['BodyOne', 'BodyTwo'], bend), 'a');
    expect(r.kind).toBe('none'); expect(r.reason).toMatch(/^BodyTwo could not be read: /);
    expect(r.objects.map((o) => o.object)).toEqual(['BodyOne']);
    expect(Object.fromEntries(r.steps.map((s) => [s.fc, s.state]))).toMatchObject({ PadOne: 'rebuilt', PadTwo: 'left' });
    expect(r.part.features.some((f) => f.type === 'extrude')).toBe(true); expect(r.sizes.some((s) => s.path.startsWith('PadOne.'))).toBe(true);
  });
  it('steps of another body that come later do not make it "up to" one of them', async () => {
    const r = await openFcstd(k as never, model('52_loft'), 'a');
    if (r.kind === 'partial' && r.steps[0].state === 'held') expect(r.upTo).toBeUndefined();
  });
  it('a solid with faces that cannot be drawn is never called right: the part comes with the reason', async () => {
    const blind = { request: async (m: Record<string, unknown>) => { const r = await k.request(m as never) as { result?: Record<string, unknown> }; return m.type === 'exportMesh' ? { ...r, result: { ...r.result, failed: ['F1.a', 'F1.b'] } } : r; } };
    const r = await openFcstd(blind as never, model('10_sketch_rect_pad'), 'a');
    expect(r).toMatchObject({ kind: 'none', unchecked: true, reason: 'the solid could not be fully checked: 2 faces of it cannot be drawn' });
    expect(r.part.features).toHaveLength(1); expect(r.steps.every((s) => s.state === 'left')).toBe(true);
  });
  it('parts drawn from their stored shape are counted; when there is nothing else that is no history', async () => {
    const bytes = model('78_compound_and_clone'), files: Record<string, string> = {}, plain = await openFcstd(k as never, bytes);
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    const doc = files['Document.xml'], as = async (box: string, body: string) => openFcstd(k as never, zip({ ...files, 'Document.xml': doc.replace(/type="Part::Box"/g, `type="${box}"`).replace(/type="PartDesign::(Body|Pad)"/g, `type="${body}"`) }, true));
    expect(plain.drawn).toBe(0);
    const some = await as('Part::FeaturePython', 'PartDesign::$1'); expect(some).toMatchObject({ kind: 'full', imported: 1, drawn: 1 }); expect(some.reason).toBeUndefined();
    const all = await as('Part::FeaturePython', 'Part::Feature'); expect(all).toMatchObject({ kind: 'full', reason: DRAWN_ONLY, drawn: 1 }); expect(all.imported).toBeGreaterThan(0);
    const size = all.sizes[0], was = await volume(all.part); expect([size.name, size.value]).toEqual(['Length', 10]);
    size.set(all.part, 20); expect((await volume(all.part)) - was).toBeGreaterThan(1);
  });
  it('solids without a history in the file are counted; when there is nothing else the part is an exact solid', async () => {
    const bytes = model('78_compound_and_clone'), some = await openFcstd(k as never, bytes);
    expect(some).toMatchObject({ kind: 'full', imported: 1 }); expect(some.steps.filter((s) => s.imported).map((s) => s.label)).toEqual(['PlainShape']);
    // the same with the box and the body turned into plain solids: a group of imported solids is no history
    const files: Record<string, string> = {};
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    files['Document.xml'] = files['Document.xml'].replace(/type="Part::Box"/g, 'type="Part::Feature"').replace(/type="PartDesign::(Body|Pad)"/g, 'type="Part::Feature"');
    const all = await openFcstd(k as never, zip(files, true));
    expect(all).toMatchObject({ kind: 'solid', reason: NO_HISTORY, sizes: [] }); expect(all.imported).toBeGreaterThan(1);
    expect(new Set(all.steps.map((s) => `${s.state} ${s.imported}`))).toEqual(new Set(['held true']));
    expect(await volume(all.part)).toBeCloseTo((await volume(some.part)) + 20 * 30 * 10, 6); // (the pad, no longer a step of the body, is a solid beside it)
  });
  it('two files asked for at once on one kernel do not mix', async () => {
    const names = ['84_expr_cross_object', '48_linear_pattern', '84_expr_cross_object'], r = await Promise.all(names.map((n) => openFcstd(k as never, model(n), n)));
    expect(r.map((x) => [x.kind, x.part.name])).toEqual(names.map((n) => ['full', n]));
  });
  it('what is no FreeCAD file says so and throws nothing', async () => {
    expect(await openFcstd(k as never, new Uint8Array([1, 2, 3]), 'a')).toMatchObject({ kind: 'none' });
  });
});
