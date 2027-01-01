// The profile of an object that is not a sketch: a Draft wire, rectangle or text, a flat face, a face of another feature. The curves come from
// its stored shape; a rectangle or a circle that FreeCAD keeps as sizes gets them as dimensions.
import { type Obj, type Pl, type SketchCons, type SketchGeo, type V3, add3, col, cross, dirBy, dot, first, invPl, labelOf, mulPl, pLink, pLinks, pNum, placement, ptBy, shapeFile, unit } from './fcdoc';
import { type OutlineEdge, brepFaces, brepOutline, brepPicked } from './brep';
import type { Ctx } from './ctx';
import type { SketchOut, SketchTools } from './fcsketch';
import { nurbs, piece, rangeOf } from './nurbs';

const FLAT = 1e-5;
const cons = (type: number, first: number, value = 0, name = ''): SketchCons => ({ name, type, first, firstPos: 0, second: -2000, secondPos: 0, third: -2000, thirdPos: 0, value, driving: true });

/** The curve in the frame `inv` leads to, as FreeCAD would write it in a sketch; null when it does not lie in the plane. */
function flat(e: OutlineEdge, inv: Pl): SketchGeo | null {
  const m = e.place, W: Pl = mulPl(inv, { p: [m[3], m[7], m[11]], m: [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]] }), v = e.v;
  const at = (i: number) => ptBy(W, [v[i], v[i + 1], v[i + 2]]), dir = (i: number) => dirBy(W, [v[i], v[i + 1], v[i + 2]]), out = (type: string, a: Record<string, number>): SketchGeo => ({ type: `Part::Geom${type}`, construction: false, a });
  const low = (...q: V3[]) => q.every((x) => Math.abs(x[2]) < FLAT);
  if (e.type === 1) {
    const o = at(0), d = dir(3), a = add3(o, d, e.t0), b = add3(o, d, e.t1);
    return low(a, b) ? out('LineSegment', { StartX: a[0], StartY: a[1], EndX: b[0], EndY: b[1] }) : null;
  }
  if (e.type === 2 || e.type === 3) { // centre, normal, x, y, radius (or two)
    const c = at(0), x = dir(6), y = dir(9), up = x[0] * y[1] - x[1] * y[0], full = Math.abs(e.t1 - e.t0) >= 2 * Math.PI - 1e-9;
    if (!low(c) || Math.abs(Math.abs(up) - 1) > 1e-6) return null;
    const a = { CenterX: c[0], CenterY: c[1], NormalZ: Math.sign(up), AngleXU: up < 0 ? Math.PI - Math.atan2(x[1], x[0]) : Math.atan2(x[1], x[0]), ...(e.type === 2 ? { Radius: v[12] } : { MajorRadius: v[12], MinorRadius: v[13] }), ...(full ? {} : { StartAngle: e.t0, EndAngle: e.t1 }) };
    return out((full ? '' : 'ArcOf') + (e.type === 2 ? 'Circle' : 'Ellipse'), a);
  }
  if (e.type !== 6 && e.type !== 7) return null;
  const bez = e.type === 6, [rat, per, deg, np, nk] = bez ? [v[0], 0, v[1], v[1] + 1, 0] : v, w = 3 + rat, from = bez ? 2 : 5;
  const poles = Array.from({ length: np }, (_, i) => at(from + i * w)), k = from + np * w;
  if (!low(...poles)) return null;
  const knots: Array<[number, number]> = bez ? [[0, deg + 1], [1, deg + 1]] : Array.from({ length: nk }, (_, i) => [v[k + 2 * i], v[k + 2 * i + 1]]);
  const c = nurbs(deg, poles.map((q) => [q[0], q[1]]), rat ? poles.map((_, i) => v[from + i * w + 3]) : null, knots, !!per);
  if (!c) return null;
  const [lo, hi] = rangeOf(c);
  return { ...out('BSplineCurve', {}), nurbs: e.t0 > lo + 1e-9 || e.t1 < hi - 1e-9 ? piece(c, Math.max(lo, e.t0), Math.min(hi, e.t1)) : c };
}

/** The profile `o` (or the elements `sub` of it) as a sketch; `centres`: only the centres of its circles and arcs, for holes. */
export function outlineOf(ctx: Ctx, sketches: SketchTools, who: string, o: Obj, sub: string, centres = false): SketchOut | null {
  const no = (m: string) => { ctx.warn(who, 'profileFace', `its profile ${labelOf(o)}${sub ? `.${sub}` : ''} ${m}`); return null; };
  const file = shapeFile(o), text = file ? ctx.brp(file) : undefined, subs = sub.split(' ').filter(Boolean), n = /^Face(\d+)$/.exec(subs[0]), many = subs.length > 1 || /^Edge/.test(sub);
  if (!text) return no('has no stored shape');
  if (sub && !subs.every((s) => /^(Face|Edge)\d+$/.test(s))) return no('is neither a face nor an edge');
  const faces = brepFaces(text), face = n ? faces[Number(n[1]) - 1] : faces[0], edges = many ? brepPicked(text, subs) : brepOutline(text, n ? Number(n[1]) : undefined);
  if (!edges) return no('has edges without a curve');
  if ((face && face.surface !== 'plane') || (!n && !many && faces.length > 1 && faces.some((f) => !f.normal || !faces[0].normal || Math.abs(Math.abs(dot(f.normal, faces[0].normal)) - 1) > 1e-6))) return no('is not flat');
  if (sub || /ShapeBinder$/.test(o.type)) ctx.warn(who, 'fixedProfile', `its profile is drawn after ${labelOf(o)}${sub ? `.${sub}` : ''} as it is in the file and does not follow a change of it`);
  else {
    const of = [...['Base', 'Tool', 'Source'].map((p) => pLink(o, p)), ...['Shapes', 'Links', 'Objects'].flatMap((p) => pLinks(o, p))].filter((q) => ctx.objs.has(q));
    if (of.length) ctx.warn(who, 'fixedProfile', `its profile is drawn after ${labelOf(o)} as it is in the file; the shapes that was made of (${of.map((q) => labelOf(ctx.objs.get(q)!)).join(', ')}) are not in the history, and it does not follow a change of them`);
  }
  return drawFlat(ctx, sketches, o, `${labelOf(o)}${sub ? ` ${sub}` : ''}`, edges, many && !n ? undefined : face, !sub, no, centres);
}

/** The curves as a sketch on their plane (`face` says which, when it is known); `whole`: they are all of `o`, which may be drawn on its own frame. */
export function drawFlat(ctx: Ctx, sketches: SketchTools, o: Obj, name: string, edges: OutlineEdge[], face: { normal?: V3; at: V3 } | undefined, whole: boolean, no: (m: string) => null, centres = false): SketchOut | null {
  // the frame it was drawn on, or one of our own on its plane
  const own = placement(o), base = { p: [0, 0, 0] as V3, m: own.m };
  const tryOn = (W: Pl) => { const inv = invPl(W), geo = edges.map((e) => flat(e, inv)); return geo.every(Boolean) ? { W, geo: geo as SketchGeo[] } : null; };
  const frameAt = (at: V3, z: V3): Pl => {
    const x = unit([0, 1, 2].map((i) => [1, 0, 0].map((v, j) => v - z[0] * z[j])[i]) as V3) ?? [0, 1, 0], X: V3 = Math.abs(z[0]) > 0.9 ? unit(add3([0, 1, 0], z, -z[1]))! : x, Y = cross(z, X);
    return { p: at, m: [X[0], Y[0], z[0], X[1], Y[1], z[1], X[2], Y[2], z[2]] };
  };
  let hit = whole ? tryOn(own) : null;
  if (!hit) {
    let z = face?.normal ?? null, at = face?.at as V3 | undefined;
    if (!z) { // no face: across the first curve that bends, or two lines
      const world = (e: OutlineEdge, i: number, point: boolean): V3 => { const m = e.place, q = e.v.slice(i, i + 3); return [0, 1, 2].map((r) => m[r * 4] * q[0] + m[r * 4 + 1] * q[1] + m[r * 4 + 2] * q[2] + (point ? m[r * 4 + 3] : 0)) as V3; };
      const round = edges.find((e) => e.type === 2 || e.type === 3), lines = edges.filter((e) => e.type === 1);
      if (round) z = unit(world(round, 3, false));
      else for (const l of lines) z ??= unit(cross(world(lines[0], 3, false), world(l, 3, false)).map((v) => (Math.abs(v) < 1e-6 ? 0 : v)) as V3);
      const p = round ?? lines[0];
      if (p) at = world(p, 0, true);
    }
    if (!z || !at) return no('has no plane');
    z = z.map((v) => (Math.abs(v) < 1e-12 ? 0 : v)) as V3;
    // a plane square to the axes keeps the zero of the part; any other begins at a point of the profile
    const W = frameAt(at, z);
    if (Math.abs(dot(col(base.m, 2), z)) > 1 - 1e-9) { const K = { p: at, m: dot(col(base.m, 2), z) > 0 ? base.m : [base.m[0], -base.m[1], -base.m[2], base.m[3], -base.m[4], -base.m[5], base.m[6], -base.m[7], -base.m[8]] }; hit = tryOn(K); }
    hit ??= tryOn(W);
  }
  if (!hit) return no('has a curve that cannot be drawn in a sketch');
  if (centres) return sketches.centresAt(o.name, sketches.framing(mulPl(ctx.M, hit.W)), hit.geo, name);
  const { geo } = hit, k: SketchCons[] = [], level = (g: SketchGeo) => Math.abs(g.a.StartY - g.a.EndY) < 1e-9, plumb = (g: SketchGeo) => Math.abs(g.a.StartX - g.a.EndX) < 1e-9;
  geo.forEach((g, i) => { if (g.type === 'Part::GeomLineSegment' && geo.length <= 200) { if (level(g)) k.push(cons(2, i)); else if (plumb(g)) k.push(cons(3, i)); } });
  const size = (p: string) => (first(o.props.get(p)) ? pNum(o, p) : 0);
  if (whole && geo.length === 4 && k.length === 4) for (const p of ['Length', 'Height']) {
    const i = geo.findIndex((g) => (p === 'Length' ? level(g) : plumb(g))), a = geo[i].a, l = Math.hypot(a.EndX - a.StartX, a.EndY - a.StartY);
    k.push(cons(6, i, l, Math.abs(size(p) - l) < 1e-9 ? p : ''));
  }
  geo.forEach((g, i) => { if (g.type === 'Part::GeomCircle') k.push(geo.length === 1 && Math.abs(size('Radius') - g.a.Radius) < 1e-9 ? cons(11, i, g.a.Radius, 'Radius') : cons(18, i, 2 * g.a.Radius)); });
  return sketches.draw(mulPl(ctx.M, hit.W), geo, k, name, whole ? o : undefined);
}
