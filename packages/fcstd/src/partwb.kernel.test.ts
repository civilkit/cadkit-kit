// The Part workbench through the kernel: documents of our own corpus (corpus/models, saved by FreeCAD). Each opens as history, its
// features are the ones a person would have drawn, and the part has the volume FreeCAD measured. What is not mapped is named, and the
// stored solid stands in for it.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { openFcstd, type FcResult } from './result';
import type { FcKernel } from './stored';
import { zip } from './fixture';
import { zipEntries, zipFile } from './zip';

const GEN = process.cwd() + '/packages/fcstd/corpus/generated/';
/** model: how it opens, how many steps are rebuilt, and the steps that are not, with the reason */
const MODELS: Record<string, [kind: FcResult['kind'], rebuilt: number, held?: Record<string, RegExp>]> = {
  '50_multitransform': ['full', 4],
  '53_pipe': ['full', 5],
  '57_boolean_feature': ['full', 15],
  '60_part_primitives': ['partial', 8, { Ellipsoid: /Ellipsoid is not mapped/ }],
  '61_part_boolean': ['full', 17],
  '62_part_extrusion': ['full', 5],
  '63_part_revolution': ['full', 2],
  '64_part_fillet_chamfer': ['partial', 6, { FilletVar: /changes along the edge/ }],
  '65_part_mirror': ['full', 4],
  '66_part_loft': ['partial', 1, { LoftThreeSmooth: /volume differs/ }],
  '67_part_sweep': ['full', 4],
  '69_part_thickness': ['partial', 5, { ThickArc: /volume differs/ }],
  '72_app_part_nesting': ['full', 2],
  '75_groups': ['full', 3],
  '78_compound_and_clone': ['full', 3, { PlainShape: /without a history/ }],
  '77_body_in_part_origin': ['full', 1],
};

describe('Part workbench objects', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const open = (model: string) => openFcstd(k, new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)));
  const measure = async (part: unknown) => { const r = await k.request({ type: 'regen', tag: 'q', part } as never); expect((r.result as { errors: unknown[] }).errors).toEqual([]); return (await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)).result as { volume: number; bodies: Array<{ name?: string; volume: number }> }; };
  const tree = (r: FcResult) => r.part.features.filter((f) => f.type !== 'sketch' && f.type !== 'plane').map((f) => [f.type, f.op, f.name].filter(Boolean).join(' '));

  for (const [model, [kind, rebuilt, held = {}]] of Object.entries(MODELS)) it(`${model}: ${kind}, ${rebuilt} steps rebuilt, the volume FreeCAD measured`, async () => {
    const r = await open(model);
    expect(r.kind).toBe(kind);
    expect(r.steps.filter((s) => s.state === 'rebuilt')).toHaveLength(rebuilt);
    const not = new Map(r.steps.filter((s) => s.state !== 'rebuilt').map((s) => [s.fc, s.why ?? '']));
    expect([...not.keys()].sort()).toEqual(Object.keys(held).sort());
    for (const [fc, why] of Object.entries(held)) expect(not.get(fc)).toMatch(why);
    const dump = JSON.parse(readFileSync(`${GEN}${model}.dump.json`, 'utf8')) as { objects: Array<{ name: string; shape?: { volume?: number } }> };
    const want = r.objects.reduce((s, o) => s + (dump.objects.find((d) => d.name === o.object)?.shape?.volume ?? NaN), 0);
    expect(Math.abs((await measure(r.part)).volume / want - 1)).toBeLessThan(1e-5);
  }, 120000);

  it('a cut is a sketch and an extrusion that removes, with the names of the file', async () => {
    const r = await open('61_part_boolean'), t = tree(r);
    expect(t.slice(0, 2)).toEqual([expect.stringMatching(/^extrude add /), expect.stringMatching(/^extrude cut /)]);
    expect(t.filter((x) => /combine|importStep/.test(x))).toEqual([]); // bodies are drawn into each other, not combined
    expect(t.some((x) => /^extrude intersect /.test(x))).toBe(true);
  }, 60000);

  it('a size of a primitive can be changed and moves what was made from it', async () => {
    const r = await open('75_groups'), before = await measure(r.part), p = r.params.find((x) => /^Box\.Height$/.test(x.path))!;
    p.set(r.part, 2 * (r.part.features.find((f) => f.type === 'extrude') as unknown as { depth: number }).depth);
    const after = await measure(r.part), grew = after.bodies.filter((b, i) => Math.abs(b.volume - before.bodies[i].volume) > 1e-6);
    expect(grew).toHaveLength(1);
    expect(grew[0].volume).toBeCloseTo(2 * before.bodies.find((b) => b.name === grew[0].name)!.volume, 6);
  }, 60000);

  it('a step FreeCAD could not compute is left out, and the part goes on from the step before', async () => {
    const bytes = new Uint8Array(readFileSync(`${GEN}19_sketch_on_face.FCStd`)), files: Record<string, string> = {};
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    // as when the last step fails: no shape for it, and the body keeps that of the step before
    const last = (await open('19_sketch_on_face')).steps.at(-1)!.fc, before = (await open('19_sketch_on_face')).steps.at(-2)!.fc;
    expect(files[`${last}.Shape.brp`]).toBeTruthy();
    files[`${last}.Shape.brp`] = ''; files['Body.Shape.brp'] = files[`${before}.Shape.brp`];
    const r = await openFcstd(k, zip(files, true));
    expect(r.kind).toBe('partial');
    expect(r.steps.map((s) => s.state)).toEqual(['rebuilt', 'rebuilt', 'left']);
    expect(r.reason).toMatch(/FreeCAD could not compute it/);
    expect((await measure(r.part)).volume).toBeCloseTo(20 * 30 * 10 + Math.PI * 16 * 5, 4);
  }, 60000);

  it('an outline put together from other shapes is drawn as it is in the file, and the extrusion says so', async () => {
    const bytes = new Uint8Array(readFileSync(`${GEN}62_part_extrusion.FCStd`)), files: Record<string, string> = {};
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    files['Document.xml'] = files['Document.xml'].replace('type="Sketcher::SketchObject" name="Sketch"', 'type="Part::Cut" name="Sketch"')
      .replace(/(<Object name="Sketch"[^>]*>[\s\S]*?<Properties[^>]*>)/, '$1<Property name="Base" type="App::PropertyLink"><Link value="ExTaper"/></Property>');
    const r = await openFcstd(k, zip(files, true)), said = r.warnings.filter((w) => w.object === 'ExStraight' && w.code === 'fixedProfile').map((w) => w.message);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/drawn after Sketch as it is in the file; the shapes that was made of \(ExTaper\) are not in the history/);
    expect(r.steps.find((s) => s.fc === 'ExStraight')?.state).toBe('rebuilt');
  }, 60000);

  it('a script object is drawn from its stored solid when that is an outline or a turned section, and says so', async () => {
    const bytes = new Uint8Array(readFileSync(`${GEN}75_groups.FCStd`)), files: Record<string, string> = {};
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    files['Document.xml'] = files['Document.xml'].replace(/type="Part::(Box|Cylinder)"/g, 'type="Part::FeaturePython"');
    const r = await openFcstd(k, zip(files, true)), plain = await open('75_groups');
    expect(r.kind).toBe('full');
    expect(r.warnings.filter((w) => w.code === 'drawnFromShape')).toHaveLength(2);
    expect([r.drawn, plain.drawn, r.steps.filter((s) => s.drawn).length]).toEqual([2, 0, 2]);
    expect(tree(r)).toHaveLength(3);
    expect(tree(r).some((t) => /importStep/.test(t))).toBe(false);
    expect((await measure(r.part)).volume).toBeCloseTo((await measure(plain.part)).volume, 6);
  }, 60000);
  it('booleans of parts drawn from their shape are a history, and do not count as drawn parts', async () => {
    const bytes = new Uint8Array(readFileSync(`${GEN}61_part_boolean.FCStd`)), files: Record<string, string> = {};
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    files['Document.xml'] = files['Document.xml'].replace(/type="Part::(Box|Cylinder)"/g, 'type="Part::FeaturePython"');
    const r = await openFcstd(k, zip(files, true)), said = r.warnings.filter((w) => w.code === 'drawnFromShape').length;
    expect([r.kind, r.reason, r.steps.some((s) => s.type === 'combine'), r.steps.some((s) => s.type === 'combine' && s.drawn)]).toEqual(['full', undefined, true, false]);
    expect(said).toBeGreaterThan(1); expect(r.drawn).toBe(said);
  }, 60000);
});
