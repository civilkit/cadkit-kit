// The control cage of a subdivision feature as the viewport shows it: points, edges (creases in another colour) and the picking maths.
// Pure (no three, no DOM) so it is tested alone; cageLayer.ts draws it.
export type Vec3 = [number, number, number];
export type CageMode = 'point' | 'edge' | 'face';
export type CageEdge = [number, number];

export interface CageShape {
  points: Vec3[];
  /** quads (or any polygon), point numbers, counter-clockwise seen from outside */
  faces: number[][];
  /** edges drawn as creases: [a, b] or [a, b, sharpness] */
  creases?: Array<[number, number] | [number, number, number]>;
  /** what is selected, drawn highlighted */
  selected?: { points?: number[]; edges?: CageEdge[]; faces?: number[] };
}

export type CageHit = { kind: 'point'; index: number } | { kind: 'edge'; edge: CageEdge } | { kind: 'face'; index: number };

const key = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Every edge of the faces once, lowest point number first, in the order they first appear. */
export function edgesOf(faces: readonly number[][]): CageEdge[] {
  const seen = new Set<string>();
  const out: CageEdge[] = [];
  for (const f of faces) {
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      const k = key(a, b);
      if (a === b || seen.has(k)) continue;
      seen.add(k);
      out.push(a < b ? [a, b] : [b, a]);
    }
  }
  return out;
}

export const sameEdge = (e: CageEdge, f: CageEdge): boolean => key(e[0], e[1]) === key(f[0], f[1]);

export function centroidOf(shape: CageShape, face: number): Vec3 {
  const f = shape.faces[face] ?? [];
  const c: Vec3 = [0, 0, 0];
  for (const i of f) { const p = shape.points[i]; c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  const n = Math.max(1, f.length);
  return [c[0] / n, c[1] / n, c[2] / n];
}

const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

/**
 * What the pointer is on, by the screen positions of the cage (`project` gives client pixels, null when behind the camera).
 * Points: the nearest within `tolPx`. Edges: the nearest segment within `tolPx` (points win when both are in reach, as they do for
 * the user). Faces: the nearest face centre within `faceTolPx`. Null when there is nothing in reach.
 */
export function pickCage(shape: CageShape, project: (p: Vec3) => [number, number] | null, x: number, y: number, mode: CageMode, tolPx = 9, faceTolPx = 16): CageHit | null {
  const scr = shape.points.map((p) => project(p));
  if (mode === 'point') {
    let best = -1, bd = tolPx;
    scr.forEach((s, i) => { if (!s) return; const d = Math.hypot(s[0] - x, s[1] - y); if (d <= bd) { bd = d; best = i; } });
    return best < 0 ? null : { kind: 'point', index: best };
  }
  if (mode === 'edge') {
    let best: CageEdge | null = null, bd = tolPx;
    for (const e of edgesOf(shape.faces)) {
      const a = scr[e[0]], b = scr[e[1]];
      if (!a || !b) continue;
      const d = segDist(x, y, a[0], a[1], b[0], b[1]);
      if (d <= bd) { bd = d; best = e; }
    }
    return best ? { kind: 'edge', edge: best } : null;
  }
  let bf = -1, bd = faceTolPx;
  for (let i = 0; i < shape.faces.length; i++) {
    const s = project(centroidOf(shape, i));
    if (!s) continue;
    const d = Math.hypot(s[0] - x, s[1] - y);
    if (d <= bd) { bd = d; bf = i; }
  }
  if (bf < 0) {
    // not on a centre dot: a click inside a face's outline picks it (the one whose centre is nearest, as faces overlap on screen)
    let bd2 = Infinity;
    for (let i = 0; i < shape.faces.length; i++) {
      const poly = shape.faces[i].map((k) => scr[k]);
      if (poly.some((q) => !q) || !insidePoly(poly as [number, number][], x, y)) continue;
      const c = project(centroidOf(shape, i));
      const d = c ? Math.hypot(c[0] - x, c[1] - y) : Infinity;
      if (d < bd2) { bd2 = d; bf = i; }
    }
  }
  return bf < 0 ? null : { kind: 'face', index: bf };
}

function insidePoly(poly: [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Add `hit` to the selection (`additive`) or make it the selection; picking something already selected with `additive` removes it. */
export function selectionAfter(sel: NonNullable<CageShape['selected']>, hit: CageHit | null, additive: boolean): NonNullable<CageShape['selected']> {
  if (!hit) return additive ? sel : {};
  if (hit.kind === 'point') {
    const cur = additive ? (sel.points ?? []) : [];
    return { points: cur.includes(hit.index) ? cur.filter((i) => i !== hit.index) : [...cur, hit.index] };
  }
  if (hit.kind === 'edge') {
    const cur = additive ? (sel.edges ?? []) : [];
    return { edges: cur.some((e) => sameEdge(e, hit.edge)) ? cur.filter((e) => !sameEdge(e, hit.edge)) : [...cur, hit.edge] };
  }
  const cur = additive ? (sel.faces ?? []) : [];
  return { faces: cur.includes(hit.index) ? cur.filter((i) => i !== hit.index) : [...cur, hit.index] };
}

/** The centre of a set of points (where a move gizmo sits); null for none. */
export function centreOf(shape: CageShape, ids: readonly number[]): Vec3 | null {
  if (!ids.length) return null;
  const c: Vec3 = [0, 0, 0];
  for (const i of ids) { const p = shape.points[i]; c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  return [c[0] / ids.length, c[1] / ids.length, c[2] / ids.length];
}

type Sel = NonNullable<CageShape['selected']>;

/** Every point a selection moves: the points picked, the ends of the picked edges, the corners of the picked faces (each once, ascending). */
export function pointsOfSelection(shape: CageShape, sel: Sel): number[] {
  const out = new Set<number>(sel.points ?? []);
  for (const e of sel.edges ?? []) { out.add(e[0]); out.add(e[1]); }
  for (const f of sel.faces ?? []) for (const k of shape.faces[f] ?? []) out.add(k);
  return [...out].sort((a, b) => a - b);
}

/** Is what was hit part of the selection already (a press on it drags the whole selection)? */
export function isPicked(sel: Sel, hit: CageHit): boolean {
  if (hit.kind === 'point') return (sel.points ?? []).includes(hit.index);
  if (hit.kind === 'edge') return (sel.edges ?? []).some((e) => sameEdge(e, hit.edge));
  return (sel.faces ?? []).includes(hit.index);
}

type Ray = { origin: Vec3; dir: Vec3 };
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Where the ray meets the plane through `through` with normal `n`; null when it runs parallel to it. */
export function rayOnPlane(r: Ray, through: Vec3, n: Vec3): Vec3 | null {
  const den = dot(r.dir, n);
  if (Math.abs(den) < 1e-9) return null;
  return add(r.origin, r.dir, dot(sub(through, r.origin), n) / den);
}

/** The point of the line (`through`, unit `axis`) nearest to the ray, as a distance along the axis from `through`; null when they are parallel. */
export function rayOnAxis(r: Ray, through: Vec3, axis: Vec3): number | null {
  const w = sub(through, r.origin);
  const b = dot(axis, r.dir), d = dot(axis, w), e = dot(r.dir, w);
  const den = 1 - b * b;
  if (den < 1e-6) return null;
  return (b * e - d) / den;
}

export interface ScreenBox { x0: number; y0: number; x1: number; y1: number }

const segHitsSeg = (a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean => {
  const o = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};

/**
 * What a screen box picks in the cage, in the pick mode: points inside it, edges and faces wholly inside it (a window, dragged to the
 * right) or touching it (a crossing box, dragged to the left). A face counts by its corners or its centre. The cage is drawn on top of
 * the body, so nothing is hidden: everything in the box is picked.
 */
export function boxPickCage(shape: CageShape, project: (p: Vec3) => [number, number] | null, box: ScreenBox, mode: CageMode, crossing: boolean): { points: number[]; edges: CageEdge[]; faces: number[] } {
  const x0 = Math.min(box.x0, box.x1), x1 = Math.max(box.x0, box.x1), y0 = Math.min(box.y0, box.y1), y1 = Math.max(box.y0, box.y1);
  const inside = (q: [number, number] | null): boolean => !!q && q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1;
  const scr = shape.points.map((p) => project(p));
  const out = { points: [] as number[], edges: [] as CageEdge[], faces: [] as number[] };
  const corners: Array<[number, number]> = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  if (mode === 'point') { scr.forEach((q, i) => { if (inside(q)) out.points.push(i); }); return out; }
  if (mode === 'edge') {
    for (const e of edgesOf(shape.faces)) {
      const a = scr[e[0]], b = scr[e[1]];
      if (!a || !b) continue;
      const hit = crossing ? inside(a) || inside(b) || corners.some((c, i) => segHitsSeg(a, b, c, corners[(i + 1) % 4]!)) : inside(a) && inside(b);
      if (hit) out.edges.push(e);
    }
    return out;
  }
  shape.faces.forEach((f, i) => {
    const q = f.map((v) => scr[v]);
    if (q.some((x) => !x)) return;
    const qs = q as Array<[number, number]>;
    const c: [number, number] = [qs.reduce((s, v) => s + v[0], 0) / qs.length, qs.reduce((s, v) => s + v[1], 0) / qs.length];
    if (crossing ? qs.some(inside) || inside(c) : qs.every(inside)) out.faces.push(i);
  });
  return out;
}
