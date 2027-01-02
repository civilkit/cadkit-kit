// A sketch on a face follows the face: after a change of size the part is the one FreeCAD makes, not the old features at their old places.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { faceFrame } from './attach';
import { pl, zip } from './fixture';
import { importFcstd } from './import';
import { openFcstd } from './result';
import type { FcKernel } from './stored';
import { zipEntries, zipFile } from './zip';

const GEN = process.cwd() + '/packages/fcstd/corpus/generated/';

const members = async (bytes: Uint8Array) => { const out: Record<string, string> = {}; for (const e of zipEntries(bytes)) out[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!); return out; };

describe('sketches on faces', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const open = (model: string) => openFcstd(k, new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)));
  const volume = async (part: unknown) => { const r = await k.request({ type: 'regen', tag: 'q', part } as never); expect((r.result as { errors: unknown[] }).errors).toEqual([]); return ((await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)).result as { volume: number }).volume; };

  it('a boss and a hole on the top of a block stay on top when the block gets thicker', async () => {
    const r = await open('19_sketch_on_face');
    expect(r.kind).toBe('full');
    expect(r.warnings.filter((w) => w.code === 'fixedPlane')).toEqual([]);
    expect(r.part.features.filter((f) => f.type === 'sketch').map((f) => (f.plane as { kind: string }).kind)).toEqual(['std', 'face', 'face']);
    expect(r.part.features.some((f) => f.type === 'plane')).toBe(false);
    const block = r.part.features.find((f) => f.type === 'extrude')! as { depth: number };
    expect(await volume(r.part)).toBeCloseTo(20 * 30 * 10 + Math.PI * 16 * 5 - Math.PI * 4 * 10, 4); // the hole starts on the block, under the boss
    block.depth = 17;
    expect(await volume(r.part)).toBeCloseTo(20 * 30 * 17 + Math.PI * 16 * 5 - Math.PI * 4 * 17, 4);
  }, 60000);

  it('the variables of a spreadsheet: wider, thicker, a larger hole', async () => {
    const r = await open('80_spreadsheet_params');
    for (const [alias, v] of [['width', 40], ['depth', 15], ['hole', 10]] as const) r.params.find((p) => p.path === `Params.alias:${alias}`)!.set(r.part, v);
    expect(await volume(r.part)).toBeCloseTo(40 * 30 * 15 - Math.PI * 25 * 15, 4);
  }, 60000);

  it('a thread along a helix: another pitch, the same height', async () => {
    const r = await open('54_helix');
    expect(r.kind).toBe('full');
    expect(r.part.features.filter((f) => f.type === 'helix')).toHaveLength(5);
    const turn = (turns: number) => Math.PI * 4 * 10 * 2 * Math.PI * turns; // a circle of 2, 10 from the axis, in the plane of the axis
    const bodies = async () => { await k.request({ type: 'regen', tag: 'q', part: r.part } as never); return ((await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)).result as { bodies: Array<{ volume: number }> }).bodies[0].volume; };
    expect(await bodies()).toBeCloseTo(turn(2), 2);
    r.params.find((p) => p.path === 'HelixPitchHeight.Pitch')!.set(r.part, 8);
    expect(await bodies()).toBeCloseTo(turn(10 / 8), 2);
  }, 300000); // 29 to 90 s by itself: a loaded test box needs the room

  it('a cylinder that is a part of a turn takes an angle over 180 degrees', async () => {
    const r = await openFcstd(k, new Uint8Array(readFileSync(`${GEN}60_part_primitives.FCStd`))), f = r.part.features.find((x) => x.name === 'CylinderPart' && x.type === 'revolve')!;
    expect(f.angle).toBe(120);
    expect(r.sizes.length).toBeGreaterThan(0);
    r.params.find((p) => p.path === 'CylinderPart.Angle')!.set(r.part, 270);
    expect(f.angle).toBe(270);
  }, 90000);

  /** a model whose document says something else than its stored shapes */
  const changed = async (model: string, edit: (xml: string) => string) => {
    const bytes = new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)), files: Record<string, string> = {};
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    const xml = edit(files['Document.xml']);
    expect(xml).not.toBe(files['Document.xml']);
    return openFcstd(k, zip({ ...files, 'Document.xml': xml }, true));
  };

  it('sketches on faces whose steps differ from the stored shapes are taken off again, one after the other', async () => {
    const r = await changed('19_sketch_on_face', (x) => x.replace(/ Radius="4\.0+"/g, ' Radius="5.0"').replace(/ Radius="2\.0+"/g, ' Radius="3.0"'));
    expect([r.kind, r.steps.map((s) => s.state)]).toEqual(['partial', ['rebuilt', 'held', 'held']]);
    expect(await volume(r.part)).toBeCloseTo(20 * 30 * 10 + Math.PI * 16 * 5 - Math.PI * 4 * 10, 3);
  }, 60000);

  it('a sketch that cannot follow is named, with the reason; one attached to itself stands on nothing', async () => {
    const on = (link: string) => (x: string) => x.replace(/(<Object name="HoleSketch"[\s\S]*?)<Link obj="Pad" sub="Face6"[^>]*>/, (_, q) => `${q}${link}`);
    const r = await changed('19_sketch_on_face', on('<Link obj="Pad" sub=""/>'));
    expect([r.kind, r.notFollowing]).toEqual(['full', [{ sketch: 'HoleSketch', label: 'HoleSketch', why: 'it is attached to Pad without a face' }]]);
    expect((await changed('19_sketch_on_face', on('<Link obj="HoleSketch" sub=""/>'))).notFollowing).toEqual([]);
  }, 60000);

  it('the tool of a boolean that is held goes with it and does not stay beside the body', async () => {
    const r = await changed('57_boolean_feature', (x) => x.replace(/(<Object name="BoolCut"[\s\S]*?<Property name="Type"[^>]*>\s*<Integer value=")\d/, (_, a) => `${a}0`));
    expect(r.kind).toBe('partial');
    expect(r.steps.filter((s) => s.state === 'held').map((s) => s.fc)).toContain('BoolCut');
    await k.request({ type: 'regen', tag: 'q', part: r.part } as never);
    expect(((await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)).result as { bodies: Array<{ name: string }> }).bodies.map((b) => b.name)).toEqual(['BodyToolCut', 'MainCut', 'BodyToolFuse', 'MainFuse', 'BodyToolCommon', 'MainCommon']);
  }, 60000);

  it('a body that is the tool of a held boolean and is shown as well is rebuilt, though its sketch went away with the boolean', async () => {
    const last = (x: string, what: RegExp, end: string) => { const o = what.exec(x)![0]; return x.replace(o, '').replace(end, `${o}${end}`); };
    const r = await changed('57_boolean_feature', (x) => last(last(x, /<Object type="PartDesign::Body" name="BodyToolCut"[^>]*\/>/, '</Objects>'), /<Object name="BodyToolCut"[\s\S]*?<\/Object>/, '</ObjectData>')
      .replace(/(<Object name="BoolCut"[\s\S]*?<Property name="Type"[^>]*>\s*<Integer value=")\d/, (_, q) => `${q}0`));
    expect(r.steps.filter((s) => s.fc === 'ToolPadCut').map((s) => s.state)).toEqual(['held', 'rebuilt']);
  }, 60000);

  it('a body saved with another shape than its last step has takes the tool of its boolean with it', async () => {
    const files = await members(new Uint8Array(readFileSync(`${GEN}57_boolean_feature.FCStd`)));
    const r = await openFcstd(k, zip({ ...files, 'MainCut.Shape.brp': files['BlockCut.Shape.brp'] }, true));
    expect(r.kind).toBe('partial'); expect(r.reason).toMatch(/^BoolCut: the file shows MainCut with another shape/);
    await k.request({ type: 'regen', tag: 'q', part: r.part } as never);
    expect(((await k.request({ type: 'massProps', tag: 'q', bodies: true } as never)).result as { bodies: Array<{ name: string }> }).bodies.map((b) => b.name).sort()).toEqual(['BodyToolCommon', 'BodyToolCut', 'BodyToolFuse', 'MainCommon', 'MainCut', 'MainFuse']);
  }, 60000);

  it('a scripted object that only holds other objects opens as what it holds', async () => {
    const held = (base: string, file: string) => (x: string) => x.replace(/(<Object type="Part::Compound"[^>]*>)/, '$1<Object type="Part::FeaturePython" name="Furniture" id="9001"/>').replace(/(<ObjectData[^>]*>)/, `$1<Object name="Furniture"><Properties Count="3">
      <Property name="Label" type="App::PropertyString"><String value="Furniture"/></Property><Property name="Base" type="App::PropertyLink"><Link value="${base}"/></Property>
      <Property name="Shape" type="Part::PropertyPartShape"><Part file="${file}"/></Property></Properties></Object>`);
    const plain = await open('78_compound_and_clone'), state = (r: typeof plain) => r.steps.filter((s) => s.fc === 'Furniture').map((s) => s.state);
    const r = await changed('78_compound_and_clone', held('Compound', 'Compound.Shape.brp'));
    expect([r.kind, state(r)]).toEqual(['full', ['rebuilt']]);
    expect(await volume(r.part)).toBeCloseTo(await volume(plain.part), 6);
    // its shape is another one than that of the object it names: it is drawn from its own shape, not taken for a copy
    const other = await changed('78_compound_and_clone', held('Box', 'Body.Shape.brp'));
    const dump = (JSON.parse(readFileSync(`${GEN}78_compound_and_clone.dump.json`, 'utf8')) as { objects: Array<{ name: string; shape?: { volume: number } }> }).objects.find((o) => o.name === 'Body')!.shape!.volume;
    expect(await volume(other.part)).toBeCloseTo((await volume(plain.part)) + dump, 6);
  }, 90000);

  it('a milling tool opens with the history of its body, and a copy of an imported solid is an imported solid', async () => {
    const more = (name: string, props: string, file: string) => (x: string) => x.replace(/(<Object type="Part::Compound"[^>]*>)/, `$1<Object type="Part::FeaturePython" name="${name}" id="9001"/>`).replace(/(<ObjectData[^>]*>)/, `$1<Object name="${name}"><Properties Count="3">
      <Property name="Label" type="App::PropertyString"><String value="${name}"/></Property>${props}<Property name="Shape" type="Part::PropertyPartShape"><Part file="${file}"/></Property></Properties></Object>`);
    const tool = await changed('78_compound_and_clone', more('Endmill', '<Property name="BitBody" type="App::PropertyLink"><Link value="Body"/></Property>', 'Body.Shape.brp'));
    expect([tool.kind, tool.drawn, tool.steps.find((s) => s.fc === 'Endmill')]).toEqual(['full', 0, { fc: 'Endmill', label: 'Endmill', type: 'Part::FeaturePython', state: 'rebuilt' }]);
    const one = '<Property name="Objects" type="App::PropertyLinkList"><LinkList count="1"><Link value="PlainShape"/></LinkList></Property><Property name="Scale" type="App::PropertyVector"><PropertyVector valueX="1" valueY="1" valueZ="1"/></Property>';
    const plain = await open('78_compound_and_clone'), copy = await changed('78_compound_and_clone', more('Copy', one, /<Object name="PlainShape"[\s\S]*?file="([^"]+)"/.exec(new TextDecoder().decode((await zipFile(new Uint8Array(readFileSync(`${GEN}78_compound_and_clone.FCStd`)), 'Document.xml'))!))![1]));
    expect([copy.kind, plain.imported, copy.imported, copy.steps.find((s) => s.fc === 'Copy')?.imported]).toEqual(['full', 1, 2, true]);
  }, 90000);

  it('rows of a tool, and rows of rows, are all taken away', async () => {
    const num = (n: string, v: number) => `<Property name="${n}" type="App::PropertyLength"><Float value="${v}"/></Property>`, int = (n: string, v: number) => `<Property name="${n}" type="App::PropertyInteger"><Integer value="${v}"/></Property>`;
    const link = (n: string, v: string) => `<Property name="${n}" type="App::PropertyLink"><Link value="${v}"/></Property>`, at = (x: number, y: number, z: number) => `<Property name="Placement" type="App::PropertyPlacement">${pl(x, y, z)}</Property>`;
    const box = (l: number, w: number, h: number, x = 0, y = 0, z = 0) => num('Length', l) + num('Width', w) + num('Height', h) + at(x, y, z);
    const row = (base: string, axis: string, n: number, d: number[]) => ['X', 'Y', 'Z'].map((q) => int(`Number${q}`, q === axis ? n : 1)).join('') + `<Property name="Interval${axis}" type="App::PropertyVectorDistance"><PropertyVector valueX="${d[0]}" valueY="${d[1]}" valueZ="${d[2]}"/></Property>`
      + link('Base', base) + int('ArrayType', 0) + '<Property name="Proxy" type="App::PropertyPythonObject"><Python value="IkFycmF5Ig==" encoded="yes" module="Draft" class="_Array"/></Property>';
    const objs: Array<[string, string, string]> = [
      ['Part::Box', 'Block', box(100, 40, 10)], ['Part::Box', 'Slot', box(4, 4, 20, 5, 5, -5)], ['Part::Box', 'Groove', box(6, 40, 3, 60, 0, 8)],
      ['Part::FeaturePython', 'Row', row('Slot', 'X', 3, [12, 0, 0])], ['Part::FeaturePython', 'Rows', row('Row', 'Y', 2, [0, 20, 0])], ['Part::FeaturePython', 'Grooves', row('Groove', 'X', 3, [12, 0, 0])],
      ['Part::MultiFuse', 'Tools', '<Property name="Shapes" type="App::PropertyLinkList"><LinkList count="2"><Link value="Rows"/><Link value="Grooves"/></LinkList></Property>'],
      ['Part::Cut', 'Plate', link('Base', 'Block') + link('Tool', 'Tools')], ['Part::Box', 'Lid', box(100, 40, 2, 0, 0, 50)], ['Part::Fuse', 'All', link('Base', 'Lid') + link('Tool', 'Plate')]];
    const xml = `<?xml version='1.0' encoding='utf-8'?><Document SchemaVersion="4"><Objects Count="${objs.length}">${objs.map(([t, n]) => `<Object type="${t}" name="${n}"/>`).join('')}</Objects><ObjectData Count="${objs.length}">${objs.map(([, n, p]) => `<Object name="${n}"><Properties>${p}<Property name="Shape" type="Part::PropertyPartShape"><Part file="${n}.brp"/></Property></Properties></Object>`).join('')}</ObjectData></Document>`;
    const r = await importFcstd(zip({ 'Document.xml': xml }), 'x');
    expect(r.warnings.filter((w) => !/^(compound)$/.test(w.code))).toEqual([]);
    expect(await volume(r.part)).toBeCloseTo(100 * 40 * 12 - 6 * 160 - 3 * 6 * 40 * 2, 6);
    expect(r.part.features.filter((f) => f.type === 'lpattern').map((f) => [f.count, f.count2])).toEqual([[3, 2], [3, undefined]]);
  }, 60000);

  it('the frame of a face is the one the kernel uses, on every side and on slanted faces', async () => {
    const pts = [[0, 0], [30, 0], [22, 9], [4, 14]], p = pts.map(([x, y], i) => ({ id: `p${i}`, x: x + 3, y: y + 2 }));
    const block = [
      { type: 'plane', id: 'F9', mode: 'frame', origin: [1, 2, 3], xDir: [0.6, 0.8, 0], yDir: [-0.48, 0.36, 0.8] },
      { type: 'sketch', id: 'F1', plane: { kind: 'feature', id: 'F9' }, points: p, entities: p.map((q, i) => ({ type: 'line', id: `e${i}`, p1: q.id, p2: p[(i + 1) % 4].id })), constraints: [] },
      { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 6 },
    ];
    const box = [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: p, entities: [{ type: 'line', id: 'e0', p1: 'p0', p2: 'p1' }, { type: 'line', id: 'e1', p1: 'p1', p2: 'p2' }, { type: 'line', id: 'e2', p1: 'p2', p2: 'p3' }, { type: 'line', id: 'e3', p1: 'p3', p2: 'p0' }], constraints: [] }, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 6 }];
    for (const body of [block, box]) {
      const ids = ['F2.C0', 'F2.C1', 'F2.S.e0', 'F2.S.e1', 'F2.S.e2', 'F2.S.e3'];
      const part = { format: 'ck-part', version: 1, name: 'x', seq: 50, features: [...body, ...ids.map((id, i) => ({ type: 'sketch', id: `F${20 + i}`, plane: { kind: 'face', id }, points: [{ id: 'O', x: 0, y: 0, fixed: true }], entities: [], constraints: [] }))] };
      const r = await k.request({ type: 'regen', tag: 'f', part } as never), res = r.result as { sketches: Array<[string, { frame: { o: number[]; x: number[]; y: number[]; z: number[] } }]> };
      const got = res.sketches.filter(([id]) => /^F2\d$/.test(id)).map(([, s]) => s.frame);
      expect(got).toHaveLength(6);
      for (const f of got) { const w = faceFrame(f.z as [number, number, number], f.o as [number, number, number]); for (const a of ['o', 'x', 'y', 'z'] as const) f[a].forEach((v, i) => expect(w[a][i]).toBeCloseTo(v, 9)); }
    }
  }, 60000);
});
