// The former: the shape shrunk by the wire, hollow, cut into pieces that fit the printer, with pilot holes round each rim and along the two starting
// wires. There is no solid boolean here: the pieces and holes are cut in the surface itself, which is then thickened, so each piece is closed.
import { at, type Net } from './drape';
import { add, area, bounds, clip, cross, dot, len, middle, mul, shrunk, sub, Tree, unit, type Surface, type Tri, type V3 } from './surface';

export interface FormerOptions { wall: number; hole: number; bed: [number, number, number] }
export interface Piece { name: string; positions: Float32Array; size: [number, number, number]; holes: number; fits: boolean }

interface Sheet { verts: V3[]; tris: Tri[]; normals: V3[] }

/** Remove a round prism (along `axis` through `c`) from the sheet's triangles that face it. */
function punch(s: Sheet, c: V3, axis: V3, r: number): void {
  const u = unit(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(axis, u);
  const sides = Array.from({ length: 10 }, (_, k) => add(mul(u, Math.cos((k * Math.PI) / 5)), mul(v, Math.sin((k * Math.PI) / 5))));
  const kept: Tri[] = [];
  for (const t of s.tris) {
    const [a, b, d] = [s.verts[t[0]]!, s.verts[t[1]]!, s.verts[t[2]]!];
    const g = mul(add(add(a, b), d), 1 / 3), reach = Math.max(len(sub(a, g)), len(sub(b, g)), len(sub(d, g))) + r;
    const off = sub(g, c), along = dot(off, axis);
    if (len(off) > reach || Math.abs(along) > reach || dot(cross(sub(b, a), sub(d, a)), axis) <= 0) { kept.push(t); continue; }
    let poly: number[] = [...t];
    const out: number[][] = [];
    for (const n of sides) {
      if (!poly.length) break;
      const h = poly.map((i) => dot(sub(s.verts[i]!, c), n) - r * Math.cos(Math.PI / 10));
      const inside: number[] = [], outside: number[] = [];
      for (let k = 0; k < poly.length; k++) {
        const i = poly[k]!, j = poly[(k + 1) % poly.length]!, hi = h[k]!, hj = h[(k + 1) % poly.length]!;
        (hi <= 0 ? inside : outside).push(i);
        if (hi * hj < 0) {
          const f = hi / (hi - hj), x = s.verts.push(add(s.verts[i]!, mul(sub(s.verts[j]!, s.verts[i]!), f))) - 1;
          s.normals[x] = unit(add(mul(s.normals[i]!, 1 - f), mul(s.normals[j]!, f)));
          inside.push(x); outside.push(x);
        }
      }
      if (outside.length >= 3) out.push(outside);
      poly = inside.length >= 3 ? inside : [];
    }
    if (poly.length === 0 && out.length === 1 && out[0]!.length === 3 && out[0]!.every((i) => (t as number[]).includes(i))) { kept.push(t); continue; }
    for (const p of out) for (let k = 1; k + 1 < p.length; k++) kept.push([p[0]!, p[k]!, p[k + 1]!]);
  }
  s.tris = kept;
}

/** Corners closer than JOIN are one; a corner within ON of an edge splits it; a triangle flatter than ON is dropped. The three must agree (mm). */
const JOIN = 0.01, ON = 0.004;

/** Join corners that are one point, drop flat slivers, and split any edge that another corner lies on, so neighbours share their edges. */
function mend(s: Sheet): Sheet {
  // by distance, not by rounding: two cuts of one edge can differ in the last digit and straddle a rounding step
  const CELL = 0.05, grid = new Map<string, number[]>(), verts: V3[] = [], normals: V3[] = [];
  const id = (i: number): number => {
    const p = s.verts[i]!, q = p.map((x) => Math.floor(x / CELL)) as V3;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const n of grid.get(`${q[0] + dx},${q[1] + dy},${q[2] + dz}`) ?? []) if (len(sub(verts[n]!, p)) < JOIN) return n;
    }
    const n = verts.push(p) - 1, k = q.join(), list = grid.get(k);
    normals.push(s.normals[i]!);
    if (list) list.push(n); else grid.set(k, [n]);
    return n;
  };
  const flat = (a: number, b: number, c: number) => { const p = verts[a]!, q = verts[b]!, r = verts[c]!; return len(cross(sub(q, p), sub(r, p))) < ON * Math.max(len(sub(q, p)), len(sub(r, q)), len(sub(p, r))); };
  let tris = s.tris.map((t): Tri => [id(t[0]), id(t[1]), id(t[2])]).filter(([a, b, c]) => a !== b && b !== c && c !== a && !flat(a, b, c));
  // only the corners of open edges can sit on a neighbour's edge
  const open = new Map<string, number>();
  for (const t of tris) for (let k = 0; k < 3; k++) { const a = t[k]!, b = t[(k + 1) % 3]!, e = a < b ? `${a},${b}` : `${b},${a}`; open.set(e, (open.get(e) ?? 0) + (a < b ? 1 : -1)); }
  const loose = new Set<number>();
  for (const [e, n] of open) if (n !== 0) for (const i of e.split(',')) loose.add(Number(i));
  const sorted = [...loose].sort((a, b) => verts[a]![0] - verts[b]![0]), xs = sorted.map((i) => verts[i]![0]);
  const from = (x: number) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m]! < x) lo = m + 1; else hi = m; } return lo; };
  const on = (a: number, b: number): number[] => {
    if (!loose.has(a) || !loose.has(b)) return [];
    const p = verts[a]!, d = sub(verts[b]!, p), l2 = dot(d, d), found: Array<[number, number]> = [];
    for (let k = from(Math.min(p[0], p[0] + d[0]) - ON); k < xs.length && xs[k]! <= Math.max(p[0], p[0] + d[0]) + ON; k++) {
      const i = sorted[k]!;
      if (i === a || i === b) continue;
      const t = dot(sub(verts[i]!, p), d) / l2;
      const near = JOIN / 2 / Math.sqrt(l2);
      if (t > near && t < 1 - near && len(sub(verts[i]!, add(p, mul(d, t)))) < ON) found.push([t, i]);
    }
    return found.sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  };
  const done: Tri[] = [];
  for (const t of tris) {
    const ring: number[] = [];
    for (let k = 0; k < 3; k++) ring.push(t[k]!, ...on(t[k]!, t[(k + 1) % 3]!));
    if (ring.length === 3) { done.push(t); continue; }
    const c = verts.push(mul(add(add(verts[t[0]]!, verts[t[1]]!), verts[t[2]]!), 1 / 3)) - 1;
    normals.push(unit(add(add(normals[t[0]]!, normals[t[1]]!), normals[t[2]]!)));
    ring.forEach((a, k) => done.push([c, a, ring[(k + 1) % ring.length]!]));
  }
  tris = done;
  return { verts, tris, normals };
}

/** The sheet made solid, `wall` thick inward: the outer face, the inner face and a band round every rim. */
function thicken(s: Sheet, wall: number): number[] {
  const inner = s.verts.map((v, i) => sub(v, mul(s.normals[i]!, wall)));
  // how often each edge is walked one way more than the other: that many bands close the rim there (a sliver can use an edge three times)
  const excess = new Map<string, number>();
  for (const t of s.tris) for (let k = 0; k < 3; k++) { const x = t[k]!, y = t[(k + 1) % 3]!, e = x < y ? `${x},${y}` : `${y},${x}`; excess.set(e, (excess.get(e) ?? 0) + (x < y ? 1 : -1)); }
  const out: number[] = [];
  const tri = (a: V3, b: V3, c: V3) => out.push(...a, ...b, ...c);
  for (const [a, b, c] of s.tris) { tri(s.verts[a]!, s.verts[b]!, s.verts[c]!); tri(inner[c]!, inner[b]!, inner[a]!); }
  for (const [e, n] of excess) {
    const [x, y] = e.split(',').map(Number) as [number, number];
    const [a, b] = n > 0 ? [x, y] : [y, x];
    for (let k = 0; k < Math.abs(n); k++) { tri(s.verts[b]!, s.verts[a]!, inner[a]!); tri(s.verts[b]!, inner[a]!, inner[b]!); }
  }
  return out;
}

export function formerPieces(surface: Surface, net: Net, o: FormerOptions): Piece[] {
  const core = shrunk(surface, net.wire), mid = middle(surface.verts);
  const axes: V3[] = [net.frame.right, net.frame.front, unit(cross(net.frame.right, net.frame.front))];
  if (dot(axes[2]!, net.frame.up) < 0) axes[2] = mul(axes[2]!, -1);
  const span = axes.map((n) => core.reduce<[number, number]>(([lo, hi], v) => { const d = dot(sub(v, mid), n); return [Math.min(lo, d), Math.max(hi, d)]; }, [Infinity, -Infinity]));
  // at least front/back and left/right halves (so each prints open side down), more where a side is longer than the bed
  const count = span.map(([lo, hi], i) => Math.max(i < 2 ? 2 : 1, Math.ceil((hi - lo) / (o.bed[i]! * 0.98))));
  const whole = new Tree(core, surface.tris);
  const marks: V3[] = [];
  const step = Math.max(1, Math.round(40 / net.cell));
  for (const [k, p] of net.nodes) { const [i, j] = at(k); if ((i === 0 || j === 0) && (i + j) % step === 0) marks.push(whole.nearest(p).point); }

  const pieces: Piece[] = [];
  for (let a = 0; a < count[0]!; a++) for (let b = 0; b < count[1]!; b++) for (let c = 0; c < count[2]!; c++) {
    let verts = core, tris = surface.tris, normals = surface.normals;
    [a, b, c].forEach((index, axis) => {
      const [lo, hi] = span[axis]!, at_ = (n: number) => lo + ((hi - lo) * n) / count[axis]!;
      for (const [edge, sign] of [[index, 1], [index + 1, -1]] as const) {
        if (edge === 0 || edge === count[axis]) continue;
        const cut = clip(verts, tris, add(mid, mul(axes[axis]!, at_(edge))), mul(axes[axis]!, sign), normals);
        verts = cut.verts; tris = cut.tris; normals = cut.carry;
      }
    });
    if (area(verts, tris) < 100) continue;   // nothing, or a sliver the cut left
    let sheet: Sheet = mend({ verts: verts.slice(), tris: tris.slice(), normals: normals.slice() });
    let holes = 0;
    if (o.hole > 0) {
      const spots: V3[] = [];
      const want = (p: V3, apart: number) => { if (spots.every((q) => len(sub(p, q)) > apart)) spots.push(p); };
      // 7 mm in from the rim, about every 35 mm
      const walked = new Set<string>(), inward = new Map<number, V3>();
      for (const t of sheet.tris) {
        const g = mul(add(add(sheet.verts[t[0]]!, sheet.verts[t[1]]!), sheet.verts[t[2]]!), 1 / 3);
        for (let k = 0; k < 3; k++) { walked.add(`${t[k]},${t[(k + 1) % 3]}`); inward.set(t[k]!, add(inward.get(t[k]!) ?? [0, 0, 0], unit(sub(g, sheet.verts[t[k]!]!)))); }
      }
      for (const e of walked) {
        const [x, y] = e.split(',').map(Number) as [number, number];
        if (!walked.has(`${y},${x}`)) want(whole.nearest(add(sheet.verts[x]!, mul(unit(inward.get(x)!), 7))).point, 35);
      }
      const size = bounds(sheet.tris.flatMap((t) => t.map((i) => sheet.verts[i]!)));
      for (const m of marks) if (m.every((x, i) => x > size.min[i]! + 2 && x < size.max[i]! - 2) && new Tree(sheet.verts, sheet.tris).nearest(m).dist < 0.5) want(m, 10);
      for (const p of spots) { punch(sheet, p, whole.nearest(p).normal, o.hole / 2); holes++; }
      sheet = mend(sheet);
    }
    const positions = new Float32Array(thicken(sheet, o.wall));
    const local: V3[] = [];
    for (let i = 0; i < positions.length; i += 3) { const d = sub([positions[i]!, positions[i + 1]!, positions[i + 2]!], mid); local.push([dot(d, axes[0]!), dot(d, axes[1]!), dot(d, axes[2]!)]); }
    const bb = bounds(local), size = sub(bb.max, bb.min);
    const sorted = [...size].sort((x, y) => x - y), bed = [...o.bed].sort((x, y) => x - y);
    pieces.push({ name: `former-${String(pieces.length + 1).padStart(2, '0')}-${b >= count[1]! / 2 ? 'front' : 'back'}`, positions, size, holes, fits: sorted.every((x, i) => x <= bed[i]! + 0.01) });
  }
  return pieces;
}
