import { describe, expect, it } from 'vitest';
import { importFcDocument, importFcstd } from './import';
import { zipEntries, zipFile } from './zip';
import { DOC, pl, zip } from './fixture';

describe('FCStd importer', () => {
  it('maps a sketch and a pad, and turns what it cannot map into warnings', () => {
    const r = importFcDocument(DOC, 'Fixture');
    expect(r.part.name).toBe('Fixture');
    const types = r.part.features.map((f) => f.type);
    expect(types).toEqual(['sketch', 'extrude']);
    const sk = r.part.features[0] as { points: Array<{ id: string }>; entities: Array<{ type: string }>; constraints: Array<{ type: string }>; plane: unknown };
    expect(sk.plane).toEqual({ kind: 'std', id: 'front' });
    expect(sk.entities).toHaveLength(4);
    expect(sk.points).toHaveLength(5); // O + 4 shared corners: coincident endpoints merge
    expect(sk.constraints.map((c) => c.type).sort()).toEqual(['hdist', 'horizontal']);
    expect(r.part.features[1]).toMatchObject({ type: 'extrude', op: 'add', end: 'blind', depth: 5 });
    expect(r.steps).toHaveLength(1);
    expect(r.steps[0]).toMatchObject({ fc: 'Pad', shape: 'Pad.Shape.brp' });
    expect(r.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(['edgeReferences', 'endCondition']));
    expect(r.warnings.find((w) => w.code === 'edgeReferences')?.object).toBe('Fillet');
  });

  it('puts a sketch on an offset plane and flips for a reversed normal', () => {
    // sketch on XY at z = 7 whose normal points down (rotated 180 degrees about X): the pad goes with the FreeCAD normal, so against ours
    const doc = DOC.replace(`<Property name="Placement" type="App::PropertyPlacement">${pl(0, 0, 0)}`, `<Property name="Placement" type="App::PropertyPlacement">${pl(0, 0, 7, [1, 0, 0, 0])}`);
    const r = importFcDocument(doc);
    expect(r.part.features[0]).toMatchObject({ type: 'plane', mode: 'offset', offset: 7, base: { id: 'front' } });
    const ex = r.part.features.find((f) => f.type === 'extrude');
    expect(ex).toMatchObject({ flip: true });
  });

  it('never throws: bad input gives warnings', async () => {
    expect(importFcDocument('not xml <<').warnings.length).toBeGreaterThan(0);
    expect(importFcDocument('<Document><Objects/><ObjectData/></Document>').warnings[0].code).toBe('noBody');
    const r = await importFcstd(new Uint8Array([1, 2, 3]));
    expect(r.warnings[0].code).toBe('zip');
    const r2 = await importFcstd(zip({ 'other.txt': 'x' }));
    expect(r2.warnings[0].code).toBe('noDocument');
  });

  it('reads stored and deflated zip entries', async () => {
    for (const deflate of [false, true]) {
      const z = zip({ 'Document.xml': DOC, 'a.txt': 'hello' }, deflate);
      expect(zipEntries(z).map((e) => e.name)).toEqual(['Document.xml', 'a.txt']);
      expect(new TextDecoder().decode((await zipFile(z, 'a.txt'))!)).toBe('hello');
      const r = await importFcstd(z, 'Zipped');
      expect(r.steps).toHaveLength(1);
    }
  });

  it('reads the old layout (FreeCAD 0.14 to 0.16): no Body Group, the features follow the BaseFeature links back from the Tip, the pad names its sketch in `Sketch`', () => {
    const legacy = DOC.replace('<Document SchemaVersion="4">', '<Document SchemaVersion="4" ProgramVersion="0.14R1234">')
      .replace(/<Property name="Group"[\s\S]*?<\/Property>/, '')
      .replace('<Link value="Pocket"/></Property>', '<Link value="Pad"/></Property>')
      .replace('<Property name="Profile" type="App::PropertyLinkSub"><LinkSub value="Sketch" count="1"><Sub value=""/></LinkSub></Property>\n <Property name="Type" type="App::PropertyEnumeration"><Integer value="0"/>', '<Property name="Sketch" type="App::PropertyLink"><Link value="Sketch"/></Property>\n <Property name="Type" type="App::PropertyEnumeration"><Integer value="0"/>');
    const r = importFcDocument(legacy, 'Legacy');
    expect(r.warnings.map((w) => w.code)).toContain('legacyFormat');
    expect(r.steps.map((s) => s.fc)).toEqual(['Pad']);
    expect(r.part.features.map((f) => f.type)).toEqual(['sketch', 'extrude']);
  });

  it('carries point-on-object, symmetric, two-point horizontal, point-to-line distance and angles to an origin axis; names what it cannot carry', () => {
    const C = (type: number, first: number, fp: number, second: number, sp: number, value = 0, third = -2000, tp = 0) => `<Constrain Type="${type}" Value="${value}" First="${first}" FirstPos="${fp}" Second="${second}" SecondPos="${sp}" Third="${third}" ThirdPos="${tp}" IsDriving="1"/>`;
    const extra = [
      C(13, 1, 2, -1, 0),                 // a corner on the horizontal axis
      C(13, 0, 2, 2, 0),                  // a corner on a line
      C(9, 1, 0, -1, 0, Math.PI / 2),     // a line's angle to the horizontal axis
      C(14, 0, 1, 2, 2, 0, -2, 0),        // two corners mirrored about the vertical axis
      C(6, 1, 1, 3, 0, 4),                // a point's distance to a line
      C(2, 0, 1, 1, 2),                   // two corners level with each other
      C(17, 0, 0, -2000, 0),              // a block: not carried
    ].join('');
    const doc = DOC.replace(/<Constrain Type="2" Value="0" First="0"[^>]*\/>/, extra);
    const r = importFcDocument(doc, 'Fixture');
    const sk = r.part.features[0] as { points: Array<Record<string, unknown>>; entities: Array<Record<string, unknown>>; constraints: Array<{ type: string; refs: string[] }> };
    const kinds = sk.constraints.map((c) => c.type);
    for (const k of ['pointOnLine', 'angle', 'symmetric', 'pldist', 'horizontal']) expect(kinds).toContain(k);
    // the axis a constraint names is a construction line with both ends fixed on it, as the sketcher's own axis pick makes it
    const axis = sk.entities.filter((e) => e.construction === true && e.type === 'line');
    expect(axis.length).toBe(2);
    for (const a of axis) for (const id of [a.p1, a.p2]) expect(sk.points.find((p) => p.id === id)).toMatchObject({ fixed: true });
    const angle = sk.constraints.find((c) => c.type === 'angle')!;
    expect(angle.refs.some((id) => axis.some((a) => a.id === id))).toBe(true);
    const note = r.warnings.find((w) => w.code === 'constraints');
    expect(note?.message).toMatch(/1 block/);
  });
});
