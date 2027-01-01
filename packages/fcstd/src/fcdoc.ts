// The object model of a FreeCAD document: Document.xml as objects with properties, the property readers, placements as rigid maps, our standard
// planes, and the geometry and constraints of a sketch. No kernel and no feature mapping here.
import { type Nurbs, nurbs } from './nurbs';
export type Obj = { name: string; type: string; props: Map<string, Element> };
export type V3 = [number, number, number];

export const EPS = 1e-6;
export const num = (s: string | null | undefined, d = 0) => { const v = Number(s); return Number.isFinite(v) ? v : d; };

export function parseObjects(doc: Document): Map<string, Obj> {
  const out = new Map<string, Obj>();
  const types = new Map<string, string>();
  for (const o of Array.from(doc.querySelectorAll('Objects > Object'))) types.set(o.getAttribute('name') ?? '', o.getAttribute('type') ?? '');
  for (const od of Array.from(doc.querySelectorAll('ObjectData > Object'))) {
    const name = od.getAttribute('name') ?? '';
    const props = new Map<string, Element>();
    for (const p of Array.from(od.children).filter((c) => c.tagName === 'Properties').flatMap((c) => Array.from(c.children))) props.set(p.getAttribute('name') ?? '', p);
    out.set(name, { name, type: types.get(name) ?? '?', props });
  }
  return out;
}

export const first = (p: Element | undefined) => p?.firstElementChild ?? undefined;
export const pNum = (o: Obj, k: string, d = 0) => num(first(o.props.get(k))?.getAttribute('value'), d);
export const pBool = (o: Obj, k: string, d = false) => { const v = first(o.props.get(k))?.getAttribute('value'); return v == null ? d : v === 'true' || v === '1'; };
/** The object a link names; one into another file has no name here. */
export const pLink = (o: Obj, k: string) => { const e = first(o.props.get(k)); return e?.getAttribute('value') ?? (e?.tagName === 'XLink' && !e.getAttribute('file') ? e.getAttribute('name') : '') ?? ''; };
/** A sub-element name: FreeCAD 1.x writes a mapped name in `value` and the index name in `shadowed` (`value="Axis" shadowed="Axis0"`); the index name wins when the visible one is not an index. */
export const subName = (e: Element | null | undefined): string => {
  const v = e?.getAttribute('value') ?? '';
  const sh = e?.getAttribute('shadowed') ?? '';
  return sh && !/^[A-Za-z_]+\d+$/.test(v) && /^[A-Za-z_]+\d+$/.test(sh) ? sh : v;
};
export const pLinkSub = (o: Obj, k: string): { obj: string; sub: string } => {
  const ls = first(o.props.get(k));
  return { obj: ls?.getAttribute('value') ?? '', sub: subName(ls?.querySelector('Sub')) };
};
/** The elements a link names on its object, by a space; empty for the whole object. */
export const pSubs = (o: Obj, k: string): string => Array.from(first(o.props.get(k))?.querySelectorAll('Sub') ?? []).map(subName).filter(Boolean).join(' ');
/** The objects a property names, each with the first element named on it: the first of the properties `ks` that names any. */
export function objectLinks(o: Obj, ...ks: string[]): Array<{ obj: string; sub: string }> {
  for (const k of ks) {
    const p = o.props.get(k), one = pLinkSub(o, k);
    const list = Array.from(p?.querySelectorAll('Link') ?? []).map((l) => {
      const named = l.getAttribute('sub') ?? '', shadow = /Face\d+$/.exec(l.getAttribute('shadow') ?? '')?.[0];
      return { obj: l.getAttribute('obj') ?? l.getAttribute('value') ?? '', sub: /^Face\d+$/.test(named) || !shadow ? named : shadow };
    });
    const out = [...list, one].filter((l) => l.obj);
    if (out.length) return out;
  }
  return [];
}
/** The origin features of the second and later Bodies are called XY_Plane001, X_Axis002 ...; the role is the name without the number. */
export const originRole = (n: string) => n.replace(/^((?:[XYZ]_Axis|XY_Plane|XZ_Plane|YZ_Plane))\d+$/, '$1');
export const pLinks = (o: Obj, k: string) => Array.from(o.props.get(k)?.querySelectorAll('Link') ?? []).map((l) => l.getAttribute('value') ?? '').filter(Boolean);

/** Rotation (unit quaternion x,y,z,w) as a 3x3 row-major matrix, plus translation. */
export interface Pl { p: V3; m: number[] }
export function placement(o: Obj, k = 'Placement'): Pl {
  const e = first(o.props.get(k));
  const [x, y, z, w] = ['Q0', 'Q1', 'Q2', 'Q3'].map((a) => num(e?.getAttribute(a), a === 'Q3' ? 1 : 0));
  const n = Math.hypot(x, y, z, w) || 1;
  const [a, b, c, d] = [x / n, y / n, z / n, w / n];
  return {
    p: [num(e?.getAttribute('Px')), num(e?.getAttribute('Py')), num(e?.getAttribute('Pz'))],
    m: [1 - 2 * (b * b + c * c), 2 * (a * b - c * d), 2 * (a * c + b * d), 2 * (a * b + c * d), 1 - 2 * (a * a + c * c), 2 * (b * c - a * d), 2 * (a * c - b * d), 2 * (b * c + a * d), 1 - 2 * (a * a + b * b)],
  };
}
export const col = (m: number[], i: number): V3 => [m[i], m[3 + i], m[6 + i]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const isIdentity = (pl: Pl) => pl.p.every((v) => Math.abs(v) < EPS) && [0, 4, 8].every((i) => Math.abs(pl.m[i] - 1) < EPS) && [1, 2, 3, 5, 6, 7].every((i) => Math.abs(pl.m[i]) < EPS);

/** Our standard planes in global (= FreeCAD) coordinates: u, v in-plane axes and the normal n (u x v = n). */
export const STD: Record<string, { u: V3; v: V3; n: V3 }> = {
  front: { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] },
  top: { u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0] },
  right: { u: [0, 0, -1], v: [0, 1, 0], n: [1, 0, 0] },
};
export const PART_PRIMITIVES = new Set(['Part::Box', 'Part::Cylinder', 'Part::Sphere', 'Part::Cone', 'Part::Torus', 'Part::Prism']);
export const PLANE_OF_ORIGIN_ROLE: Record<string, string> = { XY_Plane: 'front', XZ_Plane: 'top', YZ_Plane: 'right' };
export const AXIS_OF_ORIGIN_ROLE: Record<string, V3> = { X_Axis: [1, 0, 0], Y_Axis: [0, 1, 0], Z_Axis: [0, 0, 1] };
export const PLANE_OF_ORIGIN = { get: (n: string) => PLANE_OF_ORIGIN_ROLE[originRole(n)] };
export const AXIS_OF_ORIGIN = { get: (n: string) => AXIS_OF_ORIGIN_ROLE[originRole(n)] };

export function axisLetter(d: V3): { axis: 'x' | 'y' | 'z'; sign: 1 | -1 } | null {
  for (let i = 0; i < 3; i++) if (Math.abs(Math.abs(d[i]) - 1) < 1e-6) return { axis: (['x', 'y', 'z'] as const)[i], sign: d[i] > 0 ? 1 : -1 };
  return null;
}

export interface SketchGeo { type: string; construction: boolean; a: Record<string, number>; /** a B-spline, in sketch coordinates */ nurbs?: Nurbs | null; /** a curve of another object that the sketch uses as its own */ outer?: boolean }
/** FreeCAD's constraint type numbers, by name (what an import reports for one it does not carry). */
export const FC_KIND: Record<number, string> = { 1: 'coincident', 2: 'horizontal', 3: 'vertical', 4: 'parallel', 5: 'tangent', 6: 'distance', 7: 'horizontal distance', 8: 'vertical distance', 9: 'angle', 10: 'perpendicular', 11: 'radius', 12: 'equal', 13: 'point on object', 14: 'symmetric', 15: 'internal alignment', 16: 'snell', 17: 'block', 18: 'diameter', 19: 'weight' };
export interface SketchCons { name: string; type: number; first: number; firstPos: number; second: number; secondPos: number; third: number; thirdPos: number; value: number; driving: boolean; /** internal alignment: which control point */ index?: number }

export function readSketch(o: Obj) {
  const geo: SketchGeo[] = [], outer = new Map<number, number>(); // the number FreeCAD gives a curve of another object (from -3) -> its place in `geo`
  const read = (g: Element): SketchGeo => {
    const type = g.getAttribute('type') ?? '';
    const body = Array.from(g.children).find((c) => !['GeoExtensions', 'Construction', 'UID'].includes(c.tagName));
    const a: Record<string, number> = {};
    for (const at of Array.from(body?.attributes ?? [])) a[at.name] = num(at.value);
    // helper geometry: a mark of its own, or (files of 0.19 and later may have only this) the second bit from the right of the geometry's flags
    const mark = g.querySelector('Construction')?.getAttribute('value'), flags = g.querySelector('GeoExtension[geometryModeFlags]')?.getAttribute('geometryModeFlags') ?? '';
    const s: SketchGeo = { type, construction: mark == null ? flags.at(-2) === '1' : mark === '1', a };
    if (type === 'Part::GeomBSplineCurve' && body) {
      const at = (e: Element, k: string, d = 0) => num(e.getAttribute(k), d), poles = Array.from(body.querySelectorAll('Pole'));
      s.nurbs = nurbs(a.Degree, poles.map((e) => [at(e, 'X'), at(e, 'Y')]), poles.map((e) => at(e, 'Weight', 1)), Array.from(body.querySelectorAll('Knot')).map((e) => [at(e, 'Value'), at(e, 'Mult', 1)]), a.IsPeriodic === 1);
    }
    return s;
  };
  for (const g of Array.from(o.props.get('Geometry')?.querySelectorAll('Geometry') ?? [])) geo.push(read(g));
  // curves taken from other objects that count as curves of the profile (the first bit of their flags; the first two are the axes)
  Array.from(o.props.get('ExternalGeo')?.querySelectorAll('Geometry') ?? []).forEach((g, i) => {
    const flags = Array.from(g.querySelectorAll('GeoExtension')).map((e) => e.getAttribute('Flags')).find((f) => f !== null);
    if (i > 1 && num(flags) & 1) { outer.set(-1 - i, geo.length); geo.push({ ...read(g), construction: false, outer: true }); }
  });
  const at = (n: number) => outer.get(n) ?? n, cons: SketchCons[] = Array.from(o.props.get('Constraints')?.querySelectorAll('Constrain') ?? []).map((c) => ({
    name: c.getAttribute('Name') ?? '', type: num(c.getAttribute('Type')), first: at(num(c.getAttribute('First'), -2000)), firstPos: num(c.getAttribute('FirstPos')),
    second: at(num(c.getAttribute('Second'), -2000)), secondPos: num(c.getAttribute('SecondPos')), third: at(num(c.getAttribute('Third'), -2000)), thirdPos: num(c.getAttribute('ThirdPos')), value: num(c.getAttribute('Value')),
    driving: c.getAttribute('IsDriving') !== '0', index: num(c.getAttribute('InternalAlignmentIndex'), -1),
  }));
  return { geo, cons };
}

export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add3 = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const unit = (a: V3): V3 | null => { const n = Math.hypot(...a); return n > 1e-12 ? [a[0] / n, a[1] / n, a[2] / n] : null; };
export const IDENT: Pl = { p: [0, 0, 0], m: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
export const dirBy = (a: Pl, d: V3): V3 => [dot([a.m[0], a.m[1], a.m[2]], d), dot([a.m[3], a.m[4], a.m[5]], d), dot([a.m[6], a.m[7], a.m[8]], d)];
export const ptBy = (a: Pl, q: V3): V3 => add3(dirBy(a, q), a.p);
/** a after b: the map that places with b first and then with a. */
export function mulPl(a: Pl, b: Pl): Pl {
  const c = [0, 1, 2].map((i) => dirBy(a, col(b.m, i)));
  return { p: ptBy(a, b.p), m: [c[0][0], c[1][0], c[2][0], c[0][1], c[1][1], c[2][1], c[0][2], c[1][2], c[2][2]] };
}
export function invPl(a: Pl): Pl {
  const t: Pl = { p: [0, 0, 0], m: [a.m[0], a.m[3], a.m[6], a.m[1], a.m[4], a.m[7], a.m[2], a.m[5], a.m[8]] };
  const q = dirBy(t, a.p);
  return { p: [-q[0], -q[1], -q[2]], m: t.m };
}
/** -1 for a map with a reflection in it (a mirrored object), else 1. */
export const handOf = (a: Pl): 1 | -1 => (dot(cross(col(a.m, 0), col(a.m, 1)), col(a.m, 2)) < 0 ? -1 : 1);
/** The mirror image in the plane through `at` with normal `n`. */
export function mirrorPl(at: V3, n: V3): Pl | null {
  const u = unit(n);
  if (!u) return null;
  const m = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => (i === j ? 1 : 0) - 2 * u[i] * u[j]));
  const k = 2 * dot(at, u);
  return { p: [u[0] * k, u[1] * k, u[2] * k], m };
}
/** Row-major 3x4, as the stored-shape functions take it. */
export const pl12 = (a: Pl): number[] => [a.m[0], a.m[1], a.m[2], a.p[0], a.m[3], a.m[4], a.m[5], a.p[1], a.m[6], a.m[7], a.m[8], a.p[2]];
/** A turn by `deg` about the line through `at` along `dir` (right-handed). */
export function turnPl(at: V3, dir: V3, deg: number): Pl | null {
  const u = unit(dir);
  if (!u) return null;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = u;
  const r: Pl = { p: [0, 0, 0], m: [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c] };
  return { m: r.m, p: add3(at, dirBy(r, at), -1) };
}
export function pVec(o: Obj, k: string): V3 | null {
  const e = first(o.props.get(k));
  if (!e || e.getAttribute('valueX') == null) return null;
  return [num(e.getAttribute('valueX')), num(e.getAttribute('valueY')), num(e.getAttribute('valueZ'))];
}
export const labelOf = (o: Obj): string => first(o.props.get('Label'))?.getAttribute('value') || o.name;
export const shapeFile = (o: Obj, k = 'Shape'): string | undefined => first(o.props.get(k))?.getAttribute('file') || undefined;

/** What a Python object is ("Array", "Clone", "Wire" ...): FreeCAD stores the class it had as its proxy. */
export function pythonKind(o: Obj): string {
  if (o.props.has('ArrayType') && o.props.has('Base')) return 'Array';
  if (o.props.has('Objects') && o.props.has('Scale')) return 'Clone';
  const e = first(o.props.get('Proxy')), raw = e?.getAttribute('value') ?? '';
  let text = raw;
  if (e?.getAttribute('encoded') === 'yes') { try { text = atob(raw); } catch { text = ''; } }
  return (/^\s*"(\w+)"\s*$/.exec(text)?.[1] ?? e?.getAttribute('class') ?? '').replace(/^_/, '');
}
/** What an object is: its type, or 'Array' / 'Clone' / the class of a Python object. */
export const kindOf = (o: Obj): string => (/Python$/.test(o.type) ? pythonKind(o) || o.type : o.type === 'App::Link' ? 'Clone' : o.type);
/** The hollow objects of a Join Connect: what each is cut from, and what is cut out of it; null when one is not a cut. */
export function hollow(objs: Map<string, Obj>, o: Obj): Array<{ o: Obj; base: Obj; tool: Obj }> | null {
  const list = pLinks(o, 'Objects').map((n) => objs.get(n)).map((c) => (c?.type === 'Part::Cut' ? { o: c, base: objs.get(pLink(c, 'Base')), tool: objs.get(pLink(c, 'Tool')) } : null));
  return list.length && list.every((c) => c?.base && c.tool) ? (list as Array<{ o: Obj; base: Obj; tool: Obj }>) : null;
}
