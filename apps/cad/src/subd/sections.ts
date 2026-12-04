// A SubD body panel from section sketches: each picked sketch holds one open chain (lines, arcs, splines) across the panel; the chains are sampled in
// 3D, `sectionCage` makes a grid of cage points through them and `interpolateCage` moves the points so that the smooth surface passes through the
// samples. The feature keeps `source` so the cage can be rebuilt from the sections later (which replaces any hand edits of the cage). Pure: sketches
// and their frames in, a cage out.
import { subd } from '@ck/part-model';
import { bsplineCurve, fitCurve, joinPoints, sketchOpenChains } from '@kit/sketch';

type P2 = [number, number];
type V3 = [number, number, number];
export interface SketchLike { id?: string; type?: string; points?: Array<{ id: string; x: number; y: number }>; entities?: Array<Record<string, unknown>> }
export interface FrameLike { o: V3; x: V3; y: V3; z: V3 }

const ARC_STEP = Math.PI / 18;   // 10 degrees per sample of an arc

/** The curve of one entity from its first end to its last, as a polyline (null when it cannot be read). */
function curveOf(e: Record<string, unknown>, pt: Map<string, P2>): P2[] | null {
  if (e.type === 'line') { const a = pt.get(String(e.p1)), b = pt.get(String(e.p2)); return a && b ? [a, b] : null; }
  if (e.type === 'arc') {
    const a = pt.get(String(e.p1)), b = pt.get(String(e.p2)), c = pt.get(String(e.c));
    if (!a || !b || !c) return null;
    const r = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
    let sweep = (Math.atan2(b[1] - c[1], b[0] - c[0]) - a0) % (2 * Math.PI);
    if (sweep <= 1e-9) sweep += 2 * Math.PI;
    const n = Math.max(2, Math.ceil(sweep / ARC_STEP));
    return Array.from({ length: n + 1 }, (_, i) => (i === n ? b : [c[0] + r * Math.cos(a0 + (sweep * i) / n), c[1] + r * Math.sin(a0 + (sweep * i) / n)] as P2));
  }
  if ((e.type === 'spline' || e.type === 'cvspline') && Array.isArray(e.pts)) {
    const ps = (e.pts as unknown[]).map((id) => pt.get(String(id))).filter((p): p is P2 => !!p);
    if (ps.length < 2) return null;
    const q = e.type === 'spline' ? fitCurve(ps.map(([x, y]) => ({ x, y })) as never, false, 8) as unknown as Array<{ x: number; y: number } | P2> : bsplineCurve(ps.map(([x, y]) => ({ x, y })) as never, Number(e.degree ?? 3), false, 48) as unknown as Array<{ x: number; y: number } | P2>;
    return q.map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]) as P2);
  }
  return null;
}

/** The ends of an entity, as point ids. */
function endsOf(e: Record<string, unknown>): [string, string] | null {
  if (e.type === 'line' || e.type === 'arc') return typeof e.p1 === 'string' && typeof e.p2 === 'string' ? [e.p1, e.p2] : null;
  if ((e.type === 'spline' || e.type === 'cvspline') && Array.isArray(e.pts) && e.pts.length >= 2) return [String(e.pts[0]), String(e.pts[e.pts.length - 1])];
  return null;
}

/** The sketch's open chain as one polyline in sketch coordinates, walked from one loose end to the other; null when the sketch has no single open chain (a closed shape, a branch, nothing). */
export function chainPolyline(sk: SketchLike): P2[] | null {
  const chains = sketchOpenChains(sk as never);
  if (chains.length !== 1 || !chains[0].ends) return null;
  const ch = chains[0];
  const join = joinPoints(sk as never);
  const pt = new Map((sk.points ?? []).map((p) => [p.id, [p.x, p.y] as P2]));
  const ents = (sk.entities ?? []).filter((e) => ch.entityIds.includes(String(e.id)));
  const used = new Set<string>();
  let at = ch.ends![0];
  const out: P2[] = [];
  for (let guard = 0; guard <= ents.length; guard++) {
    const k = ents.find((e) => { if (used.has(String(e.id))) return false; const en = endsOf(e); return !!en && (join(en[0]) === at || join(en[1]) === at); });
    if (!k) break;
    used.add(String(k.id));
    const en = endsOf(k)!;
    const rev = join(en[1]) === at && join(en[0]) !== at;
    const c = curveOf(k, pt);
    if (!c) return null;
    const run = rev ? c.slice().reverse() : c;
    out.push(...(out.length ? run.slice(1) : run));
    at = join(rev ? en[0] : en[1]);
  }
  return used.size === ents.length && out.length >= 2 ? out : null;
}

/** The chain in world coordinates (the sketch plane's frame), or null. */
export function sectionPolyline(sk: SketchLike, frame: FrameLike): V3[] | null {
  const c = chainPolyline(sk);
  if (!c) return null;
  return c.map(([u, v]) => [0, 1, 2].map((k) => frame.o[k] + frame.x[k] * u + frame.y[k] * v) as V3);
}

export type PlaneId = 'xz' | 'yz' | 'xy';
/** The symmetry planes the panel offers: the centre plane Y = 0 of a car (the default), X = 0 and Z = 0. */
export const SYMMETRY_PLANES: Record<PlaneId, subd.SymmetryPlane> = {
  xz: { origin: [0, 0, 0], normal: [0, 1, 0] },
  yz: { origin: [0, 0, 0], normal: [1, 0, 0] },
  xy: { origin: [0, 0, 0], normal: [0, 0, 1] },
};
export interface SymmetryField { plane?: { kind?: string; id?: string } | { origin?: V3; normal?: V3 }; tolerance?: number }
/** The plane a feature's `symmetry` field means (no `plane` is Y = 0), or null for a plane this app cannot work out (a plane feature or a face: the kernel still builds it). */
export function symmetryPlane(s: SymmetryField | undefined | null): subd.SymmetryPlane | null {
  if (!s) return null;
  const p = s.plane as { kind?: string; id?: string; origin?: V3; normal?: V3 } | undefined;
  const tolerance = s.tolerance;
  if (!p) return { ...SYMMETRY_PLANES.xz, ...(tolerance !== undefined ? { tolerance } : {}) };
  if (p.kind === 'std' && (p.id === 'xz' || p.id === 'yz' || p.id === 'xy')) return { ...SYMMETRY_PLANES[p.id], ...(tolerance !== undefined ? { tolerance } : {}) };
  if (p.normal && p.origin) return { origin: p.origin, normal: p.normal, ...(tolerance !== undefined ? { tolerance } : {}) };
  return null;
}

export interface PanelSource { kind: 'sections'; sections: Array<{ sketch: string }>; pointsPerSection: number; interpolate: boolean; spacing: 'arcLength' | 'parameter' }
export interface PanelOptions { pointsPerSection?: number; spacing?: 'arcLength' | 'parameter'; symmetry?: subd.SymmetryPlane | null; flip?: boolean }

/** The cage through the sections: points sampled, a grid, then interpolated so the surface passes through the samples. Throws a sentence when it cannot be made. */
export function panelCage(sections: V3[][], o: PanelOptions = {}): { data: subd.SubdData; residual: number } {
  const sym = o.symmetry ?? undefined;
  const base = subd.sectionCage(sections, { pointsPerSection: o.pointsPerSection ?? 7, spacing: o.spacing ?? 'arcLength', flip: o.flip, symmetry: sym });
  const r = subd.interpolateCage(base, undefined, sym ? { symmetry: sym } : {});
  return { data: r.data, residual: r.residual };
}

/** What the new feature is made of: the ids of the section sketches, in the order given. */
export const panelSource = (ids: string[], o: PanelOptions = {}): PanelSource => ({ kind: 'sections', sections: ids.map((sketch) => ({ sketch })), pointsPerSection: o.pointsPerSection ?? 7, interpolate: true, spacing: o.spacing ?? 'arcLength' });

/** The sketches a panel can be made of: sketches (in the order given) that each hold one open chain, and the world polylines of their chains. Null when fewer than two fit. */
export function sectionsOf(sketches: SketchLike[], frameOf: (id: string) => FrameLike | null): { ids: string[]; lines: V3[][] } | null {
  const ids: string[] = [], lines: V3[][] = [];
  for (const sk of sketches) {
    const f = sk.id ? frameOf(sk.id) : null;
    const l = f ? sectionPolyline(sk, f) : null;
    if (l && sk.id) { ids.push(sk.id); lines.push(l); }
  }
  return ids.length >= 2 ? { ids, lines } : null;
}
