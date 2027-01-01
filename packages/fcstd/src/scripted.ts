// Python objects whose parameters are read here: copies along a path, pipes of the building workbench, shapes joined with their insides open.
// Read from the files themselves and from what the public documentation says the properties mean.
import { type Obj, type Pl, type SketchCons, type SketchGeo, type V3, add3, cross, pLink, pNum, ptBy, shapeFile, unit } from './fcdoc';
import { type Ctx, storedEdges } from './ctx';

const NEAR = 1e-5;

/** Where the copies of `Base` stand against it (Draft PathArray with `Align` off: they are moved, not turned), read from the stored shape; null when they are turned. */
export function shiftsOf(ctx: Ctx, o: Obj): V3[] | null {
  const b = ctx.objs.get(pLink(o, 'Base')), edges = (q: Obj | undefined) => { const f = q ? shapeFile(q) : undefined, t = f ? ctx.brp(f) : undefined; return t ? storedEdges(t).map((e) => e.at) : []; };
  const all = edges(o), one = edges(b), n = all.length / one.length;
  if (!one.length || !Number.isInteger(n) || n < 1 || n > 60) return null;
  const out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const t = add3(all[i * one.length], one[0], -1);
    if (one.some((p, j) => Math.hypot(...add3(add3(p, t), all[i * one.length + j], -1)) > NEAR)) return null;
    out.push(t);
  }
  return out;
}

const NONE = -2000;
const con = (type: number, first: number, firstPos: number, second = NONE, secondPos = 0, value = 0, name = ''): SketchCons => ({ name, type, first, firstPos, second, secondPos, third: NONE, thirdPos: 0, value, driving: true });
const seg = (a: [number, number], b: [number, number], construction = false): SketchGeo => ({ type: 'Part::GeomLineSegment', construction, a: { StartX: a[0], StartY: a[1], EndX: b[0], EndY: b[1] } });
const arc = (c: [number, number], r: number, from: number, to: number): SketchGeo => ({ type: 'Part::GeomArcOfCircle', construction: false, a: { CenterX: c[0], CenterY: c[1], NormalZ: 1, Radius: r, StartAngle: from, EndAngle: to } });

/** A round section, hollow when `inner` is above 0, square to a path at its start; the names are those of the properties the diameters show. */
export interface Ring { d: number; dName: string; inner: number; iName: string }
export function ringSection(ring: Ring, start: { from: V3; to: V3 } | null): { W: Pl; geo: SketchGeo[]; cons: SketchCons[] } | null {
  const z = start && unit(add3(start.to, start.from, -1));
  if (!z || !(ring.d > 0) || ring.inner >= ring.d) return null;
  // (an odd turn about the path, so that it gets a plane of its own with its middle at the origin)
  const w = unit(cross(Math.abs(z[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], z))!, x = unit(add3(w, cross(z, w), 0.5))!, y = cross(z, x), all = ring.inner > 0 ? [ring.d, ring.inner] : [ring.d];
  return {
    W: { p: start.from, m: [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]] },
    geo: all.map((d) => ({ type: 'Part::GeomCircle', construction: false, a: { CenterX: 0, CenterY: 0, NormalZ: 1, Radius: d / 2 } })),
    cons: all.flatMap((d, i) => [con(1, i, 3, -1, 1), con(18, i, 0, NONE, 0, d, i ? ring.iName : ring.dName)]),
  };
}

/** The path and the section of the bent parts of the piping workbench, on the object's own frame; null when it is not one, or its numbers do not make one. */
export function bent(kind: string, o: Obj): { geo: SketchGeo[]; cons: SketchCons[]; ring: Ring } | null {
  if (kind === 'Elbow') { // its own point is where the axes of the two ends cross, halfway between them
    const R = pNum(o, 'BendRadius'), a = (pNum(o, 'BendAngle') * Math.PI) / 180, d = pNum(o, 'OD'), inner = d - 2 * pNum(o, 'thk');
    if (!(R > d / 2) || !(a > 1e-3 && a < Math.PI - 1e-3) || !(inner >= 0)) return null;
    const c = R / Math.cos(a / 2) / Math.SQRT2, on = (t: number): [number, number] => [c + R * Math.cos(t), c + R * Math.sin(t)], s = (5 * Math.PI) / 4 - a / 2, e = s + a;
    return {
      geo: [arc([c, c], R, s, e), seg([0, 0], on(s), true), seg([0, 0], on(e), true), seg([0, 0], [c, c], true)],
      cons: [con(1, 1, 1, -1, 1), con(1, 2, 1, -1, 1), con(1, 3, 1, -1, 1), con(1, 1, 2, 0, 1), con(1, 2, 2, 0, 2), con(1, 3, 2, 0, 3), con(5, 1, 0, 0, 0), con(5, 2, 0, 0, 0),
        con(9, 3, 1, NONE, 0, Math.PI / 4), con(9, 1, 1, 2, 2, a, 'BendAngle'), con(11, 0, 0, NONE, 0, R, 'BendRadius')],
      ring: { d, dName: 'OD', inner, iName: Math.abs(pNum(o, 'ID') - inner) < 1e-9 ? 'ID' : '' },
    };
  }
  if (kind === 'Ubolt') { // a round bar: two legs and a half circle about its own point
    const C = pNum(o, 'C'), H = pNum(o, 'H'), d = pNum(o, 'd'), r = C / 2;
    if (!(r > d / 2) || !(H > r)) return null;
    return {
      geo: [seg([r, r - H], [r, 0]), arc([0, 0], r, 0, Math.PI), seg([-r, 0], [-r, r - H]), seg([0, 0], [0, r], true)],
      cons: [con(1, 1, 3, -1, 1), con(1, 0, 2, 1, 1), con(1, 2, 1, 1, 2), con(5, 0, 0, 1, 0), con(5, 2, 0, 1, 0), con(3, 0, 0), con(3, 2, 0), con(2, 0, 1, 2, 2),
        con(1, 3, 1, -1, 1), con(3, 3, 0), con(13, 3, 2, 1, 0), con(18, 1, 0, NONE, 0, C, 'C'), con(8, 0, 1, 3, 2, H, 'H')],
      ring: { d, dName: 'd', inner: 0, iName: '' },
    };
  }
  return null;
}

/** The section of an Arch pipe without a profile of its own. */
export const pipeRing = (o: Obj): Ring | null => (pLink(o, 'Profile') || pNum(o, 'OffsetStart') || pNum(o, 'OffsetEnd') ? null : { d: pNum(o, 'Diameter'), dName: 'Diameter', inner: pNum(o, 'WallThickness') > 0 ? pNum(o, 'Diameter') - 2 * pNum(o, 'WallThickness') : 0, iName: '' });

export const movedBy = (M: Pl, t: V3): Pl => ({ p: add3(M.p, add3(ptBy(M, t), ptBy(M, [0, 0, 0]), -1)), m: M.m });
