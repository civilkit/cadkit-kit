// Threads and springs: a helix of ours (a circle in a sketch, pitch and height) and the sweep of a profile along it.
import { type Obj, type Pl, type SketchCons, type SketchGeo, type V3, add3, cross, dirBy, dot, handOf, pBool, pNum, pVec, ptBy, unit } from './fcdoc';
import type { Ctx, Feat } from './ctx';
import type { SketchTools } from './fcsketch';

export interface Coil { at: V3; axis: V3; /** where it starts, from the axis */ start: V3; radius: number; left: boolean; /** the property of `o` that holds the radius */ radiusProp?: string }

/** The helix as a feature: its circle square to the axis, and the angle it starts at. The caller sets the sizes. */
export function helixCurve(ctx: Ctx, sketches: SketchTools, o: Obj, c: Coil, name: string, size: Feat): Feat {
  const y = cross(c.axis, c.start), W: Pl = { m: [c.start[0], y[0], c.axis[0], c.start[1], y[1], c.axis[1], c.start[2], y[2], c.axis[2]], p: c.at };
  const geo: SketchGeo[] = [{ type: 'Part::GeomCircle', construction: false, a: { CenterX: 0, CenterY: 0, NormalZ: 1, Radius: c.radius } }], cons: SketchCons[] = [
    { name: '', type: 1, first: 0, firstPos: 3, second: -1, secondPos: 1, third: -2000, thirdPos: 0, value: 0, driving: true },
    { name: c.radiusProp ?? '', type: 11, first: 0, firstPos: 0, second: -2000, secondPos: 0, third: -2000, thirdPos: 0, value: c.radius, driving: true }];
  const s = sketches.draw(W, geo, cons, `${name} circle`, c.radiusProp ? o : undefined), fr = s.frame, back = dot(fr.n, c.axis) < 0;
  const angle = Math.round((Math.atan2(dot(c.start, fr.v), dot(c.start, fr.u)) * 180) / Math.PI * 1e9) / 1e9;
  const f: Feat = { type: 'helix', id: ctx.nextId(), name, sketch: s.sketchId, ...size, ...(angle ? { startAngle: back ? -angle : angle } : {}), ...(c.left ? { leftHand: true } : {}), ...(back ? { reverse: true } : {}) };
  ctx.features.push(f);
  return f;
}

/** Part::Helix in the place ctx.M gives (its own placement included). */
export function partHelix(ctx: Ctx, sketches: SketchTools, o: Obj, name: string): { id: string } | { why: string } {
  if (pNum(o, 'Angle')) return { why: 'a conical helix is not mapped' };
  const pitch = pNum(o, 'Pitch'), height = pNum(o, 'Height'), radius = pNum(o, 'Radius');
  if (!(pitch > 0 && height > 0 && radius > 0)) return { why: 'its helix has no pitch, height or radius' };
  const left = (pNum(o, 'LocalCoord') === 1) !== handOf(ctx.M) < 0;
  const f = helixCurve(ctx, sketches, o, { at: ctx.M.p, axis: unit(dirBy(ctx.M, [0, 0, 1]))!, start: unit(dirBy(ctx.M, [1, 0, 0]))!, radius, left, radiusProp: 'Radius' }, name, { definedBy: 'heightPitch', height, pitch });
  ctx.bind(o, 'Height', f, 'height');
  ctx.bind(o, 'Pitch', f, 'pitch');
  return { id: f.id as string };
}

/** The helix of a PartDesign AdditiveHelix or SubtractiveHelix: `Base` and `Axis` are in the coordinates of the body; it begins at the profile, whose middle is `mid`. */
export function bodyHelix(ctx: Ctx, sketches: SketchTools, o: Obj, mid: V3, name: string): { id: string } | { why: string } {
  const base = pVec(o, 'Base'), dir = pVec(o, 'Axis'), mode = pNum(o, 'Mode');
  if (!base || !dir || !unit(dir)) return { why: 'the axis of the helix is not in the file' };
  if (pNum(o, 'Angle') || pNum(o, 'Growth')) return { why: 'a helix whose radius grows is not mapped' };
  if (mode > 2 || pBool(o, 'Midplane') || pBool(o, 'Outside')) return { why: 'this kind of helix is not mapped' };
  let axis = unit(dirBy(ctx.M, dir))!;
  if (pBool(o, 'Reversed')) axis = [-axis[0], -axis[1], -axis[2]];
  const b = ptBy(ctx.M, base), up = dot(add3(mid, b, -1), axis), at = add3(b, axis, up), out = add3(mid, at, -1), radius = Math.hypot(...out), start = unit(out);
  if (!start || radius < 1e-6) return { why: 'the profile lies on the axis of its helix' };
  const [by, a, p] = ([['heightPitch', 'height', 'pitch'], ['pitchRevs', 'pitch', 'revolutions'], ['heightRevs', 'height', 'revolutions']] as const)[mode];
  const PROP = { height: 'Height', pitch: 'Pitch', revolutions: 'Turns' }, size: Feat = { definedBy: by, [a]: pNum(o, PROP[a]), [p]: pNum(o, PROP[p]) };
  if (!((size[a] as number) > 0 && (size[p] as number) > 0)) return { why: 'the helix has no height or pitch' };
  const f = helixCurve(ctx, sketches, o, { at, axis, start, radius: Math.round(radius * 1e9) / 1e9, left: pBool(o, 'LeftHanded') !== handOf(ctx.M) < 0 }, `${name} path`, size);
  for (const k of [a, p]) ctx.bind(o, PROP[k], f, k);
  return { id: f.id as string };
}
