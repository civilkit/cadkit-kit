// The skeleton of a frame as plain geometry, read in TypeScript from the sketch (planar or 3D): the members, where they meet and at what
// angle. The kernel does the cutting; this is what the panel shows before and while it does (the angle at each joint, which members
// end on the middle of another) and the point an angle typed for a joint moves. The rules follow exec_frame in the kernel (an end that
// lies on another member's line inside it is a tee; ends at one node are a corner).
export type V3 = [number, number, number];
export interface Seg { key: string; a: V3; b: V3 }
/** A joint of the skeleton. `corner`: two ends at one node; `tee`: `a` ends on the middle of `b`. `angle` is the angle the two members make at the joint (deg, 0..180). */
export interface GeomJoint { kind: 'corner' | 'tee'; a: string; b: string; angle: number; node: V3 }
export interface SketchFrame { o: V3; x: V3; y: V3 }

const NODE_TOL = 1e-4;
const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const add = (p: V3, q: V3): V3 => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
const mul = (p: V3, k: number): V3 => [p[0] * k, p[1] * k, p[2] * k];
const dot = (p: V3, q: V3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const len = (p: V3): number => Math.hypot(p[0], p[1], p[2]);
const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit = (p: V3): V3 => { const l = len(p) || 1; return mul(p, 1 / l); };
const deg = (r: number): number => (r * 180) / Math.PI;

type Raw = Record<string, unknown>;
/** The member segments of a skeleton sketch feature: every non-construction line, keyed by entity id, in entity order. `frame` places a planar sketch (not needed for a 3D one). `only`: the chosen entity ids (null: all). */
export function skeletonSegments(feature: Raw | undefined, frame: SketchFrame | null, only: string[] | null = null): Seg[] {
  if (!feature) return [];
  const sketch = (feature.type === 'sketch3d' ? feature : (feature.sketch as Raw | undefined) ?? feature) as Raw;
  const pts = (Array.isArray(sketch.points) ? sketch.points : []) as Array<{ id: string; x: number; y: number; z?: number }>;
  const ents = (Array.isArray(sketch.entities) ? sketch.entities : []) as Array<{ type: string; id: string; p1?: string; p2?: string; construction?: boolean }>;
  const is3 = feature.type === 'sketch3d';
  if (!is3 && !frame) return [];
  const at = (id: string | undefined): V3 | null => {
    const p = pts.find((q) => q.id === id);
    if (!p) return null;
    return is3 ? [p.x, p.y, p.z ?? 0] : add(frame!.o, add(mul(frame!.x, p.x), mul(frame!.y, p.y)));
  };
  const out: Seg[] = [];
  for (const e of ents) {
    if (e.type !== 'line' || e.construction || (only && !only.includes(e.id))) continue;
    const a = at(e.p1), b = at(e.p2);
    if (a && b && len(sub(b, a)) > NODE_TOL) out.push({ key: e.id, a, b });
  }
  return out;
}

/** World-coordinate members (the frame feature's `lines`), keyed L0, L1, ... like the kernel. */
export const segmentsOfLines = (lines: V3[][]): Seg[] => lines.map((l, i) => ({ key: 'L' + i, a: l[0], b: l[1] }));

const dir = (s: Seg): V3 => unit(sub(s.b, s.a));
const endsOf = (s: Seg): V3[] => [s.a, s.b];

/** Every joint of the skeleton: two (or more) ends at one node (one entry per pair), and an end inside another member (a tee). Members in line are not joints. */
export function skeletonJoints(segs: Seg[]): GeomJoint[] {
  const out: GeomJoint[] = [];
  for (let i = 0; i < segs.length; i++) {
    for (let k = 0; k < 2; k++) {
      const p = endsOf(segs[i])[k];
      const u = k === 0 ? dir(segs[i]) : mul(dir(segs[i]), -1);
      const same = segs.flatMap((s, j) => (j === i ? [] : [0, 1].filter((kk) => len(sub(endsOf(s)[kk], p)) < NODE_TOL).map((kk) => ({ j, kk }))));
      if (same.length) {
        for (const { j, kk } of same) {
          if (j < i || (j === i)) continue;
          const uj = kk === 0 ? dir(segs[j]) : mul(dir(segs[j]), -1);
          const c = dot(u, uj);
          if (c < -1 + 1e-9) continue;
          out.push({ kind: 'corner', a: segs[i].key, b: segs[j].key, angle: deg(Math.acos(Math.max(-1, Math.min(1, c)))), node: p });
        }
        continue;
      }
      // an end on the middle of another member
      const j = segs.findIndex((s, jj) => {
        if (jj === i) return false;
        const d = dir(s), t = dot(sub(p, s.a), d);
        return t > NODE_TOL && t < len(sub(s.b, s.a)) - NODE_TOL && len(sub(add(s.a, mul(d, t)), p)) < NODE_TOL;
      });
      if (j >= 0) {
        const c = Math.abs(dot(u, dir(segs[j])));
        out.push({ kind: 'tee', a: segs[i].key, b: segs[j].key, angle: deg(Math.acos(Math.min(1, c))), node: p });
      }
    }
  }
  return out;
}

/** The far end of member `moves` after the joint's angle is set to `target` degrees: rotated about the joint node in the plane of the two members, length kept. Null when the members are in line (no plane) or the target is not 0..180. */
export function rotatedEnd(segs: Seg[], j: GeomJoint, moves: string, target: number): { end: 0 | 1; point: V3 } | null {
  if (!(target > 0 && target < 180)) return null;
  const m = segs.find((s) => s.key === moves);
  const other = segs.find((s) => s.key === (moves === j.a ? j.b : j.a));
  if (!m || !other) return null;
  const end: 0 | 1 = len(sub(m.a, j.node)) < NODE_TOL ? 1 : 0;   // the far end
  const far = end === 1 ? m.b : m.a;
  const v = sub(far, j.node), l = len(v);
  // the direction from the node along the other member (a tee: along its line, the way the member already leans)
  const into = j.kind === 'tee' ? dir(other) : (len(sub(other.a, j.node)) < NODE_TOL ? dir(other) : mul(dir(other), -1));
  const base = j.kind === 'tee' && dot(unit(v), into) < 0 ? mul(into, -1) : into;
  const n = cross(base, unit(v));
  if (len(n) < 1e-9) return null;
  const w = cross(unit(n), base);   // base turned 90 deg towards the member
  const r = (target * Math.PI) / 180;
  const d = add(mul(base, Math.cos(r)), mul(w, Math.sin(r)));
  return { end, point: add(j.node, mul(d, l)) };
}

/** Back from a world point to a planar sketch's own coordinates. */
export const toSketch2 = (frame: SketchFrame, p: V3): [number, number] => { const d = sub(p, frame.o); return [dot(d, frame.x), dot(d, frame.y)]; };
