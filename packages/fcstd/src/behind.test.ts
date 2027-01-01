import { describe, expect, it } from 'vitest';
import { behind } from './behind';
import { parseObjects } from './fcdoc';
import { repeatsHeld } from './result';

/** a document of objects that name each other: `[name, type, { property: names }]` */
const doc = (list: Array<[string, string, Record<string, string[]>?]>) => parseObjects(new DOMParser().parseFromString(`<Document><Objects>${list.map(([n, t]) => `<Object type="${t}" name="${n}"/>`).join('')}</Objects><ObjectData>${list.map(([n, , p]) => `<Object name="${n}"><Properties>${Object.entries(p ?? {}).map(([k, v]) => `<Property name="${k}" type="x"><LinkList>${v.map((x) => `<Link value="${x}"/>`).join('')}</LinkList></Property>`).join('')}</Properties></Object>`).join('')}</ObjectData></Document>`, 'text/xml'));

describe('objects that nothing is said of', () => {
  const objs = doc([['Join', 'Part::FeaturePython', { Objects: ['Cut', 'Pin'] }], ['Cut', 'Part::Cut', { Base: ['Box'], Tool: ['Rod'] }], ['Box', 'Part::Box'], ['Rod', 'Part::Cylinder'], ['Pin', 'Part::Extrusion', { Base: ['Sketch'] }], ['Sketch', 'Sketcher::SketchObject'], ['Body', 'PartDesign::Body', { Group: ['Pad'], Tip: ['Pad'] }], ['Pad', 'PartDesign::Pad']]);
  it('each has the object that stopped the reading; a sketch and a Body are no steps', () => {
    expect(behind(objs, ['Join'], new Set(['Join']), new Set(['Join']))).toEqual([['Cut', 'Join'], ['Pin', 'Join'], ['Box', 'Join'], ['Rod', 'Join']]);
    expect(behind(objs, ['Cut'], new Set(['Cut', 'Box']), new Set())).toEqual([['Rod', '']]);
    expect(behind(objs, ['Body'], new Set(), new Set())).toEqual([['Pad', '']]);
  });
  it('a feature of an old document stands on the one its sketch is put on', () => {
    const one = (n: string, t: string, p = '') => [`<Object type="${t}" name="${n}"/>`, `<Object name="${n}"><Properties>${p}</Properties></Object>`], link = (k: string, to: string) => `<Property name="${k}" type="App::PropertyLink"><Link value="${to}"/></Property>`;
    const all = [one('Hole', 'PartDesign::Pocket', link('Sketch', 'S2')), one('S2', 'Sketcher::SketchObject', '<Property name="Support" type="App::PropertyLinkSub"><LinkSub value="Shell" count="1"><Sub value="Face1"/></LinkSub></Property>'), one('Shell', 'Part::Thickness', '<Property name="Faces" type="App::PropertyLinkSub"><LinkSub value="Pad" count="1"><Sub value="Face6"/></LinkSub></Property>'), one('Pad', 'PartDesign::Pad')];
    const old = parseObjects(new DOMParser().parseFromString(`<Document><Objects>${all.map((x) => x[0]).join('')}</Objects><ObjectData>${all.map((x) => x[1]).join('')}</ObjectData></Document>`, 'text/xml'));
    expect(behind(old, ['Hole'], new Set(['Hole', 'Shell']), new Set(['Shell']))).toEqual([['Pad', 'Shell']]);
  });
  it('nothing is found when every step is told of', () => expect(behind(objs, ['Cut'], new Set(['Cut', 'Box', 'Rod']), new Set())).toEqual([]));
});

describe('a step that only repeats a stored shape', () => {
  const feats = [{ id: 'F1', type: 'importStep' }, { id: 'F2', type: 'importStep' }, { id: 'F3', type: 'lpattern' }];
  it('is one of exact solids only', () => {
    expect(repeatsHeld(feats, { features: ['F1', 'F2'] })).toBe(true);
    expect(repeatsHeld(feats, { features: ['F2', 'F3'] })).toBe(false);
    expect(repeatsHeld(feats, { features: [] })).toBe(false);
    const shown = (held?: string) => ({ fc: 'Pad', type: 'PartDesign::Pad', features: [], held });
    expect(repeatsHeld(feats, { features: [], from: [shown('it went into Boolean')] })).toBe(true);
    expect(repeatsHeld(feats, { features: [], from: [shown('it went into Boolean'), shown()] })).toBe(false);
    expect(repeatsHeld(feats, { features: [], from: [{ ...shown(), given: true }] })).toBe(true);
    expect(repeatsHeld(feats, { features: ['F1'], held: 'the volume differs' })).toBe(false);
  });
});
