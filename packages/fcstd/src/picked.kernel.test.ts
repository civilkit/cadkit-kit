// Features whose profile is not all of one sketch: some of its curves, curves of other objects, a face; areas side by side; rows and columns.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { brepFaces, brepPicked, middleOf } from './brep';
import type { Feat } from './ctx';
import { zip } from './fixture';
import { importFcstd } from './import';
import { type BodyPlan, closure, sealBodies } from './plan';
import { openFcstd } from './result';
import type { FcKernel } from './stored';
import { zipEntries, zipFile } from './zip';

const GEN = process.cwd() + '/packages/fcstd/corpus/generated/';
const files = async (model: string) => { const bytes = new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)), out: Record<string, string> = {}; for (const e of zipEntries(bytes)) out[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!); return out; };
/** the property `prop` of object `o`, put in the place of the one that is there */
const set = (xml: string, o: string, prop: string, value: string) => {
  const at = xml.indexOf(`<Object name="${o}"`, xml.indexOf('<ObjectData')), end = xml.indexOf('</Object>', at), p = xml.indexOf(`<Property name="${prop}"`, at), text = `<Property name="${prop}" type="x">${value}</Property>`;
  expect(at).toBeGreaterThan(0);
  if (p > 0 && p < end) return xml.slice(0, p) + text + xml.slice(xml.indexOf('</Property>', p) + 11);
  const q = xml.indexOf('</Properties>', at);
  return xml.slice(0, q) + text + xml.slice(q);
};
const changed = async (model: string, edit: (xml: string) => string) => { const f = await files(model); return zip({ ...f, 'Document.xml': edit(f['Document.xml']) }, true); };
const sub = (o: string, ...s: string[]) => `<LinkSub value="${o}" count="${s.length}">${s.map((x) => `<Sub value="${x}"/>`).join('')}</LinkSub>`;
const line = (a: number[], b: number[]) => `<Geometry type="Part::GeomLineSegment"><LineSegment StartX="${a[0]}" StartY="${a[1]}" StartZ="0" EndX="${b[0]}" EndY="${b[1]}" EndZ="0"/><Construction value="0"/></Geometry>`;
const outside = (flags: number, x: string) => `<Geometry type="${x.startsWith('<Circle') ? 'Part::GeomCircle' : 'Part::GeomLineSegment'}"><GeoExtensions count="1"><GeoExtension type="Sketcher::ExternalGeometryExtension" Ref="" Flags="${flags}"/></GeoExtensions>${x}<Construction value="1"/></Geometry>`;

describe('what a body is called', () => {
  it('a body read from the file that a round is made on alone is named by a face', () => {
    const feats: Feat[] = [{ type: 'importStep', id: 'F6' }, { type: 'fillet', id: 'F3', edges: [] }, { type: 'deleteBody', id: 'F9', bodies: [] }];
    const plan = { bodyOf: new Map(feats.map((f) => [f.id as string, 'B1'])), beside: new Map(), names: new Map([['B1', 'Body']]), face: new Map(), more: new Map(), other: new Map() } as BodyPlan;
    expect(sealBodies(plan, feats, true)).toEqual([{ feature: 'F9', label: 'B1' }]);
  });
});

describe('profiles', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  /** the features of one step, what they make, and the numbers it can be changed by */
  const step = async (bytes: Uint8Array, fc: string) => {
    const imp = await importFcstd(bytes), s = imp.steps.find((x) => x.fc === fc)!, volume = async (part: { features: Feat[] }) => {
      const feats = closure(part.features, s.features).map((f) => { const { body: _, target: __, ...q } = f; return q.op === 'newBody' ? { ...q, op: 'add' } : q; });
      const r = await k.request({ type: 'regen', tag: 'q', part: { ...imp.part, bodyRules: undefined, features: feats } } as never);
      expect((r.result as { errors: unknown[] }).errors).toEqual([]);
      return ((await k.request({ type: 'massProps', tag: 'q' } as never)).result as { volume: number }).volume;
    };
    return { imp, feats: closure(imp.part.features, s.features) as Feat[], volume: await volume(imp.part as { features: Feat[] }), again: () => volume(imp.part as { features: Feat[] }) };
  };

  it('some of the curves of a sketch, and areas of it', async () => {
    const f = await files('13_sketch_circle_ellipse'), all = await step(zip(f), 'Pad'), pad = all.feats.at(-1)!.depth as number;
    const one = await step(await changed('13_sketch_circle_ellipse', (x) => set(x, 'Pad', 'Profile', sub('Sketch', 'Edge1'))), 'Pad');
    expect(one.volume).toBeCloseTo(Math.PI * 400 * pad, 3);
    expect((one.feats[0].entities as Array<{ construction?: boolean }>).filter((e) => !e.construction).length).toBe(1);
    // the stored shape of the areas: here the pad itself, whose lower face is the whole profile
    const low = brepFaces(f['Pad.Shape.brp']).findIndex((q) => q.normal && q.normal[2] < 0) + 1;
    const area = await step(zip({ ...f, 'Document.xml': set(set(f['Document.xml'], 'Pad', 'Profile', sub('Sketch', `InternalFace${low}`)), 'Sketch', 'InternalShape', '<Part file="Pad.Shape.brp"/>') }, true), 'Pad');
    expect(area.volume).toBeCloseTo(all.volume, 3);
    const lost = await step(await changed('13_sketch_circle_ellipse', (x) => set(x, 'Pad', 'Profile', sub('Sketch', 'Edge9'))), 'Pad');
    expect(lost.imp.warnings.some((w) => w.code === 'pickedEdges')).toBe(true);
  }, 60000);

  it('two faces that meet: the edge between them is no part of the outline', async () => {
    const t = (await files('10_sketch_rect_pad'))['Pad.Shape.brp'], fs = brepFaces(t), at = (n: number[]) => `Face${fs.findIndex((q) => q.normal!.every((v, i) => Math.abs(v - n[i]) < 1e-9)) + 1}`;
    const two = brepPicked(t, [at([0, 0, 1]), at([1, 0, 0])])!;
    expect(two.length).toBe(6);
    expect(two.every((e) => middleOf(e))).toBe(true);
    expect(brepPicked(t, ['Face99'])).toBeNull();
  });

  it('a curve of another object counts when the file says it does', async () => {
    const axes = outside(0, '<LineSegment StartX="0" StartY="0" StartZ="0" EndX="1" EndY="0" EndZ="0"/>') + outside(0, '<LineSegment StartX="0" StartY="0" StartZ="0" EndX="0" EndY="1" EndZ="0"/>');
    const at = async (flags: number) => step(await changed('13_sketch_circle_ellipse', (x) => set(x, 'Sketch', 'ExternalGeo', `<GeometryList count="3">${axes}${outside(flags, '<Circle CenterX="0" CenterY="17" CenterZ="0" NormalX="0" NormalY="0" NormalZ="1" AngleXU="0" Radius="2"/>')}</GeometryList>`)), 'Pad');
    const without = await at(0), with1 = await at(1), pad = with1.feats.at(-1)!.depth as number;
    expect(without.volume - with1.volume).toBeCloseTo(Math.PI * 4 * pad, 3);
    expect(with1.imp.warnings.some((w) => w.code === 'outsideCurves')).toBe(true);
  }, 60000);

  it('holes at the circles of a face', async () => {
    const f = await files('42_hole_simple'), t = f['HoleThrough.Shape.brp'];
    const n = brepFaces(t).findIndex((q, i) => q.surface === 'plane' && brepPicked(t, [`Face${i + 1}`])!.some((e) => e.type === 2)) + 1, c = brepPicked(t, [`Face${n}`])!.find((e) => e.type === 2)!;
    const s = await step(zip({ ...f, 'Document.xml': set(f['Document.xml'], 'HoleThrough', 'Profile', sub('HoleThrough', `Face${n}`)) }, true), 'HoleThrough').catch(() => null), imp = await importFcstd(zip({ ...f, 'Document.xml': set(f['Document.xml'], 'HoleThrough', 'Profile', sub('HoleThrough', `Face${n}`)) }, true));
    expect(s).toBeNull(); // (a hole alone has no body to go into)
    const hole = imp.part.features.find((q) => q.id === imp.steps.find((x) => x.fc === 'HoleThrough')!.features.at(-1))!, sk = imp.part.features.find((q) => q.id === hole.sketch) as unknown as { points: Array<{ id: string; x: number; y: number }> };
    expect(hole.type).toBe('hole');
    expect([sk.points[1].x, sk.points[1].y].map(Math.abs)).toEqual([expect.closeTo(Math.abs(c.v[0]), 6), expect.closeTo(Math.abs(c.v[1]), 6)]);
  }, 60000);

  it('a pattern in rows and columns', async () => {
    const bytes = await changed('48_linear_pattern', (x) => [['Direction2', sub('Y_Axis', '')], ['Occurrences2', '<Integer value="3"/>'], ['Mode2', '<Integer value="1"/>'], ['Offset2', '<Float value="200"/>']].reduce((q, [p, v]) => set(q, 'PatternLength', p, v), x));
    const one = await step(await changed('48_linear_pattern', (x) => x), 'PatternLength'), s = await step(bytes, 'PatternLength');
    expect(s.volume).toBeCloseTo(3 * one.volume, 3);
    s.imp.params!.find((p) => p.path === 'PatternLength.Occurrences2')!.set(s.imp.part, 4);
    expect(await s.again()).toBeCloseTo(4 * one.volume, 3);
  }, 60000);

  it('a feature that is switched off stays in the history, switched off; the copy of a body is a step', async () => {
    const off = await importFcstd(await changed('48_linear_pattern', (x) => set(x, 'PatternLength', 'Suppressed', '<Bool value="true"/>')));
    expect(off.part.features.filter((f) => f.suppressed).map((f) => f.name)).toEqual(['PatternLength']);
    const copy = await importFcstd(await changed('48_linear_pattern', (x) => {
      const y = x.replace(/<Object type="PartDesign::Body" name="BodyOffset"/, '<Object type="PartDesign::FeatureBase" name="Copy" id="9999"/>$&'), at = y.indexOf('<Object name="', y.indexOf('<ObjectData'));
      return set(set(`${y.slice(0, at)}<Object name="Copy"><Properties Count="1"><Property name="BaseFeature" type="x"><Link value="BodyLength"/></Property></Properties></Object>${y.slice(at)}`, 'BodyOffset', 'BaseFeature', '<Link value="BodyLength"/>'), 'BodyOffset', 'Group', '<LinkList count="3"><Link value="Copy"/><Link value="PadOffset"/><Link value="PatternOffset"/></LinkList>');
    }));
    expect(copy.steps.filter((s) => s.fc === 'Copy').length).toBe(1);
  });

  it('two areas side by side are one solid', async () => {
    const f = await files('10_sketch_rect_pad'), xs = brepFaces(f['Pad.Shape.brp']).flatMap((q) => q.rim ?? []), [x0, x1, y0, y1] = [0, 1].flatMap((i) => [Math.min(...xs.map((p) => p[i])), Math.max(...xs.map((p) => p[i]))]), m = (x0 + x1) / 2;
    const ring = (q: number[][]) => q.map((p, i) => line(p, q[(i + 1) % q.length])).join('');
    const edit = (x: string) => set(set(x, 'Sketch', 'Geometry', `<GeometryList count="8">${ring([[x0, y0], [m, y0], [m, y1], [x0, y1]])}${ring([[m, y0], [x1, y0], [x1, y1], [m, y1]])}</GeometryList>`), 'Sketch', 'Constraints', '<ConstraintList count="0"/>');
    const r = await openFcstd(k, zip({ ...f, 'Document.xml': edit(f['Document.xml']) }, true));
    expect(r.kind).toBe('full');
    expect(r.part.features.filter((q) => q.type === 'extrude').length).toBe(2);
  }, 60000);
});
