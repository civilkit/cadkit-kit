// A turned solid with flats around it, or a socket in it: a nut, a screw with a hexagon head or a hexagon or lobed socket. Read from the stored
// shape as a person would draw it: a section turned about the axis (as far out as the corners of the flats, as far in as the socket is wide between
// its flats), then what the flats and the socket take away, as extruded outlines.
import { type V3, add3, cross, dot, unit } from './fcdoc';
import type { OutlineEdge, SolidFaces } from './brep';
import { type Turned, line, point, along, spots, turn } from './curves3';

const TOL = 1e-5, TAU = 2 * Math.PI;
type Face = SolidFaces['faces'][number];
interface Ring { faces: Face[]; outline: OutlineEdge[]; /** nearest and farthest from the axis */ near: number; far: number; lo: number; hi: number; inner: boolean; /** it ends in a cone or a ball: see above */ drilled?: { /** which way along the axis it is open */ open: number; /** how wide it is there */ rim: number }; ends: number[]; until: number[] }

/** The axis most circles of the solid are about. */
function axisOf(s: SolidFaces): { at: V3; k: V3 } | null {
  const seen = new Set<OutlineEdge>(), list: Array<{ at: V3; k: V3; n: number }> = [];
  for (const e of s.faces.flatMap((f) => f.edges)) {
    if (e.type !== 2 || seen.has(e)) continue;
    seen.add(e);
    const c = point(e.place, e.v, 0), k = unit(along(e.place, e.v, 3))!, had = list.find((a) => Math.abs(dot(a.k, k)) > 1 - 1e-9 && Math.hypot(...cross(add3(c, a.at, -1), a.k)) < TOL);
    if (had) had.n++; else list.push({ at: c, k, n: 1 });
  }
  return list.sort((a, b) => b.n - a.n)[0] ?? null;
}

export function axialOf(s: SolidFaces): Turned | null {
  const ax = axisOf(s);
  if (!ax) return null;
  const k = (ax.k[2] || ax.k[1] || ax.k[0]) < 0 ? (ax.k.map((v) => -v + 0) as V3) : ax.k, at = ax.at, X = unit(cross(k, Math.abs(k[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]))!;
  const z = (p: V3) => dot(add3(p, at, -1), k), r = (p: V3) => Math.hypot(...cross(add3(p, at, -1), k)), spot = (a: number, h: number): V3 => add3(add3(at, X, a), k, h), upright = (e: OutlineEdge) => e.type === 1 && Math.abs(Math.abs(dot(unit(along(e.place, e.v, 3))!, k)) - 1) < 1e-9;
  const about = (e: OutlineEdge) => e.type === 2 && r(point(e.place, e.v, 0)) < TOL && Math.abs(Math.abs(dot(unit(along(e.place, e.v, 3))!, k)) - 1) < 1e-9;
  /** the angle about the axis of a curve that lies in a plane through it; null when it does not */
  const angle = (e: OutlineEdge): number | null => {
    const q = spots(e)?.map((p) => add3(p, at, -1)), far = q?.reduce((a, b) => (Math.hypot(...cross(b, k)) > Math.hypot(...cross(a, k)) ? b : a)), Y = cross(k, X);
    if (!q || !far || Math.hypot(...cross(far, k)) < TOL) return null;
    const a = Math.atan2(dot(far, Y), dot(far, X));
    return q.some((p) => Math.abs(dot(p, Y) * Math.cos(a) - dot(p, X) * Math.sin(a)) > TOL) ? null : a;
  };
  const meridian = (e: OutlineEdge) => angle(e) !== null;
  const round: Face[] = [], flats: Face[] = [];
  for (const f of s.faces) {
    if (f.edges.some((e) => !spots(e) && e.type !== 5 && e.type !== 4)) return null;
    if (f.surface === 'plane') { const c = Math.abs(dot(f.normal!, k)); if (c > 1 - 1e-9) round.push(f); else if (c < 1e-9) flats.push(f); else return null; continue; }
    if (f.surface === 'other' && f.edges.every((e) => about(e) || meridian(e))) { round.push(f); continue; }
    if (!f.v || !f.place || f.surface === 'other') return null;
    const o = point(f.place, f.v, 0), d = unit(along(f.place, f.v, 3))!;
    if (r(o) < TOL && (f.surface === 'sphere' || Math.abs(Math.abs(dot(d, k)) - 1) < 1e-9)) round.push(f);
    else if (f.surface === 'cylinder' && Math.abs(Math.abs(dot(d, k)) - 1) < 1e-9) flats.push(f); else return null;
  }
  if (!flats.length) return null;
  // the flats that go around together, each between two upright edges it shares with the next
  const rings: Ring[] = [], left = new Set(flats);
  while (left.size) {
    const first = [...left][0], faces: Face[] = [], outline: OutlineEdge[] = [];
    for (let f: Face | undefined = first, from: OutlineEdge | undefined; f;) {
      left.delete(f); faces.push(f);
      const ups: OutlineEdge[] = f.edges.filter(upright);
      if (ups.length !== 2) return null;
      from ??= ups[0];
      const to: OutlineEdge = ups.find((e) => e !== from)!, a = spots(from)![0], b = spots(to)![0], A = add3(a, k, -z(a)), B = add3(b, k, -z(b));
      if (f.surface === 'plane') outline.push(line(A, B));
      else { // the arc that goes by the rest of its edge
        const o = point(f.place!, f.v!, 0), c = add3(o, k, -z(o)), rad = f.v![12], x = unit(add3(A, c, -1))!, y = cross(k, x), turn = (p: V3) => { const d = add3(p, c, -1), t = Math.atan2(dot(d, y), dot(d, x)); return t < -1e-9 ? t + TAU : t; }, end = turn(B), other = f.edges.filter((e) => !ups.includes(e)).map(spots).find(Boolean);
        if (!other) return null;
        const mid = turn(other[other.length >> 1]), v = [...c, ...k, ...x, ...y, rad];
        outline.push({ type: 2, v, place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], t0: mid < end ? 0 : end, t1: mid < end ? end : TAU });
      }
      from = to; f = [...left].find((g) => g.edges.includes(to));
      if (!f && !first.edges.includes(to)) return null;
    }
    if (faces.length < 3) return null;
    // where it is nearest to the axis and farthest from it: at a corner, square to a flat, or on the line through the middle of a round one
    const rs: number[] = [];
    for (const e of outline) {
      const q = spots(e)!; rs.push(r(q[0]), r(q[q.length - 1]));
      if (e.type === 1) { const [a, b] = q, d = add3(b, a, -1), t = -dot(add3(a, at, -1), d) / dot(d, d); if (t > 0 && t < 1) rs.push(r(add3(a, d, t))); }
      else { const c = point(e.place, e.v, 0), x = e.v.slice(6, 9) as V3, y = e.v.slice(9, 12) as V3, out = add3(at, c, -1), a = Math.atan2(dot(out, y), dot(out, x)); for (const t of [a, a + Math.PI, a + TAU, a + 3 * Math.PI, a - Math.PI]) if (t > e.t0 && t < e.t1) rs.push(r(add3(add3(c, x, e.v[12] * Math.cos(t)), y, e.v[12] * Math.sin(t)))); }
    }
    const hs = faces.flatMap((f) => f.edges.filter(upright)).flatMap((e) => spots(e)!.map(z));
    rings.push({ faces, outline, near: Math.min(...rs), far: Math.max(...rs), lo: Math.min(...hs), hi: Math.max(...hs), inner: false, ends: [], until: [] });
  }
  // a socket has the turned body around it
  for (const g of rings) g.inner = round.some((f) => { const e = f.edges.filter(about), h = e.map((x) => z(point(x.place, x.v, 0))); return e.length > 1 && f.surface !== 'plane' && e.every((x) => x.v[12] > g.far - TOL) && Math.min(...h) < g.hi - TOL && Math.max(...h) > g.lo + TOL; }) || (rings.length > 1 && rings.some((o) => o !== g && o.far > g.far + TOL && o.lo < g.hi - TOL && o.hi > g.lo + TOL));
  // the section of each turned face: from one of its bounds to the other, a bound at flats taken at the corner (outside) or at the middle of a flat (socket)
  const out: OutlineEdge[] = [], had = new Set<string>(), axis: number[] = [];
  const add = (e: OutlineEdge) => { const q = spots(e)!.map((p) => [r(p), z(p)].map((v) => (v + 0).toFixed(4)).join()), key = [q[0], q[q.length - 1]].sort().join(';'); if (q[0] === q[q.length - 1] || had.has(key)) return false; had.add(key); out.push(e); return true; };
  type Bound = { r: number; z: number; g?: Ring };
  const byKey = new Map<string, { f: Face; at: Bound[] }>();
  for (const f of round) {
    const at0: Bound[] = [];
    for (const e of f.edges) {
      const g = rings.find((x) => x.faces.some((h) => h.edges.includes(e)));
      if (g) { if (!at0.some((b) => b.g === g)) at0.push({ r: g.inner ? g.near : g.far, z: z(spots(e)?.[0] ?? point(e.place, e.v, 0)), g }); continue; }
      if (about(e)) { const b = { r: e.v[12], z: z(point(e.place, e.v, 0)) }; if (!at0.some((c) => !c.g && Math.abs(c.r - b.r) < TOL && Math.abs(c.z - b.z) < TOL)) at0.push(b); continue; }
      if (!meridian(e)) return null; // (else it is the seam of the face)
    }
    // (two halves of one face give the same)
    const id = f.surface + at0.map((b) => `${b.r.toFixed(4)},${b.g ? 'g' + rings.indexOf(b.g) : b.z.toFixed(4)}`).sort().join(';');
    byKey.set(id, { f, at: at0 });
  }
  const last: NonNullable<Turned['then']> = [], section = (edges: OutlineEdge[]): Turned => ({ kind: 'turned', edges, at, axis: k, normal: cross(X, k) });
  for (const g of rings) {
    if (!g.inner) continue;
    const mine = [...byKey.values()].filter((x) => x.at.some((b) => b.g === g)), other = (x: { at: Bound[] }) => x.at.find((b) => b.g !== g), end = mine.find((x) => (other(x)?.r ?? 0) < g.near), mouth = mine.find((x) => x !== end);
    if (mine.length !== 2 || !end || !mouth) return null;
    if (end.f.surface === 'plane') continue;
    const rim = other(mouth), low = other(end) ?? end.at[0];
    if (!rim) return null;
    g.drilled = { open: Math.sign(rim.z - low.z), rim: mouth.f.surface === 'plane' ? Infinity : rim.r };
    for (const x of [end, mouth]) for (const b of x.at) if (b.g === g) b.r = g.far;
    if (mouth.f.surface === 'plane') continue;
    // the countersink is left out of the section, whose top goes on to the hole, and is turned away at the end
    const top = [...byKey.values()].find((x) => x !== mouth && x.at.some((b) => !b.g && Math.abs(b.r - rim.r) < TOL && Math.abs(b.z - rim.z) < TOL)), v = mouth.f.v!;
    if (mouth.f.surface !== 'cone' || !top) return null;
    const up = Math.sign(dot(along(mouth.f.place!, v, 3), k)) || 1, q = g.near * 0.9, h = z(point(mouth.f.place!, v, 0)) + (up * (q - v[12])) / Math.tan(v[13]), over = rim.z + g.drilled.open * rim.r, pts: V3[] = [spot(0, over), spot(rim.r, over), spot(rim.r, rim.z), spot(q, h), spot(0, h)];
    last.push({ op: 'cut', shape: section(pts.map((p, i) => line(p, pts[(i + 1) % 5]))) });
    byKey.delete([...byKey].find(([, x]) => x === mouth)![0]);
    top.at = top.at.map((b) => (!b.g && Math.abs(b.r - rim.r) < TOL ? { r: g.far, z: b.z, g } : b));
  }
  for (const { f, at: b } of byKey.values()) {
    if (f.surface === 'other') { // the curve that is turned is the seam of the face
      const seams = f.edges.filter((e) => !about(e));
      if (!seams.length || b.length !== 2) return null;
      for (const e of seams) add({ ...e, place: turn(e.place, at, k, -angle(e)!) });
      continue;
    }
    if (!b.length || b.length > 2) return null;
    const v = f.v!, o = point(f.place!, v, 0), d = along(f.place!, v, 3), up = Math.sign(dot(d, k)) || 1, zo = z(o);
    if (f.surface === 'plane') {
      const h = z(point(f.place!, f.v!, 0)), [a, c] = b.length > 1 ? [b[0].r, b[1].r] : [0, b[0].r];
      for (const x of b) if (x.g) x.g.ends.push(h);
      for (const x of b) if (x.g) x.g.until.push(h);
      add(line(spot(a, h), spot(c, h)));
      if (b.length < 2) axis.push(h);
      continue;
    }
    if (f.surface === 'cylinder') { if (b.length < 2 || b.some((x) => x.g)) return null; add(line(spot(v[12], b[0].z), spot(v[12], b[1].z))); continue; }
    if (f.surface === 'cone') { // radius v[12] at the origin, half angle v[13]
      const slope = Math.tan(v[13]), zAt = (q: number) => zo + (up * (q - v[12])) / slope;
      if (Math.abs(slope) < 1e-9) return null;
      const pts = b.map((x) => (x.g ? { r: x.r, z: zAt(x.r) } : x));
      if (b.length < 2) { pts.push({ r: 0, z: zAt(0) }); axis.push(zAt(0)); }
      for (const [i, x] of b.entries()) if (x.g) {
        const rim = pts[1 - i], q = x.g.near * 0.95;
        x.g.ends.push(pts[i].z); x.g.until.push(rim.z);
        // a flange that slopes away from the flats: they are cut down to its rim, and the slope is turned on again
        if (!x.g.inner && rim.r > x.g.far + TOL) { const w = [spot(q, zAt(q)), spot(rim.r, rim.z), spot(q, rim.z)]; last.push({ op: 'add', shape: section(w.map((p, j) => line(p, w[(j + 1) % 3]))) }); }
      }
      add(line(spot(pts[0].r, pts[0].z), spot(pts[1].r, pts[1].z)));
      continue;
    }
    // a ball or a tube: an arc of its circle
    const c0 = f.surface === 'torus' ? v[12] : 0, R = f.surface === 'torus' ? v[13] : v[12];
    const pts = b.map((x) => { if (!x.g) return x; const h = Math.sqrt(Math.max(0, R * R - (x.r - c0) ** 2)); return { r: x.r, z: Math.abs(zo + h - x.z) < Math.abs(zo - h - x.z) ? zo + h : zo - h }; });
    if (b.length < 2) { if (c0) return null; const p = f.edges.map(spots).filter(Boolean).flat() as V3[], far = pts[0].z > zo ? 1 : -1, pole = p.some((q) => Math.sign(z(q) - zo) !== far && Math.abs(z(q) - zo) > TOL) ? -far : far; pts.push({ r: 0, z: zo + pole * R }); axis.push(zo + pole * R); }
    for (const [i, x] of b.entries()) if (x.g) { x.g.ends.push(pts[i].z); x.g.until.push(pts[1 - i].z); }
    const t = pts.map((p) => Math.atan2(p.z - zo, p.r - c0)), [a, e] = Math.abs(t[1] - t[0]) <= Math.PI ? [Math.min(...t), Math.max(...t)] : [Math.max(...t), Math.min(...t) + TAU];
    add({ type: 2, v: [...spot(c0, zo), ...cross(X, k), ...X, ...k, R], place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], t0: a, t1: e });
  }
  const tools: NonNullable<Turned['then']> = [];
  for (const g of rings) {
    if (g.ends.length !== 2) return null;
    const [a, b] = g.ends, q = g.inner && !g.drilled ? g.near : g.far;
    add(line(spot(q, a), spot(q, b)));
    let lo = Math.min(...g.until, ...g.ends), hi = Math.max(...g.until, ...g.ends), wide = g.far * 1.25 + 1;
    const y = cross(k, X);
    if (g.drilled) { // from inside the solid under the hole to the top of it, a little way into the wall
      const wall = Math.min(...out.flatMap((e) => (e.type === 1 ? [spots(e)!] : [])).filter(([p, w]) => Math.abs(r(p) - r(w)) < TOL && r(p) > g.far + TOL && Math.min(z(p), z(w)) < Math.max(a, b) && Math.max(z(p), z(w)) > Math.min(a, b)).map(([p]) => r(p)), 2 * g.far);
      const under = 0.6 * (g.far - g.near) + Math.abs(a - b) * 0.2;
      [lo, hi] = g.drilled.open > 0 ? [Math.min(a, b) - under, Math.max(a, b)] : [Math.min(a, b), Math.max(a, b) + under];
      wide = Math.min(g.far + 0.1 * (wall - g.far), (g.far + g.drilled.rim) / 2);
    }
    const lift = (e: OutlineEdge): OutlineEdge => ({ ...e, place: e.place.map((v, i) => (i % 4 === 3 ? v + k[i >> 2] * lo : v)) });
    const edges = [...g.outline, ...(g.inner && !g.drilled ? [] : [{ type: 2, v: [...at, ...k, ...X, ...y, wide], place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], t0: 0, t1: TAU }])].map(lift);
    tools.push({ op: g.drilled ? 'add' : 'cut', shape: { kind: 'prism', edges, at: spot(0, lo), dir: k, height: hi - lo } });
  }
  axis.sort((a, b) => a - b);
  if (axis.length % 2 || out.length < 3) return null;
  for (let i = 0; i < axis.length; i += 2) add(line(spot(0, axis[i]), spot(0, axis[i + 1])));
  return { ...section(out), then: [...tools, ...last] };
}
