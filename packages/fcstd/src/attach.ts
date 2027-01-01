// A sketch that stands on a face follows that face when a size changes. FreeCAD writes what it is attached to and the place that came out;
// here the face is found (through datum planes and other sketches it stands on), and the sketch, drawn on a fixed plane first, is written in
// the frame the kernel gives a sketch on that face. What cannot follow stays where it is, and says so (warning `fixedPlane`).
import { type Obj, type V3, add3, cross, dot, objectLinks, pNum, unit } from './fcdoc';
import type { Feat } from './ctx';
import type { FaceFrame } from './import';

export const NEAR = 1e-5;
/** A sketch that is to follow a face: where it lies now, the object whose face it is, the face as the file has it, and the plane feature that is only its own. */
export interface Stand {
  sketch: string; obj: string; sub: string;
  fr: { o: V3; u: V3; v: V3; z: V3; n: V3; flipSame: boolean; offset?: { expr: string; stored: number } };
  normal: V3; at: V3; rim: V3[]; plane: string;
}
export type Support = { obj: string; sub: string } | { fixed: true } | { why: string };

/** What `o` (a sketch or a datum plane) stands on in the end: a face, nothing that moves (`fixed`: an origin plane, or no attachment), or why that cannot be told. */
export function supportOf(objs: Map<string, Obj>, o: Obj, deep = 0): Support {
  const link = objectLinks(o, 'AttachmentSupport', 'Support')[0];
  if (!link) return { fixed: true };
  const s = objs.get(link.obj), mode = pNum(o, 'MapMode', 5); // before 0.17 a sketch on a face had no mode
  if (!s) return { why: `what it is attached to (${link.obj}) is not in the file` };
  if (mode === 0 && o.props.has('MapMode')) return { fixed: true };
  if (/^App::(Plane|Line|Point|Origin)/.test(s.type)) return { fixed: true };
  if (deep > 8) return { fixed: true }; // attached to itself: FreeCAD does not move it either
  if (/^(Sketcher::SketchObject|PartDesign::Plane|Part::DatumPlane)$/.test(s.type)) return supportOf(objs, s, deep + 1);
  if (/ShapeBinder$/.test(s.type)) { // a copy of one face, or of curves of one sketch: what it was copied from
    const from = objectLinks(s, 'Support'), t = objs.get(from[0]?.obj ?? '');
    if (mode === 5 && t && from.length === 1 && /^Face\d+$/.test(from[0].sub) && /^(Face1)?$/.test(link.sub)) return { obj: t.name, sub: from[0].sub };
    if (mode === 5 && t?.type === 'Sketcher::SketchObject' && from.every((l) => l.obj === t.name && !/^Vertex/.test(l.sub))) return supportOf(objs, t, deep + 1);
    return { why: `it is attached to ${s.name}, a shape binder` };
  }
  if (mode !== 5) return { why: `it is attached to ${s.name} in another way than flat on a face` };
  if (!/^Face\d+$/.test(link.sub)) return { why: `it is attached to ${s.name} without a face` };
  return { obj: s.name, sub: link.sub };
}

/** The frame the kernel gives a sketch on the plane with this normal through this point (book, planes: "Frame of a face"). */
export function faceFrame(normal: V3, at: V3): FaceFrame & { x: V3; y: V3; z: V3; o: V3 } {
  const z = unit(normal)!, d = dot(at, z), x = Math.abs(z[1]) > 0.99 ? unit(add3([1, 0, 0], z, -z[0]))! : unit(cross([0, 1, 0], z))!;
  return { o: [z[0] * d, z[1] * d, z[2] * d], x, y: cross(z, x), z };
}

type Row = Record<string, unknown>;
interface From { o: V3; u: V3; v: V3; z: V3 }
interface SketchFeat { points: Array<{ id: string; x: number; y: number }>; entities: Row[]; constraints: Row[]; plane: unknown }
/** How the axes of the new frame lie to those the sketch was drawn on: the same or turned over, a quarter turn, or neither (then what is level does not stay level). */
export function axesOf(fr: From, to: { x: V3 }): 'same' | 'quarter' | null { const a = Math.abs(dot(fr.u, to.x)); return a > 1 - 1e-9 ? 'same' : a < 1e-9 ? 'quarter' : null; }

/** Write the sketch in another frame of the same plane. False when its level and upright constraints would no longer hold there. */
export function rewrite(s: SketchFeat, fr: From, to: { o: V3; x: V3; y: V3; z: V3 }): boolean {
  const how = axesOf(fr, to), list = s.constraints ?? [];
  if (!how && list.some((c) => /^(horizontal|vertical|hdist|vdist)$/.test(c.type as string))) return false;
  for (const p of s.points) { const d = add3(add3(add3(fr.o, fr.u, p.x), fr.v, p.y), to.o, -1), t = (v: number) => (Math.abs(v - Math.round(v * 1e8) / 1e8) < 1e-12 * Math.max(1, Math.abs(v)) + 1e-14 ? Math.round(v * 1e8) / 1e8 + 0 : v); p.x = t(dot(d, to.x)); p.y = t(dot(d, to.y)); }
  const over = dot(to.z, fr.z) < 0, at = new Map(s.points.map((p) => [p.id, p])), OTHER: Record<string, string> = { horizontal: 'vertical', vertical: 'horizontal', hdist: 'vdist', vdist: 'hdist' };
  if (over) for (const e of s.entities) if (e.type === 'arc') [e.p1, e.p2] = [e.p2, e.p1]; // ours run counter-clockwise
  for (const c of list) {
    if (how === 'quarter' && OTHER[c.type as string]) c.type = OTHER[c.type as string];
    if (c.type === 'hdist' || c.type === 'vdist') { const k = c.type === 'hdist' ? 'x' : 'y', [a, b] = c.refs as string[]; if (at.get(a)![k] > at.get(b)![k]) c.refs = [b, a]; }
    if (c.type === 'angle' && over) { c.refs = [...(c.refs as string[])].reverse(); [c.s1, c.s2] = [c.s2, c.s1]; }
  }
  return true;
}

/** Features that say a direction against the normal of their sketch turn it when that normal does. */
export function turnUsers(features: Iterable<Feat>, sketch: string): void {
  for (const x of features) if (x.sketch === sketch && /^(extrude|revolve|hole)$/.test(x.type as string) && !/^(mid|throughBoth)$/.test((x.end as string) ?? '') && !(x.type === 'revolve' && x.angle === 360)) { if (x.flip) delete x.flip; else x.flip = true; }
}
