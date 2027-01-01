// The solid of a script object (a wall, a beam, stock, a tool bit, a tube): its program is not in the file, but many of these solids are an
// outline that is extruded, or a section turned about an axis. This reads which, from the stored shape; the solid is then drawn that way
// and compared with the stored one like every other step.
import { type V3, add3, cross, dot, unit } from './fcdoc';
import { axialOf } from './axial';
import { type OutlineEdge, brepSolids, type SolidFaces } from './brep';

import { type Prism, type Turned, along, line, point, spots, turn } from './curves3';

const TOL = 1e-5;
export type Plain = Prism | Turned;

/** An outline and how far it goes along `n`: every edge lies in one of two planes, or runs straight from one to the other. */
function prismAlong(s: SolidFaces, edges: OutlineEdge[], n: V3): Prism | null {
  let lo = Infinity, hi = -Infinity;
  const at: Array<number[]> = [];
  for (const e of edges) { const q = spots(e); if (!q) return null; const h = q.map((p) => dot(p, n)); at.push(h); lo = Math.min(lo, ...h); hi = Math.max(hi, ...h); }
  if (hi - lo < 1e-4) return null;
  const low: OutlineEdge[] = [];
  for (const [i, e] of edges.entries()) {
    const h = at[i], a = Math.min(...h), b = Math.max(...h);
    if (b - a < TOL) { if (Math.abs(a - lo) < TOL) low.push(e); else if (Math.abs(b - hi) > TOL) return null; continue; }
    if (e.type !== 1 || b - a < hi - lo - TOL || Math.abs(Math.abs(dot(unit(along(e.place, e.v, 3))!, n)) - 1) > 1e-9) return null;
  }
  return low.length ? { kind: 'prism', edges: low, at: spots(low[0])![0], dir: n, height: hi - lo } : null;
}

/**
 * A solid in layers along `n`: every face is flat and square to `n`, or stands straight up. Between two heights at which something begins or ends the
 * outline stays the same, and each such layer is an extruded outline of its own (a plate with a blind hole, a stepped block, a wall with openings).
 */
export function layersAlong(s: SolidFaces, n: V3, most = 12): Prism | null {
  const levels: number[] = [], level = (h: number) => { if (!levels.some((x) => Math.abs(x - h) < TOL)) levels.push(h); };
  interface Upright { lines: Array<{ p: V3; lo: number; hi: number }>; flat: Array<{ e: OutlineEdge; h: number }>; normal?: V3 }
  const sides: Upright[] = [];
  for (const f of s.faces) {
    const side: Upright = { lines: [], flat: [], normal: f.normal };
    for (const e of f.edges) {
      const q = spots(e); if (!q) return null;
      const h = q.map((p) => dot(p, n)), a = Math.min(...h), b = Math.max(...h);
      if (b - a < TOL) { side.flat.push({ e, h: a }); level(a); }
      else if (e.type === 1 && Math.abs(Math.abs(dot(unit(along(e.place, e.v, 3))!, n)) - 1) < 1e-9) { side.lines.push({ p: add3(q[0], n, -h[0]), lo: a, hi: b }); level(a); level(b); }
      else return null;
    }
    const across = f.normal ? Math.abs(dot(f.normal, n)) : 0;
    if (across > 1 - 1e-9) { if (side.lines.length) return null; continue; }
    if (across > 1e-9) return null;
    sides.push(side);
  }
  levels.sort((a, b) => a - b);
  if (levels.length < 2 || levels.length > most + 1) return null;
  const out: Prism[] = [];
  for (let i = 0; i + 1 < levels.length; i++) {
    const [a, b] = [levels[i], levels[i + 1]], mid = (a + b) / 2, edges: OutlineEdge[] = [];
    for (const f of sides) {
      const hs = [...f.flat.map((x) => x.h), ...f.lines.flatMap((l) => [l.lo, l.hi])], lo = Math.min(...hs), hi = Math.max(...hs);
      if (mid < lo || mid > hi) continue;
      if (f.normal) { // a flat side can have steps: it is there between the first and the second upright edge at this height, the third and the fourth ...
        const d = cross(n, f.normal), here = f.lines.filter((l) => l.lo < mid && l.hi > mid).map((l) => add3(l.p, n, a)).sort((p, q) => dot(p, d) - dot(q, d));
        if (!here.length || here.length % 2) return null;
        for (let j = 0; j < here.length; j += 2) edges.push(line(here[j], here[j + 1]));
      } else { // a round one goes from one height to one other
        const low = f.flat.filter((x) => Math.abs(x.h - lo) < TOL);
        if (!low.length || f.flat.some((x) => Math.abs(x.h - lo) > TOL && Math.abs(x.h - hi) > TOL) || f.lines.some((l) => Math.abs(l.lo - lo) > TOL || Math.abs(l.hi - hi) > TOL)) return null;
        for (const { e } of low) edges.push({ ...e, place: e.place.map((v, k) => (k % 4 === 3 ? v + n[k >> 2] * (a - lo) : v)) });
      }
    }
    if (!edges.length) return null;
    out.push({ kind: 'prism', edges, at: spots(edges[0])![0], dir: n, height: b - a });
  }
  return { ...out[0], ...(out.length > 1 ? { more: out.slice(1) } : {}) };
}

/** A section and its axis: every edge is a full circle about the axis, or lies in a plane through it. */
function turnedOf(s: SolidFaces, edges: OutlineEdge[]): Turned | null {
  const rings = edges.filter((e) => e.type === 2 && Math.abs(e.t1 - e.t0) > 2 * Math.PI - 1e-9), first = rings[0];
  if (!first) return null;
  const at = point(first.place, first.v, 0), k = unit(along(first.place, first.v, 3))!, X = unit(cross(k, Math.abs(k[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]))!, Y = cross(k, X);
  const flatten = (p: V3): [number, number, number] => { const d = [p[0] - at[0], p[1] - at[1], p[2] - at[2]] as V3; return [dot(d, X), dot(d, Y), dot(d, k)]; };
  const isRing = (e: OutlineEdge) => { if (e.type !== 2) return false; const [x, y] = flatten(point(e.place, e.v, 0)); return Math.hypot(x, y) < TOL && Math.abs(Math.abs(dot(unit(along(e.place, e.v, 3))!, k)) - 1) < 1e-9; };
  const spot = (r: number, z: number): V3 => add3(add3(at, X, r), k, z), out: OutlineEdge[] = [], had = new Set<string>(), axis = new Set<number>();
  const add = (e: OutlineEdge) => { // once: the two halves of a face give the same section
    const q = spots(e)!.map(flatten), key = [q[0], q.at(-1)!].map((p) => p.map((v) => (v + 0).toFixed(4)).join()).sort().join(';') + q[q.length >> 1].map((v) => (v + 0).toFixed(3)).join();
    if (had.has(key)) return;
    had.add(key); out.push(e);
    for (const p of [q[0], q.at(-1)!]) if (Math.abs(p[0]) < TOL) axis.add(+p[2].toFixed(5));
  };
  for (const f of s.faces) {
    if (f.surface === 'plane') {
      if (f.edges.some((e) => !isRing(e) && !(e.type === 1))) return null;
      const r = [...new Set(f.edges.filter(isRing).map((e) => +e.v[12].toFixed(6)))].sort((a, b) => a - b);
      if (!r.length || r.length > 2) return null;
      const z = flatten(point(f.edges.find(isRing)!.place, f.edges.find(isRing)!.v, 0))[2];
      add(line(spot(r.length > 1 ? r[0] : 0, z), spot(r.at(-1)!, z)));
      continue;
    }
    for (const e of f.edges) {
      if (isRing(e)) continue;
      const q = spots(e)?.map(flatten), far = q?.reduce((a, b) => (Math.hypot(b[0], b[1]) > Math.hypot(a[0], a[1]) ? b : a));
      if (!q || !far || Math.hypot(far[0], far[1]) < TOL) return null;
      const a = Math.atan2(far[1], far[0]);
      if (q.some((p) => Math.abs(p[1] * Math.cos(a) - p[0] * Math.sin(a)) > TOL)) return null;
      add({ ...e, place: turn(e.place, at, k, -a) });
    }
  }
  // where the section ends on the axis it is closed along it
  const z = [...axis].sort((a, b) => a - b);
  if (z.length % 2 || out.length < 2) return null;
  for (let i = 0; i < z.length; i += 2) out.push(line(spot(0, z[i]), spot(0, z[i + 1])));
  return { kind: 'turned', edges: out, at, axis: k, normal: cross(X, k) };
}

/** The layers that say it with the fewest outlines; of two ways alike, the one the object stands. */
function layered(s: SolidFaces, dirs: V3[], up: V3): Prism | null {
  const size = (p: Prism) => 1 + (p.more?.length ?? 0), all = dirs.slice(0, 20).map((d) => layersAlong(s, (dot(d, up) || d[2] || d[1] || d[0]) < 0 ? (d.map((v) => -v + 0) as V3) : d)).filter((p): p is Prism => !!p);
  return all.sort((a, b) => size(a) - size(b) || Math.abs(dot(b.dir, up)) - Math.abs(dot(a.dir, up)))[0] ?? null;
}

/** The solids of a stored shape as outlines and sections; null when one of them is something else. `up` is the way the object stands. */
export function plainOf(text: string, up: V3, most = 40): Plain[] | null {
  const solids = brepSolids(text);
  if (!solids?.length || solids.length > most) return null;
  const out: Plain[] = [];
  for (const s of solids) {
    if (s.faces.length > 400) return null;
    const seen = new Set<OutlineEdge>(), edges = s.faces.flatMap((f) => f.edges).filter((e) => !seen.has(e) && seen.add(e)), dirs: V3[] = [];
    for (const f of s.faces) if (f.normal && !dirs.some((d) => Math.abs(dot(d, f.normal!)) > 1 - 1e-9)) dirs.push(f.normal);
    const found = dirs.slice(0, 60).map((d) => prismAlong(s, edges, (dot(d, up) || d[2] || d[1] || d[0]) < 0 ? (d.map((v) => -v + 0) as V3) : d)).filter((p): p is Prism => !!p);
    // of a box, the way it stands; else the outline that says most
    const best = found.sort((a, b) => b.edges.length - a.edges.length || Math.abs(dot(b.dir, up)) - Math.abs(dot(a.dir, up)))[0] ?? null, one = best && best.edges.length > 1 ? best : null;
    const t = one ?? turnedOf(s, edges) ?? best ?? axialOf(s) ?? layered(s, dirs, up);
    if (!t) return null;
    out.push(t);
  }
  return out;
}

/**
 * What a script object adds to the solid before it, when that is one extruded outline (the bend and the wall of a sheet): the new edges lie in two
 * planes, or run straight from one to the other. Where the outline meets the solid before, the faces may have grown together: that side is closed
 * with a line. null when it is something else.
 */
export function addedOf(before: string, after: string): Prism[] | null {
  const all = (t: string) => { const b = brepSolids(t); if (b?.length !== 1 || b[0].faces.length > 2000) return null; return { faces: b[0].faces, edges: [...new Set(b[0].faces.flatMap((f) => f.edges))] }; }, A = all(before), B = all(after);
  if (!A || !B) return null;
  const key = (e: OutlineEdge) => { const q = spots(e); if (!q) return ''; const k = q.map((p) => p.map((v) => (v + 0).toFixed(3)).join()); return k[0] < k[k.length - 1] ? k.join(';') : k.reverse().join(';'); };
  const old = new Set(A.edges.map(key)), fresh = B.edges.filter((e) => !old.has(key(e)));
  if (!fresh.length || fresh.length > 400) return null;
  const dirs: V3[] = [];
  for (const f of B.faces) if (f.normal && !dirs.some((d) => Math.abs(dot(d, f.normal!)) > 1 - 1e-9)) dirs.push(f.normal);
  for (const n of dirs.slice(0, 60)) {
    // (the bend and the wall are faces of their own in one plane: the seam between them is no part of the outline)
    const seen = new Set<OutlineEdge>(), seam = new Set<OutlineEdge>();
    for (const f of B.faces) if (f.normal && Math.abs(dot(f.normal, n)) > 1 - 1e-9) for (const e of new Set(f.edges)) (seen.has(e) ? seam : seen).add(e);
    const p = addedAlong(fresh.filter((e) => !seam.has(e)), n); if (p) return p;
  }
  return null;
}

function addedAlong(fresh: OutlineEdge[], n: V3): Prism[] | null {
  const planes = new Map<number, OutlineEdge[]>();
  for (const e of fresh) {
    const h = spots(e)!.map((p) => dot(p, n)), a = Math.min(...h), b = Math.max(...h);
    if (b - a < TOL) { const k = [...planes.keys()].find((x) => Math.abs(x - a) < TOL) ?? a; planes.set(k, [...(planes.get(k) ?? []), e]); continue; }
    if (e.type !== 1 || Math.abs(Math.abs(dot(unit(along(e.place, e.v, 3))!, n)) - 1) > 1e-9) return null;
  }
  if (planes.size !== 2) return null;
  const [lo, hi] = [...planes.keys()].sort((a, b) => a - b), low = loopsOf(planes.get(lo)!), high = loopsOf(planes.get(hi)!);
  if (!low || !high || !low.some((l) => l.length > 2) || low.length !== high.length) return null;
  return low.map((edges) => ({ kind: 'prism', edges, at: spots(edges[0])![0], dir: n, height: hi - lo }));
}

/** The curves end to end as closed outlines; a chain that is open is closed with a line. null when three of them meet in a point. */
function loopsOf(edges: OutlineEdge[]): OutlineEdge[][] | null {
  const left = [...edges], out: OutlineEdge[][] = [], ends = (e: OutlineEdge): [V3, V3] => { const q = spots(e)!; return [q[0], q[q.length - 1]]; }, near = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-4;
  while (left.length) {
    const chain = [left.pop()!]; let [from, to] = ends(chain[0]);
    for (let more = true; more && !near(from, to);) {
      const next = left.filter((e) => ends(e).some((p) => near(p, to)));
      if (next.length > 1) return null;
      more = false;
      if (next.length) { const [a, b] = ends(next[0]); to = near(a, to) ? b : a; }
      else { const back = left.filter((e) => ends(e).some((p) => near(p, from))); if (back.length > 1) return null; if (!back.length) break; next.push(back[0]); const [a, b] = ends(back[0]); from = near(a, from) ? b : a; }
      chain.push(next[0]); left.splice(left.indexOf(next[0]), 1); more = true;
    }
    if (!near(from, to)) chain.push(line(to, from));
    out.push(chain);
  }
  return out;
}
