// A solid spring from the Helix editor: the pure part.
// The helix is the kernel's: p(t) = o + (x cos t + y sin t) r + a k t, t in [0, angle], k = pitch / 2 pi (ck-ops/src/helix.rs); the kit rebuilds `o, a, x, y` from the
// feature and its circle sketch (the session's view of the curve carries only the points). What the kernel accepts as the profile of a sweep along a helix is
// strict: a plane through the axis, or one square to the helix tangent at the start to 5e-5, so the plane is placed from these exact numbers.
// A round wire needs no profile at all: a `pipe` along the helix is the kernel's exact round tube (volume pi r^2 L) and follows every later edit of the helix.
import type { EditOp } from '@ck/session';

export type V3 = [number, number, number];
export interface HelixData { o: V3; a: V3; x: V3; y: V3; k: number; r: number; angle: number }
const add = (u: V3, v: V3): V3 => [u[0] + v[0], u[1] + v[1], u[2] + v[2]];
const mul = (u: V3, s: number): V3 => [u[0] * s, u[1] * s, u[2] * s];
const len = (u: V3): number => Math.hypot(u[0], u[1], u[2]);

/** The point of the helix at its start or its end, and the unit tangent there (the direction of travel from start to end). */
export function helixEnd(h: HelixData, atEnd: boolean): { point: V3; tangent: V3 } {
  const t = atEnd ? h.angle : 0, c = Math.cos(t), s = Math.sin(t);
  const point = add(add(h.o, mul(add(mul(h.x, c), mul(h.y, s)), h.r)), mul(h.a, h.k * t));
  const d = add(mul(add(mul(h.x, -s), mul(h.y, c)), h.r), mul(h.a, h.k));
  const l = len(d) || 1;
  return { point, tangent: mul(d, 1 / l) };
}

/** What the editor needs of a helix feature and the circle it is wound on. */
export interface HelixShape { pitch: number; radius: number; revolutions: number; height: number }
export interface HelixFields { definedBy?: unknown; pitch?: unknown; revolutions?: unknown; height?: unknown }
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
/** Pitch, radius, turns and height from the helix feature's fields (numbers only: an expression field gives null) and the radius of its circle. */
export function helixShape(f: HelixFields, radius: number | null): HelixShape | null {
  const by = String(f.definedBy ?? 'pitchRevs');
  const p = num(f.pitch), n = num(f.revolutions), h = num(f.height);
  if (radius === null || !(radius > 0)) return null;
  if (by === 'heightRevs') return h !== null && n !== null && n > 0 ? { pitch: h / n, radius, revolutions: n, height: h } : null;
  if (by === 'heightPitch') return h !== null && p !== null && p > 0 ? { pitch: p, radius, revolutions: h / p, height: h } : null;
  return p !== null && n !== null && p > 0 ? { pitch: p, radius, revolutions: n, height: p * n } : null;
}

const nice = (v: number): number => { const m = 10 ** Math.floor(Math.log10(v)) / 100; return Math.max(m, Math.round(v / m) * m); };
/** About 40 percent of the pitch, never more than the helix radius (so a wide pitch does not give a fat wire on a thin coil). */
export function defaultWireDiameter(pitch: number, radius: number): number {
  return nice(Math.min(0.4 * pitch, radius));
}
export type WireWarning = 'touch' | 'radius';
/** The wire would touch the next coil (diameter at least the pitch), or is thicker than the helix radius. */
export function wireWarnings(diameter: number, pitch: number, radius: number): WireWarning[] {
  const w: WireWarning[] = [];
  if (diameter >= pitch) w.push('touch');
  if (diameter > radius) w.push('radius');
  return w;
}

export interface WireOptions {
  on: boolean;
  profile: 'circle' | 'polygon';
  /** null: the default diameter */ diameter: number | null;
  at: 'start' | 'end';
  result: 'profile' | 'solid';
  body: 'new' | 'join';
}
export const DEFAULT_WIRE: WireOptions = { on: false, profile: 'circle', diameter: null, at: 'end', result: 'solid', body: 'new' };

/** `n` unused feature ids of the form F<number>. */
export function nextIds(features: ReadonlyArray<{ id?: string }>, n: number): string[] {
  let max = 0;
  for (const f of features) { const m = /^F(\d+)$/.exec(f.id ?? ''); if (m) max = Math.max(max, Number(m[1])); }
  return Array.from({ length: n }, (_, i) => 'F' + (max + 1 + i));
}

/** The frame of the sketch the helix is wound on (world vectors) and the centre of its circle in that sketch, with the circle's radius. */
export interface SketchFrame { o: V3; x: V3; y: V3; z: V3 }
const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const dot = (u: V3, v: V3): number => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const unit = (u: V3): V3 => mul(u, 1 / (len(u) || 1));

export interface HelixFeature extends HelixFields { startAngle?: unknown; leftHand?: unknown; reverse?: unknown }
/** The kernel's helix data for a feature: origin = the circle centre, axis = the sketch normal (negated by `reverse`), x = the sketch x turned by the start angle,
 *  y = axis x x (negated for a left hand), k = pitch / 2 pi, angle = 2 pi turns. Null when a field is an expression (not a plain number). */
export function helixData(f: HelixFeature, frame: SketchFrame, centre: [number, number], radius: number): HelixData | null {
  const sh = helixShape(f, radius);
  const s = num(f.startAngle ?? 0);
  if (!sh || s === null) return null;
  const o = add(add(frame.o, mul(frame.x, centre[0])), mul(frame.y, centre[1]));
  const a = f.reverse ? mul(frame.z, -1) : frame.z;
  const sa = (s * Math.PI) / 180;
  const x = add(mul(frame.x, Math.cos(sa)), mul(frame.y, Math.sin(sa)));
  const y0 = cross(a, x);
  return { o, a, x, y: f.leftHand ? mul(y0, -1) : y0, k: sh.pitch / (2 * Math.PI), r: radius, angle: 2 * Math.PI * sh.revolutions };
}

/** A plane square to the helix at one end, through the helix point, as the kernel's `frame` plane: x along the radius, z along the tangent. */
export function normalPlane(h: HelixData, atEnd: boolean): { origin: V3; xDir: V3; yDir: V3 } {
  const { point, tangent } = helixEnd(h, atEnd);
  const t = atEnd ? h.angle : 0;
  const radial = add(mul(h.x, Math.cos(t)), mul(h.y, Math.sin(t)));
  const x = unit(add(radial, mul(tangent, -dot(radial, tangent))));
  return { origin: point, xDir: x, yDir: cross(tangent, x) };   // z = x x y = tangent
}

/** Ops for the wire. Round and solid: one `pipe` along the helix (no profile sketch). Otherwise a plane square to the helix at the chosen end and the profile sketch on it
 *  (a circle, or a hexagon to reshape), and for a solid the sweep along the helix. */
export function wireOps(o: WireOptions, helixId: string, diameter: number, plane: { origin: V3; xDir: V3; yDir: V3 } | null, ids: { plane: string; sketch: string; sweep: string }, names: { plane: string; sketch: string; sweep: string }): EditOp[] {
  const body = o.body === 'new' ? 'newBody' : 'add';
  if (o.result === 'solid' && o.profile === 'circle') {
    return [{ op: 'add', feature: { type: 'pipe', id: ids.sweep, name: names.sweep, op: body, path: { kind: 'curve', id: helixId }, radius: diameter / 2 } } as EditOp];
  }
  if (!plane) return [];
  const r = diameter / 2;
  const sk = o.profile === 'circle'
    ? { points: [{ id: 'p1', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r }], constraints: [{ id: 'k1', type: 'diameter', refs: ['e1'], value: diameter }] }
    : {
      points: Array.from({ length: 6 }, (_, i) => ({ id: 'p' + (i + 1), x: +(r * Math.cos((i * Math.PI) / 3)).toPrecision(12), y: +(r * Math.sin((i * Math.PI) / 3)).toPrecision(12) })),
      entities: Array.from({ length: 6 }, (_, i) => ({ type: 'line', id: 'e' + (i + 1), p1: 'p' + (i + 1), p2: 'p' + (((i + 1) % 6) + 1) })),
      constraints: [] as unknown[],
    };
  const ops: EditOp[] = [
    { op: 'add', feature: { type: 'plane', id: ids.plane, name: names.plane, mode: 'frame', origin: plane.origin, xDir: plane.xDir, yDir: plane.yDir } } as EditOp,
    { op: 'add', feature: { type: 'sketch', id: ids.sketch, name: names.sketch, plane: { kind: 'feature', id: ids.plane }, ...sk } } as EditOp,
  ];
  if (o.result === 'solid') ops.push({ op: 'add', feature: { type: 'sweep', id: ids.sweep, name: names.sweep, op: body, sketch: ids.sketch, path: { kind: 'curve', id: helixId } } } as EditOp);
  return ops;
}
