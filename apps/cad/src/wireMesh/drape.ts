// Drape a square mesh (fixed cell size) over one side of a surface. Geometry only: wire stiffness, springback and weld strength are not modelled.
// From the start point one wire runs each way along two planes, then every further crossing sits one cell from both neighbours; cells shear into diamonds.
import { add, area, bounds, clip, cross, dot, len, middle, mul, shrunk, sub, Tree, unit, type Surface, type Tri, type V3 } from './surface';

/** Which side is covered (`front` points from the part toward the reader), and where the two starting wires run. */
export interface Frame { front: V3; right: V3; up: V3 }

export function coverFrame(front: V3, worldUp: V3, angleDeg: number): Frame {
  const f = unit(front);
  let up = sub(worldUp, mul(f, dot(worldUp, f)));
  if (len(up) < 1e-6) { const other: V3 = Math.abs(worldUp[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]; up = sub(other, mul(f, dot(other, f))); }
  up = unit(up);
  const right = unit(cross(up, f)), a = (angleDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { front: f, right: add(mul(right, c), mul(up, s)), up: add(mul(up, c), mul(right, -s)) };
}

export interface DrapeOptions { cell: number; wire: number; frame: Frame; start?: V3 | null }

export interface Net {
  cell: number;
  wire: number;
  frame: Frame;
  /** the crossings on the wire centre line, keyed "i,j" (i along `right`, j along `up`) */
  nodes: Map<string, V3>;
  /** each whole cell, keyed by its lower-left crossing, with its skew from square in degrees */
  cells: Map<string, number>;
  /** the outward normal at each crossing */
  normals: Map<string, V3>;
  /** share of the covered side's area that the cells make up */
  coverage: number;
}

/** Welded square mesh does not shear further than this (degrees from square): the drape stops there instead of folding cells flat. */
export const LOCK = 60;

/** How far from square the cell with these corners (in order round it) is, in degrees: its worst corner. */
function skewOf(q: readonly V3[]): number {
  let worst = 0;
  for (let n = 0; n < 4; n++) {
    const p = q[n]!, angle = Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(q[(n + 3) % 4]!, p)), unit(sub(q[(n + 1) % 4]!, p))))));
    worst = Math.max(worst, Math.abs(90 - (angle * 180) / Math.PI));
  }
  return worst;
}

/** More crossings than this would stall the window. */
export const MAX_NODES = 40000;

export const key = (i: number, j: number): string => `${i},${j}`;
export const at = (k: string): [number, number] => k.split(',').map(Number) as [number, number];

export function netEdges(net: Pick<Net, 'cells'>): Array<[string, string]> {
  const seen = new Map<string, [string, string]>();
  for (const k of net.cells.keys()) {
    const [i, j] = at(k);
    for (const [a, b] of [[key(i, j), key(i + 1, j)], [key(i + 1, j), key(i + 1, j + 1)], [key(i, j + 1), key(i + 1, j + 1)], [key(i, j), key(i, j + 1)]] as const) seen.set(a + ' ' + b, [a, b]);
  }
  return [...seen.values()];
}

/** The worst skew of the cells on either side of an edge. */
export function edgeSkew(net: Pick<Net, 'cells'>, a: string, b: string): number {
  const [i, j] = at(a), [, l] = at(b);
  return Math.max(net.cells.get(a) ?? 0, net.cells.get(j === l ? key(i, j - 1) : key(i - 1, j)) ?? 0);
}

/** The point of the circle centre + r(cos t e1 + sin t e2) that lies on the surface, nearest to t = 0; null if it misses. */
function onCircle(tree: Tree, centre: V3, e1: V3, e2: V3, r: number): V3 | null {
  const probe = (t: number) => {
    const p = add(centre, add(mul(e1, r * Math.cos(t)), mul(e2, r * Math.sin(t))));
    const hit = tree.nearest(p);
    return { p, dist: hit.dist, side: dot(hit.normal, sub(p, hit.point)) };
  };
  const start = probe(0);
  if (start.dist < 1e-5) return start.p;
  const step = Math.PI / 36, last: Array<[number, number]> = [[0, start.side], [0, start.side]];
  for (let k = 1; k < 25; k++) {
    for (const s of [0, 1]) {
      const t = (s ? -k : k) * step, here = probe(t), [t0, s0] = last[s]!;
      last[s] = [t, here.side];
      if (s0 * here.side > 0) continue;
      let lo = t0, hi = t;
      for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (probe(m).side * s0 > 0) lo = m; else hi = m; }
      const found = probe((lo + hi) / 2);
      if (found.dist < 0.05) return found.p;   // otherwise the sign flipped off the edge of the surface
    }
  }
  return null;
}

export function drape(surface: Surface, o: DrapeOptions): Net {
  const { cell, wire, frame } = o;
  const centreline = shrunk(surface, wire / 2);   // the outer face of the mesh is the design
  const mid = middle(surface.verts);
  const half = clip(centreline, surface.tris as Tri[], add(mid, mul(frame.front, -1e-3)), frame.front);
  if (!half.tris.length) throw new Error('noCell');
  const covered = area(half.verts, half.tris);
  if (covered / (cell * cell) > MAX_NODES) throw new Error('tooFine');
  const tree = new Tree(half.verts, half.tris);
  const size = bounds(surface.verts), diag = len(sub(size.max, size.min));
  const eye = add(mid, mul(frame.front, diag * 3));
  const start = o.start ? tree.nearest(o.start).point : tree.ray(eye, mul(frame.front, -1)) ?? tree.nearest(eye).point;   // the latter: a hole in the middle
  const reach = Math.ceil((diag * 3) / cell) + 5;

  const nodes = new Map<string, V3>([[key(0, 0), start]]);
  for (const [axis, normal, forward] of [[0, frame.up, frame.right], [1, frame.right, frame.up]] as const) {
    for (const s of [1, -1]) {
      let prev: V3 = start, d: V3 = mul(forward, s);
      for (let k = 1; k < reach; k++) {
        const e1 = unit(sub(d, mul(normal, dot(d, normal))));
        const x = onCircle(tree, sub(prev, mul(normal, dot(normal, sub(prev, start)))), e1, cross(normal, e1), cell);
        if (!x || dot(sub(x, prev), d) <= 0 || Math.abs(len(sub(x, prev)) - cell) > 0.05) break;
        d = unit(sub(x, prev)); prev = x;
        nodes.set(axis === 0 ? key(s * k, 0) : key(0, s * k), x);
      }
    }
  }
  for (const si of [1, -1]) {
    for (const sj of [1, -1]) {
      for (let i = 1; i < reach; i++) {
        let any = false;
        for (let j = 1; j < reach; j++) {
          const a = nodes.get(key(si * (i - 1), sj * j)), b = nodes.get(key(si * i, sj * (j - 1))), c = nodes.get(key(si * (i - 1), sj * (j - 1)));
          if (!a || !b || !c) continue;
          any = true;
          const half2 = len(sub(b, a)) / 2;
          if (!(half2 > 1e-6 && half2 < cell * 0.98)) continue;
          const m = mul(add(a, b), 0.5), u = unit(sub(b, a));
          let g = sub(m, c); g = sub(g, mul(u, dot(g, u)));   // carry on away from the crossing behind
          if (len(g) < 1e-6) continue;
          const e1 = unit(g), x = onCircle(tree, m, e1, cross(u, e1), Math.sqrt(cell * cell - half2 * half2));
          if (x && len(sub(x, c)) > cell * 0.3 && skewOf([c, a, x, b]) <= LOCK) nodes.set(key(si * i, sj * j), x);
        }
        if (!any) break;
      }
    }
  }

  const cells = new Map<string, number>();
  for (const k of nodes.keys()) {
    const [i, j] = at(k), q = [nodes.get(k), nodes.get(key(i + 1, j)), nodes.get(key(i + 1, j + 1)), nodes.get(key(i, j + 1))];
    if (!q.every(Boolean)) continue;
    const skew = skewOf(q as V3[]);
    if (skew <= LOCK + 0.5) cells.set(k, skew);
  }
  if (!cells.size) throw new Error('noCell');
  const normals = new Map([...nodes].map(([k, p]) => [k, tree.nearest(p).normal]));
  return { cell, wire, frame, nodes, cells, normals, coverage: Math.min(1, (cells.size * cell * cell) / covered) };
}
