// A wire frame of a skin: the wires (polylines on the surface) in one of a few patterns, their tube mesh, the cut list and the files.
import { coverFrame, drape, netEdges } from './drape';
import { add, bounds, cross, dot, len, mul, sub, Tree, unit, type Surface, type Tri, type V3 } from './surface';

export const PATTERNS = ['sections', 'grid', 'triangles', 'hexagons', 'edges'] as const;
export type FramePattern = (typeof PATTERNS)[number];
export interface Wire { points: V3[]; closed: boolean; rim?: boolean }
export interface Frame { wires: Wire[]; joints: number }
export interface FrameOptions {
  pattern: FramePattern; spacing: number;
  /** square grid: the side covered and the up direction, the angle of its wires (degrees) and the crossing it starts from */ front?: V3; up?: V3; angle?: number; start?: V3 | null;
  /** pattern 'edges': the lines to use */ edges?: V3[][];
}
/** More wires than this is a spacing far too small for the part. */
export const MAX_WIRES = 6000;

export const wireLength = (w: Wire): number => w.points.reduce((s, p, i) => (i ? s + len(sub(p, w.points[i - 1]!)) : w.closed ? len(sub(p, w.points.at(-1)!)) : 0), 0);

export function frameWires(s: Surface, o: FrameOptions): Frame {
  if (!(o.spacing > 0)) throw new Error('badSize');
  const b = bounds(s.verts);
  if (len(sub(b.max, b.min)) / o.spacing > 250) throw new Error('tooFine');
  if (o.pattern === 'edges') return along(s, o);
  const made = o.pattern === 'sections' ? sections(s, o.spacing) : o.pattern === 'grid' ? grid(s, o) : cells(s, o.spacing, o.pattern === 'hexagons');
  made.wires.push(...rim(s));
  if (made.wires.length > MAX_WIRES) throw new Error('tooFine');
  return made;
}

// ---- lines through a graph ----

/** Join edges (pairs of node ids) into the longest runs: at a node the two that carry straight on (within `bend` degrees) are one wire. */
function chain(at: (n: number) => V3, edges: Array<[number, number]>, bend: number): { nodes: number[]; closed: boolean }[] {
  const touch = new Map<number, number[]>();
  edges.forEach(([a, b], e) => { for (const n of [a, b]) { const l = touch.get(n); if (l) l.push(e); else touch.set(n, [e]); } });
  const other = (e: number, n: number) => (edges[e]![0] === n ? edges[e]![1] : edges[e]![0]);
  const next = new Map<string, number>(), limit = -Math.cos((bend * Math.PI) / 180);
  for (const [n, list] of touch) {
    const dir = list.map((e) => unit(sub(at(other(e, n)), at(n))));
    const pairs: Array<[number, number, number]> = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const d = dot(dir[i]!, dir[j]!); if (list.length === 2 || d < limit) pairs.push([d, i, j]); }
    const used = new Set<number>();
    for (const [, i, j] of pairs.sort((x, y) => x[0] - y[0])) if (!used.has(i) && !used.has(j)) { used.add(i).add(j); next.set(`${n}:${list[i]}`, list[j]!); next.set(`${n}:${list[j]}`, list[i]!); }
  }
  const done = new Set<number>(), out: { nodes: number[]; closed: boolean }[] = [];
  const walk = (e: number, from: number) => {
    const nodes = [from];
    for (let cur: number | undefined = e, n = from; cur !== undefined && !done.has(cur);) { done.add(cur); n = other(cur, n); nodes.push(n); cur = next.get(`${n}:${cur}`); }
    const closed = nodes.length > 3 && nodes[0] === nodes.at(-1);
    if (closed) nodes.pop();
    out.push({ nodes, closed });
  };
  // open runs from their ends first, then what is left are loops
  edges.forEach(([a, b], e) => { for (const n of [a, b]) if (!done.has(e) && !next.has(`${n}:${e}`)) walk(e, n); });
  edges.forEach(([a], e) => { if (!done.has(e)) walk(e, a); });
  return out;
}

const edgeKey = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

function rim(s: Surface): Wire[] {
  const n = new Map<string, number>();
  for (const [a, b, c] of s.tris) for (const k of [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)]) n.set(k, (n.get(k) ?? 0) + 1);
  const single = [...n].filter(([, c]) => c === 1).map(([k]) => k.split(',').map(Number) as [number, number]);
  // faces tessellated apart leave hairline cracks: a side with another single side running along it is not a border
  const near = Math.max(0.05, len(sub(bounds(s.verts).max, bounds(s.verts).min)) * 2e-4);
  const beside = (p: V3, [a, b]: [number, number]) => {
    const d = sub(s.verts[b]!, s.verts[a]!), t = Math.max(0, Math.min(1, dot(sub(p, s.verts[a]!), d) / (dot(d, d) || 1)));
    return len(sub(p, add(s.verts[a]!, mul(d, t)))) < near;
  };
  const open = single.filter((e, i) => { const m = mul(add(s.verts[e[0]]!, s.verts[e[1]]!), 0.5); return !single.some((o, j) => j !== i && beside(m, o)); });
  return chain((i) => s.verts[i]!, open, 180).map((c) => ({ points: c.nodes.map((i) => s.verts[i]!), closed: c.closed, rim: true }));
}

// ---- sections ----

function sections(s: Surface, spacing: number): Frame {
  const b = bounds(s.verts), size = sub(b.max, b.min);
  const [u, v] = [0, 1, 2].sort((i, j) => size[j]! - size[i]!) as [number, number, number];
  const planes = (axis: number) => {
    const n = Math.max(1, Math.round(size[axis]! / spacing)), mid = (b.min[axis]! + b.max[axis]!) / 2;
    return Array.from({ length: n }, (_, i) => mid + (i - (n - 1) / 2) * spacing);
  };
  const cut = (axis: number, at: number): Wire[] => {
    const d = s.verts.map((p) => p[axis]! - at || 1e-9);
    const ids = new Map<string, number>(), pts: V3[] = [], segs: Array<[number, number]> = [];
    const point = (i: number, j: number) => {
      const k = edgeKey(i, j);
      let id = ids.get(k);
      if (id === undefined) { const f = d[i]! / (d[i]! - d[j]!); id = pts.push(add(s.verts[i]!, mul(sub(s.verts[j]!, s.verts[i]!), f))) - 1; ids.set(k, id); }
      return id;
    };
    for (const t of s.tris) {
      const hits: number[] = [];
      for (let k = 0; k < 3; k++) { const i = t[k]!, j = t[(k + 1) % 3]!; if (d[i]! * d[j]! < 0) hits.push(point(i, j)); }
      if (hits.length === 2) segs.push([hits[0]!, hits[1]!]);
    }
    return chain((i) => pts[i]!, segs, 180).map((c) => ({ points: c.nodes.map((i) => pts[i]!), closed: c.closed }));
  };
  const first = planes(u).flatMap((x) => cut(u, x)), across = planes(v);
  let joints = 0;
  for (const w of first) for (const at of across) w.points.forEach((p, i) => { const q = w.points[i + 1] ?? (w.closed ? w.points[0]! : null); if (q && p[v]! > at + 1e-7 !== q[v]! > at + 1e-7) joints++; });
  return { wires: [...first, ...across.flatMap((x) => cut(v, x))], joints };
}

// ---- cage or body edges ----

/** The given edges laid along the skin (a SubD cage stands outside it), runs that carry straight on joined into one wire. */
function along(s: Surface, o: FrameOptions): Frame {
  const ids = new Map<string, number>(), pts: V3[] = [], edges: Array<[number, number]> = [];
  const id = (p: V3) => { const k = p.map((x) => Math.round(x * 1000)).join(); let i = ids.get(k); if (i === undefined) { i = pts.push(p) - 1; ids.set(k, i); } return i; };
  for (const e of o.edges ?? []) for (let i = 1; i < e.length; i++) { const a = id(e[i - 1]!), b = id(e[i]!); if (a !== b) edges.push([a, b]); }
  if (!edges.length) throw new Error('noEdges');
  const tree = new Tree(s.verts, s.tris), b = bounds(s.verts), step = len(sub(b.max, b.min)) / 150;
  const runs = chain((i) => pts[i]!, edges, 45);
  if (runs.length > MAX_WIRES) throw new Error('tooFine');
  const wires = runs.map((c): Wire => ({ points: follow(tree, c.nodes.map((i) => pts[i]!), c.closed, step), closed: c.closed }));
  // where a wire passes through or ends on a point another also uses
  const uses = new Map<number, number>();
  for (const c of runs) for (const n of new Set(c.nodes)) uses.set(n, (uses.get(n) ?? 0) + 1);
  return { wires, joints: [...uses.values()].filter((n) => n > 1).length };
}

// ---- square grid ----

function grid(s: Surface, o: FrameOptions): Frame {
  const net = drape(s, { cell: o.spacing, wire: 0, frame: coverFrame(o.front ?? [0, -1, 0], o.up ?? [0, 0, 1], o.angle ?? 0), start: o.start ?? null });
  const ids = new Map<string, number>(), pts: V3[] = [];
  const id = (k: Parameters<typeof net.nodes.get>[0]) => { let i = ids.get(String(k)); if (i === undefined) { i = pts.push(net.nodes.get(k)!) - 1; ids.set(String(k), i); } return i; };
  const tree = new Tree(s.verts, s.tris);
  const edges = netEdges(net).map(([a, b]): [number, number] => [id(a), id(b)]);
  const wires = chain((i) => pts[i]!, edges, 45).map((c): Wire => ({ points: follow(tree, c.nodes.map((i) => pts[i]!), c.closed, o.spacing / 4), closed: c.closed }));
  return { wires, joints: net.nodes.size };
}

/** A line through `pts` that stays on the surface between them. */
function follow(tree: Tree, pts: V3[], closed: boolean, step: number): V3[] {
  const out: V3[] = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!, parts = Math.max(1, Math.ceil(len(sub(b, a)) / step));
    for (let k = 0; k < parts; k++) out.push(tree.nearest(add(a, mul(sub(b, a), k / parts))).point);
  }
  if (!closed) out.push(tree.nearest(pts.at(-1)!).point);
  return out;
}

// ---- triangles and hexagons ----

/** The same surface with no edge longer than `max` (shared edges are split once, so it stays closed). */
function refine(s: Surface, max: number): { verts: V3[]; tris: Tri[] } {
  const verts = s.verts.slice();
  let tris = s.tris.slice();
  for (let pass = 0; pass < 12 && tris.length < 300_000; pass++) {
    const mid = new Map<string, number>();
    const split = (a: number, b: number): number | undefined => {
      if (len(sub(verts[a]!, verts[b]!)) <= max) return undefined;
      const k = edgeKey(a, b);
      let m = mid.get(k);
      if (m === undefined) { m = verts.push(mul(add(verts[a]!, verts[b]!), 0.5)) - 1; mid.set(k, m); }
      return m;
    };
    const out: Tri[] = [];
    let changed = false;
    for (let [a, b, c] of tris) {
      let ab = split(a, b), bc = split(b, c), ca = split(c, a);
      const n = +(ab !== undefined) + +(bc !== undefined) + +(ca !== undefined);
      if (!n) { out.push([a, b, c]); continue; }
      changed = true;
      if (n === 3) { out.push([a, ab!, ca!], [ab!, b, bc!], [ca!, bc!, c], [ab!, bc!, ca!]); continue; }
      // turn it so that the split sides are ab (and bc)
      for (let r = 0; r < 3 && !(ab !== undefined && (n === 1 || bc !== undefined)); r++) { [a, b, c] = [b, c, a]; [ab, bc, ca] = [bc, ca, ab]; }
      if (n === 1) out.push([a, ab!, c], [ab!, b, c]);
      else out.push([ab!, b, bc!], [a, ab!, bc!], [a, bc!, c]);
    }
    tris = out;
    if (!changed) break;
  }
  return { verts, tris };
}

/** Each vertex to its nearest seed, measured along the surface (Dijkstra from all seeds at once). */
function regions(verts: V3[], near: Array<Array<[number, number]>>, seeds: number[]): Int32Array {
  const label = new Int32Array(verts.length).fill(-1), dist = new Float64Array(verts.length).fill(Infinity);
  const heap: Array<[number, number, number]> = [];
  const push = (e: [number, number, number]) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= e[0]) break; heap[i] = heap[p]!; i = p; } heap[i] = e; };
  const pop = () => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[c]![0] >= last[0]) break; heap[i] = heap[c]!; i = c; } heap[i] = last; }
    return top;
  };
  seeds.forEach((v, i) => { dist[v] = 0; push([0, v, i]); });
  while (heap.length) {
    const [d, v, l] = pop();
    if (label[v] !== -1 || d > dist[v]!) continue;
    label[v] = l;
    for (const [w, e] of near[v]!) if (label[w] === -1 && d + e < dist[w]!) { dist[w] = d + e; push([d + e, w, l]); }
  }
  return label;
}

function cells(s: Surface, spacing: number, hex: boolean): Frame {
  const { verts, tris } = refine(s, spacing / 5);
  const near: Array<Array<[number, number]>> = verts.map(() => []);
  const seen = new Set<string>();
  for (const [a, b, c] of tris) for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
    const k = edgeKey(i, j);
    if (!seen.has(k)) { seen.add(k); const e = len(sub(verts[i]!, verts[j]!)); near[i]!.push([j, e]); near[j]!.push([i, e]); }
  }
  // seeds about a spacing apart, taken in a scattered but repeatable order
  const order = verts.map((_, i) => i).sort((i, j) => ((i * 2654435761) >>> 0) - ((j * 2654435761) >>> 0));
  const cell = spacing, taken = new Map<string, V3[]>(), seeds: number[] = [];
  for (const i of order) {
    const p = verts[i]!, c = p.map((x) => Math.floor(x / cell)) as V3;
    let free = true;
    for (let dx = -1; dx <= 1 && free; dx++) for (let dy = -1; dy <= 1 && free; dy++) for (let dz = -1; dz <= 1 && free; dz++) free = !taken.get(`${c[0] + dx},${c[1] + dy},${c[2] + dz}`)?.some((q) => len(sub(p, q)) < 0.85 * spacing);
    if (!free) continue;
    seeds.push(i);
    const k = c.join(), l = taken.get(k); if (l) l.push(p); else taken.set(k, [p]);
  }
  if (seeds.length > 3000) throw new Error('tooFine');
  const tree = new Tree(s.verts, s.tris);
  // even the cells out: each seed to the middle of its region, a few times
  let label = regions(verts, near, seeds);
  for (let pass = 0; pass < 8; pass++) {
    const sum = seeds.map(() => [0, 0, 0] as V3), count = seeds.map(() => 0);
    verts.forEach((p, v) => { const l = label[v]!; if (l >= 0) { sum[l] = add(sum[l]!, p); count[l]!++; } });
    const best = seeds.map(() => Infinity), moved = seeds.slice();
    verts.forEach((p, v) => { const l = label[v]!; if (l < 0 || !count[l]) return; const d = len(sub(p, mul(sum[l]!, 1 / count[l]!))); if (d < best[l]!) { best[l] = d; moved[l] = v; } });
    seeds.splice(0, seeds.length, ...moved);
    label = regions(verts, near, seeds);
  }
  const step = spacing / 5;
  if (!hex) {
    const pairs = new Map<string, [number, number]>();
    for (const t of tris) for (let k = 0; k < 3; k++) { const a = label[t[k]!]!, b = label[t[(k + 1) % 3]!]!; if (a !== b && a >= 0 && b >= 0) pairs.set(edgeKey(a, b), [a, b]); }
    const at = (l: number) => verts[seeds[l]!]!;
    const wires = chain(at, [...pairs.values()], 35).map((c): Wire => ({ points: follow(tree, c.nodes.map(at), c.closed, step), closed: c.closed }));
    return { wires, joints: seeds.length };
  }
  // the honeycomb is the border between regions: a corner where three meet, a side for each pair that touches
  const corners = new Map<string, { sum: V3; n: number; of: number[] }>();
  for (const t of tris) {
    const l = [label[t[0]]!, label[t[1]]!, label[t[2]]!];
    if (new Set(l).size < 3) continue;
    const of = [...l].sort((a, b) => a - b), k = of.join(), c = corners.get(k) ?? { sum: [0, 0, 0] as V3, n: 0, of };
    c.sum = add(c.sum, mul(add(add(verts[t[0]]!, verts[t[1]]!), verts[t[2]]!), 1 / 3)); c.n++;
    corners.set(k, c);
  }
  const list = [...corners.values()], pts = list.map((c) => tree.nearest(mul(c.sum, 1 / c.n)).point);
  const sides = new Map<string, number[]>();
  list.forEach((c, i) => { const [a, b, d] = c.of as [number, number, number]; for (const k of [edgeKey(a, b), edgeKey(b, d), edgeKey(a, d)]) { const l = sides.get(k); if (l) l.push(i); else sides.set(k, [i]); } });
  const wires = [...sides.values()].filter((l) => l.length === 2).map(([i, j]): Wire => ({ points: follow(tree, [pts[i!]!, pts[j!]!], false, step), closed: false }));
  return { wires, joints: list.length };
}

// ---- making them ----

/** One closed tube per wire, `gauge` across. Wires that cross run into each other (a slicer makes them one piece). */
export function tubes(wires: Wire[], gauge: number, sides = 8): { vertices: Float32Array; indices: Uint32Array } {
  const v: number[] = [], f: number[] = [], r = gauge / 2;
  for (const w of wires) {
    const p = w.points.filter((q, i) => !i || len(sub(q, w.points[i - 1]!)) > 1e-6);
    const closed = w.closed && p.length > 2;
    if (p.length < 2) continue;
    const base = v.length / 3, n = p.length;
    let side: V3 | null = null;
    for (let i = 0; i < n; i++) {
      const prev = p[i - 1] ?? (closed ? p[n - 1]! : p[i]!), next = p[i + 1] ?? (closed ? p[0]! : p[i]!);
      const along = unit(sub(next, prev));
      // carry the ring's zero direction along the wire, so the tube does not twist
      let u: V3 = side ? sub(side, mul(along, dot(side, along))) : cross(along, Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
      u = len(u) > 1e-6 ? unit(u) : unit(cross(along, [0, 1, 0]));
      side = u;
      const q = cross(along, u);
      for (let k = 0; k < sides; k++) { const a = (2 * Math.PI * k) / sides; v.push(...add(p[i]!, add(mul(u, r * Math.cos(a)), mul(q, r * Math.sin(a))))); }
    }
    const at = (i: number, k: number) => base + (i % n) * sides + (k % sides);
    // a closed wire: join the last ring to the first at the matching turn
    let turn = 0;
    if (closed) {
      const first = (k: number): V3 => [v[3 * at(0, k)]!, v[3 * at(0, k) + 1]!, v[3 * at(0, k) + 2]!], last: V3 = [v[3 * at(n - 1, 0)]!, v[3 * at(n - 1, 0) + 1]!, v[3 * at(n - 1, 0) + 2]!];
      for (let k = 1; k < sides; k++) if (len(sub(sub(first(k), p[0]!), sub(last, p[n - 1]!))) < len(sub(sub(first(turn), p[0]!), sub(last, p[n - 1]!)))) turn = k;
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < sides; k++) {
      const t = i === n - 1 ? turn : 0, a = at(i, k), b = at(i, k + 1), c = at(i + 1, k + 1 + t), d = at(i + 1, k + t);
      f.push(a, b, c, a, c, d);
    }
    if (!closed) for (let k = 1; k + 1 < sides; k++) f.push(at(0, 0), at(0, k + 1), at(0, k), at(n - 1, 0), at(n - 1, k), at(n - 1, k + 1));
  }
  return { vertices: new Float32Array(v), indices: new Uint32Array(f) };
}

export interface CutList { rows: Array<{ n: number; rim: boolean; length: number }>; total: number; /** grams */ weight: number; joints: number }
export function cutList(wires: Wire[], gauge: number, density: number, joints: number): CutList {
  const rows = wires.map((w, i) => ({ n: i + 1, rim: !!w.rim, length: wireLength(w) }));
  const total = rows.reduce((s, r) => s + r.length, 0);
  return { rows, total, weight: (Math.PI * (gauge / 2) ** 2 * total * density) / 1e6, joints };
}
export const cutListCsv = (c: CutList): string => ['wire,type,length_mm', ...c.rows.map((r) => `${r.n},${r.rim ? 'rim' : 'wire'},${r.length.toFixed(1)}`), `total,,${c.total.toFixed(1)}`, `weight_g,,${c.weight.toFixed(1)}`, `joints,,${c.joints}`, ''].join('\n');

/** The wire centre lines as a STEP file (mm), for bending or for sweeping in another CAD. */
export function stepCurves(wires: Wire[], name: string): string {
  const out: string[] = [];
  let id = 0;
  const put = (s: string) => { out.push(`#${++id}=${s};`); return `#${id}`; };
  const label = name.replace(/[^\w .-]/g, ' ');
  const app = put(`APPLICATION_CONTEXT('automotive design')`);
  const product = put(`PRODUCT('${label}','${label}','',(${put(`PRODUCT_CONTEXT('',${app},'mechanical')`)}))`);
  const def = put(`PRODUCT_DEFINITION('design','',${put(`PRODUCT_DEFINITION_FORMATION('','',${product})`)},${put(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`)})`);
  const mm = put(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`), rad = put(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`), sr = put(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
  const tol = put(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),${mm},'distance_accuracy_value','')`);
  const context = put(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${tol}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('',''))`);
  const real = (x: number) => { const s = String(Math.round(x * 1e4) / 1e4); return s.includes('.') ? s : `${s}.`; };
  const lines = wires.map((w, i) => {
    const pts = w.points.map((p) => put(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`));
    if (w.closed) pts.push(pts[0]!);
    return put(`POLYLINE('wire ${i + 1}',(${pts.join(',')}))`);
  });
  const set = put(`GEOMETRIC_CURVE_SET('',(${lines.join(',')}))`);
  const rep = put(`GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION('${label}',(${set}),${context})`);
  put(`SHAPE_DEFINITION_REPRESENTATION(${put(`PRODUCT_DEFINITION_SHAPE('','',${def})`)},${rep})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('wire frame centre lines'),'2;1');\nFILE_NAME('${label}.step','',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n${out.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
