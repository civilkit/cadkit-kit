// Geometry helpers of the SolidCraft importer: their axes to ours, sketch outlines, plane frames and rigid motions (pure functions).
import { STD_PLANES } from './follow';

export type V3 = [number, number, number];
type Rec = Record<string, any>;

/** A feature the importer cannot carry, with the reason shown on its row. */
export class Unsupported extends Error {}

/** The turn from the file's axes to this kit's: from Z up (the default) or none when the file is already Y up. */
export const frameFor = (yUp: boolean) => (p: V3): V3 => (yUp ? [p[0], p[1], p[2]] : [p[0], p[2], -p[1]]);
/** The turn from Z up. */
export const toYUp = frameFor(false);
export const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** x0 (square to the unit axis a) turned `deg` degrees right-handed about a: where a helix with that start angle starts, which is the same
 * for either hand (the kernel's helix puts its start at x cos s + y sin s of its sketch frame, y = a x x). Quarter turns are exact, and
 * a whole number of turns gives x0 itself back. */
export const turnAbout = (x0: V3, a: V3, deg: number): V3 => {
  const q = ((deg % 360) + 360) % 360;
  if (q === 0) return x0;
  const y0 = cross3(a, x0);
  const r = (q * Math.PI) / 180;
  const [c, s] = q === 90 ? [0, 1] : q === 180 ? [-1, 0] : q === 270 ? [0, -1] : [Math.cos(r), Math.sin(r)];
  return [x0[0] * c + y0[0] * s, x0[1] * c + y0[1] * s, x0[2] * c + y0[2] * s];
};

/** SolidCraft's origin planes: in-plane axes u, v in their world (the normal is u x v). */
export const SC_PLANE: Record<string, { u: V3; v: V3 }> = {
  XY: { u: [1, 0, 0], v: [0, 1, 0] },
  XZ: { u: [1, 0, 0], v: [0, 0, -1] },
  YZ: { u: [0, 1, 0], v: [0, 0, 1] },   // their sketch x = +Y, y = +Z, normal +X (their geometry source, plane.rs)
};
/** Our standard planes in our world: in-plane axes x, y and the normal z. */
export const OUR_PLANE = STD_PLANES;
export type P2 = [number, number];
/** A sketch curve in their sketch coordinates (the points as stored). */
export type Geo = { type: 'line'; a: P2; b: P2 } | { type: 'arc'; a: P2; b: P2; c: P2 } | { type: 'circle'; c: P2; r: number };
export const near2 = (p: P2, q: P2, tol = 1e-6) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;
/** The crossing of two infinite lines, or null when they are parallel. */
export function crossLines(g: Geo, h: Geo): P2 | null {
  if (g.type !== 'line' || h.type !== 'line') return null;
  const d = [g.b[0] - g.a[0], g.b[1] - g.a[1]], e = [h.b[0] - h.a[0], h.b[1] - h.a[1]];
  const den = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(den) < 1e-12 * Math.hypot(...d) * Math.hypot(...e)) return null;
  const t = ((h.a[0] - g.a[0]) * e[1] - (h.a[1] - g.a[1]) * e[0]) / den;
  return [g.a[0] + t * d[0], g.a[1] + t * d[1]];
}
/** Joins polylines end to end into closed loops (the edges of a face); null when they do not close into loops. */
export function assembleLoops(lines: V3[][], tol = 1e-6): V3[][] | null {
  const same = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;
  const left = lines.map((l) => l.slice());
  const loops: V3[][] = [];
  while (left.length) {
    const loop = left.pop()!;
    for (let guard = 0; guard < 10000; guard++) {
      if (loop.length > 2 && same(loop[0], loop[loop.length - 1])) break;
      const end = loop[loop.length - 1];
      const i = left.findIndex((l) => same(l[0], end) || same(l[l.length - 1], end));
      if (i < 0) return null;
      const next = left.splice(i, 1)[0];
      if (!same(next[0], end)) next.reverse();
      loop.push(...next.slice(1));
    }
    if (!(loop.length > 2 && same(loop[0], loop[loop.length - 1]))) return null;
    loop.pop();
    loops.push(loop);
  }
  return loops;
}
/** The outlines of one face from the kernel's view edges (each has a key "faceA|faceB#n" and a polyline): null when any edge of it is curved or they do not close. */
export function faceOutlines(edges: Array<{ key?: string; pts: number[][] }>, face: string): V3[][] | null {
  const mine = edges.filter((e) => (e.key ?? '').split('#')[0].split('|').includes(face));
  if (!mine.length || mine.some((e) => e.pts.length !== 2)) return null;   // a straight edge is two points; a curve has more
  return assembleLoops(mine.map((e) => e.pts.map((q) => [q[0], q[1], q[2]] as V3)));
}
/** A face as the kernel's query lists it (the label is the axis of a flat face's normal, "+y"). */
export interface FaceInfo { name: string; normal?: string; centroid: number[] }
/**
 * The face a point lies ON: among the flat, axis-aligned faces whose plane passes through the point, the one whose outline contains it
 * (several faces can share a plane, like a rim and the floor of a groove). The kernel's own "nearest" ranks by face centre, so it
 * mistakes a point near the edge of a big face for a neighbour with a nearer centre.
 */
export function faceAtPoint(point: V3, faces: FaceInfo[], edges: Array<{ key?: string; pts: number[][] }>): string | null {
  const tol = 1e-5;
  const onPlane = faces.filter((f) => {
    const n = axisLabel(f.normal);
    return n && Math.abs(dot3(n, [point[0] - f.centroid[0], point[1] - f.centroid[1], point[2] - f.centroid[2]])) < tol;
  });
  if (onPlane.length <= 1) return onPlane[0]?.name ?? null;
  const inside = onPlane.filter((f) => {
    const loops = faceOutlines(edges, f.name);
    if (!loops) return false;
    const k = [0, 1, 2].find((i) => Math.abs(axisLabel(f.normal)![i]) === 1)!;
    const drop = (q: V3): P2 => { const a = [0, 1, 2].filter((i) => i !== k); return [q[a[0]], q[a[1]]]; };
    const [px, py] = drop(point);
    let crossings = 0;   // even-odd over every outline: an inner outline makes a hole
    for (const loop of loops.map((l) => l.map(drop))) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length];
        if ((a[1] > py) !== (b[1] > py) && px < a[0] + ((py - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) crossings++;
      }
    }
    return crossings % 2 === 1;
  });
  return inside.length === 1 ? inside[0].name : null;
}
/** An axis label of the kernel's face query ("+y", "-z") as a unit vector. */
export function axisLabel(label: string | undefined): V3 | null {
  const m = /^([+-])([xyz])$/.exec(label ?? '');
  if (!m) return null;
  const v: V3 = [0, 0, 0];
  v['xyz'.indexOf(m[2])] = m[1] === '+' ? 1 : -1;
  return v;
}
/** The vertices of a closed polygon without the collinear ones. */
export function corners2(pts: P2[]): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) > 1e-9 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1])) out.push(b);
  }
  return out;
}
export const area2 = (p: P2[]) => p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + (q[0] * r[1] - r[0] * q[1]) / 2; }, 0);
/** A simple polygon moved sideways by `d` (positive = outwards): each edge line is shifted and neighbouring lines meet at the new corners. */
export function offsetPolygon(poly: P2[], d: number): P2[] {
  const p = corners2(poly), n = p.length;
  const sgn = area2(p) > 0 ? 1 : -1;   // counter-clockwise polygons have their outside on the right of each edge
  const lines = p.map((a, i) => {
    const b = p[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = sgn * (b[1] - a[1]) / len, ny = sgn * -(b[0] - a[0]) / len;
    return { a: [a[0] + nx * d, a[1] + ny * d] as P2, b: [b[0] + nx * d, b[1] + ny * d] as P2 };
  });
  return lines.map((ln, i) => {
    const prev = lines[(i + n - 1) % n];
    const c = crossLines({ type: 'line', a: prev.a, b: prev.b }, { type: 'line', a: ln.a, b: ln.b });
    if (!c) throw new Unsupported('a rim with a doubled-back edge');
    return c;
  });
}

/** Points on a clamped B-spline of degree p over the control points (knots: the file's when they fit, else clamped uniform); both ends are included. */
export function sampleBSpline(cv: V3[], p: number, knots?: number[]): V3[] {
  const n = cv.length, spans = n - p;
  let k = knots && knots.length === n + p + 1 ? knots : null;
  if (!k) { k = new Array(p + 1).fill(0); for (let i = 1; i < spans; i++) k.push(i / spans); k.push(...new Array(p + 1).fill(1)); }
  const t0 = k[p], t1 = k[n];
  const at = (t: number): V3 => {
    let s = p; while (s < n - 1 && t >= k![s + 1]) s++;
    const d = cv.slice(s - p, s + 1).map((q) => [...q] as V3);
    for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
      const den = k![s + j + 1 - r] - k![s - p + j];
      const a = den > 0 ? (t - k![s - p + j]) / den : 0;
      d[j] = [0, 1, 2].map((c) => (1 - a) * d[j - 1][c] + a * d[j][c]) as V3;
    }
    return d[p];
  };
  const m = Math.min(160, Math.max(16, 12 * spans));
  return Array.from({ length: m + 1 }, (_, i) => at(i === m ? t1 : t0 + ((t1 - t0) * i) / m));
}

/** The bounding box of a sketch curve in its sketch: [x0, y0, x1, y1] (an arc runs counter-clockwise from a to b). */
export function geoBox(g: Geo): [number, number, number, number] {
  if (g.type === 'circle') return [g.c[0] - g.r, g.c[1] - g.r, g.c[0] + g.r, g.c[1] + g.r];
  if (g.type === 'line') return [Math.min(g.a[0], g.b[0]), Math.min(g.a[1], g.b[1]), Math.max(g.a[0], g.b[0]), Math.max(g.a[1], g.b[1])];
  const r = Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]), a0 = Math.atan2(g.a[1] - g.c[1], g.a[0] - g.c[0]);
  let sw = Math.atan2(g.b[1] - g.c[1], g.b[0] - g.c[0]) - a0;
  while (sw <= 1e-12) sw += 2 * Math.PI;
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i <= 32; i++) { xs.push(g.c[0] + r * Math.cos(a0 + (sw * i) / 32)); ys.push(g.c[1] + r * Math.sin(a0 + (sw * i) / 32)); }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
/**
 * True when a sketch looks like the outline of a part with smaller shapes inside it: some curves reach the sketch's overall bounding box
 * and at least one other curve lies strictly inside it. A cut that selects "all" regions of such a sketch removes the outline's whole area.
 * Construction curves (`skip`) bound no region, so they are left out: a slot with its centre line drawn as construction is one region.
 */
export function hasEnclosingOutline(geo: Map<string, Geo>, skip: Set<string> = new Set()): boolean {
  const boxes = [...geo].filter(([id]) => !skip.has(id)).map(([, g]) => geoBox(g));
  if (boxes.length < 2) return false;
  const lo = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1]))], hi = [Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
  const tol = 1e-6 * Math.max(1, hi[0] - lo[0], hi[1] - lo[1]);
  const inside = (b: [number, number, number, number]) => b[0] > lo[0] + tol && b[1] > lo[1] + tol && b[2] < hi[0] - tol && b[3] < hi[1] - tol;
  return boxes.some(inside) && boxes.some((b) => !inside(b));
}

/**
 * The outline of one profile loop of theirs (curve ids in order, closed): when every curve is used whole, the ids select the region as they
 * are; when a curve is only partly used (the loop runs along part of a longer line) the ids would also pick the neighbouring regions that
 * share it, so the real outline is returned as polygon corners instead. Only straight loops can be cut down; others must be whole.
 */
export function loopOutline(ids: string[], geo: Map<string, Geo>): { whole: true } | { whole: false; corners: P2[] } {
  const g = ids.map((i) => geo.get(i));
  if (g.some((x) => !x)) throw new Unsupported('a profile curve that is not in the sketch');
  const gg = g as Geo[];
  if (gg.length === 1 && gg[0].type === 'circle') return { whole: true };
  const ends = (x: Geo): P2[] => (x.type === 'circle' ? [] : [x.a, x.b]);
  // whole when each curve meets the next at one of its own end points
  let chain = true;
  for (let i = 0; i < gg.length && chain; i++) {
    const a = ends(gg[i]), b = ends(gg[(i + 1) % gg.length]);
    chain = a.some((p) => b.some((q) => near2(p, q)));
  }
  if (chain) return { whole: true };
  if (gg.some((x) => x.type !== 'line')) throw new Unsupported('a profile that runs along only part of an arc or circle');
  const corners: P2[] = [];
  let wholeAll = true;
  for (let i = 0; i < gg.length; i++) {
    const prev = gg[(i + gg.length - 1) % gg.length], cur = gg[i], next = gg[(i + 1) % gg.length];
    const c0 = crossLines(prev, cur), c1 = crossLines(cur, next);
    if (!c0 || !c1) throw new Unsupported('a profile with parallel neighbouring curves that do not meet');
    corners.push(c0);
    const seg = cur as Extract<Geo, { type: 'line' }>;
    if (!((near2(c0, seg.a) && near2(c1, seg.b)) || (near2(c0, seg.b) && near2(c1, seg.a)))) wholeAll = false;
  }
  return wholeAll ? { whole: true } : { whole: false, corners };
}

/**
 * The regions of `profiles: {type: "whole_boundaries", profiles: [{outer, holes}]}`: each profile is a region bounded by the whole curves of its
 * outer loop, with the loops of its holes inside. The part picks a region by one curve of its outer boundary (it keeps the holes inside the region
 * by itself, and a hole curve in the list would add the hole as a region of its own), so one curve of each outer loop is returned: a curve that
 * no hole uses and that no other profile shares when there is one, because a shared curve also selects the region on its other side.
 */
export function boundaryRegions(profiles: Rec, entityOf: Map<string, string>): string[] {
  const list = (profiles.profiles ?? []) as Array<{ outer?: unknown; holes?: unknown }>;
  if (!Array.isArray(list) || !list.length) throw new Unsupported('a profile selection with no region');
  const ids = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
  const holeCurves = new Set(list.flatMap((p) => (Array.isArray(p.holes) ? p.holes.flatMap(ids) : [])));
  const uses = new Map<string, number>();
  for (const p of list) for (const c of new Set(ids(p.outer))) uses.set(c, (uses.get(c) ?? 0) + 1);
  return list.map((p) => {
    const outer = ids(p.outer).filter((c) => entityOf.has(c));
    if (!outer.length) throw new Unsupported('a profile whose outline is not in the sketch');
    const pick = outer.find((c) => !holeCurves.has(c) && uses.get(c) === 1) ?? outer.find((c) => !holeCurves.has(c)) ?? outer[0];
    return entityOf.get(pick)!;
  });
}

/** Where a sketch plane of theirs lands in our Y-up world: one of our standard planes, an offset along its normal, and how the in-plane axes map. */
export interface Placed {
  /** Our standard plane and the offset of the sketch plane along its normal. */
  std: string; offset: number;
  /** our in-plane coordinates = [t0 t1; t2 t3] * theirs + [sx, sy] */
  t: [number, number, number, number];
  s: [number, number];
  /** +1 when their plane normal points along ours, -1 against it (an extrude "forward" then runs the other way). */
  sign: 1 | -1;
  /** A plane that lies on none of our standard ones (tilted): the frame itself in our world; `std` is then 'frame', the axes map straight across and `sign` is 1. */
  frame?: { o: V3; x: V3; y: V3; z: V3 };
}
/** A plane frame in their world: origin and the two in-plane axes (the normal is u x v). */
export interface ScFrame { o: V3; u: V3; v: V3 }
export const unit = (a: V3): V3 => { const l = Math.hypot(...a); if (!(l > 1e-12)) throw new Unsupported('a plane with a zero axis'); return [a[0] / l, a[1] / l, a[2] / l]; };

/** A frame of theirs (any origin and in-plane axes) as our standard plane: it must lie flat on one of them, with its axes along ours. */
export function placeFrame(fr: ScFrame, general = false, toYUp: (p: V3) => V3): Placed {
  const u = toYUp(unit(fr.u)), v = toYUp(unit(fr.v)), n = cross3(u, v), o = toYUp(fr.o);
  // a sketch may stand on any plane (it becomes a `frame` plane of ours); a face frame for a hole or a rim must lie on a standard one
  const anywhere = (): Placed => ({ std: 'frame', offset: 0, t: [1, 0, 0, 1], s: [0, 0], sign: 1, frame: { o: o.map(clean) as V3, x: u.map(clean) as V3, y: v.map(clean) as V3, z: n.map(clean) as V3 } });
  for (const [std, f] of Object.entries(OUR_PLANE)) {
    const d = dot3(n, f.z);
    if (Math.abs(Math.abs(d) - 1) > 1e-6) continue;
    const t: [number, number, number, number] = [dot3(u, f.x), dot3(v, f.x), dot3(u, f.y), dot3(v, f.y)];
    if (t.some((c) => Math.abs(c - Math.round(c)) > 1e-6)) {
      if (general) return anywhere();
      throw new Unsupported('a sketch plane turned about its normal by an angle that is not a multiple of 90 degrees');
    }
    return { std, offset: dot3(o, f.z), t: t.map(Math.round) as [number, number, number, number], s: [dot3(o, f.x), dot3(o, f.y)], sign: d > 0 ? 1 : -1 };
  }
  if (general) return anywhere();
  throw new Unsupported('a sketch plane that is not parallel to one of the three standard planes');
}
/** Before format 6 their XZ plane had sketch y = +Z (normal -Y); from 6 on it is y = -Z (normal +Y). Older files keep the frame they were drawn on. */
export const scPlane = (name: string, version: number): { u: V3; v: V3 } | undefined => (version < 6 && name === 'XZ' ? { u: [1, 0, 0], v: [0, 0, 1] } : SC_PLANE[name]);
export const originFrameFor = (name: string, distance: number, version: number): ScFrame => {
  const sc = scPlane(name, version);
  if (!sc) throw new Unsupported(`plane ${name}`);
  const n = cross3(sc.u, sc.v);
  return { o: [n[0] * distance, n[1] * distance, n[2] * distance], u: sc.u, v: sc.v };
};
/** A frame at a point on a face with the face's outward direction as its normal; `along` (a direction across the face) is its x axis, else the first axis across. */
export function faceFrame(position: V3, dir: V3, along?: V3): ScFrame {
  const n = unit(dir);
  const across = (a: V3) => Math.hypot(...cross3(a, n)) > 1e-6;
  const u0 = unit(along && across(along) ? along : ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).find(across)!), k = dot3(u0, n);
  const u = unit([u0[0] - n[0] * k, u0[1] - n[1] * k, u0[2] - n[2] * k]);   // square to the normal (it already is when the normal lies along an axis)
  return { o: position, u, v: cross3(n, u) };   // u x v = n
}
/** Snaps float noise (`1.9999999999999976`, from a rotated or recomputed value in their file) to 9 decimals: far below any tolerance, so the model is unchanged but names and numbers read clean. */
export const clean = (x: number): number => { const r = Math.round(x * 1e9) / 1e9; return Object.is(r, -0) ? 0 : r; };
export const mapXY = (pl: Placed, x: number, y: number): [number, number] => [clean(pl.t[0] * x + pl.t[1] * y + pl.s[0]), clean(pl.t[2] * x + pl.t[3] * y + pl.s[1])];
/** A reflection of the sketch plane (their counter-clockwise is our clockwise). */
export const mirrored = (pl: Placed) => pl.t[0] * pl.t[3] - pl.t[1] * pl.t[2] < 0;
/** Their horizontal is our vertical when the plane axes swap. */
export const swapsAxes = (pl: Placed) => pl.t[0] === 0;
/** A direction of theirs as one of our axes ("x" | "y" | "z") and whether it points the negative way. */
export function axisOf(dir: V3, what: string, toYUp: (p: V3) => V3): { axis: 'x' | 'y' | 'z'; neg: boolean } {
  const d = unit(toYUp(dir));
  const i = [0, 1, 2].find((k) => Math.abs(Math.abs(d[k]) - 1) < 1e-6);
  if (i === undefined) throw new Unsupported(`${what} along ${JSON.stringify(dir)}, which is not one of the three axes`);
  return { axis: 'xyz'[i] as 'x' | 'y' | 'z', neg: d[i] < 0 };
}

/**
 * A rigid motion of theirs (`M4`) as the motion of a `moveBody` in our world: a turn about an axis through the origin (degrees), then a translation.
 * Refused when it is not a rotation (a scale or a mirror) or is a half turn, whose axis the matrix does not give cleanly.
 */
export function rigidMove(m: M4, toYUp: (p: V3) => V3): { rotate?: { axis: V3; origin: V3; angle: number }; translate?: V3 } {
  const e: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const ye = e.map(toYUp);   // the columns of the turn into our axes; it is orthogonal, so its inverse is its transpose
  const back = (q: V3): V3 => [dot3(ye[0], q), dot3(ye[1], q), dot3(ye[2], q)];
  const g = (q: V3): V3 => toYUp(apply4(m, back(q)));
  const t = g([0, 0, 0]);
  const c = e.map((q) => { const p = g(q); return [p[0] - t[0], p[1] - t[1], p[2] - t[2]] as V3; });   // c[j] = the image of our axis j
  const M = [0, 1, 2].map((i) => [0, 1, 2].map((j) => c[j][i]));   // column form: q' = M q + t
  const ortho = [0, 1, 2].every((i) => [0, 1, 2].every((j) => Math.abs(dot3(c[i], c[j]) - (i === j ? 1 : 0)) < 1e-6));
  if (!ortho || dot3(cross3(c[0], c[1]), c[2]) < 0) throw new Unsupported('a body transfer that scales or mirrors the bodies');
  const cos = Math.max(-1, Math.min(1, (M[0][0] + M[1][1] + M[2][2] - 1) / 2));
  const v: V3 = [M[2][1] - M[1][2], M[0][2] - M[2][0], M[1][0] - M[0][1]];
  const sin = Math.hypot(...v) / 2;
  const out: { rotate?: { axis: V3; origin: V3; angle: number }; translate?: V3 } = {};
  if (sin > 1e-12 || cos < 0) {
    if (sin < 1e-6) throw new Unsupported('a body transfer that turns the bodies half round');
    const angle = (Math.atan2(sin, cos) * 180) / Math.PI;
    out.rotate = { axis: v.map((x) => clean(x / (2 * sin))) as V3, origin: [0, 0, 0], angle: clean(angle) };
  }
  if (t.some((x) => clean(x) !== 0)) out.translate = t.map(clean) as V3;
  return out;
}


export const row4 = (m: number[][], i: number): V3 => [m[i][0], m[i][1], m[i][2]];

/** A rigid motion of theirs as a 4 x 4 matrix of row vectors (a point p goes to p R + t; the rows are the images of the axes, then the translation). */
export type M4 = number[][];
export const IDENTITY4: M4 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
export const mul4 = (a: M4, b: M4): M4 => a.map((r) => [0, 1, 2, 3].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j] + r[3] * b[3][j]));
/** The inverse of a rigid motion (rotation rows transposed, translation turned back). */
export const inv4 = (m: M4): M4 => {
  const r = [0, 1, 2].map((i) => [0, 1, 2].map((j) => m[j][i]));
  const t = [0, 1, 2].map((j) => -(m[3][0] * r[0][j] + m[3][1] * r[1][j] + m[3][2] * r[2][j]));
  return [[...r[0], 0], [...r[1], 0], [...r[2], 0], [...t, 1]];
};
export const apply4 = (m: M4, p: V3): V3 => [0, 1, 2].map((j) => p[0] * m[0][j] + p[1] * m[1][j] + p[2] * m[2][j] + m[3][j]) as V3;
export const isMatrix4 = (m: unknown): m is M4 => Array.isArray(m) && m.length === 4 && m.every((r) => Array.isArray(r) && r.length === 4 && r.every((x) => Number.isFinite(Number(x))));
