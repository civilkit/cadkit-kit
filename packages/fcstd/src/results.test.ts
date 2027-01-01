import { describe, expect, it } from 'vitest';
import { backM, lastOnes, placeOf, resultObjects, shapePlace, timesM, visibleOf } from './results';

const obj = (name: string, props = '', place = '') => `<Object name="${name}"><Properties><Property name="Shape" type="Part::PropertyPartShape"><Part file="${name}.brp"/></Property>${place ? `<Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement ${place}/></Property>` : ''}${props}</Properties></Object>`;
const link = (k: string, ...v: string[]) => `<Property name="${k}" type="App::PropertyLinkList"><LinkList count="${v.length}">${v.map((x) => `<Link value="${x}"/>`).join('')}</LinkList></Property>`;
const doc = (types: Record<string, string>, data: string) => `<Document><Objects>${Object.entries(types).map(([n, t]) => `<Object type="${t}" name="${n}"/>`).join('')}</Objects><ObjectData>${data}</ObjectData></Document>`;
const names = (xml: string, gui = '', solid = (_: string) => true) => resultObjects(xml, gui, solid).map((r) => r.object);
const see = (v: Record<string, boolean>) => Object.entries(v).map(([n, b]) => `<ViewProvider name="${n}" expanded="0"><Properties><Property name="Visibility" type="App::PropertyBool"><Bool value="${b}"/></Property></Properties></ViewProvider>`).join('');

describe('the results of a document', () => {
  const cut = doc({ Box: 'Part::Box', Cyl: 'Part::Cylinder', Cut: 'Part::Cut', Extra: 'Part::Sphere' }, obj('Box') + obj('Cyl') + obj('Cut', link('Base', 'Box') + link('Tool', 'Cyl')) + obj('Extra'));
  it('leaves out what other shapes are made from, and what was hidden', () => {
    expect(names(cut)).toEqual(['Cut', 'Extra']);
    expect(names(cut, see({ Box: false, Cyl: false, Cut: true, Extra: false }))).toEqual(['Cut']);
    expect(names(cut, see({ Cut: false, Extra: false }))).toEqual(['Cut', 'Extra']);
    expect(names(cut, '', (f) => f !== 'Extra.brp')).toEqual(['Cut']);
  });
  it('a Body stands for its features, wherever its container is', () => {
    const xml = doc({ Asm: 'App::Part', Body: 'PartDesign::Body', Pad: 'PartDesign::Pad' },
      `<Object name="Asm"><Properties>${link('Group', 'Body')}<Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement Px="1" Py="2" Pz="3" Q0="0" Q1="0" Q2="0.7071067811865476" Q3="0.7071067811865476"/></Property></Properties></Object>`
      + obj('Body', link('Group', 'Pad') + link('Tip', 'Pad'), 'Px="10" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"') + obj('Pad'));
    const [r] = resultObjects(xml, '', () => true);
    expect(r).toMatchObject({ object: 'Body', kind: 'body', shape: 'Body.brp' });
    expect(r.place!.map((v) => Math.round(v * 1e9) / 1e9 + 0)).toEqual([0, -1, 0, 1, 1, 0, 0, 2, 0, 0, 1, 3]);
    expect(r.own![3]).toBe(10);
  });
  it('every visible solid is a result, and says which of the others it is made from', () => {
    const of = (xml: string, v: Record<string, boolean>) => Object.fromEntries(resultObjects(xml, see(v), () => true).map((r) => [r.object, r.madeFrom ?? []]));
    expect(of(cut, { Box: true, Cyl: false, Cut: false, Extra: true })).toEqual({ Box: [], Extra: [] });
    expect(of(cut, { Box: true, Cyl: true, Cut: true, Extra: false })).toEqual({ Cut: ['Box', 'Cyl'], Box: [], Cyl: [] });
    expect(lastOnes(resultObjects(cut, see({ Box: true, Cyl: true, Cut: true }), () => true)).map((r) => r.object)).toEqual(['Cut']);
    // step by step, through hidden ones too; a Body hands on what its features are made from
    const xml = doc({ A: 'Part::Box', B: 'Part::Fillet', C: 'Part::Cut', D: 'Part::Box', Body: 'PartDesign::Body', Copy: 'PartDesign::FeatureBase', X: 'Part::Box' },
      obj('A') + obj('B', link('Base', 'A')) + obj('C', link('Base', 'B')) + obj('D') + obj('Body', link('Group', 'Copy') + link('Tip', 'Copy')) + obj('Copy', link('BaseFeature', 'D')) + obj('X'));
    expect(of(xml, { A: true, B: true, C: false, D: true, Body: true, X: true })).toEqual({ A: [], B: ['A'], D: [], Body: ['D'], X: [] });
    expect(of(xml, { A: true, B: false, C: true })).toEqual({ A: [], C: ['A'] });
    expect(of(xml, { D: true, Body: false, X: true })).toEqual({ D: [], X: [] });
    // not through what has no shape, and not when each is made from the other
    const two = doc({ A: 'Part::Box', L: 'App::FeaturePython', B: 'Part::Fillet' }, obj('A', link('Source', 'B')) + `<Object name="L"><Properties>${link('Base', 'A')}</Properties></Object>` + obj('B', link('Base', 'L')));
    expect(of(two, { A: true, B: true })).toEqual({ A: ['B'], B: [] });
    expect(of(doc({ A: 'Part::Box', B: 'Part::Fillet' }, obj('A', link('Source', 'B')) + obj('B', link('Base', 'A'))), { A: true, B: true })).toEqual({ A: [], B: [] });
  });
  it('a hidden container hides what is in it, a plain group does not; a link that is seen shows it again', () => {
    const group = (n: string, ...v: string[]) => `<Object name="${n}"><Properties>${link('Group', ...v)}</Properties></Object>`;
    const to = (n: string, v: string) => `<Object name="${n}"><Properties><Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" stamp="" name="${v}"/></Property></Properties></Object>`;
    const xml = doc({ Top: 'App::Part', In: 'App::Part', G: 'App::DocumentObjectGroup', A: 'Part::Box', B: 'Part::Box', C: 'Part::Box', L: 'App::Link', M: 'App::Link' },
      group('Top', 'In', 'A') + group('In', 'B') + group('G', 'C') + obj('A') + obj('B') + obj('C') + to('L', 'In') + to('M', 'L'));
    const all = { Top: true, In: true, G: false, A: true, B: true, C: true, L: false, M: false };
    expect(names(xml, see(all))).toEqual(['A', 'B', 'C']);
    expect(names(xml, see({ ...all, In: false }))).toEqual(['A', 'C']);
    expect(names(xml, see({ ...all, Top: false }))).toEqual(['C']);
    expect(names(xml, see({ ...all, Top: false, M: true }))).toEqual(['C', 'B']); // through a link to a link
    expect(names(xml, see({ ...all, Top: false, B: false, L: true }))).toEqual(['C']); // (what is off itself stays off)
    expect(names(xml, see({ ...all, Top: false, C: false }))).toEqual(['A', 'B', 'C']); // nothing is seen: as when the file does not say
  });
  it('what holds no solid takes no place: a list of holes on a solid, a Body saved without its shape', () => {
    const xml = doc({ Clone: 'Part::FeaturePython', Holes: 'Part::FeaturePython', Drill: 'Part::FeaturePython' }, obj('Clone') + obj('Holes', link('DrillFaces', 'Clone')) + obj('Drill', link('DrillGeometry', 'Holes')));
    expect(names(xml, '', (f) => f !== 'Holes.brp')).toEqual(['Clone', 'Drill']);
    const body = doc({ Body: 'PartDesign::Body', Sketch: 'Sketcher::SketchObject', Pad: 'PartDesign::Pad', Last: 'Sketcher::SketchObject' }, obj('Body', link('Group', 'Sketch', 'Pad', 'Last')) + obj('Sketch') + obj('Pad') + obj('Last'));
    expect(resultObjects(body, '', (f) => f === 'Pad.brp')).toMatchObject([{ object: 'Body', shape: 'Pad.brp', inside: true }]);
    // (a shape inside a Body does not include the Placement of the Body)
    const r = { object: 'Body', label: '', kind: 'body' as const, shape: 'x', place: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0], own: [1, 0, 0, 0, 0, 1, 0, 2, 0, 0, 1, 0] };
    expect(shapePlace(r)).toBe(r.place); expect(shapePlace({ ...r, inside: true })).toEqual([1, 0, 0, 1, 0, 1, 0, 2, 0, 0, 1, 0]);
  });
  it('before 0.17 a feature is made from the solid its sketch stands on', () => {
    const xml = doc({ S1: 'Sketcher::SketchObject', Pad: 'PartDesign::Pad', S2: 'Sketcher::SketchObject', Pocket: 'PartDesign::Pocket' },
      obj('S1') + obj('Pad', link('Sketch', 'S1')) + obj('S2', '<Property name="Support" type="App::PropertyLinkSub"><LinkSub value="Pad" count="1"><Sub value="Face6"/></LinkSub></Property>') + obj('Pocket', link('Sketch', 'S2')));
    expect(names(xml)).toEqual(['Pocket']);
  });
  it('places multiply and turn back', () => {
    const m = placeOf(undefined);
    expect(m).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    const t = [0, -1, 0, 5, 1, 0, 0, 6, 0, 0, 1, 7];
    expect(timesM(backM(t), t).map((v) => v + 0)).toEqual(m);
    expect(visibleOf('').size).toBe(0);
  });
});
