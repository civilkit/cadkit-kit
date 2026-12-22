// A SubD body panel from section sketches: each picked sketch holds one open chain (lines, arcs, splines) across the panel; the chains are sampled in
// 3D, `sectionCage` makes a grid of cage points through them and `interpolateCage` moves the points so that the smooth surface passes through the
// samples. The feature keeps `source` so the cage can be rebuilt from the sections later (which replaces any hand edits of the cage). Pure: sketches
// and their frames in, a cage out.
import { subd } from '@ck/part-model';
import { bsplineCurve, fitCurve, joinPoints, sketchOpenChains } from '@kit/sketch';
import { draftOf, entityPolyline, type Ent3 } from '../sketch3d/model';

type P2 = [number, number];
type V3 = [number, number, number];
export interface SketchLike { id?: string; type?: string; suppressed?: boolean; points?: Array<{ id: string; x: number; y: number; z?: number }>; entities?: Array<Record<string, unknown>> }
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

// ---- 3D sketches as sections ----
/** The two ends of a 3D sketch entity (point ids); null for entities that are not a curve with two ends (a point, a closed spline, a reference curve). */
function ends3(e: Ent3): [string, string] | null {
  if (e.type === 'line' || e.type === 'arc') return typeof e.p1 === 'string' && typeof e.p2 === 'string' ? [e.p1, e.p2] : null;
  if ((e.type === 'spline' || e.type === 'cvspline') && e.closed !== true && Array.isArray(e.pts) && e.pts.length >= 2) return [String(e.pts[0]), String(e.pts[e.pts.length - 1])];
  return null;
}

/**
 * The one open chain of a 3D sketch as a world polyline, walked from the loose end of its first curve to the other end; or `why` (a sentence without the sketch's name) when it holds no
 * single open chain. Curves are joined where they share a point (the same point id): the 3D sketch has no coincident constraint between different points. Point
 * entities and construction curves are not part of the chain.
 */
export function chainPolyline3(sk: SketchLike): { line: V3[] } | { why: string } {
  const d = draftOf(sk as unknown as Record<string, unknown>);
  if (!d) return { why: 'could not be read' };
  const ents = d.entities.filter((e) => e.construction !== true && e.type !== 'point' && e.type !== 'ref');
  if (!ents.length) return { why: 'holds no curve (it is empty, or only points)' };
  const ee = ents.map((e) => ({ e, ends: ends3(e) }));
  if (ee.some((x) => !x.ends)) return { why: 'holds a closed or unsupported curve; a section is one open line, arc or spline (or several joined end to end)' };
  const deg = new Map<string, number>();
  for (const { ends } of ee) for (const id of ends!) deg.set(id, (deg.get(id) ?? 0) + 1);
  if ([...deg.values()].some((n) => n > 2)) return { why: 'holds a curve that branches (three curves meet at one point); a section is one open curve with two loose ends' };
  const loose = [...deg].filter(([, n]) => n === 1).map(([id]) => id);
  if (loose.length === 0) return { why: 'holds a curve that closes on itself; a section is one open curve with two loose ends' };
  if (loose.length > 2) return { why: `holds ${loose.length / 2} separate open curves; a section is one curve, so keep one` };
  const used = new Set<string>();
  // starts at the loose end of the first curve of the sketch, so the direction does not depend on how the points happen to be numbered
  let at = ee.map((x) => x.ends!.find((id) => loose.includes(id))).find((id) => id !== undefined) ?? loose[0];
  const out: V3[] = [];
  for (let guard = 0; guard <= ee.length; guard++) {
    const k = ee.find((x) => !used.has(x.e.id) && (x.ends![0] === at || x.ends![1] === at));
    if (!k) break;
    used.add(k.e.id);
    const pl = entityPolyline(d, k.e) as V3[];
    if (pl.length < 2) return { why: 'holds a curve that could not be read' };
    const rev = k.ends![1] === at && k.ends![0] !== at;
    const run = rev ? pl.slice().reverse() : pl;
    out.push(...(out.length ? run.slice(1) : run));
    at = rev ? k.ends![0] : k.ends![1];
  }
  if (used.size !== ee.length) return { why: 'holds a second curve that is not joined to the first; a section is one curve, so keep one' };
  return out.length >= 2 ? { line: out } : { why: 'holds a curve that could not be read' };
}

/**
 * A picked sketch (planar with its frame, or a 3D sketch with none) as a section: its world polyline, or `why` it cannot be one (a sentence without the sketch's name).
 * `frame` is null for a planar sketch that is not on screen.
 */
export function sectionOfSketch(sk: SketchLike, frame: FrameLike | null): { line: V3[] } | { why: string } {
  if (sk.type === 'sketch3d') {
    if (sk.suppressed === true) return { why: 'is suppressed' };
    return chainPolyline3(sk);
  }
  if (!frame) return { why: 'is not on screen (hidden, suppressed or missing its plane)' };
  const l = sectionPolyline(sk, frame);
  return l ? { line: l } : { why: chainProblem(sk) ?? 'could not be used' };
}

/** Why a sketch cannot be a section (a sentence without the sketch's name), or null when it holds exactly one open chain that can be read. */
export function chainProblem(sk: SketchLike): string | null {
  let chains: ReturnType<typeof sketchOpenChains>;
  try { chains = sketchOpenChains(sk as never); } catch { return 'could not be read'; }
  if (chains.length === 0) return 'holds no open curve (it is empty, or only closed shapes such as a rectangle or a circle)';
  if (chains.length > 1) return `holds ${chains.length} separate open curves; a section is one curve, so keep one`;
  if (!chains[0].ends) return 'holds a curve that closes on itself or branches (a Y); a section is one open curve with two loose ends';
  return chainPolyline(sk) ? null : 'holds a curve that could not be read';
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
/** The `symmetry.plane` reference for a symmetry plane: the kernel's std planes are `xz` (Y = 0) and `yz` (X = 0); Z = 0 is its `front` plane (it knows no `xy`). */
export const symmetryPlaneRef = (plane: PlaneId): { kind: 'std'; id: string } => ({ kind: 'std', id: plane === 'xy' ? 'front' : plane });
export interface SymmetryField { plane?: { kind?: string; id?: string } | { origin?: V3; normal?: V3 }; tolerance?: number }
/** The plane a feature's `symmetry` field means (no `plane` is Y = 0), or null for a plane this app cannot work out (a plane feature or a face: the kernel still builds it). */
export function symmetryPlane(s: SymmetryField | undefined | null): subd.SymmetryPlane | null {
  if (!s) return null;
  const p = s.plane as { kind?: string; id?: string; origin?: V3; normal?: V3 } | undefined;
  const tolerance = s.tolerance;
  if (!p) return { ...SYMMETRY_PLANES.xz, ...(tolerance !== undefined ? { tolerance } : {}) };
  if (p.kind === 'std' && (p.id === 'xz' || p.id === 'yz' || p.id === 'xy')) return { ...SYMMETRY_PLANES[p.id], ...(tolerance !== undefined ? { tolerance } : {}) };
  if (p.kind === 'std' && p.id === 'front') return { ...SYMMETRY_PLANES.xy, ...(tolerance !== undefined ? { tolerance } : {}) };
  if (p.normal && p.origin) return { origin: p.origin, normal: p.normal, ...(tolerance !== undefined ? { tolerance } : {}) };
  return null;
}

export interface PanelSource { kind: 'sections'; sections: Array<{ sketch: string }>; pointsPerSection: number; interpolate: boolean; spacing: 'arcLength' | 'parameter' }
export interface PanelOptions { pointsPerSection?: number; spacing?: 'arcLength' | 'parameter'; symmetry?: subd.SymmetryPlane | null; flip?: boolean; /** names of the sections for the messages */ labels?: string[] }

/** The panel's cage may miss the section points by this share of the sections' overall size (the largest distance of any section point from the smooth surface) before the card warns. */
export const RESIDUAL_WARN = 1e-3;
/** The overall size of the sections: the diagonal of the box around all their points, mm. */
export function sectionsSize(sections: V3[][]): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const sec of sections) for (const p of sec) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  return Number.isFinite(lo[0]) ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
}
/** The sentence for a residual that is large for the size of the sections, or null. */
export function residualWarning(residual: number, size: number): string | null {
  if (!(residual > RESIDUAL_WARN * Math.max(size, 1e-9))) return null;
  const mm = residual >= 0.01 ? String(+residual.toPrecision(2)) : residual.toExponential(1);
  return `The surface misses the section points by up to ${mm} mm (${(Math.round((residual / Math.max(size, 1e-9)) * 1000) / 10)} % of the size of the sections). Sections that bend sharply, or are close together next to a long gap, cause this: add a section there or smooth the curves.`;
}

/** The cage through the sections: points sampled, a grid, then interpolated so the surface passes through the samples. Throws a sentence when it cannot be made
 *  (including sections whose ends do not line up, see checkSectionEnds). `warnings` hold what is worth a look, `residual` is the largest miss of a section point (mm). */
export function panelCage(sections: V3[][], o: PanelOptions = {}): { data: subd.SubdData; residual: number; warnings: string[] } {
  const ends = checkSectionEnds(sections, o.labels);
  if (ends.problems.length) throw new Error(ends.problems[0]);
  const sym = o.symmetry ?? undefined;
  const base = subd.sectionCage(sections, { pointsPerSection: o.pointsPerSection ?? 7, spacing: o.spacing ?? 'arcLength', flip: o.flip, symmetry: sym });
  const r = subd.interpolateCage(base, undefined, sym ? { symmetry: sym } : {});
  const warnings = [...ends.warnings];
  const w = residualWarning(r.residual, sectionsSize(sections));
  if (w) warnings.push(w);
  return { data: r.data, residual: r.residual, warnings };
}

/** What the new feature is made of: the ids of the section sketches, in the order given. */
export const panelSource = (ids: string[], o: PanelOptions = {}): PanelSource => ({ kind: 'sections', sections: ids.map((sketch) => ({ sketch })), pointsPerSection: o.pointsPerSection ?? 7, interpolate: true, spacing: o.spacing ?? 'arcLength' });

/** Why a sketch is not used as a section, by its name (or id). */
export interface SkippedSection { id: string; why: string }
const nameOf = (sk: SketchLike): string => String((sk as { name?: string }).name || sk.id || 'a sketch');

/** The sketches a panel can be made of: sketches (in the order given) that each hold one open chain, and the world polylines of their chains. Null when fewer than two fit.
 *  `skipped` lists the picked sketches that were left out, with the reason. */
export function sectionsOf(sketches: SketchLike[], frameOf: (id: string) => FrameLike | null): { ids: string[]; lines: V3[][]; skipped: SkippedSection[] } | null {
  const r = sectionsPlan(sketches, frameOf);
  return r.ids.length >= 2 ? r : null;
}

/** Like sectionsOf, but always answers: the usable sections and the skipped ones with their reasons (a sentence naming the sketch). */
export function sectionsPlan(sketches: SketchLike[], frameOf: (id: string) => FrameLike | null): { ids: string[]; lines: V3[][]; skipped: SkippedSection[] } {
  const ids: string[] = [], lines: V3[][] = [], skipped: SkippedSection[] = [];
  for (const sk of sketches) {
    const r = sectionOfSketch(sk, sk.type === 'sketch3d' || !sk.id ? null : frameOf(sk.id));
    if ('line' in r && sk.id) { ids.push(sk.id); lines.push(r.line); continue; }
    skipped.push({ id: String(sk.id ?? ''), why: `${nameOf(sk)} ${'why' in r ? r.why : 'could not be used'}, so it was left out` });
  }
  return { ids, lines, skipped };
}

// ---- do the section ends line up? ----
/** Neighbouring sections may start and end this far apart along the section direction (a share of the shorter section) before a warning. */
export const ENDS_WARN = 0.3;
/** Beyond this share the sheet would be sheared, so the panel is refused. */
export const ENDS_REFUSE = 0.7;
/** Neighbouring sections must run the same way: the cosine of the angle between their end-to-end directions (0.5 is 60 degrees). */
export const DIRECTION_COS_MIN = 0.5;

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const d3 = (a: V3, b: V3): number => len3(sub3(a, b));
const round1 = (v: number): string => String(+v.toPrecision(2));

/**
 * Do the sections line up as a grid? Each section is taken the way `sectionCage` takes it (turned round when its ends are nearer the previous one reversed), then
 * for each neighbouring pair: the two must run the same way (the angle between their end-to-end directions under 60 degrees), and their start points and end points
 * must sit at about the same place along that direction (more than 30 % of the shorter section is a warning, more than 70 % a refusal; planes fanned 10 degrees apart, 30 mm apart, give about 20 %). `labels` name the
 * sections in the messages (default "section 1", "section 2", ...). The messages say what to change.
 */
export function checkSectionEnds(sections: V3[][], labels?: string[]): { problems: string[]; warnings: string[] } {
  const problems: string[] = [], warnings: string[] = [];
  const name = (i: number): string => labels?.[i] ?? `section ${i + 1}`;
  let prev: V3[] | null = null;
  sections.forEach((sec, i) => {
    let s = sec;
    if (prev) {
      const [a, b] = [prev[0], prev[prev.length - 1]], [c, d] = [s[0], s[s.length - 1]];
      if (d3(c, b) + d3(d, a) < d3(c, a) + d3(d, b)) s = s.slice().reverse();
      const [c2, d2] = [s[0], s[s.length - 1]];
      const ca = sub3(b, a), cb = sub3(d2, c2);
      const la = len3(ca), lb = len3(cb);
      if (la > 1e-9 && lb > 1e-9) {
        const cos = dot3(ca, cb) / (la * lb);
        if (cos < DIRECTION_COS_MIN) {
          problems.push(`${name(i)} runs a different way from ${name(i - 1)} (its ends are turned ${Math.round((Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI)} degrees from it). Draw every section across the panel in the same direction, and pick them in the order they follow each other.`);
        } else {
          const u: V3 = [ca[0] / la + cb[0] / lb, ca[1] / la + cb[1] / lb, ca[2] / la + cb[2] / lb];
          const lu = len3(u) || 1;
          const un: V3 = [u[0] / lu, u[1] / lu, u[2] / lu];
          const short = Math.min(la, lb);
          const e0 = Math.abs(dot3(sub3(c2, a), un)), e1 = Math.abs(dot3(sub3(d2, b), un));
          const worst = Math.max(e0, e1) / short;
          const which = e0 >= e1 ? 'start' : 'end';
          const mm = round1(Math.max(e0, e1));
          const share = Math.round(worst * 100);
          if (worst > ENDS_REFUSE) problems.push(`The ${which} of ${name(i)} is ${mm} mm (${share} % of the shorter section) away from the ${which} of ${name(i - 1)} along the section, so the sheet would be sheared. Extend or trim one of them so both start and end at about the same place.`);
          else if (worst > ENDS_WARN) warnings.push(`The ${which} of ${name(i)} is ${mm} mm (${share} % of the shorter section) away from the ${which} of ${name(i - 1)} along the section, so the sheet leans there. Extend or trim one of them if that is not what you want.`);
        }
      }
    }
    prev = s;
  });
  return { problems, warnings };
}
