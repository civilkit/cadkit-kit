import { describe, expect, it } from 'vitest';
import { faceFrame, rewrite, supportOf } from './attach';
import type { Obj } from './fcdoc';

const obj = (name: string, type: string, props = ''): Obj => {
  const d = new DOMParser().parseFromString(`<o>${props}</o>`, 'text/xml'), m = new Map<string, Element>();
  for (const p of Array.from(d.documentElement.children)) m.set(p.getAttribute('name')!, p);
  return { name, type, props: m } as Obj;
};
const on = (to: string, sub = '', key = 'Support') => `<Property name="${key}"><LinkSubList count="1"><Link obj="${to}" sub="${sub}"/></LinkSubList></Property>`;
const mode = (n: number) => `<Property name="MapMode"><Integer value="${n}"/></Property>`;

describe('what a sketch stands on', () => {
  const objs = new Map([
    obj('XY_Plane', 'App::Plane'), obj('Pad', 'PartDesign::Pad'), obj('Loose', 'Sketcher::SketchObject'), obj('Binder', 'PartDesign::ShapeBinder'),
    obj('Datum', 'PartDesign::Plane', on('Pad', 'Face6', 'AttachmentSupport') + mode(5)), obj('Base', 'PartDesign::Plane', on('XY_Plane') + mode(5)),
  ].map((o) => [o.name, o]));
  const of = (props: string) => supportOf(objs, obj('S', 'Sketcher::SketchObject', props));
  it('a face, also through a datum plane, and in old files that write no mode', () => {
    expect(of(on('Pad', 'Face6') + mode(5))).toEqual({ obj: 'Pad', sub: 'Face6' });
    expect(of(on('Pad', 'Face6'))).toEqual({ obj: 'Pad', sub: 'Face6' });
    expect(of(on('Datum') + mode(5))).toEqual({ obj: 'Pad', sub: 'Face6' });
  });
  it('a binder of one face, or of the curves of one sketch, is what it was copied from', () => {
    const more = new Map([...objs, ...[obj('One', 'PartDesign::ShapeBinder', on('Pad', 'Face3')), obj('Sk', 'Sketcher::SketchObject', on('Pad', 'Face2') + mode(5)), obj('Lines', 'PartDesign::SubShapeBinder', on('Sk', 'Edge4')), obj('Corner', 'PartDesign::SubShapeBinder', on('Sk', 'Vertex4'))].map((o) => [o.name, o] as const)]);
    const to = (props: string) => supportOf(more, obj('S', 'Sketcher::SketchObject', props + mode(5)));
    expect(to(on('One'))).toEqual({ obj: 'Pad', sub: 'Face3' });
    expect(to(on('One', 'Face1'))).toEqual({ obj: 'Pad', sub: 'Face3' });
    expect(to(on('Lines'))).toEqual({ obj: 'Pad', sub: 'Face2' });
    expect(to(on('Corner'))).toEqual({ why: 'it is attached to Corner, a shape binder' });
  });
  it('an origin plane does not move', () => {
    expect(of('')).toEqual({ fixed: true });
    expect(of(on('XY_Plane') + mode(5))).toEqual({ fixed: true });
    expect(of(on('Base') + mode(5))).toEqual({ fixed: true });
    expect(of(on('Pad', 'Face6') + mode(0))).toEqual({ fixed: true });
  });
  it('what cannot be told is said', () => {
    expect(of(on('Binder', 'Face1') + mode(5))).toMatchObject({ why: expect.stringMatching(/shape binder/) });
    expect(of(on('Pad', 'Edge2') + mode(7))).toMatchObject({ why: expect.stringMatching(/another way/) });
    expect(of(on('Gone', 'Face1') + mode(5))).toMatchObject({ why: expect.stringMatching(/not in the file/) });
  });
});

describe('a sketch written in another frame', () => {
  const sketch = () => ({
    plane: null, points: [{ id: 'a', x: 1, y: 2 }, { id: 'b', x: 5, y: 2 }, { id: 'c', x: 5, y: 7 }],
    entities: [{ type: 'line', id: 'l', p1: 'a', p2: 'b' }, { type: 'arc', id: 'r', c: 'b', p1: 'a', p2: 'c' }] as Array<Record<string, unknown>>,
    constraints: [{ type: 'horizontal', refs: ['l'] }, { type: 'hdist', refs: ['a', 'b'], value: 4 }, { type: 'vdist', refs: ['b', 'c'], value: 5 }, { type: 'angle', refs: ['l', 'm'], s1: 1, s2: -1 }] as Array<Record<string, unknown>>,
  });
  const top = { o: [0, 0, 0] as [number, number, number], u: [1, 0, 0] as [number, number, number], v: [0, 1, 0] as [number, number, number], z: [0, 0, 1] as [number, number, number] };
  it('on the under side x runs the other way: distances keep their sense, arcs and angles turn over', () => {
    const s = sketch();
    expect(rewrite(s, top, faceFrame([0, 0, -1], [3, 3, 0]))).toBe(true);
    expect(s.points.map((p) => [p.x, p.y])).toEqual([[-1, 2], [-5, 2], [-5, 7]]);
    expect(s.constraints[0].type).toBe('horizontal');
    expect(s.constraints[1].refs).toEqual(['b', 'a']);
    expect(s.constraints[2].refs).toEqual(['b', 'c']);
    expect(s.entities[1]).toMatchObject({ p1: 'c', p2: 'a' });
    expect(s.constraints[3]).toMatchObject({ refs: ['m', 'l'], s1: -1, s2: 1 });
  });
  it('a quarter turn makes level upright', () => {
    const s = sketch();
    expect(rewrite(s, top, { o: [0, 0, 0], x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] })).toBe(true);
    expect(s.points[1]).toMatchObject({ x: 2, y: -5 });
    expect(s.constraints.slice(0, 3).map((c) => c.type)).toEqual(['vertical', 'vdist', 'hdist']);
    expect(s.constraints[1].refs).toEqual(['b', 'a']);
  });
  it('a frame that leans to it is refused when something has to stay level, and nothing is changed', () => {
    const s = sketch(), q = Math.SQRT1_2;
    expect(rewrite(s, top, { o: [0, 0, 0], x: [q, q, 0], y: [-q, q, 0], z: [0, 0, 1] })).toBe(false);
    expect(s).toEqual(sketch());
  });
});
