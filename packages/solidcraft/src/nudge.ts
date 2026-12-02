// Cylinders whose side only touches a flat face of the body they are joined to or cut from (along a line), and the part of the
// tree that builds one body: what the importer needs to move such a cylinder 0.01 mm off the face when the kernel's boolean fails on
// that contact (see `importOne`). Works on the converted features (our Y-up world).
import { planeFrame } from './follow';

type Rec = Record<string, any>;
type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 | null => { const l = Math.hypot(...a); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : null; };

/** How far a cylinder is moved off a face it only touches (mm). */
export const NUDGE = 0.01;

/** A cylinder (an extrude of one circle) whose side is tangent to flat faces of a body it joins or cuts: `n . x = d` is each face's plane. */
export interface Tangent { extrude: string; body: string; axisPoint: V3; dir: V3; radius: number; planes: Array<{ n: V3; d: number }> }

/**
 * The bodies a body ends up in: itself when no combine uses it as a tool, else, through every combine that does, the bodies its targets end up
 * in, to any depth (B into A into C ends in C). A ring of combines (A into B into A) stops where it comes back.
 */
export function finalBodies(features: readonly Rec[]): (b: string) => string[] {
  const into = new Map<string, string[]>();
  for (const f of features) if (f.type === 'combine' && typeof f.target?.body === 'string') for (const t of f.tools ?? []) if (typeof t?.body === 'string' && t.body !== f.target.body) into.set(t.body, [...(into.get(t.body) ?? []), f.target.body]);
  const ends = (b: string, seen: Set<string>): string[] => {
    const next = (into.get(b) ?? []).filter((x) => !seen.has(x));
    if (!next.length) return [b];
    return [...new Set(next.flatMap((x) => ends(x, new Set([...seen, x]))))];
  };
  return (b) => ends(b, new Set([b]));
}

const sketchOf = (features: readonly Rec[], id: unknown) => features.find((q) => q.type === 'sketch' && q.id === id);
const pointOf = (sk: Rec, id: unknown): [number, number] | null => { const p = (sk.points as Rec[]).find((q) => q.id === id); return p ? [Number(p.x), Number(p.y)] : null; };

/** A flat face: its plane `n . x = d` and whether a point of that plane lies on the face. */
/** `kind`: an extrude's cap, the side of one of its straight edges, or the flat ring a revolve sweeps. */
export type FaceKind = 'cap' | 'side' | 'ring';
type Face = { n: V3; d: number; kind: FaceKind; contains: (p: V3) => boolean };

/** Whether a point of a sketch's plane (in sketch coordinates) is inside the regions its curves bound (even-odd over every drawn curve); true when a curve cannot be read. */
function insideSketch(sk: Rec, q: [number, number]): boolean {
  let odd = false;
  const seg = (a: [number, number], b: [number, number]) => { if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < a[0] + ((q[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) odd = !odd; };
  for (const e of sk.entities as Rec[]) {
    if (e.construction) continue;
    if (e.type === 'line') { const a = pointOf(sk, e.p1), b = pointOf(sk, e.p2); if (!a || !b) return true; seg(a, b); }
    else if (e.type === 'circle') { const c = pointOf(sk, e.c); if (!c) return true; if (Math.hypot(q[0] - c[0], q[1] - c[1]) < Number(e.r)) odd = !odd; }
    else if (e.type === 'arc') {
      const c = pointOf(sk, e.c), a = pointOf(sk, e.p1), b = pointOf(sk, e.p2);
      if (!c || !a || !b) return true;
      const r = Math.hypot(a[0] - c[0], a[1] - c[1]), a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
      let sw = Math.atan2(b[1] - c[1], b[0] - c[0]) - a0;
      while (sw <= 1e-12) sw += 2 * Math.PI;
      let prev = a;
      for (let i = 1; i <= 48; i++) { const t = a0 + (sw * i) / 48, cur: [number, number] = i === 48 ? b : [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]; seg(prev, cur); prev = cur; }
    } else if (e.type !== 'text') return true;
  }
  return odd;
}

/** The flat faces each feature that builds a named body makes: an extrude's caps and the sides of its straight edges, a revolve's faces square to its axis. */
function planesOf(f: Rec, features: readonly Rec[], value: (x: unknown) => number | null): Face[] {
  const sk = sketchOf(features, f.sketch);
  const fr = sk && planeFrame(sk.plane, features);
  if (!sk || !fr) return [];
  const world = (x: number, y: number): V3 => [0, 1, 2].map((k) => fr.o[k] + x * fr.x[k] + y * fr.y[k]) as V3;
  const out: Face[] = [];
  const local = (p: V3): [number, number] => { const w: V3 = [p[0] - fr.o[0], p[1] - fr.o[1], p[2] - fr.o[2]]; return [dot(w, fr.x), dot(w, fr.y)]; };
  const lines = (sk.entities as Rec[]).filter((e) => e.type === 'line' && !e.construction).map((e) => [pointOf(sk, e.p1), pointOf(sk, e.p2)]).filter((l): l is [[number, number], [number, number]] => !!l[0] && !!l[1]);
  if (f.type === 'extrude') {
    const z = fr.z, o0 = dot(z, fr.o);
    const depth = value(f.depth);
    const dist = depth === null ? null : f.end === 'mid' ? [-depth / 2, depth / 2] : [0, f.flip ? -depth : depth];
    if (dist) for (const t of dist) out.push({ n: z, d: o0 + t, kind: 'cap', contains: (p) => insideSketch(sk, local(p)) });
    for (const [a, b] of lines) {
      const pa = world(...a), pb = world(...b), ab: V3 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], n = unit(cross(ab, z)), l2 = dot(ab, ab);
      // on the side face: between the line's ends, and between the caps (when the depth is known)
      if (n) out.push({ n, d: dot(n, pa), kind: 'side', contains: (p) => { const w: V3 = [p[0] - pa[0], p[1] - pa[1], p[2] - pa[2]], u = dot(w, ab) / l2, h = dot(w, z); return u > 0 && u < 1 && (!dist || (h > Math.min(...dist) && h < Math.max(...dist))); } });
    }
  } else if (f.type === 'revolve') {
    const ax = (sk.entities as Rec[]).find((e) => e.id === f.axis);
    const a = ax && pointOf(sk, ax.p1), b = ax && pointOf(sk, ax.p2);
    if (!a || !b) return [];
    const pa = world(...a), pb = world(...b), n = unit([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]);
    if (!n) return [];
    const radial = (x: V3) => { const w: V3 = [x[0] - pa[0], x[1] - pa[1], x[2] - pa[2]], t = dot(w, n); return Math.hypot(w[0] - t * n[0], w[1] - t * n[1], w[2] - t * n[2]); };
    for (const [p, q] of lines) {
      const wp = world(...p), wq = world(...q);
      // a line square to the axis sweeps a flat ring, between the distances of its ends from the axis
      if (Math.abs(dot(n, wp) - dot(n, wq)) < 1e-9) { const r0 = Math.min(radial(wp), radial(wq)), r1 = Math.max(radial(wp), radial(wq)); out.push({ n, d: dot(n, wp), kind: 'ring', contains: (x) => { const r = radial(x); return r > r0 && r < r1; } }); }
    }
  }
  return out;
}

/**
 * The cylinders whose side touches, along a line, a flat face made by another feature of a body they end up in. `value` reads a number field
 * that may be an expression (`=d12`); without it only plain numbers are read.
 */
export function tangentCylinders(features: readonly Rec[], value: (x: unknown) => number | null = (x) => (typeof x === 'number' ? x : null), kinds: readonly FaceKind[] = ['cap', 'side', 'ring']): Tangent[] {
  const final = finalBodies(features);
  const planes = new Map<string, Array<Face & { from: string }>>();
  for (const f of features) {
    if ((f.type !== 'extrude' && f.type !== 'revolve') || typeof f.body !== 'string') continue;
    for (const b of final(f.body)) for (const p of planesOf(f, features, value)) (planes.get(b) ?? planes.set(b, []).get(b)!).push({ ...p, from: f.id });
  }
  const out: Tangent[] = [];
  for (const f of features) {
    if (f.type !== 'extrude' || typeof f.body !== 'string') continue;
    const sk = sketchOf(features, f.sketch);
    const ents = (sk?.entities ?? []) as Rec[];
    if (!sk || ents.length !== 1 || ents[0].type !== 'circle') continue;
    const fr = planeFrame(sk.plane, features), c = pointOf(sk, ents[0].c), r = Number(ents[0].r);
    if (!fr || !c || !(r > 0)) continue;
    const axisPoint = [0, 1, 2].map((k) => fr.o[k] + c[0] * fr.x[k] + c[1] * fr.y[k]) as V3;
    const depth = value(f.depth);
    const span = depth === null ? null : f.end === 'mid' ? [-depth / 2, depth / 2] : [0, f.flip ? -depth : depth];
    // the line along which the side would touch the plane: a few points of it must lie on the face itself (a plane alone reaches everywhere)
    const touches = (p: Face) => {
      if (!span) return true;
      const s = Math.sign(dot(p.n, axisPoint) - p.d) || 1;
      return [0.1, 0.3, 0.5, 0.7, 0.9].some((u) => { const t = span[0] + u * (span[1] - span[0]); return p.contains([0, 1, 2].map((k) => axisPoint[k] + t * fr.z[k] - s * r * p.n[k]) as V3); });
    };
    for (const b of final(f.body)) {
      const hits = (planes.get(b) ?? []).filter((p) => p.from !== f.id && kinds.includes(p.kind) && Math.abs(dot(fr.z, p.n)) < 1e-9 && Math.abs(Math.abs(dot(p.n, axisPoint) - p.d) - r) < 1e-6 && touches(p));
      if (hits.length) { out.push({ extrude: f.id, body: f.body, axisPoint, dir: fr.z, radius: r, planes: hits.map(({ n, d }) => ({ n, d })) }); break; }
    }
  }
  return out;
}

/**
 * The move that takes a tangent cylinder `NUDGE` off one of its faces, to the side of its own axis: the face through `at` (where the kernel's
 * boolean failed) when given, else the first. A cylinder that touches faces on both sides is then 0.01 mm into the other one.
 */
export function nudgeOf(t: Tangent, at?: number[]): V3 {
  const p = at ? [...t.planes].sort((a, b) => Math.abs(dot(a.n, at as V3) - a.d) - Math.abs(dot(b.n, at as V3) - b.d))[0] : t.planes[0];
  const s = Math.sign(dot(p.n, t.axisPoint) - p.d) || 1;
  return p.n.map((x) => x * s * NUDGE) as V3;
}

/** The features that build body `body` (and the tool bodies combined into it), with what they refer to, in their order. */
export function closureOf(features: readonly Rec[], body: string): Rec[] {
  const rel = new Set([body]);
  const keep = new Set<string>();
  for (let i = features.length - 1; i >= 0; i--) {
    const f = features[i];
    const names = (v: unknown): string[] => (Array.isArray(v) ? v.map((x: Rec) => x?.body).filter((x): x is string => typeof x === 'string') : []);
    if (f.type === 'combine' && rel.has(f.target?.body)) { keep.add(f.id); for (const t of names(f.tools)) rel.add(t); continue; }
    if (f.type === 'moveBody' && (names(f.bodies).some((b) => rel.has(b)) || (f.copy && rel.has(f.body)))) { keep.add(f.id); for (const b of names(f.bodies)) rel.add(b); continue; }
    if (f.type === 'deleteBody' && names(f.bodies).some((b) => rel.has(b))) { keep.add(f.id); continue; }
    if (typeof f.body === 'string' && rel.has(f.body) && f.type !== 'moveBody') keep.add(f.id);
  }
  // what the kept features refer to (sketches, planes, paths, seeds), and features that act on faces of kept ones (a fillet of `F3.S.e1`)
  const ids = new Set(features.map((f) => f.id as string));
  const refs = (v: unknown, out: Set<string>): void => {
    if (typeof v === 'string') { const m = /^(F\d+)(?:[.@~]|$)/.exec(v); if (m && ids.has(m[1])) out.add(m[1]); }
    else if (Array.isArray(v)) v.forEach((x) => refs(x, out));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'original') refs(x, out);
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const f of features) {
      const r = new Set<string>();
      for (const [k, x] of Object.entries(f)) if (k !== 'id') refs(x, r);
      if (keep.has(f.id)) { for (const x of r) if (!keep.has(x)) { keep.add(x); changed = true; } }
      else if (['fillet', 'chamfer', 'shell', 'moveFace', 'hole'].includes(f.type) && [...r].some((x) => keep.has(x))) { keep.add(f.id); changed = true; }
    }
  }
  return features.filter((f) => keep.has(f.id));
}
