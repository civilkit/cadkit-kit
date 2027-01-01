// The lines and planes FreeCAD features refer to (origin axes and planes, sketch axes, datum features, faces), in the part's coordinates,
// and the reference of ours that stands for each.
import { type Pl, type V3, AXIS_OF_ORIGIN, EPS, PLANE_OF_ORIGIN, STD, axisLetter, col, cross, dirBy, dot, mulPl, placement, ptBy, readSketch, unit } from './fcdoc';
import type { Ctx, Feat } from './ctx';

export interface Line { at: V3; dir: V3 }
type Link = { obj: string; sub: string };

export function placesOf(ctx: Ctx) {
  const { objs, features, nextId } = ctx;
  const placed = (name: string): Pl => mulPl(ctx.M, placement(objs.get(name)!));

  /** The line a link names, or null when it is not one of the kinds that are read. */
  function axisOf({ obj, sub }: Link): Line | null {
    const g = AXIS_OF_ORIGIN.get(obj) ?? AXIS_OF_ORIGIN.get(sub);
    if (g) return { at: ctx.M.p, dir: dirBy(ctx.M, g) };
    const o = objs.get(obj);
    if (!o) return null;
    if (o.type === 'PartDesign::Line' || o.type === 'Part::DatumLine') { const W = placed(obj); return { at: W.p, dir: col(W.m, 2) }; }
    if (o.type !== 'Sketcher::SketchObject' && !(/2DObject/.test(o.type) && !/\d$/.test(sub))) return null;
    const W = placed(obj);
    if (sub === 'H_Axis' || sub === 'V_Axis' || sub === 'N_Axis' || sub === '') return { at: W.p, dir: col(W.m, sub === 'H_Axis' ? 0 : sub === 'V_Axis' ? 1 : 2) };
    const m = /^(Axis|Edge)(\d+)$/.exec(sub);
    if (!m) return null;
    const { geo } = readSketch(o);
    const line = m[1] === 'Axis' ? geo.filter((q) => q.construction && q.type === 'Part::GeomLineSegment')[Number(m[2])] : geo.filter((q) => !q.construction && q.type !== 'Part::GeomPoint')[Number(m[2]) - 1];
    if (!line || line.type !== 'Part::GeomLineSegment') return null;
    const A = line.a, dir = unit(dirBy(W, [A.EndX - A.StartX, A.EndY - A.StartY, 0]));
    return dir && { at: ptBy(W, [A.StartX, A.StartY, 0]), dir };
  }

  /** Our reference for a line: a world axis when it is one (`sign` -1 when it runs the other way), else its point and direction. */
  function axisRefOf(at: V3, dir: V3, directionOnly: boolean): { ref: Feat; sign: 1 | -1 } {
    const L = axisLetter(dir);
    if (L && (directionOnly || Math.hypot(...cross(at, dir)) < EPS)) return { ref: { kind: 'axis', axis: L.axis }, sign: L.sign };
    return { ref: directionOnly ? { kind: 'vector', dir: [...dir] } : { kind: 'axis', point: [...at], dir: [...dir] }, sign: 1 };
  }

  /** The plane a mirror names: a point in it and its normal. */
  function mirrorPlane({ obj, sub }: Link): { at: V3; n: V3 } | null {
    const std = PLANE_OF_ORIGIN.get(obj) ?? PLANE_OF_ORIGIN.get(sub);
    if (std) return { at: ctx.M.p, n: dirBy(ctx.M, STD[std].n) };
    const o = objs.get(obj);
    if (!o) return null;
    if (o.type === 'Sketcher::SketchObject') {
      // a sketch axis: the plane through that line that contains the sketch normal; no name: the sketch's own plane
      const W = placed(obj);
      if (sub === '' || sub === 'N_Axis') return { at: W.p, n: col(W.m, 2) };
      const line = axisOf({ obj, sub }), n = line && unit(cross(line.dir, col(W.m, 2)));
      return n && { at: line!.at, n };
    }
    if (/^(PartDesign::Plane|Part::DatumPlane|Part::Plane)$/.test(o.type)) { const W = placed(obj); return { at: W.p, n: col(W.m, 2) }; }
    if (/^Face\d+$/.test(sub)) { const f = ctx.planarFaces(obj, obj, [sub]); return f && { at: f[0].at, n: f[0].normal }; }
    return null;
  }

  /** A reference to the plane through `at` with normal `n`: a standard plane, or a plane feature added to the tree. */
  function planeAt(at: V3, n: V3): Feat {
    const L = axisLetter(n);
    if (L) {
      const id = L.axis === 'z' ? 'front' : L.axis === 'y' ? 'top' : 'right', off = dot(at, STD[id].n);
      if (Math.abs(off) < EPS) return { kind: 'std', id };
      const pid = nextId();
      features.push({ type: 'plane', id: pid, mode: 'offset', base: { kind: 'std', id }, offset: off });
      return { kind: 'feature', id: pid };
    }
    const u = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n))!, v = cross(n, u), pid = nextId();
    features.push({ type: 'plane', id: pid, mode: 'frame', origin: [...at], xDir: [...u], yDir: [...v] });
    return { kind: 'feature', id: pid };
  }

  return { axisOf, axisRefOf, mirrorPlane, planeAt };
}
export type Places = ReturnType<typeof placesOf>;
