// Script objects whose parameters are read: copies along a path, pipes and bends, hollow objects joined; and round corners of a sweep.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { pl, zip } from './fixture';
import { importFcstd } from './import';
import { openFcstd } from './result';
import type { FcKernel } from './stored';
import { zipEntries, zipFile } from './zip';

const GEN = process.cwd() + '/packages/fcstd/corpus/generated/';
const files = async (model: string) => {
  const bytes = new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)), out: Record<string, string> = {};
  for (const e of zipEntries(bytes)) out[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
  return out;
};
const prop = (n: string, body: string) => `<Property name="${n}" type="App::Property">${body}</Property>`;
const num = (o: Record<string, number>) => Object.entries(o).map(([n, v]) => prop(n, `<Float value="${v}"/>`)).join('');
const int = (n: string, v: number) => prop(n, `<Integer value="${v}"/>`), link = (n: string, v: string) => prop(n, `<Link value="${v}"/>`), links = (n: string, v: string[]) => prop(n, `<LinkList count="${v.length}">${v.map((x) => `<Link value="${x}"/>`).join('')}</LinkList>`);
const at = (x: number, y: number, z: number, q?: number[]) => prop('Placement', pl(x, y, z, q)), proxy = (cls: string) => prop('Proxy', `<Python value="bnVsbA==" encoded="yes" module="m" class="${cls}"/>`);
const PY = 'Part::FeaturePython', box = (l: number, w: number, h: number, x = 0, y = 0, z = 0) => num({ Length: l, Width: w, Height: h }) + at(x, y, z), rod = (r: number, h: number, x = 0, y = 0, z = 0) => num({ Radius: r, Height: h, Angle: 360 }) + at(x, y, z);
const chain = (pts: number[][]) => prop('Geometry', `<GeometryList count="${pts.length - 1}">${pts.slice(1).map((b, i) => `<Geometry type="Part::GeomLineSegment"><LineSegment StartX="${pts[i][0]}" StartY="${pts[i][1]}" StartZ="0" EndX="${b[0]}" EndY="${b[1]}" EndZ="0"/><Construction value="0"/></Geometry>`).join('')}</GeometryList>`)
  + prop('Constraints', `<ConstraintList count="${pts.length - 2}">${pts.slice(2).map((_, i) => `<Constrain Type="1" Value="0" First="${i}" FirstPos="2" Second="${i + 1}" SecondPos="1" IsDriving="1"/>`).join('')}</ConstraintList>`);
const ring = (r: number) => prop('Geometry', `<GeometryList count="1"><Geometry type="Part::GeomCircle"><Circle CenterX="0" CenterY="0" CenterZ="0" NormalX="0" NormalY="0" NormalZ="1" AngleXU="0" Radius="${r}"/><Construction value="0"/></Geometry></GeometryList>`);
const doc = (objs: Array<[string, string, string]>) => `<?xml version='1.0' encoding='utf-8'?><Document SchemaVersion="4"><Objects Count="${objs.length}">${objs.map(([t, n]) => `<Object type="${t}" name="${n}"/>`).join('')}</Objects><ObjectData Count="${objs.length}">${objs.map(([, n, p]) => `<Object name="${n}"><Properties>${p}<Property name="Shape" type="Part::PropertyPartShape"><Part file="${n}.brp"/></Property></Properties></Object>`).join('')}</ObjectData></Document>`;
/** Two round bars to a square corner, of the length `l` together: less what they share (a quarter of two crossing cylinders), and the quarter of the ball that is in neither. */
const cornered = (r: number, l: number) => Math.PI * r * r * l - (4 / 3) * r ** 3 + (Math.PI / 3) * r ** 3;
const SK = 'Sketcher::SketchObject';

describe('script objects', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const made = async (objs: Array<[string, string, string]>, more: Record<string, string> = {}) => {
    const r = await importFcstd(zip({ 'Document.xml': doc(objs), ...more }), 'x'), g = await k.request({ type: 'regen', tag: 'q', part: r.part } as never);
    expect((g.result as { errors: unknown[] }).errors).toEqual([]);
    return { part: r.part, warnings: r.warnings, ...((await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)).result as { volume: number; bodies: Array<{ volume: number }> }) };
  };

  it('copies along a path are bodies of their own, and as a tool all are taken away', async () => {
    // the stored shape of one box as FreeCAD wrote it, and a group of it at its place and moved by (30, 5, 0)
    const one = (await files('78_compound_and_clone'))['Box.Shape.brp'];
    const n = Number(/TShapes (\d+)/.exec(one)![1]), two = one.replace('Locations 1\n', 'Locations 2\n').replace(/(Curve2ds )/, '1\n1 0 0 70 \n0 1 0 5 \n0 0 1 0 \n$1').replace(/TShapes \d+\n/, `TShapes ${n + 1}\nCo\n\n1100000\n+1 1 +1 2 *\n`).replace(/\+1 1\s*$/, `+${n + 1} 0 \n`);
    const tool: Array<[string, string, string]> = [['Part::Box', 'Box', box(10, 10, 10, 40)], [PY, 'Row', link('Base', 'Box') + int('Count', 2) + at(0, 0, 0) + proxy('PathArray')]];
    const rows = await made(tool, { 'Box.brp': one, 'Row.brp': two });
    expect(rows.bodies.map((b) => b.volume)).toEqual([expect.closeTo(1000, 6), expect.closeTo(1000, 6)]);
    const cut = await made([['Part::Box', 'Plate', box(100, 40, 5)], ...tool, ['Part::Cut', 'Holes', link('Base', 'Plate') + link('Tool', 'Row')]], { 'Box.brp': one, 'Row.brp': two });
    expect(cut.volume).toBeCloseTo(100 * 40 * 5 - 2 * 500, 6);
  }, 60000);

  it('an array of a shape with bodies put together: it is made once and copied, in rows and in a ring, also as a tool', async () => {
    const vec = (n: string, x: number, y: number, z: number) => prop(n, `<PropertyVector valueX="${x}" valueY="${y}" valueZ="${z}"/>`), common: Array<[string, string, string]> = [['Part::Box', 'A', box(4, 4, 10, 3, 3, 0)], ['Part::Box', 'B', box(4, 4, 10, 5, 3, 0)], ['Part::MultiCommon', 'Both', links('Shapes', ['A', 'B'])]];
    const shape: Array<[string, string, string]> = [['Part::Box', 'Block', box(10, 10, 10)], ...common, ['Part::Cut', 'Piece', link('Base', 'Block') + link('Tool', 'Both')]], one = 1000 - 2 * 4 * 10;
    const rows = link('Base', 'Piece') + int('ArrayType', 0) + int('NumberX', 3) + int('NumberY', 2) + int('NumberZ', 1) + vec('IntervalX', 20, 0, 0) + vec('IntervalY', 0, 30, 0) + vec('IntervalZ', 0, 0, 1) + proxy('Array');
    const grid = await made([...shape, [PY, 'Rows', rows]]);
    expect(grid.bodies.map((b) => b.volume)).toEqual(Array(6).fill(expect.closeTo(one, 6)));
    expect(grid.part.features.filter((f) => f.type === 'moveBody').map((f) => f.translate)).toEqual([[20, 0, 0], [40, 0, 0], [0, 30, 0], [20, 30, 0], [40, 30, 0]]);
    const ring = await made([...shape, [PY, 'Ring', link('Base', 'Piece') + int('ArrayType', 1) + int('NumberPolar', 4) + num({ Angle: 360 }) + vec('Axis', 0, 0, 1) + vec('Center', -10, 5, 0) + proxy('Array')]]);
    expect(ring.bodies.map((b) => b.volume)).toEqual(Array(4).fill(expect.closeTo(one, 6)));
    const cut = await made([['Part::Box', 'Plate', box(100, 100, 5, -5, -5)], ...shape, [PY, 'Rows', rows], ['Part::Cut', 'Holes', link('Base', 'Plate') + link('Tool', 'Rows')]]);
    expect(cut.volume).toBeCloseTo(100 * 100 * 5 - 6 * one / 2, 6);
  }, 60000);

  it('a pipe along its wire, with a ball at the corner', async () => {
    const r = await made([[SK, 'Wire', chain([[0, 0], [50, 0], [50, 40]])], [PY, 'Pipe', link('Base', 'Wire') + num({ Diameter: 10 }) + proxy('_ArchPipe')]]);
    expect(r.volume).toBeCloseTo(cornered(5, 90), 3);
    expect(r.part.features.filter((f) => f.type === 'sweep')).toHaveLength(2);
  }, 60000);

  it('an elbow and a U-bolt, from their own numbers', async () => {
    const elbow = await made([[PY, 'Elbow', num({ BendRadius: 60, BendAngle: 50, OD: 40, thk: 3, ID: 34 }) + at(5, 6, 7) + proxy('Elbow')]]);
    expect(elbow.volume).toBeCloseTo(Math.PI * (20 ** 2 - 17 ** 2) * 60 * ((50 * Math.PI) / 180), 3);
    const names = elbow.part.features.filter((f) => f.type === 'sketch').flatMap((f) => (f.constraints as Array<{ type: string; value?: number }>).filter((c) => c.value !== undefined).map((c) => `${c.type} ${c.value!.toFixed(3)}`));
    expect(names.sort()).toEqual(['angle 45.000', 'angle 50.000', 'diameter 34.000', 'diameter 40.000', 'radius 60.000']);
    const bolt = await made([[PY, 'Bolt', num({ C: 62, H: 92, d: 10 }) + proxy('Ubolt')]]);
    expect(bolt.volume).toBeCloseTo(Math.PI * 25 * (2 * 61 + Math.PI * 31), 3);
  }, 60000);

  it('hollow objects joined are open to each other', async () => {
    const tube = (n: string, x: number, h: number, q?: number[]): Array<[string, string, string]> => [['Part::Cylinder', `${n}Out`, rod(10, h)], ['Part::Cylinder', `${n}In`, rod(8, h)], ['Part::Cut', n, link('Base', `${n}Out`) + link('Tool', `${n}In`) + at(x, 0, 0, q)]];
    // two tubes in one line that overlap by 5: the inside goes through
    const r = await made([...tube('A', 0, 30), ...tube('B', 0, 30, [0, 0, 0, 1]).map(([t, n, p]): [string, string, string] => [t, n, n === 'B' ? link('Base', 'BOut') + link('Tool', 'BIn') + at(0, 0, 25) : p]), [PY, 'Joined', links('Objects', ['A', 'B']) + proxy('FeatureConnect')]]);
    expect(r.volume).toBeCloseTo(Math.PI * 36 * 55, 4);
    // one that is not a cut: nothing is guessed, and both objects stay
    const apart = await importFcstd(zip({ 'Document.xml': doc([...tube('A', 0, 30), ['Part::Cylinder', 'Rod', rod(3, 9, 40)], [PY, 'Joined', links('Objects', ['A', 'Rod']) + proxy('FeatureConnect')]]) }), 'x');
    expect(apart.warnings.map((w) => [w.object, w.code])).toEqual([['Joined', 'unsupportedObject']]);
    expect(new Set(apart.steps.filter((s) => s.features.length && !s.held).map((s) => s.fc))).toEqual(new Set(['AOut', 'AIn', 'Rod']));
  }, 60000);

  it('a sweep with round corners', async () => {
    const r = await made([[SK, 'Path', chain([[0, 0], [30, 0], [30, 25]])], [SK, 'Round', ring(4) + at(0, 0, 0, [0.5, 0.5, 0.5, 0.5])], ['Part::Sweep', 'Bar', prop('Sections', '<LinkList count="1"><Link value="Round"/></LinkList>') + prop('Spine', '<LinkSub value="Path" count="0"/>') + prop('Solid', '<Bool value="true"/>') + int('Transition', 2)]]);
    expect(r.volume).toBeCloseTo(cornered(4, 55), 3);
  }, 60000);

  it('a part that an assembly tool copied from another file has no history in this one', async () => {
    const f = await files('78_compound_and_clone');
    f['Motor.brp'] = (await files('67_part_sweep'))['SweepArc.Shape.brp'];
    f['Document.xml'] = f['Document.xml'].replace(/(<Object type="Part::Compound"[^>]*>)/, `$1<Object type="${PY}" name="Motor" id="9001"/>`).replace(/(<ObjectData[^>]*>)/, `$1<Object name="Motor"><Properties Count="3">${prop('sourceFile', '<String value="../parts/motor.FCStd"/>')}${proxy('Proxy_importPart')}<Property name="Shape" type="Part::PropertyPartShape"><Part file="Motor.brp"/></Property></Properties></Object>`);
    const r = await openFcstd(k, zip(f, true));
    expect([r.kind, r.imported]).toEqual(['full', 2]);
    expect(r.steps.find((s) => s.fc === 'Motor')).toMatchObject({ state: 'held', imported: true, why: expect.stringContaining('motor.FCStd') });
  }, 60000);
});
