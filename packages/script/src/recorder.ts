// The recorder: a fluent API whose calls are REMEMBERED (with the script line) and later compiled to EditOps by the runner.
// Selectors (face(), edges()) are resolved at compile time against the body as it is just before that step.
import { resolveEdgeInfos, resolveEdges, resolveFace, resolveFaceSel, resolveFacesSel, SelectorError, type EdgeGroups, type EdgePick, type EdgeRule, type EdgesSel, type FaceGroups, type EdgeSel, type GroupSpec, type PosKey, type FaceInfo, type FacePick, type FaceRule, type FaceSel, type FacesSel, type FeatureRefLike, type Geometry, type SurfaceKind, type Vec } from './selectors';
import { Expr, num, ref } from './num';
import { buildPlane, type PlaneBase, type PlaneOpts, type PlaneRotate, type PlaneSpec } from './planes';
export { Expr };
export type { PlaneSpec, PlaneRotate };
import { holeOps, installFeatures } from './features';
import type { ScrewOpts } from './features/screw';
import type { WasherOpts } from './features/washer';
import type { SpringOpts, ExtensionOpts, TorsionOpts } from './features/spring';
import type { CaseBoxOpts } from './features/enclosure';
import type { GridBaseplateOpts, GridTrayOpts } from './features/tray';
import type { NutOpts, StandoffOpts, HeatSetInsertOpts } from './features/fasteners';
import type { BearingOpts } from './features/bearing';
import { applyFrom, applyNewBody, planeRef, sketchOps, type SketchSpec } from './features/h';
import type { CosmeticKnurl } from './cosmeticKnurl';
import { at, callerLine, plane, setLineOffset, FeatureHandle, type Ctx, type EditOp, type HoleOpts, type Num, type OffsetPlane, type Plane, type PlaneInfo, type PlaneRef } from './core';
export * from './core';
import { CURATED_FONT_IDS, isKnownFont, unknownFontMessage } from './fonts';
import { applyAutoFuseOp, fuseIntersectingOps, type FuseIntersectingOpts } from './autoFuse';

export const MID_PLANE_CUT_WARNING = "a through cut from a sketch on the middle of the part cuts one side only (the default direction goes against the sketch normal): pass direction: 'both' to cut through both sides, or 'away' for the other one";

/** The standard plane a sketch sits on (or at(plane, number) moved along its normal), as its normal axis and offset; null for anything else. */
export function stdPlaneAt(plane: Plane | OffsetPlane | PlaneRef | FaceSel): { axis: number; offset: number } | null {
  const axisOf = (id: unknown): number => (id === 'right' ? 0 : id === 'top' ? 1 : id === 'front' ? 2 : -1);
  if (typeof plane === 'string') { const axis = axisOf(plane); return axis < 0 ? null : { axis, offset: 0 }; }
  if (plane.kind === 'offset' && typeof plane.plane === 'string' && typeof plane.offset === 'number' && !plane.opts?.rotate && !plane.opts?.flip) {
    const axis = axisOf(plane.plane);
    return axis < 0 ? null : { axis, offset: plane.offset };
  }
  return null;
}
/** Whether the plane cuts the body's box through its middle: each side keeps at least a quarter of the extent (a plane near a face is a pocket, not a mid-plane cut). */
export function planeSplitsBody(p: { axis: number; offset: number }, box: { min: number[]; max: number[] }): boolean {
  const lo = box.min[p.axis], hi = box.max[p.axis];
  const ext = hi - lo;
  return ext > 1e-9 && p.offset >= lo + 0.25 * ext && p.offset <= hi - 0.25 * ext;
}

/** What a read-back step may ask of the runner: a build of everything recorded so far plus the kernel's answers. */
export interface ReadRuntime {
  facts(need: FactNeed): Promise<Facts>;
  /** Report a failed expectation on a script line (the run goes on). */
  fail(message: string, line: number): void;
  /** an expectation held: reported as a passing row in the run's checks */
  pass?(label: string, line: number): void;
}
export interface TextMetricsFact { advance: number; bbox: [number, number, number, number]; width: number; capHeight: number; chars: number; advances: number[]; warnings: unknown[] }
export interface FactNeed { mass?: boolean; validate?: boolean; geometry?: boolean; /** answer `bbox` for the body of this name (needs mass) instead of the whole part */ body?: string; /** measure a string (the kernel's textMetrics) */ text?: { string: string; font?: string; height: number; spacing?: number }; /** the kernel's checkIntersection of these faces against every face (none: the part against itself) */ intersection?: { faces: string[] } }
export interface FaceFact {
  /** persistent face name, usable in face('F3.C1') */
  name: string;
  kind: SurfaceKind;
  area: number;
  /** outward unit normal of a planar face, else null */
  normal: Vec | null;
  center: Vec;
  radius?: number;
  /** the feature that created the face */
  feature: string;
  /** with several bodies: the index of the body (in Facts.bodies) the face belongs to */
  lump?: number;
}
/** The kernel's unit-density inertia numbers (volume-weighted: mm^4 / mm^5), world axes, tensors as rows. */
export interface InertiaFact { firstMoment: Vec; tensor: number[][]; tensorOrigin: number[][]; principal: Vec; axes: Vec[] }
export interface Facts {
  volume: number | null; area: number | null; com: Vec | null; inertia?: InertiaFact | null;
  /** the kernel's body list (one per solid, named by newBody): volume and area each */
  bodies: Array<{ name?: string; volume: number; area: number }>;
  /** the display-mesh box of each body, by index in `bodies`; empty with one body */
  bodyBoxes: Array<{ min: Vec; max: Vec } | null>;
  valid: boolean | null; issues: Array<{ code: string; entity: string; detail: string }>;
  bbox: { min: Vec; max: Vec } | null;
  faceCount: number; edgeCount: number; faces: FaceFact[];
  edges: Array<{ key: string; mid: Vec; length: number; faces: string[] }>;
  text?: TextMetricsFact;
  /** the kernel's checkIntersection answer for need.intersection */
  intersection?: Record<string, unknown> | null;
}
/** Options of part.perforate (see its docs). */
export interface PerforateOptions { shape?: 'hex' | 'circle' | 'rect' | 'slot'; size?: Num | [Num, Num]; web?: Num; pitch?: Num | [Num, Num]; pattern?: 'stagger' | 'square'; margin?: Num; angle?: Num; rows?: number; columns?: number; width?: Num; height?: Num; offset?: [Num, Num]; depth?: 'through' | Num; partial?: boolean; name?: string }
export interface Step { line: number; label: string; /** feature name given by the script (`{ name }` option); a missing one is derived from the sketch it consumes */ name?: string; /** tree folder the step's features belong to (see part.group) */ group?: string; /** explicit per-step implicit-union override set by part({ autoFuse }) / part.autoFuse() */ autoFuse?: boolean; /** true on body-transform steps (moveBody without explicit body name, scale) that may bring separate lumps into overlap */ mayOverlap?: boolean; run(ctx: Ctx): EditOp[]; sk?: SketchBuilder; /** a read-back step: builds what was recorded, asks the kernel, resolves a script promise or checks an expectation */ read?(rt: ReadRuntime): Promise<void> }
/** Options passed to `part(name, opts)`. */
export interface PartOpts {
  /** Opt-in implicit boolean fusion: automatically unite intersecting bodies while keeping non-intersecting bodies separate. Default: false. */
  autoFuse?: boolean;
  /** Alias for `autoFuse`. */
  implicitUnion?: boolean;
}
export interface Recorded { name: string; variables: Array<{ name: string; expr: string }>; steps: Step[] }

/**
 * Select ONE face of the current body: by direction, name, feature or rule.
 *
 * face(sel, opts) is resolved when the script runs, against the body as it is just before the step that uses it. A direction '>X' '<X' '>Y' '<Y' '>Z' '<Z' ('#top' '#bottom') is the planar face whose outward normal is that axis and which lies furthest along it (ties: the biggest). AFTER A BOSS OR POCKET '>Z' means the boss top, and the plate top facing the same way is a different face: when other faces face the same way but belong to another feature, the run result carries a warning naming the face it resolved to; pick on purpose with face('>Z', { of: handle }) (only faces created by that feature: a handle from part.handle(), or an id like 'F2'). A persistent face name such as 'F3.C1' (cap 1 of F3) selects exactly that face; 'F3.*' is a prefix. A rule object ANDs its keys: dir, normal [x,y,z] (planar faces facing that way), planar, at [x,y,z] (planar: the point lies on its plane), kind ('plane'|'cylinder'|'sphere'|'other'), radius, createdBy / of (feature), areaGreater, areaLess, near [x,y,z] (+ within), not / union / intersect / difference (arrays of face() or faces()). It must match exactly one face (faces(rule).nth(i), .largest(), .smallest(), .near(p) choose among several); it fails with a line number otherwise. Pass it to sketch(), at(), hole(), holes.*, shell().
 * @domain selectors
 * @param sel '>X' '<X' '>Y' '<Y' '>Z' '<Z' '#top' '#bottom', a face name ('F3.C1'), or a FaceRule object
 * @param opts { of: feature handle or id } restrict to the faces that feature created
 * @example
 * part('Plate').sketch('front', (s) => s.rect(60, 40)).extrude(10)
 *   .sketch(face('>Z'), (s) => s.circle(12)).extrude(15)
 *   .hole(face('>Z'), [0, 0], { diameter: 8 })
 *   .hole(face('>Z', { of: 'F2' }), [25, 0], { diameter: 5 });
 * @see faces, edges, part.handle, part.sketch, part.hole, part.shell
 */
export const face = (sel: string | FaceRule, opts: { of?: FeatureRefLike } = {}): FaceSel => ({ kind: 'face', sel, line: callerLine(), ...(opts.of !== undefined ? { of: opts.of } : {}) });
/**
 * Select several faces of the current body, or one by order, size or position.
 *
 * faces(sel, opts) takes the same specs as face() but returns every match: faces({ kind: 'cylinder', radius: 5 }) is every R5 cylindrical face, faces({ createdBy: h }) every face a feature created, faces('>Z') every face facing +Z. Use it where several faces are wanted (shell(faces(...), t) opens them all, edges({ onFace: faces(...) })), or chain one pick: .nth(i) (position in the body's face list), .largest(), .smallest(), .first(), .last(), .near([x, y, z]) (centroid nearest the point); each returns a face() you can pass to sketch() or hole(). To choose by POSITION instead of by the body's face order (which changes when the model is rebuilt): .sortBy(key) orders the faces by centroid along key ('>Z' highest first, '<Z' or 'Z' lowest first, likewise X and Y, a direction [x, y, z], or { along: edges(...) } for the distance along a rail edge), then .nth(i) / .first() / .last() count in that order: faces({ normal: [0, 0, 1] }).sortBy('Z').nth(1) is the second face facing up from the bottom. .groupBy(key, { tol }) gathers the faces at the same position (default tol 0.001 mm) and .nth(i) / .first() / .last() / .at(position) choose a group, returned as faces(): faces({ normal: [0, 0, 1] }).groupBy('Z').at(18) is every upward face at height 18. Rule keys sortBy and group do the same in an object.
 * @domain selectors
 * @param sel a direction, a face name or prefix ('F3.*'), or a FaceRule (see face)
 * @param opts { of: feature handle or id } restrict to the faces that feature created
 * @example
 * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20)
 *   .sketch(face('>Z'), (s) => s.circle(6)).cut(through())
 *   .fillet(edges({ onFace: faces({ kind: 'cylinder', radius: 6 }) }), 1)
 *   .shell(faces('<Z').largest(), 2);
 * @see face, edges, part.shell
 */
export const faces = (sel: string | FaceRule, opts: { of?: FeatureRefLike } = {}): FacesSel => {
  const line = callerLine();
  return facesChain(sel, line, opts.of);
};
const facesChain = (sel: string | FaceRule, line: number, of: FeatureRefLike | undefined): FacesSel => {
  const base = { sel, line, ...(of !== undefined ? { of } : {}) };
  const one = (pick: FacePick): FaceSel => ({ kind: 'face', ...base, pick });
  // the same faces as a rule with an order or a group: a string spec is wrapped so that the rule keys can be added
  const rule = (extra: FaceRule): FacesSel => facesChain({ ...(typeof sel === 'string' ? { intersect: [{ kind: 'faces', sel, line, ...(of !== undefined ? { of } : {}) } as FacesSel] } : sel), ...extra }, line, undefined);
  const group = (by: PosKey, o: { tol?: number } = {}): FaceGroups => {
    const g = (x: Partial<GroupSpec>): FacesSel => rule({ group: { by, ...(o.tol !== undefined ? { tol: o.tol } : {}), ...x } });
    return { nth: (i) => g({ nth: i }), first: () => g({ nth: 0 }), last: () => g({ nth: -1 }), at: (v) => g({ at: v }) };
  };
  return { kind: 'faces', ...base, nth: (i) => one({ nth: i }), largest: () => one('largest'), smallest: () => one('smallest'), first: () => one('first'), last: () => one('last'), near: (p) => one({ near: p }), sortBy: (key) => rule({ sortBy: key }), groupBy: group };
};
/**
 * Select edges of the current body by direction, extreme plane or rule object.
 *
 * edges(sel) is resolved against the body just before the step that uses it. Strings: 'all'; '|X' '|Y' '|Z' straight edges parallel to that axis; '>X' ... '<Z' edges lying in the extreme plane along that axis. A rule object ANDs its keys: parallel ('X'|'Y'|'Z'), outside / inside (box [[x0,y0,z0],[x1,y1,z1]] tested on the edge midpoint), not (another edges()), onFace (a face() or faces()), createdBy (edges that bound a face a feature created: a handle or id), lengthGreater, lengthLess, near + within (radius), and union / intersect / difference (arrays of edges()). It fails with a line number when nothing matches. Choose by POSITION, not by generated names: .sortBy(key) orders the edges by midpoint along key ('>Z' highest first, '<Z' or 'Z' lowest first, likewise X and Y, a direction [x, y, z], or { along: edges(...) } for the distance along a rail edge from its start, the rail being one edge), then .nth(i) (0 first, -1 last), .first(n) and .last(n) take edges in that order: edges({ parallel: 'Y' }).sortBy({ along: edges('|X') }).nth(2) is the third rung along the rail. .groupBy(key, { tol }) gathers the edges at the same position (tol default 0.001 mm) and .nth(i) / .first() / .last() / .at(position) choose a group: edges({ parallel: 'X' }).groupBy('>Z').first() is the edges of the top height, edges('all').groupBy('Z').at(12) those at height 12. Ties are broken by x, y, z, so the choice does not depend on the order the kernel lists edges in, and it is made again when the model is rebuilt. Rule keys sortBy, group and pick do the same in an object. Picking without sortBy or groupBy is refused.
 * @domain selectors
 * @param sel a selector string, or an EdgeRule object
 * @example
 * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20)
 *   .fillet(edges('|Z'), 3)
 *   .chamfer(edges({ onFace: face('>Z') }), 1)
 *   .fillet(edges({ parallel: 'X' }).groupBy('<Z').nth(1), 1);
 * @see face, faces, part.fillet, part.chamfer
 */
export const edges = (sel: string | EdgeRule): EdgesSel => edgesChain(sel, callerLine());
const edgesChain = (sel: string | EdgeRule, line: number): EdgesSel => {
  // the same edges as a rule with an order, a group or a pick: a string spec is wrapped so that the rule keys can be added
  const rule = (extra: EdgeRule): EdgesSel => edgesChain({ ...(typeof sel === 'string' ? { intersect: [{ kind: 'edges', sel, line } as EdgeSel] } : sel), ...extra }, line);
  const pick = (p: EdgePick): EdgesSel => rule({ pick: p });
  const group = (by: PosKey, o: { tol?: number } = {}): EdgeGroups => {
    const g = (x: Partial<GroupSpec>): EdgesSel => rule({ group: { by, ...(o.tol !== undefined ? { tol: o.tol } : {}), ...x } });
    return { nth: (i) => g({ nth: i }), first: () => g({ nth: 0 }), last: () => g({ nth: -1 }), at: (v) => g({ at: v }) };
  };
  return { kind: 'edges', sel, line, sortBy: (key) => rule({ sortBy: key }), groupBy: group, nth: (i) => pick({ nth: i }), first: (n = 1) => pick({ first: n }), last: (n = 1) => pick({ last: n }) };
};
/**
 * End condition for cut(): through all material.
 *
 * through() is passed to cut() instead of a depth to cut all the way through the body, in the direction the cut goes (against the sketch normal).
 * @domain features
 * @example
 * part('Tube').sketch('front', (s) => s.circle(20)).extrude(30)
 *   .sketch(face('>Z'), (s) => s.circle(12)).cut(through());
 * @see part.cut
 */
export const through = (): { through: true } => ({ through: true });
export type EndSpec = Num | { through: true };

// ---- sketch ----
type Pt = [number, number];
const polarPts = (c: Pt, r: number, n: number, a0: number): Pt[] => Array.from({ length: n }, (_, i) => { const a = (a0 + (360 * i) / n) * Math.PI / 180; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)] as Pt; });
const gridPts = (o: Pt, p: Pt, c: [number, number]): Pt[] => { const out: Pt[] = []; for (let j = 0; j < c[1]; j++) for (let i = 0; i < c[0]; i++) out.push([o[0] + i * p[0], o[1] + j * p[1]]); return out; };
/** Options of sketch.text(). */
export interface TextOpts {
  /** 'gauge' | 'engrave' or a library font id (barlow, source-sans-3, barlow-condensed, bebas-neue, pt-serif, special-elite, ibm-plex-mono, great-vibes, satisfy, anton) */
  font?: string; height?: Num; anchor?: [('left' | 'center' | 'right')?, ('baseline' | 'middle' | 'top')?] | string;
  angle?: Num; spacing?: Num; mirror?: boolean; polyline?: boolean; name?: string;
  arc?: { centre?: Pt; radius: Num; angleCentre?: Num; side?: 'outside' | 'inside' };
}
export class SketchBuilder {
  pointList: Array<Record<string, unknown>> = [{ id: 'O', x: 0, y: 0, fixed: true }];
  entities: Array<Record<string, unknown>> = [];
  private np = 0;
  private ne = 0;
  axisId: string | null = null;
  /** ids of arcs drawn clockwise (arc3 b-to-a): the entity is always counter-clockwise, this remembers the way it was drawn for offset(). Not written to the document. */
  cwArcs = new Set<string>();
  private pt(x: number, y: number): string { const id = `p${++this.np}`; this.pointList.push({ id, x: +x.toFixed(10), y: +y.toFixed(10) }); return id; }
  private ent(e: Record<string, unknown>): void { this.entities.push({ id: `e${++this.ne}`, ...e }); }
  /**
   * Closed polygon through the points.
   *
   * Adds a closed profile of straight lines through the points, in order; the last point joins the first. Coordinates are in the sketch plane in mm. Use it for L, T, U shapes and for revolve profiles (half cross-section).
   * @domain sketch
   * @param pts list of [x, y] points, at least three
   * @example
   * part('L').sketch('front', (s) => s.polygon([[0,0],[40,0],[40,8],[8,8],[8,30],[0,30]])).extrude(20);
   * @see sketch.rect, sketch.polyline, part.revolve
   */
  polygon(pts: Pt[]): this {
    const ids = pts.map(([x, y]) => this.pt(x, y));
    ids.forEach((id, i) => this.ent({ type: 'line', p1: id, p2: ids[(i + 1) % ids.length] }));
    return this;
  }
  /**
   * Open chain of lines through the points.
   *
   * Adds line segments joining consecutive points without closing. An open chain extrudes only when thin walls are requested (thin option) or when it is closed by other entities of the same sketch.
   * @domain sketch
   * @param pts list of [x, y] points
   * @example
   * s.polyline([[0,0],[10,0],[10,10]]);
   * @see sketch.polygon, sketch.line
   */
  polyline(pts: Pt[]): this {
    const ids = pts.map(([x, y]) => this.pt(x, y));
    for (let i = 0; i + 1 < ids.length; i++) this.ent({ type: 'line', p1: ids[i], p2: ids[i + 1] });
    return this;
  }
  /**
   * One line segment between two points.
   *
   * Adds a single line from a to b. Combine with arc or arc3 to close a profile that has curved sides (a half disc is arc3 plus a line).
   * @domain sketch
   * @param a start [x, y]
   * @param b end [x, y]
   * @example
   * s.arc3([10, 0], [5, 5], [0, 0]).line([0, 0], [10, 0]);
   * @see sketch.arc3, sketch.polyline
   */
  line(a: Pt, b: Pt): this { return this.polyline([a, b]); }
  /**
   * Rectangle of width x height centred on a point.
   *
   * Adds a closed rectangle: width along sketch x, height along sketch y, centred on `at` (default the sketch origin). A second rect inside the first makes a frame (ring) that extrudes as a hollow section.
   * @domain sketch
   * @param w width (sketch x) in mm
   * @param h height (sketch y) in mm
   * @param at centre [x, y], default [0, 0]
   * @example
   * part('Plate').sketch('front', (s) => s.rect(60, 40)).extrude(10);
   * @see sketch.rrect, sketch.polygon, sketch.circle
   */
  rect(w: Num, h: Num, at: Pt = [0, 0]): this {
    const hw = num(w) / 2, hh = num(h) / 2;
    return this.polygon([[at[0] - hw, at[1] - hh], [at[0] + hw, at[1] - hh], [at[0] + hw, at[1] + hh], [at[0] - hw, at[1] + hh]]);
  }
  /**
   * Circle given its RADIUS (not diameter).
   *
   * Adds a circle of radius r centred on `at`. Remember radius: a 10 mm bore is circle(5). Several circles in one sketch with nesting make rings; a circle on a face with cut() makes a round pocket or a through bore.
   * @domain sketch
   * @param r radius in mm
   * @param at centre [x, y], default [0, 0]
   * @example
   * part('Disc').sketch('front', (s) => s.circle(25)).extrude(8);
   * @see part.hole, part.cut
   */
  circle(r: Num, at: Pt = [0, 0]): this { this.ent({ type: 'circle', c: this.pt(at[0], at[1]), r: num(r) }); return this; }
  /**
   * Counter-clockwise arc about a centre from a start point to an end point.
   *
   * Adds an arc on the circle through `start` centred on `centre`, running counter-clockwise to `end` (projected on the radius). For an arc through three points in either direction use arc3.
   * @domain sketch
   * @param centre [x, y] of the arc
   * @param start [x, y] where the arc begins
   * @param end [x, y] where it ends (counter-clockwise from start)
   * @example
   * s.arc([0, 0], [10, 0], [0, 10]);
   * @see sketch.arc3
   */
  arc(centre: Pt, start: Pt, end: Pt): this {
    const c = this.pt(...centre), a = this.pt(...start), b = this.pt(...end);
    this.ent({ type: 'arc', c, p1: a, p2: b });
    return this;
  }
  private apt(id: string): { x: number; y: number } { const p = this.pointList.find((q) => q.id === id) as { x: number; y: number }; return p; }
  private arcIds(c: string, a: string, b: string): void { this.ent({ type: 'arc', c, p1: a, p2: b }); }
  /**
   * Arc from a to b passing through the middle point m (either direction).
   *
   * Adds the arc of the circle through the three points. It fails if the points are in line. Easier than arc() when you know three points on the outline.
   * @domain sketch
   * @param a start [x, y]
   * @param m a point on the arc between a and b
   * @param b end [x, y]
   * @example
   * part('Half disc').sketch('top', (s) => s.arc3([10, 0], [5, 5], [0, 0]).line([0, 0], [10, 0])).extrude(2);
   * @see sketch.arc, sketch.line
   */
  arc3(a: Pt, m: Pt, b: Pt): this {
    const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
    if (Math.abs(d) < 1e-12) throw new Error('arc3: the three points are in line');
    const q = (p: Pt) => p[0] * p[0] + p[1] * p[1];
    const cx = (q(a) * (m[1] - b[1]) + q(m) * (b[1] - a[1]) + q(b) * (a[1] - m[1])) / d;
    const cy = (q(a) * (b[0] - m[0]) + q(m) * (a[0] - b[0]) + q(b) * (m[0] - a[0])) / d;
    const ccw = (m[0] - a[0]) * (b[1] - m[1]) - (m[1] - a[1]) * (b[0] - m[0]) > 0;   // a -> m -> b turns left
    const c = this.pt(cx, cy), pa = this.pt(...a), pb = this.pt(...b);
    if (ccw) this.arcIds(c, pa, pb);
    else { this.arcIds(c, pb, pa); this.cwArcs.add(String(this.entities[this.entities.length - 1].id)); }
    return this;
  }
  /**
   * Rounded rectangle: width x height with corner radius r.
   *
   * Adds four lines and four arcs that share end points, centred on `at`. With r <= 0 it is a plain rect. Prefer this over filleting the vertical edges of a plate afterwards: it is faster and more robust.
   * @domain sketch
   * @param w width in mm
   * @param h height in mm
   * @param r corner radius in mm
   * @param at centre [x, y], default [0, 0]
   * @example
   * part('Tile').sketch('front', (s) => s.rrect(60, 40, 8)).extrude(5);
   * @see sketch.rect, part.fillet
   */
  rrect(w: Num, h: Num, r: Num, at: Pt = [0, 0]): this {
    const hw = num(w) / 2, hh = num(h) / 2, rr = num(r), [x, y] = at;
    if (rr <= 0) return this.rect(w, h, at);
    const P = (px: number, py: number) => this.pt(x + px, y + py);
    const b0 = P(-hw + rr, -hh), b1 = P(hw - rr, -hh), r0 = P(hw, -hh + rr), r1 = P(hw, hh - rr);
    const t0 = P(hw - rr, hh), t1 = P(-hw + rr, hh), l0 = P(-hw, hh - rr), l1 = P(-hw, -hh + rr);
    const cs = [P(hw - rr, -hh + rr), P(hw - rr, hh - rr), P(-hw + rr, hh - rr), P(-hw + rr, -hh + rr)];
    this.ent({ type: 'line', p1: b0, p2: b1 }); this.arcIds(cs[0], b1, r0);
    this.ent({ type: 'line', p1: r0, p2: r1 }); this.arcIds(cs[1], r1, t0);
    this.ent({ type: 'line', p1: t0, p2: t1 }); this.arcIds(cs[2], t1, l0);
    this.ent({ type: 'line', p1: l0, p2: l1 }); this.arcIds(cs[3], l1, b0);
    return this;
  }
  /**
   * A single point (a hole centre).
   *
   * Adds a point entity. Points in a sketch are used as hole centres by hole features; for a hole use part.hole or part.holes.* rather than placing points yourself.
   * @domain sketch
   * @param at [x, y]
   * @example
   * s.point([10, 5]);
   * @see sketch.points, part.hole
   */
  point(at: Pt): this { this.ent({ type: 'point', p: this.pt(at[0], at[1]) }); return this; }
  /**
   * Several points (hole centres).
   *
   * Adds one point entity per [x, y]. See holes.points for the usual way to drill them.
   * @domain sketch
   * @param pts list of [x, y]
   * @example
   * s.points([[0, 0], [10, 0], [20, 0]]);
   * @see part.holes.points
   */
  points(pts: Pt[]): this { pts.forEach((p) => this.point(p)); return this; }
  /**
   * Points on a circle: a bolt circle of centres.
   *
   * Adds `n` points on a circle of `radius` about `center`, the first at `startAngle` degrees (counter-clockwise from sketch x). For drilled holes use part.holes.polar.
   * @domain sketch
   * @param center [x, y] of the circle
   * @param radius in mm
   * @param n number of points
   * @param startAngle in degrees, default 0
   * @example
   * s.polarPoints([0, 0], 20, 6);
   * @see part.holes.polar, sketch.grid
   */
  polarPoints(center: Pt, radius: number, n: number, startAngle = 0): this { return this.points(polarPts(center, radius, n, startAngle)); }
  /**
   * Points on a rectangular grid.
   *
   * Adds nx by ny points starting at `origin` with spacing `pitch` along x then y (x varies fastest).
   * @domain sketch
   * @param origin [x, y] of the first point
   * @param pitch [dx, dy] spacing in mm
   * @param count [nx, ny] number of points along x and y
   * @example
   * s.grid([-15, -10], [10, 10], [4, 3]);
   * @see part.holes.grid, sketch.polarPoints
   */
  grid(origin: Pt, pitch: Pt, count: [number, number]): this { return this.points(gridPts(origin, pitch, count)); }
  /**
   * Lettering: string outlines as closed regions (cut to engrave, extrude to emboss).
   *
   * Adds a `text` entity: the letters of a built-in font become closed loops that extrude and cut like any sketch profile, so ENGRAVE = sketch on the face + cut(0.3), EMBOSS = sketch + extrude(0.3). `at` is the anchor [x, y] (or {x, y}); `height` is the CAP height in mm (the height of an H, default 5); fonts: 'gauge' (condensed sans, default) and 'engrave' (serif), or the id of a library font ('barlow', 'source-sans-3', 'barlow-condensed', 'bebas-neue', 'pt-serif', 'special-elite', 'ibm-plex-mono', 'great-vibes', 'satisfy', 'anton': the app loads it, nothing else to do; no kerning or ligatures; overlapping strokes of a font may fail to engrave); anchor is [horizontal, vertical] = 'left'|'center'|'right' x 'baseline'|'middle'|'top' (or one string 'center middle'), default left baseline, measured on the ink box; angle in degrees counter-clockwise about the anchor; spacing scales the letter pitch (default 1); mirror flips the text (for the back of a clear part); arc: { centre: [x, y], radius, angleCentre (deg, default 90), side: 'outside' (tops away from the centre, reads clockwise) | 'inside' (tops toward the centre, reads counter-clockwise) } lays the letters along a circle (radius is the baseline). KEEP LETTERING IN A SKETCH OF ITS OWN (its loops are not intersected with other curves of the sketch); several text() calls in one sketch are fine (dial numerals). Text under 0.8 mm cap height warns textTooSmall; characters outside Latin-1 are skipped (textMissingGlyph). `name` sets the entity id (letters, digits, - and _), which shows in the sketch's inspect `texts`. Use await part.textMetrics(string, opts) to size a plate or centre by the real width.
   * @domain sketch
   * @param string the text (1 to 500 characters, one line)
   * @param at anchor [x, y] or {x, y} in the sketch plane, mm
   * @param opts { font: 'gauge'|'engrave'|library id (see above), height, anchor, angle, spacing, mirror, arc, polyline, name }
   * @example
   * part('Plate').sketch('front', (s) => s.rect(60, 20)).extrude(4)
   *   .sketch(at('front', 4), (s) => s.text('SEA SPRITE', [0, 0], { font: 'engrave', height: 5, anchor: ['center', 'middle'] })).cut(0.3);
   * @see part.textMetrics, part.cut, part.extrude
   */
  text(string: string, at: Pt | { x: number; y: number }, opts: TextOpts = {}): this {
    if (typeof string !== 'string' || string.length === 0) throw new Error('text(): the string is empty: pass the characters to draw, e.g. s.text("RPM", [0, 0], { height: 4 })');
    const xy: Pt = Array.isArray(at) ? [Number(at[0]), Number(at[1])] : [Number((at as { x: number }).x), Number((at as { y: number }).y)];
    if (!xy.every(Number.isFinite)) throw new Error('text(): the position must be [x, y] numbers, got ' + JSON.stringify(at));
    const o = opts ?? {};
    const font = o.font ?? 'gauge';
    if (!isKnownFont(font)) throw new Error(unknownFontMessage('text()', font));
    const height = o.height === undefined ? 5 : num(o.height);
    if (!(height > 0) || !Number.isFinite(height)) throw new Error('text(): height is the CAP height in mm and must be greater than 0 (got ' + String(o.height) + ')');
    const e: Record<string, unknown> = { type: 'text', string, font, height, p: this.pt(xy[0], xy[1]) };
    if (o.anchor !== undefined) {
      const a = typeof o.anchor === 'string' ? o.anchor.trim().split(/\s+/) : o.anchor;
      const H = ['left', 'center', 'right'], V = ['baseline', 'middle', 'top'];
      const h = a[0] ?? 'left', v = a[1] ?? 'baseline';
      if (!H.includes(h) || !V.includes(v)) throw new Error(`text(): anchor is [horizontal, vertical] with horizontal left|center|right and vertical baseline|middle|top, got ${JSON.stringify(o.anchor)}`);
      e.anchor = [h, v];
    }
    if (o.angle !== undefined) e.angle = num(o.angle);
    if (o.spacing !== undefined) { const sp = num(o.spacing); if (!(sp > 0 && sp < 20)) throw new Error('text(): spacing is a letter-pitch factor above 0 and below 20 (1 = the font\'s own)'); e.spacing = sp; }
    if (o.mirror) e.mirror = true;
    if (o.polyline) e.polyline = true;
    if (o.arc) {
      const r = num(o.arc.radius);
      if (!(r > 0)) throw new Error('text(): arc.radius must be greater than 0');
      const c = o.arc.centre ?? [0, 0];
      const side = o.arc.side ?? 'outside';
      if (side !== 'outside' && side !== 'inside') throw new Error("text(): arc.side is 'outside' or 'inside'");
      e.arc = { c: this.pt(c[0], c[1]), radius: r, angleCentre: o.arc.angleCentre === undefined ? 90 : num(o.arc.angleCentre), side };
    }
    if (o.name !== undefined) {
      if (!/^[A-Za-z][\w-]{0,40}$/.test(o.name)) throw new Error("text(): name must start with a letter and use letters, digits, '-' and '_'");
      if (this.entities.some((x) => x.id === o.name)) throw new Error(`text(): the name '${o.name}' is used twice in this sketch`);
      this.entities.push({ id: o.name, ...e });
      return this;
    }
    this.ent(e);
    return this;
  }
  /**
   * Curve from formulas x(t), y(t), fitted as a spline within the tolerance.
   *
   * Adds a spline entity that stores the formulas; the kernel evaluates them on every rebuild, so a curve written with variables follows them. Formulas use the expression syntax of dimensions: + - * / ^, sqrt sin cos tan abs, min max pow mod hypot atan2 round floor ceil exp ln log10 asin acos atan, pi; TRIGONOMETRY IS IN DEGREES (a full turn is t from 0 to 360); any name other than t must be a declared variable. `t` is [start, end] (numbers, expr(), or formula strings); `tol` is the largest distance in mm from the formulas (default 0.01). A curve that ends where it starts is closed (a region of its own); an open one needs lines to close it, starting and ending exactly at the curve's end points (compute them from the formulas). Errors name the formula (equationFormula, equationNotFinite, equationRange, equationTolerance, equationDegenerate); a curve that crosses itself warns equationSelfIntersects. `name` sets the entity id; its points are <name>_start, <name>_p1.., <name>_end.
   * @domain sketch
   * @param o { x: formula of t, y: formula of t, t: [start, end], tol?: mm, name? }
   * @example
   * part('Wave').sketch('front', (s) => s.equation({ x: 't/9', y: '3*sin(t)', t: [0, 360] }).polyline([[40, 0], [40, -10], [0, -10], [0, 0]])).extrude(5);
   * @see sketch.polyline, variables
   */
  equation(o: { x: string; y: string; t: [Num | string, Num | string]; tol?: number; name?: string }): this {
    const f = o ?? ({} as typeof o);
    if (typeof f.x !== 'string' || typeof f.y !== 'string' || !f.x.trim() || !f.y.trim()) throw new Error("equation(): x and y are formulas of t as strings, e.g. s.equation({ x: '20*cos(t)', y: '20*sin(t)', t: [0, 360] })");
    if (!Array.isArray(f.t) || f.t.length !== 2) throw new Error('equation(): t is [start, end], e.g. t: [0, 360] (degrees for sin and cos)');
    const end = (v: Num | string): number | string => (typeof v === 'string' ? (v.trim().startsWith('=') ? v.trim() : '=' + v.trim()) : ref(v));
    const eq: Record<string, unknown> = { x: f.x, y: f.y, t: [end(f.t[0]), end(f.t[1])] };
    if (f.tol !== undefined) {
      if (!(typeof f.tol === 'number' && f.tol >= 1e-5 && f.tol <= 10)) throw new Error('equation(): tol is the largest distance from the formulas in mm, 0.00001 to 10 (default 0.01)');
      eq.tol = f.tol;
    }
    const e: Record<string, unknown> = { type: 'spline', pts: [], equation: eq };
    if (f.name !== undefined) {
      if (!/^[A-Za-z][\w-]{0,40}$/.test(f.name)) throw new Error("equation(): name must start with a letter and use letters, digits, '-' and '_'");
      if (this.entities.some((x) => x.id === f.name)) throw new Error(`equation(): the name '${f.name}' is used twice in this sketch`);
      this.entities.push({ id: f.name, ...e });
      return this;
    }
    this.ent(e);
    return this;
  }
  /**
   * Construction line used as the revolve axis when it is not the sketch Y axis.
   *
   * Adds a construction line between two sketch points and makes it the axis of the next revolve. Normally you pass the same thing as revolve(360, { axis: { from, to } }), which calls this for you.
   * @domain sketch
   * @param from [x, y] start of the axis
   * @param to [x, y] end of the axis
   * @example
   * s.axisAt([30, 0], [30, 10]);
   * @see part.revolve, sketch.axis
   */
  axisAt(from: Pt, to: Pt): this {
    const a = this.pt(...from), b = this.pt(...to);
    this.ent({ type: 'line', p1: a, p2: b, construction: true });
    this.axisId = this.entities[this.entities.length - 1].id as string;
    return this;
  }
  /**
   * Construction line along the sketch Y axis (the default revolve axis).
   *
   * revolve() adds this automatically when the sketch has no axis, so you rarely call it. Profile x is the distance from the axis, profile y the height along it.
   * @domain sketch
   * @example
   * s.axis();
   * @see part.revolve
   */
  axis(): this {
    const a = this.pt(0, 0), b = this.pt(0, 10);
    this.ent({ type: 'line', p1: a, p2: b, construction: true });
    this.axisId = this.entities[this.entities.length - 1].id as string;
    return this;
  }
}

// ---- the part ----
/** Thin-wall option: a thickness (wall centred on the profile) or { thickness, side } with side 'inside' (left of the profile's direction of travel) | 'outside' (right) | 'mid' (centred) | 'both' (thickness to the left and thickness2, default the same, to the right); ends 'flat' | 'round' and cornerStyle 'mitre' | 'round' as in the thin-wall card. */
export type ThinOpt = Num | { thickness: Num; side?: 'inside' | 'outside' | 'mid' | 'both'; thickness2?: Num; ends?: 'flat' | 'round'; cornerStyle?: 'mitre' | 'round' };
const THIN_SIDES = ['inside', 'outside', 'mid', 'both'];
const thinOf = (t: ThinOpt): { thickness: unknown; side: string; thickness2?: unknown; ends?: string; cornerStyle?: string } => {
  if (typeof t !== 'object' || t instanceof Expr) return { thickness: ref(t as Num), side: 'mid' };
  if (t.side !== undefined && !THIN_SIDES.includes(t.side)) throw new Error(`thin: side is one of ${THIN_SIDES.join(', ')} (got ${JSON.stringify(t.side)})`);
  return { thickness: ref(t.thickness), side: t.side ?? 'mid', ...(t.side === 'both' && t.thickness2 !== undefined ? { thickness2: ref(t.thickness2) } : {}), ...(t.ends ? { ends: t.ends } : {}), ...(t.cornerStyle ? { cornerStyle: t.cornerStyle } : {}) };
};
export interface ExtrudeOpts { /** keep the solid as a SEPARATE body (op newBody) instead of uniting it with what it touches or overlaps; a string also names the body. Not for cuts. */ newBody?: boolean | string; /** name shown in the feature tree (default: `Extrude <sketch name>`) */ name?: string; /** the body or bodies (named by newBody) the cut or add changes; the others stay as they are, even where an added solid touches them. Default: every body it reaches. Not with newBody. */ from?: string | string[]; mid?: boolean; /** same as mid / direction 'both' */ symmetric?: boolean; flip?: boolean; draft?: number; /** the profile grows or shrinks to this factor over the depth (1 = none, 0.5 = half size at the far end); about the sketch origin. Not with draft; not for through or up-to ends. */ endScale?: number; thin?: ThinOpt; direction?: 'into' | 'away' | 'both' | 'auto' }
export type BodyFinish = 'matte' | 'plastic' | 'chrome' | 'glass' | 'brushed';
export const BODY_FINISHES: readonly BodyFinish[] = ['matte', 'plastic', 'chrome', 'glass', 'brushed'];
/** Colour, opacity, finish and PBR properties of a body. `colour` is the same as `color`: '#rrggbb' or '#rgb'; `metalness` is the same as `metallic` (0..1). */
export interface LookOpts { colour?: string; color?: string; opacity?: number; finish?: BodyFinish; metallic?: number; metalness?: number; roughness?: number; clearcoat?: number }
export type AppearanceTarget = LookOpts & { feature?: string | FeatureHandle; body?: string | FeatureHandle; face?: string | FeatureHandle; /** with `face: handle`: limit it to these faces of the feature by role, for example 'S.e3' (the side made by sketch entity e3), 'C1' (cap 1), 'B*' (the blend faces) */ only?: string | string[] };
/** What appearance() and bodyName() recorded; applied to the document once the feature ids are known (see applyDecor). */
export interface Decor { line: number; ref?: string | FeatureHandle; face?: string; /** every face the feature `ref` created */ allFaces?: boolean; /** with allFaces: only these roles of the feature (`S.e3`, `C1`, `B*`), so no feature id is written by hand */ only?: string[]; look?: { color?: string; opacity?: number; finish?: BodyFinish; metallic?: number; roughness?: number; clearcoat?: number }; name?: string }
function hex6(c: unknown, line: number): string {
  const m = typeof c === 'string' ? /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim()) : null;
  if (!m) throw new SelectorError(`appearance(): colour must be '#rrggbb' or '#rgb', got ${JSON.stringify(c)}`, line);
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return '#' + h.toLowerCase();
}
export class PartBuilder {
  steps: Step[] = [];
  decor: Decor[] = [];
  /** cosmetic knurls (knurl({ mode: 'cosmetic' })): display records written to the document field cosmeticKnurls, no feature */
  cosmetic: CosmeticKnurl[] = [];
  /** the view hint set by upAxis(): written to the document field upAxis */
  up: 'y' | 'z' | undefined;
  variables: Array<{ name: string; expr: string }> = [];
  /** the folder name set by an enclosing group(); every feature added inside carries it */
  private curGroup: string | undefined;
  /** opt-in implicit boolean fusion state set by part(..., { autoFuse }) or part.autoFuse(...) */
  private autoFuseOn = false;
  private autoFuseExplicit = false;
  /** names of the sketches seen so far, by feature id: a solid made from one is called `Extrude <sketch name>` */
  private sketchNames = new Map<string, string>();
  constructor(public name: string, opts?: PartOpts) {
    if (opts && (opts.autoFuse !== undefined || opts.implicitUnion !== undefined)) {
      this.autoFuseExplicit = true;
      this.autoFuseOn = Boolean(opts.autoFuse ?? opts.implicitUnion);
    }
    // every step gets the current group and decorates the features it adds with the names / group (applied when the step runs)
    const push = this.steps.push.bind(this.steps);
    this.steps.push = (...ss: Step[]) => push(...ss.map((s) => this.decorate(s)));
    // every method that records steps takes an optional `name` in its last options object: it names the feature(s) added by that call
    const proto = Object.getPrototypeOf(this) as Record<string, unknown>;
    const skip = new Set(['constructor', 'group', 'autoFuse', 'handle', 'workplane', 'thin']);
    for (const k of Object.getOwnPropertyNames(proto)) {
      const fn = proto[k];
      if (skip.has(k) || typeof fn !== 'function' || k.startsWith('_')) continue;
      const own = (...a: unknown[]): unknown => {
        const n0 = this.steps.length;
        const r = (fn as (...x: unknown[]) => unknown).apply(this, a);
        const last = a[a.length - 1];
        const nm = last && typeof last === 'object' && !Array.isArray(last) && typeof (last as { name?: unknown }).name === 'string' ? (last as { name: string }).name : null;
        if (nm) for (let i = n0; i < this.steps.length; i++) this.steps[i].name ??= nm;
        return r;
      };
      Object.defineProperty(this, k, { value: own, writable: true, configurable: true });
    }
  }
  /**
   * Put the features recorded inside `build` in a named folder of the feature tree.
   *
   * group('Tach gauge', () => { ... }) tags every feature added by the calls inside (sketches, planes, solids, holes) with group: 'Tach gauge'; the tree shows consecutive features with the same group under one collapsible folder. Groups do not nest: an inner group replaces the outer one until it ends. Also available as the free function group(name, build).
   * @domain utilities
   * @param name folder name
   * @param build callback that records the features
   * @example
   * const p = part('Dash');
   * p.group('Panel', () => { p.sketch('front', (s) => s.rect(100, 50), 'Panel').extrude(5); });
   * @see part.sketch, part.extrude
   */
  group(name: string, build: () => void): this {
    const prev = this.curGroup;
    this.curGroup = name;
    try { build(); } finally { this.curGroup = prev; }
    return this;
  }
  /**
   * Toggle opt-in implicit boolean fusion for later steps (or inside a callback).
   *
   * When enabled, additive features (`extrude`, `revolve`, `sweep`, `loft`, `sphere`, and raw additive features) that do not explicitly specify `newBody` or a `body` name unite with intersecting solids while keeping disjoint solids separate, and body transforms (`moveBody` without an explicit `body` name, `scale`) automatically fuse any newly overlapping bodies. Off (`false`) by default so existing scripts keep their exact behaviour. Pass a callback `autoFuse(() => { ... })` to enable it only for the steps inside. Also available as the free function `autoFuse(...)` and as `part('Name', { autoFuse: true })`.
   * @domain utilities
   * @param enabled true (default) or false, or a callback whose steps run with autoFuse enabled
   * @example
   * part('Assembly')
   *   .autoFuse(true)
   *   .sketch('front', (s) => s.rect(20, 20)).extrude(10, { newBody: 'A' })
   *   .moveBody('A', { translate: [10, 0, 0], copy: true });
   * @see part.fuseIntersecting, part.combine
   */
  autoFuse(enabled: boolean | (() => void) = true): this {
    if (typeof enabled === 'function') {
      const prevOn = this.autoFuseOn;
      const prevExplicit = this.autoFuseExplicit;
      this.autoFuseExplicit = true;
      this.autoFuseOn = true;
      try { enabled(); } finally {
        this.autoFuseOn = prevOn;
        this.autoFuseExplicit = prevExplicit;
      }
      return this;
    }
    this.autoFuseExplicit = true;
    this.autoFuseOn = Boolean(enabled);
    return this;
  }
  /**
   * Fuse intersecting or touching bodies into union solids; disjoint ones stay apart.
   *
   * Inspects the bounding boxes of every lump in the part, groups lumps whose boxes overlap or touch within `tolerance` (default 1e-4 mm), and adds one `combine` (`op: 'union'`) feature per overlapping group. Disjoint solids are left untouched, and if fewer than two bodies overlap no feature is added. Also available as the free function `fuseIntersecting()`.
   * @domain features
   * @param o optional `{ tolerance?: number }` bounding-box overlap tolerance in mm, default 1e-4
   * @example
   * part('Fused')
   *   .sketch('front', (s) => s.rect(20, 20)).extrude(10, { newBody: 'A' })
   *   .sketch('front', (s) => s.rect(20, 20, [10, 0])).extrude(10, { newBody: 'B' })
   *   .sketch('front', (s) => s.rect(10, 10, [60, 0])).extrude(10, { newBody: 'C' })
   *   .fuseIntersecting();
   * @see part.autoFuse, part.combine
   */
  fuseIntersecting(o: FuseIntersectingOpts = {}): this {
    const line = callerLine();
    if (o.tolerance !== undefined && !(typeof o.tolerance === 'number' && Number.isFinite(o.tolerance) && o.tolerance >= 0)) {
      throw new SelectorError('fuseIntersecting(): tolerance must be a finite number >= 0', line);
    }
    this.steps.push({ line, label: 'fuseIntersecting', run: (ctx) => fuseIntersectingOps(ctx, o.tolerance) });
    return this;
  }
  private decorate(s: Step): Step {
    const grp = this.curGroup;
    if (grp !== undefined) s.group ??= grp;
    if (this.autoFuseExplicit && s.autoFuse === undefined) s.autoFuse = this.autoFuseOn;
    const run = s.run;
    const part = this;
    s.run = function (this: unknown, ctx) {
      const ops = run.call(this, ctx);
      const adds = ops.filter((o) => o.op === 'add' && o.feature);
      for (const o of adds) {
        const f = o.feature;
        if (ctx.autoFuse) applyAutoFuseOp(f);
        if (f.type === 'sketch' && typeof f.name === 'string') part.sketchNames.set(f.id as string, f.name);
        if (s.group !== undefined && f.group === undefined) f.group = s.group;
      }
      // the step's main feature: the sketch of a sketch step, else the last feature that is not a helper sketch or a thread
      const main = s.label === 'sketch' ? adds.find((o) => o.feature.type === 'sketch') : [...adds].reverse().find((o) => o.feature.type !== 'sketch' && o.feature.type !== 'thread') ?? adds.at(-1);
      const f = main?.feature;
      if (f && f.name === undefined) {
        if (s.name) f.name = s.name;
        else if ((f.type === 'extrude' || f.type === 'revolve') && typeof f.sketch === 'string' && part.sketchNames.has(f.sketch)) {
          f.name = `${f.type === 'revolve' ? 'Revolve' : f.op === 'cut' ? 'Cut' : 'Extrude'} ${part.sketchNames.get(f.sketch)}`;
        }
      }
      return ops;
    };
    return s;
  }
  private add(label: string, run: Step['run']): this { this.steps.push({ line: callerLine(), label, run }); return this; }
  /** The feature a step adds is reported to the context once the runner has applied it; steps record their own ids through ctx.nextId. */
  private line = (): number => this.steps[this.steps.length - 1]?.line ?? 0;

  /**
   * Start a sketch on a plane or a face; the next extrude, cut or revolve uses it.
   *
   * Opens a sketch on 'front' (XY, normal +Z), 'top' (XZ, normal +Y), 'right' (ZY, normal +X), on at('front', 20) (a plane moved along its normal), or on a face(): face('>Z'). The callback draws with the sketch builder `s`. A feature needs its own sketch: each extrude / cut / revolve consumes the last sketch. Units mm, Y is up.
   * @domain sketch
   * @param plane 'front' | 'top' | 'right', at(plane, offset), or face(sel)
   * @param build callback receiving the sketch builder s
   * @param name optional name shown in the feature tree
   * @example
   * part('Plate').sketch('front', (s) => s.rect(60, 40)).extrude(10)
   *   .sketch(face('>Z'), (s) => s.circle(5)).cut(through());
   * @see sketch.rect, face, at, part.extrude
   */
  sketch(plane: Plane | OffsetPlane | PlaneRef | FaceSel, build: (s: SketchBuilder) => void, name?: string): this {
    const s = new SketchBuilder();
    build(s);
    const line = callerLine();
    this.steps.push({ line, label: 'sketch', run: (ctx) => {
      const pre: EditOp[] = [];
      let pl: Record<string, unknown>;
      ctx.lastSketchPlane = stdPlaneAt(plane);
      if (typeof plane === 'string') pl = { kind: 'std', id: plane };
      else if (plane.kind === 'planeRef') {
        if (!plane.ref.id) throw new SelectorError('sketch(): the plane it sits on is not built yet', plane.line);
        pl = { kind: 'feature', id: plane.ref.id };
      } else if (plane.kind === 'offset') {
        const b = buildPlane(plane.plane, plane.offset, plane.opts, { geo: ctx.geo, nextId: ctx.nextId, warn: ctx.warn }, plane.line);
        pre.push(...b.ops);
        pl = b.ref;
      } else pl = { kind: 'face', id: resolveFaceSel(plane, ctx.geo, ctx.warn).id };
      const id = ctx.nextId();
      ctx.lastSketch = id;
      ctx.lastFeature = id;
      return [...pre, { op: 'add', feature: { type: 'sketch', id, ...(name ? { name } : {}), plane: pl, points: s.pointList, entities: s.entities, constraints: [] } }];
    } });
    this.steps[this.steps.length - 1].sk = s;
    return this;
  }

  private solid(label: string, op: 'add' | 'cut', end: EndSpec, o: ExtrudeOpts): this {
    return this.add(label, (ctx) => {
      if (!ctx.lastSketch) throw new SelectorError(`${label}() needs a sketch before it`, this.line());
      const through = typeof end === 'object' && 'through' in end;
      // a through cut with no direction from a sketch on the middle of the part cuts one half only (the default goes against the sketch normal)
      if (through && op === 'cut' && o.direction === undefined && !o.flip && !o.mid && !o.symmetric && ctx.lastSketchPlane) {
        const box = ctx.geo.box;
        if (box && planeSplitsBody(ctx.lastSketchPlane, box)) ctx.warn?.(MID_PLANE_CUT_WARNING, this.line());
      }
      const id = ctx.nextId();
      const f: Record<string, unknown> = { type: 'extrude', id, op, sketch: ctx.lastSketch };
      applyNewBody(f, op, o.newBody, label, this.line());
      applyFrom(f, op, o.from, label, this.line());
      const dir = o.direction ?? (op === 'cut' && !o.flip && !o.mid && !o.symmetric ? 'auto' : undefined);
      if (dir !== undefined && !['into', 'away', 'both', 'auto'].includes(dir)) throw new SelectorError(`${label}(): direction must be 'into', 'away', 'both' or 'auto'`, this.line());
      const both = dir === 'both' || !!o.mid || !!o.symmetric;
      if (through) f.end = both ? 'throughBoth' : 'through'; else { f.end = both ? 'mid' : 'blind'; f.depth = ref(end as Num); }
      // the kernel runs an extrude ALONG the sketch normal and a cut AGAINST it; 'into' / 'away' are relative to the normal for both
      let flip = !!o.flip;
      if (dir === 'into' && op === 'add') flip = !flip;
      if (dir === 'away' && op === 'cut') flip = !flip;
      if (flip && !both) f.flip = true;
      if (dir === 'auto' && op === 'cut' && !flip) ctx.autoFlip?.add(id);
      if (o.draft) f.draft = o.draft;
      if (o.endScale !== undefined && o.endScale !== 1) {
        if (!(typeof o.endScale === 'number' && o.endScale > 0)) throw new SelectorError(`${label}(): endScale must be a number above 0 (1 = no change, 0.5 = half size at the far end)`, this.line());
        if (o.draft) throw new SelectorError(`${label}(): use either a draft angle or an endScale, not both`, this.line());
        f.endScale = o.endScale;
      }
      if (o.thin !== undefined) f.thin = { ends: 'flat', cornerStyle: 'mitre', ...thinOf(o.thin) };
      ctx.lastFeature = id;
      ctx.lastSketch = null;
      return [{ op: 'add', feature: f }];
    });
  }
  /**
   * Extrude the last sketch into a solid (adds material).
   *
   * Extrudes the last sketch along its plane normal by `depth` mm. Options: direction ('away' = along the sketch normal, the default; 'into' = against it; 'both' = symmetric about the plane, depth is the total, same as mid), flip (the old way to reverse), draft (taper angle in degrees), thin (hollow wall thickness: closed profile gives a tube, open profile a thin sheet). Sketch normals: front +Z, top +Y, right +X (see plane()); a face sketch's normal points out of the body. The first extrude makes the body; later ones add to it (a boss when sketched on a face).
   * @domain features
   * @param depth length in mm (number or expr)
   * @param o.direction 'away' (along the sketch normal, default) | 'into' (against it) | 'both' (symmetric, depth is the total)
   * @param o.mid extrude half each way (same as direction: 'both'; symmetric: true is the same)
   * @param o.flip reverse direction
   * @param o.draft taper angle in degrees
   * @param o.endScale scale of the profile at the far end (1 = none, 2 = twice the size, 0.5 = half): a taper of the whole outline about the sketch origin; not with draft
   * @param o.thin wall thickness for a thin-walled extrude (centred on the profile), or { thickness, side: 'inside' | 'outside' | 'mid' | 'both', thickness2, ends, cornerStyle }: the same options as the thin-wall card (the card starts at 'inside', a plain number here is 'mid')
   * @param o.newBody true or 'Name': keep the solid as a separate body instead of fusing it with what it touches or overlaps
   * @example
   * part('Boss').sketch('front', (s) => s.rect(50, 50)).extrude(10)
   *   .sketch(face('>Z'), (s) => s.circle(12)).extrude(15);
   * @see part.cut, part.thin, part.revolve
   */
  extrude(depth: Num, o: ExtrudeOpts = {}): this { return this.solid('extrude', 'add', depth, o); }
  /**
   * Cut the last sketch out of the body: a depth or through().
   *
   * Removes material. direction: 'into' (the kernel default: AGAINST the sketch normal, which is into the body from a face sketch), 'away' (along the normal), 'both' (symmetric about the sketch plane; depth is the total) or 'auto' (the default for cuts: try 'into'; if the kernel reports cutNoEffect because the body is on the other side, flip once and add the warning 'cut direction flipped automatically'). Give direction explicitly to avoid the extra build. A through() cut with no direction from a sketch on the middle of the part (a standard plane through the middle of the body) cuts ONE side only and warns: pass direction: 'both' for a bore through a mid-plane part. Depth is a number or through() for all the way. Same other options as extrude (mid, flip, draft, thin). A cut changes EVERY body it reaches; from: 'Name' (or a list) limits it to the bodies of that name (made with newBody: 'Name'), so no separate cutter body and combine are needed: an unknown name is an error that lists the bodies the part has.
   * @domain features
   * @param end depth in mm, or through()
   * @param o.direction 'auto' (default: into, flip once if nothing is cut) | 'into' | 'away' | 'both'
   * @param o.mid cut half each way
   * @param o.flip reverse direction
   * @param o.draft taper angle in degrees
   * @param o.endScale scale of the profile at the far end (1 = none, 2 = twice the size, 0.5 = half): a taper of the whole outline about the sketch origin; not with draft
   * @param o.from body name or list of names the cut changes (default: every body it reaches)
   * @example
   * part('Pocketed').sketch('front', (s) => s.rect(60, 40)).extrude(10)
   *   .sketch(face('>Z'), (s) => s.rect(30, 20)).cut(4);
   * @example
   * part('Cup and lid').sketch('front', (s) => s.circle(20)).extrude(30, { newBody: 'Cup' })
   *   .sketch(at('front', 30), (s) => s.circle(20)).extrude(5, { newBody: 'Lid' })
   *   .sketch('front', (s) => s.circle(8)).cut(35, { direction: 'away', from: 'Cup' });
   * @see through, part.extrude, part.hole
   */
  cut(end: EndSpec, o: ExtrudeOpts = {}): this { return this.solid('cut', 'cut', end, o); }
  /**
   * Revolve the last sketch about an axis (lathe parts, pulleys, flanges).
   *
   * Revolves the last sketch `angle` degrees (default 360). The axis is the sketch Y axis unless axis: { from, to } gives a line in the sketch plane. Profile x is the radius, y the height along the axis, so draw a half cross-section on one side of the axis. op: 'cut' removes the revolved volume instead. thin makes a revolved shell.
   * @domain features
   * @param angle degrees, default 360
   * @param o.op add (default) or cut
   * @param o.thin wall thickness for a thin revolve (centred on the profile), or { thickness, side: 'inside' | 'outside' | 'mid' | 'both', thickness2 }: 'inside' grows the wall to the LEFT of the profile's direction of travel (the inside of a bend), 'outside' to the right, 'mid' (default) centres it; draw the profile the other way round to swap. A centred wall that would cross the axis (profileCrossesAxis) needs 'inside' or 'outside'
   * @param o.axis { from: [x, y], to: [x, y] } axis line in the sketch plane
   * @param o.from with op 'cut': a body name or list of names (bodies made with newBody) the cut changes; the other bodies stay as they are
   * @param o.newBody true or 'Name': keep the solid as a separate body instead of fusing it with what it touches or overlaps
   * @example
   * part('Flanged bush')
   *   .sketch('front', (s) => s.polygon([[10, 0], [25, 0], [25, 6], [15, 6], [15, 30], [10, 30]]))
   *   .revolve(360);
   * @see sketch.polygon, sketch.axisAt
   */
  revolve(angle: Num = 360, o: { name?: string; op?: 'add' | 'cut'; thin?: ThinOpt; axis?: { from: Pt; to: Pt }; newBody?: boolean | string; from?: string | string[] } = {}): this {
    const sk = [...this.steps].reverse().find((x) => x.sk)?.sk;
    if (sk && o.axis) sk.axisAt(o.axis.from, o.axis.to);
    else if (sk && !sk.axisId) sk.axis();
    return this.add('revolve', (ctx) => {
      if (!ctx.lastSketch) throw new SelectorError('revolve() needs a sketch before it', this.line());
      const id = ctx.nextId();
      const f: Record<string, unknown> = { type: 'revolve', id, op: o.op ?? 'add', sketch: ctx.lastSketch, axis: sk?.axisId, angle: ref(angle) };
      applyNewBody(f, o.op ?? 'add', o.newBody, 'revolve', this.line());
      applyFrom(f, o.op ?? 'add', o.from, 'revolve', this.line());
      if (o.thin !== undefined) f.thin = thinOf(o.thin);
      ctx.lastFeature = id;
      return [{ op: 'add', feature: f }];
    });
  }
  /**
   * Make the previous extrude or revolve a thin-walled one.
   *
   * Edits the step recorded just before it: the same as passing the thin option. Closed profile gives a hollow section of this wall thickness (centred on the profile).
   * @domain features
   * @param thickness wall thickness in mm
   * @example
   * part('Tube').sketch('front', (s) => s.circle(20)).extrude(40).thin(2);
   * @see part.extrude, part.shell
   */
  thin(thickness: ThinOpt): this {
    const prev = this.steps.pop();
    if (!prev) throw new SelectorError('thin() needs an extrude or revolve before it', callerLine());
    const line = callerLine();
    this.steps.push({ line: prev.line, label: prev.label, ...(prev.name ? { name: prev.name } : {}), ...(prev.group ? { group: prev.group } : {}), run: (ctx) => {
      const ops = prev.run(ctx);
      const f = ops[0]?.feature;
      if (!f || (f.type !== 'extrude' && f.type !== 'revolve')) throw new SelectorError('thin() applies to an extrude or revolve', line);
      f.thin = { ...(f.type === 'extrude' ? { ends: 'flat', cornerStyle: 'mitre' } : {}), ...thinOf(thickness) };
      return ops;
    } });
    return this;
  }
  /**
   * A simple drilled hole on a planar face at [x, y].
   *
   * Drills a round hole into the material from the face. kind selects the shape: 'simple' (default), 'cbore' (counterbore: cboreDiameter and cboreDepth), 'csk' (countersink: cskDiameter, cskAngle default 90) or 'tapped' (thread: 'M6' drills the tap drill and adds the thread; modeled: true for the real helix). size: 'M6' + fit instead of diameter uses the ISO table. end: 'upTo' drills to the next face. [x, y] are coordinates in the sketch plane of that face, measured from the part origin projected onto it (not from a corner). Through unless depth is given. Use flip: true if it cuts the wrong way on an unusual face. Diameter, not radius.
   * @domain holes
   * @param on face(sel) of the planar face to drill from
   * @param at [x, y] hole centre in the face sketch plane
   * @param o.diameter hole diameter in mm
   * @param o.depth blind depth in mm, omit for through
   * @param o.flip reverse the drilling direction
   * @param o.kind 'cbore' counterbore (cboreDiameter, cboreDepth), 'csk' countersink (cskDiameter, cskAngle) or 'tapped' (thread: 'M6')
   * @example
   * part('Plate').sketch('front', (s) => s.rect(60, 40)).extrude(12)
   *   .hole(face('>Z'), [-15, 0], { diameter: 8 })
   *   .hole(face('>Z'), [15, 0], { kind: 'cbore', diameter: 6.6, cboreDiameter: 11, cboreDepth: 6 });
   * @see part.holes.polar, part.holes.grid, part.holes.points, part.cut
   */
  hole(on: FaceSel, at: Pt, o: HoleOpts): this { return this.holePoints('hole', on, [at], o); }
  /**
   * Hole arrays: ONE hole feature for many centres.
   *
   * The `holes` object offers points, polar and grid, each adding a single sketch of points plus one hole feature. One feature for many holes is far faster and cleaner in the tree than a loop of hole() calls.
   * @domain holes
   * @example
   * part('P').sketch('front', (s) => s.rect(60, 40)).extrude(8)
   *   .holes.grid(face('>Z'), { origin: [-15, -10], pitch: [10, 10], count: [4, 3] }, { diameter: 3 });
   * @see part.hole
   */
  get holes() {
    type HO = HoleOpts;
    return {
      /**
       * Drill holes at listed coordinates: one hole feature at a list of centres.
       *
       * All holes share diameter and depth. Centres are [x, y] coordinates in the face sketch plane.
       * @domain holes
       * @param on face(sel) of the face to drill from
       * @param pts list of [x, y] centres
       * @param o.diameter hole diameter in mm
       * @param o.depth blind depth, omit for through
       * @param o.flip reverse direction
       * @example
       * part('P').sketch('front', (s) => s.rect(60, 40)).extrude(8)
       *   .holes.points(face('>Z'), [[-20, 0], [0, 10], [20, 0]], { diameter: 5 });
       * @see part.hole, part.holes.grid
       */
      points: (on: FaceSel, pts: Pt[], o: HO): this => this.holePoints('holes', on, pts, o),
      /**
       * A bolt circle: drill a polar array of count holes equally spaced on a circle.
       *
       * Drills `count` holes on a circle of `radius` about `center` (sketch-plane coordinates, usually [0, 0]), the first at startAngle degrees. All holes are one feature.
       * @domain holes
       * @param on face(sel) of the face to drill from
       * @param c { center: [x, y], radius, count, startAngle? degrees }
       * @param o.diameter hole diameter in mm
       * @param o.depth blind depth, omit for through
       * @param o.flip reverse direction
       * @example
       * part('Flange plate').sketch('front', (s) => s.circle(40)).extrude(8)
       *   .holes.polar(face('>Z'), { center: [0, 0], radius: 28, count: 6 }, { diameter: 6 });
       * @see part.holes.points, part.circularPattern
       */
      polar: (on: FaceSel, c: { center: Pt; radius: number; count: number; startAngle?: number }, o: HO): this => this.holePoints('holes.polar', on, polarPts(c.center, c.radius, c.count, c.startAngle ?? 0), o),
      /**
       * A rectangular grid of holes.
       *
       * Drills nx by ny holes from `origin` at `pitch` spacing, as one feature.
       * @domain holes
       * @param on face(sel) of the face to drill from
       * @param g { origin: [x, y], pitch: [dx, dy], count: [nx, ny] }
       * @param o.diameter hole diameter in mm
       * @param o.depth blind depth, omit for through
       * @param o.flip reverse direction
       * @example
       * part('Perf').sketch('front', (s) => s.rect(60, 40)).extrude(4)
       *   .holes.grid(face('>Z'), { origin: [-20, -10], pitch: [10, 10], count: [5, 3] }, { diameter: 4 });
       * @see part.holes.points, part.linearPattern
       */
      grid: (on: FaceSel, g: { origin: Pt; pitch: Pt; count: [number, number] }, o: HO): this => this.holePoints('holes.grid', on, gridPts(g.origin, g.pitch, g.count), o),
    };
  }
  private holePoints(label: string, on: FaceSel, pts: Pt[], o: HoleOpts): this {
    const line = callerLine();
    return this.add(label, (ctx) => holeOps(ctx, on, pts, o, line));
  }
  /**
   * Round edges: one radius, a radius per edge, or a variable radius.
   *
   * Rounds the edges chosen by edges(). radius is a number (constant), or an options object: { radius: number | number[] | {[edgeKey]: number} } where an array gives one radius per selected edge in selection order (its length must equal the edge count) and an object maps edge keys (like 'F2.C0|F2.S.l1#0', as listed by part.edges... or '*' for the rest) to radii; edges with different radii become one fillet feature per distinct radius, applied in order of increasing radius (so a sequence of fillets, not one simultaneous blend: edges that meet at a vertex can fail with blendOverflow, then give them the same radius). { variable: [near, far] } makes ONE fillet whose radius changes linearly along each selected edge from the end nearer the start to the far end. Fails when a radius is too big for the adjacent faces (blendOverflow). Fillet before shelling and before adding small features; select with edges('|Z') for the vertical edges of a block.
   * @domain features
   * @param on edges(sel) the edges to round
   * @param radius radius in mm (number or expr), or { radius, variable }
   * @param radius.radius number | number[] (per edge) | object (edge key to radius, '*' default)
   * @param radius.variable [near, far] radii of a variable-radius fillet; with law ('linear' or 'smooth') and points [[at, radius], ...] (at 0 to 1 from the near end)
   * @example
   * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20)
   *   .fillet(edges('|Z'), 4)
   *   .fillet(edges({ onFace: face('>Z') }), { radius: [2, 2, 1, 1, 1, 1, 1, 1] });
   * @see part.chamfer, edges, sketch.rrect
   */
  fillet(on: EdgeSel, radius: Num | { name?: string; radius?: Num | Num[] | Record<string, Num>; variable?: [Num, Num]; law?: 'linear' | 'smooth'; points?: Array<[Num, Num]> }): this {
    return this.add('fillet', (ctx) => {
      const infos = resolveEdgeInfos(on.sel, ctx.geo, on.line, ctx.warn);
      const refs = infos.map((e) => ({ faces: [...e.faces!], at: [...e.mid!] }));
      const o = typeof radius === 'number' || radius instanceof Expr ? { radius } : radius;
      const mk = (id: string, edges: typeof refs, extra: Record<string, unknown>): EditOp => ({ op: 'add', feature: { type: 'fillet', id, edges, ...extra } });
      if (o.variable) {
        const id = ctx.nextId(); ctx.lastFeature = id;
        return [mk(id, refs, { radius: ref(o.variable[0]), filletType: 'variable', radii: o.variable.map((v) => ref(v)), ...(o.law === 'smooth' ? { radiusLaw: 'smooth' } : {}), ...(o.points?.length ? { points: o.points.map(([at, r]) => ({ at: ref(at), radius: ref(r) })) } : {}) })];
      }
      const r = o.radius;
      if (r === undefined) throw new SelectorError('fillet(): give a radius (a number, an array, an object) or variable: [near, far]', on.line);
      if (!Array.isArray(r) && (typeof r === 'number' || r instanceof Expr)) { const id = ctx.nextId(); ctx.lastFeature = id; return [mk(id, refs, { radius: ref(r) })]; }
      const per: Num[] = Array.isArray(r)
        ? (r.length === refs.length ? r : (() => { throw new SelectorError(`fillet(): ${r.length} radii for ${refs.length} selected edges (one per edge, in selection order)`, on.line); })())
        : infos.map((e) => { const v = r[e.key ?? ''] ?? r['*']; if (v === undefined) throw new SelectorError(`fillet(): no radius for edge '${e.key}' (add it to the object or give '*')`, on.line); return v; });
      const groups = new Map<string, { r: Num; edges: typeof refs }>();
      per.forEach((v, i) => { const k = String(ref(v)); const g = groups.get(k) ?? { r: v, edges: [] }; g.edges.push(refs[i]); groups.set(k, g); });
      const ops: EditOp[] = [];
      for (const g of [...groups.values()].sort((x, y) => num(x.r) - num(y.r))) { const id = ctx.nextId(); ctx.lastFeature = id; ops.push(mk(id, g.edges, { radius: ref(g.r) })); }
      return ops;
    });
  }
  /**
   * Bevel edges: equal distance, two distances, or distance and angle.
   *
   * Cuts a flat bevel on the chosen edges. A number is the equal distance on both faces. An options object: { distance, distance2 } measures distance on one face and distance2 on the other (chamferType distanceDistance); { distance, angle } a distance and an angle in degrees (angleDistance); flip swaps the two faces. NOTE: the current kernel implements only the equal-distance chamfer: the two-distance and angle forms are emitted as the kernel's features but fail with an `unsupported` error until the kernel adds them; model those bevels with a cut or a sketch polygon instead. Good for edge breaks on bores and rims.
   * @domain features
   * @param on edges(sel) the edges to bevel
   * @param distance mm (number or expr), or { distance, distance2?, angle?, flip? }
   * @param distance.distance first distance in mm
   * @param distance.distance2 second distance in mm (distanceDistance)
   * @param distance.angle angle in degrees (angleDistance)
   * @param distance.flip swap which face gets which distance
   * @example
   * part('Washer').sketch('front', (s) => s.circle(30)).extrude(5)
   *   .hole(face('>Z'), [0, 0], { diameter: 18 }).chamfer(edges('>Z'), 0.5);
   * @see part.fillet, edges
   */
  chamfer(on: EdgeSel, distance: Num | { name?: string; distance: Num; distance2?: Num; angle?: Num; flip?: boolean }): this {
    return this.add('chamfer', (ctx) => {
      const id = ctx.nextId(); ctx.lastFeature = id;
      const o = typeof distance === 'number' || distance instanceof Expr ? { distance } : distance;
      const type = o.distance2 !== undefined ? 'distanceDistance' : o.angle !== undefined ? 'angleDistance' : 'equal';
      return [{ op: 'add', feature: { type: 'chamfer', id, chamferType: type, distance: ref(o.distance), ...(o.distance2 !== undefined ? { distance2: ref(o.distance2) } : {}), ...(o.angle !== undefined ? { angle: ref(o.angle) } : {}), ...(o.flip ? { flip: true } : {}), edges: resolveEdgeInfos(on.sel, ctx.geo, on.line, ctx.warn).map((e) => ({ faces: [...e.faces!], at: [...e.mid!] })) } }];
    });
  }
  /**
   * Hollow the body to a wall thickness, opening the selected face(s).
   *
   * Hollows out the solid leaving walls of `thickness` mm and removing the selected face to make an opening (box open at the top: shell(face('>Z'), 2)). faces(...) opens several faces at once. Do fillets of the outside edges before the shell. A thickness larger than the smallest feature fails (shellTooThick).
   * @domain features
   * @param open face(sel) or faces(sel) of the face(s) left open
   * @param thickness wall thickness in mm
   * @example
   * part('Thin box').sketch('front', (s) => s.rect(50, 30)).extrude(20).shell(face('>Z'), 2);
   * @see part.thin, part.fillet
   */
  shell(open: FaceSel | FacesSel, thickness: Num): this {
    return this.add('shell', (ctx) => { const id = ctx.nextId(); ctx.lastFeature = id; return [{ op: 'add', feature: { type: 'shell', id, faces: resolveFacesSel(open, ctx.geo, ctx.warn).map((f) => f.id), thickness: ref(thickness) } }]; });
  }
  /**
   * Grid of holes cut into a face as one feature.
   *
   * perforate(face('>Z'), { shape: 'circle', size: 4, web: 3, rows: 5, columns: 8 }) cuts a grid of vents or perforations as one cut: one history entry however many holes. shape is 'hex' (default), 'circle', 'rect' or 'slot'; size is the hole size (a number, or [width, height] for rect and slot); web is the wall left between holes (or give pitch: centre-to-centre); pattern 'stagger' shifts every second row (the honeycomb look), 'square' does not. Give rows and columns, or width and height of an area to fill with the most whole holes, else the whole face is filled. Whole holes only unless partial: true. depth 'through' (default) or a blind depth in mm; a solid body needs a blind depth. Each hole costs build time (about 0.03 s on a flat plate, 1000 holes at most): use fewer, larger holes while trying sizes.
   * @domain features
   * @param on face(sel) of the flat face or cylinder wall to perforate
   * @param o.shape 'hex' | 'circle' | 'rect' | 'slot' (default 'hex')
   * @param o.size hole size in mm: a number, or [width, height] for 'rect' and 'slot' (a slot is [length, width])
   * @param o.web wall between neighbouring holes in mm (default half the hole size)
   * @param o.pitch centre-to-centre distance in mm, a number or [across, along] (wins over web)
   * @param o.pattern 'stagger' (every second row shifted, default for hex) | 'square'
   * @param o.margin solid border kept round the grid in mm (border clearance)
   * @param o.angle turn the whole grid, degrees
   * @param o.rows exactly this many rows (with columns)
   * @param o.columns exactly this many columns (with rows)
   * @param o.width width of the area to fill in mm (instead of rows and columns)
   * @param o.height height of the area to fill in mm
   * @param o.offset [dx, dy] shift of the area from the face middle in mm
   * @param o.depth 'through' (default) or a blind depth in mm
   * @param o.partial true to also cut holes that cross the face edge, trimmed to the face (flat faces)
   * @example
   * part('Vented plate').sketch('front', (s) => s.rect(80, 50)).extrude(3).perforate(face('>Z'), { shape: 'circle', size: 4, web: 3, rows: 4, columns: 8 });
   * @see part.holes.grid, part.cut
   */
  perforate(on: FaceSel, o: PerforateOptions = {}): this {
    return this.add('perforate', (ctx) => {
      const id = ctx.nextId(); ctx.lastFeature = id;
      const f = resolveFaceSel(on, ctx.geo, ctx.warn);
      const shape = o.shape ?? 'hex';
      const size = o.size === undefined ? undefined : Array.isArray(o.size) ? [ref(o.size[0]), ref(o.size[1])] : ref(o.size);
      const area = o.width !== undefined || o.height !== undefined || o.offset ? { ...(o.width !== undefined ? { width: ref(o.width) } : {}), ...(o.height !== undefined ? { height: ref(o.height) } : {}), ...(o.offset ? { offset: [ref(o.offset[0]), ref(o.offset[1])] } : {}) } : undefined;
      return [{ op: 'add', feature: { type: 'cellGrid', id, face: f.id, shape,
        ...(size !== undefined ? { size } : {}),
        ...(o.web !== undefined ? { web: ref(o.web) } : {}),
        ...(o.pitch !== undefined ? { pitch: Array.isArray(o.pitch) ? [ref(o.pitch[0]), ref(o.pitch[1])] : ref(o.pitch) } : {}),
        ...(o.pattern !== undefined ? { stagger: o.pattern === 'stagger' } : {}),
        ...(o.margin !== undefined ? { margin: ref(o.margin) } : {}),
        ...(o.angle !== undefined ? { angle: ref(o.angle) } : {}),
        ...(o.rows !== undefined ? { rows: o.rows } : {}), ...(o.columns !== undefined ? { columns: o.columns } : {}),
        ...(area ? { area } : {}),
        depth: o.depth === undefined ? 'through' : o.depth === 'through' ? 'through' : ref(o.depth),
        ...(o.partial ? { keepPartial: true } : {}) } }];
    });
  }
  /**
   * Repeat features along a direction, optionally as a 2D grid.
   *
   * linearPattern(o) repeats the feature added just before it; linearPattern(seed, o) repeats seed: 'last', a handle from part.handle(), a feature id like 'F4', or an array of those (several features are patterned together). Instances: count in total (including the original), then ONE of: spacing mm between neighbours; totalLength mm from the first to the last (the kernel keeps the length when the count changes); or to: an object the last copy reaches, measured from the middle of what is patterned: 'front' | 'top' | 'right', at(plane, offset), a flat face(sel) square to the direction, or a point [x, y, z]; toOffset moves that end the way the copies go (negative stops short). The object gives the side, so reverse is not read with to. direction (or axis) is 'x' | 'y' | 'z', ANY vector [x, y, z] (not unit length, not on a world axis: [1, 1, 0] runs at 45 degrees; the sign picks the way) or a straight edge (the copies run along it from its start to its end as the kernel reads it; reverse flips them). reverse flips the way. second: { direction, count, spacing | totalLength | to, toOffset?, reverse? } adds a second direction to the same pattern feature: count x second.count instances, a rectangular grid. A run carries the kernel's warnings when copies miss the body (patternCopiesNoEffect), stand apart from it (patternCopiesApart) or overlap each other (patternCopiesOverlap).
   * @domain patterns
   * @param seed 'last', a handle, a feature id or an array of them (omit to repeat the last feature)
   * @param o.count total number of instances
   * @param o.spacing distance between instances in mm
   * @param o.totalLength first-to-last distance in mm instead of spacing
   * @param o.to the object the last copy reaches instead of spacing: plane, at(plane, offset), face(sel) or [x, y, z]
   * @param o.toOffset with to: mm past the object (negative: short of it)
   * @param o.direction 'x' | 'y' | 'z' | [x, y, z] (any vector, oblique too) | edges(...), default 'x'
   * @param o.axis alias of direction
   * @param o.reverse go the other way
   * @param o.second { direction, count, spacing | totalLength | to, toOffset?, reverse? } the second grid direction
   * @example
   * part('Grid plate').sketch('front', (s) => s.rect(80, 60)).extrude(10)
   *   .sketch(face('>Z'), (s) => s.circle(3, [-30, -20])).cut(through())
   *   .linearPattern({ count: 4, to: face('>X'), toOffset: -10, direction: 'x', second: { direction: 'y', count: 3, totalLength: 40 } });
   * @see part.circularPattern, part.pathPattern, part.holes.grid, part.handle
   */
  linearPattern(seed: PatternSeed | LinearOpts, o?: LinearOpts): this {
    const opts = (o ?? seed) as LinearOpts;
    const seeds = o ? (seed as PatternSeed) : 'last';
    const line = callerLine();
    return this.add('linearPattern', (ctx) => {
      const ids = seedIds(seeds, ctx, line, 'linearPattern');
      const pre: EditOp[] = [];
      const id = ctx.nextId();
      const f: Record<string, unknown> = { type: 'lpattern', id, seeds: ids };
      const dir = (d: LinearDir, sfx: '' | '2'): void => {
        const who = sfx ? 'linearPattern() second' : 'linearPattern()';
        const ax = patternDir(d.direction ?? d.axis ?? 'x', ctx, line, 'linearPattern');
        if (d.count === undefined) throw new SelectorError(`${who}: count is required`, line);
        const given = [d.spacing, d.totalLength, d.to].filter((v) => v !== undefined).length;
        if (given !== 1) throw new SelectorError(`${who}: give one of spacing, totalLength or to`, line);
        if (d.toOffset !== undefined && d.to === undefined) throw new SelectorError(`${who}: toOffset goes with to`, line);
        f['dir' + sfx] = ax.ref;
        f['count' + sfx] = d.count;
        if (d.to !== undefined) {
          f['distanceType' + sfx] = 'toObject';
          f['to' + sfx] = toObjectRef(ctx, d.to, pre, line);
          if (d.toOffset !== undefined) f['toOffset' + sfx] = ref(d.toOffset);
        } else if (d.totalLength !== undefined) {
          f['distanceType' + sfx] = 'extent';
          f['extent' + sfx] = ref(d.totalLength);
        } else f['spacing' + sfx] = ref(d.spacing as Num);
        const rev = ax.negative !== !!d.reverse;
        if (!sfx) f.reverse = rev; else if (rev) f.reverse2 = true;
      };
      dir(opts, '');
      if (opts.second) dir(opts.second, '2');
      ctx.lastFeature = id;
      return [...pre, { op: 'add', feature: f }];
    });
  }
  /**
   * Repeat features along a path sketch, moved or turned with it.
   *
   * pathPattern(o) repeats the feature added just before it; pathPattern(seed, o) repeats seed ('last', a handle, a feature id, or an array). path is a sketch { on, draw } holding an open chain of lines and arcs (as a sweep path). The pattern runs from the path's end nearest the seed; flip runs it from the other end. The seed sits start mm along the path (or startFraction of its length, 0 to 1; default 0) and copy k sits start + k x spacing along it; totalLength instead of spacing spreads the copies first to last. orientation 'fixed' (default) moves the copies without turning them; 'tangent' turns them with the path (round an arc they turn about its centre). A last copy past the end of the path is the error patternBeyondPath, whose maxSpacing is the largest spacing that fits.
   * @domain patterns
   * @param seed 'last', a handle, a feature id or an array of them (omit to repeat the last feature)
   * @param o.path the path sketch { on, draw } (an open chain)
   * @param o.count total number of instances
   * @param o.spacing distance along the path between instances in mm
   * @param o.totalLength first-to-last distance along the path in mm instead of spacing
   * @param o.start where the seed sits along the path, mm (default 0)
   * @param o.startFraction where the seed sits as a fraction of the path length, 0 to 1
   * @param o.flip run the path from its other end
   * @param o.orientation 'fixed' (default) or 'tangent'
   * @example
   * part('Rail').sketch('front', (s) => s.rect(100, 60)).extrude(5)
   *   .sketch(face('>Z'), (s) => s.circle(2, [-40, -20])).cut(through())
   *   .pathPattern({ path: { on: 'front', draw: (s) => s.polyline([[-40, -20], [40, -20], [40, 20]]) }, count: 7, totalLength: 120 });
   * @see part.linearPattern, part.sweep
   */
  pathPattern(seed: PatternSeed | PathOpts, o?: PathOpts): this {
    const opts = (o ?? seed) as PathOpts;
    const seeds = o ? (seed as PatternSeed) : 'last';
    const line = callerLine();
    if (!opts?.path?.on || !opts.path.draw) throw new SelectorError('pathPattern(): path is a sketch { on, draw } with an open chain of lines and arcs', line);
    return this.add('pathPattern', (ctx) => {
      const ids = seedIds(seeds, ctx, line, 'pathPattern');
      if (opts.count === undefined) throw new SelectorError('pathPattern(): count is required', line);
      if ((opts.spacing === undefined) === (opts.totalLength === undefined)) throw new SelectorError('pathPattern(): give spacing or totalLength', line);
      if (opts.start !== undefined && opts.startFraction !== undefined) throw new SelectorError('pathPattern(): give start or startFraction, not both', line);
      if (opts.orientation !== undefined && opts.orientation !== 'fixed' && opts.orientation !== 'tangent') throw new SelectorError("pathPattern(): orientation is 'fixed' or 'tangent'", line);
      const ops: EditOp[] = [];
      const pid = sketchOps(ctx, opts.path, ops);
      const id = ctx.nextId();
      const f: Record<string, unknown> = { type: 'curvepattern', id, seeds: ids, path: { kind: 'sketch', id: pid }, count: opts.count };
      if (opts.totalLength !== undefined) { f.distanceType = 'extent'; f.extent = ref(opts.totalLength); } else f.spacing = ref(opts.spacing as Num);
      if (opts.start !== undefined) f.start = ref(opts.start);
      if (opts.startFraction !== undefined) f.startFraction = ref(opts.startFraction);
      if (opts.flip) f.flip = true;
      if (opts.orientation === 'tangent') f.orientation = 'tangent';
      ops.push({ op: 'add', feature: f });
      ctx.lastFeature = id;
      return ops;
    });
  }
  /**
   * Repeat features around an axis.
   *
   * circularPattern(o) repeats the feature added just before it; circularPattern(seed, o) repeats seed ('last', a handle, a feature id, or an array). Instances: count in total over angle (alias total) degrees, 360 = a full circle. axis is 'x' | 'y' | 'z' (through the origin), [ox, oy, oz, dx, dy, dz] or { point: [x, y, z], dir: [x, y, z] } (a point on the axis and its direction: a bolt circle round (40, 0) is { point: [40, 0, 0], dir: [0, 0, 1] }; the direction may be oblique) or a straight edge (any edge, on the origin or not: the copies turn about it). equalSpacing (default true for 360) spaces the instances angle / count apart; false spaces them angle / (count - 1) so the last lands exactly at the end angle (use it for an arc fan). A pattern can seed another pattern.
   * @domain patterns
   * @param seed 'last', a handle, a feature id or an array of them (omit to repeat the last feature)
   * @param o.count total instances
   * @param o.axis 'x' | 'y' | 'z' | [ox,oy,oz,dx,dy,dz] | { point, dir } | edges(...), default 'z'
   * @param o.angle total angle in degrees, default 360 (alias total)
   * @param o.equalSpacing angle / count apart (default when 360); false: angle / (count - 1)
   * @param o.reverse go the other way
   * @example
   * part('Disc').sketch('front', (s) => s.circle(40)).extrude(5)
   *   .sketch(face('>Z'), (s) => s.circle(2, [30, 0])).cut(through())
   *   .circularPattern({ count: 6, axis: 'z' });
   * @see part.holes.polar, part.linearPattern, part.handle
   */
  circularPattern(seed: PatternSeed | CircularOpts, o?: CircularOpts): this {
    const opts = (o ?? seed) as CircularOpts;
    const seeds = o ? (seed as PatternSeed) : 'last';
    const line = callerLine();
    return this.add('circularPattern', (ctx) => {
      const ids = seedIds(seeds, ctx, line, 'circularPattern');
      const angle = opts.angle ?? opts.total ?? 360;
      const ax = patternAxis(opts.axis ?? 'z', ctx, line);
      const id = ctx.nextId(); ctx.lastFeature = id;
      return [{ op: 'add', feature: { type: 'cpattern', id, seeds: ids, axis: ax.ref, count: opts.count, angle, equal: opts.equalSpacing ?? angle === 360, ...(ax.negative !== !!opts.reverse ? { reverse: true } : {}) } }];
    });
  }

  /**
   * A handle on the feature recorded last, for face({ of }) and patterns.
   *
   * handle() returns an object naming the feature the previous call added (its id is filled in when the script runs): const boss = part.handle() after .extrude(15). Then face('>Z', { of: boss }) selects only the faces that feature created, faces({ createdBy: boss }) all of them, edges({ createdBy: boss }) their edges, and linearPattern(boss, ...) repeats it. After a sketch it names the sketch; after a hole() the hole feature (a hole's sketch is internal). Placing a handle costs nothing.
   * @domain utilities
   * @param label optional name for error messages
   * @example
   * const p = part('Plate').sketch('front', (s) => s.rect(60, 40)).extrude(10);
   * p.sketch(face('>Z'), (s) => s.circle(12)).extrude(15);
   * const boss = p.handle();
   * p.hole(face('>Z', { of: boss }), [0, 0], { diameter: 8 });
   * @see face, faces, part.linearPattern
   */
  handle(label = 'feature'): FeatureHandle {
    const h = new FeatureHandle(label);
    const line = callerLine();
    this.steps.push({ line, label: 'handle', run: (ctx) => {
      if (!ctx.lastFeature) throw new SelectorError('handle() needs a feature before it', line);
      h.id = ctx.lastFeature;
      return [];
    } });
    return h;
  }
  /**
   * Colour, opacity and finish of the bodies a feature made (view only).
   *
   * appearance({ feature: handle, colour: '#1a1a1a', opacity: 0.18, finish: 'glass' }) styles the body (lump) the feature created; when the feature made several bodies (a pattern) all of them, and for a pattern the seed's own body too. feature is a handle from part.handle() or an id like 'F12' (body is the same). colour (or color) is '#rrggbb' or '#rgb'; opacity is 0.05 to 1 (below 1 the body is drawn as glass in the transparent pass; a click passes through a body below 0.35); finish is 'matte' | 'plastic' | 'chrome' | 'glass' | 'brushed'. { face: 'F3.C1' } or { face: 'F3.*' } (a persistent face name or prefix) or { face: handle } (all the faces a feature created) sets colour and finish of single faces; the opacity of a face is ignored. Stored in the document (appearance, faceAppearance), so the app, the snapshot renderer and a saved file show it. The part's own material is the default for bodies without an appearance.
   * @domain utilities
   * @param o { feature | body | face, colour?, opacity?, finish? }
   * @param o.only with `face: handle`: only these faces of the feature, by role, so no feature id is written by hand and an inserted feature cannot shift it: 'S.e3' (the side made by sketch entity e3), 'C1' (cap 1), 'B*' (the blend faces); one role or a list
   * @example
   * p.sketch('front', (s) => s.circle([0, 0], 30)).extrude(3);
   * const lens = p.handle();
   * p.appearance({ feature: lens, colour: '#b9c7d6', opacity: 0.18, finish: 'glass' });
   * p.appearance({ face: lens, only: ['C0', 'C1'], colour: '#222222' });   // just the two end caps of that feature
   * @see part.bodyName, part.handle
   */
  appearance(o: AppearanceTarget): this {
    const line = callerLine();
    const targets = [o.feature, o.body, o.face].filter((x) => x !== undefined);
    if (targets.length !== 1) throw new SelectorError('appearance(): give exactly one of feature, body or face', line);
    const look: Decor['look'] = {};
    const c = o.colour ?? o.color;
    if (c !== undefined) look.color = hex6(c, line);
    if (o.opacity !== undefined) {
      if (typeof o.opacity !== 'number' || !isFinite(o.opacity) || o.opacity < 0.05 || o.opacity > 1) throw new SelectorError(`appearance(): opacity must be between 0.05 and 1, got ${String(o.opacity)}`, line);
      if (o.opacity < 1) look.opacity = o.opacity;
    }
    if (o.finish !== undefined) {
      if (!BODY_FINISHES.includes(o.finish)) throw new SelectorError(`appearance(): finish must be one of ${BODY_FINISHES.join(', ')}, got ${JSON.stringify(o.finish)}`, line);
      look.finish = o.finish;
    }
    const met = o.metallic ?? o.metalness;
    if (met !== undefined) {
      if (typeof met !== 'number' || !isFinite(met) || met < 0 || met > 1) throw new SelectorError(`appearance(): metallic must be between 0 and 1, got ${String(met)}`, line);
      look.metallic = met;
    }
    if (o.roughness !== undefined) {
      if (typeof o.roughness !== 'number' || !isFinite(o.roughness) || o.roughness < 0 || o.roughness > 1) throw new SelectorError(`appearance(): roughness must be between 0 and 1, got ${String(o.roughness)}`, line);
      look.roughness = o.roughness;
    }
    if (o.clearcoat !== undefined) {
      if (typeof o.clearcoat !== 'number' || !isFinite(o.clearcoat) || o.clearcoat < 0 || o.clearcoat > 1) throw new SelectorError(`appearance(): clearcoat must be between 0 and 1, got ${String(o.clearcoat)}`, line);
      if (o.clearcoat > 0) look.clearcoat = o.clearcoat;
    }
    if (!Object.keys(look).length) throw new SelectorError('appearance(): give a colour, an opacity or a finish', line);
    if (o.only !== undefined && !(o.face instanceof FeatureHandle)) throw new SelectorError("appearance(): `only` goes with `face: handle` (a handle from part.handle()); a face name already says which face", line);
    if (o.face instanceof FeatureHandle) {
      const only = o.only === undefined ? undefined : (Array.isArray(o.only) ? o.only : [o.only]);
      if (only && (!only.length || only.some((x) => typeof x !== 'string' || !/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z0-9*]+)*\*?$/.test(x)))) throw new SelectorError(`appearance(): \`only\` must be face roles like 'S.e3', 'C1' or 'B*', got ${JSON.stringify(o.only)}`, line);
      this.decor.push({ line, ref: o.face, allFaces: true, ...(only ? { only } : {}), look });
    }
    else if (o.face !== undefined) {
      if (typeof o.face !== 'string' || !/^F\d+[.:|#*]/.test(o.face)) throw new SelectorError(`appearance(): face must be a persistent face name like 'F3.C1' or a prefix like 'F3.*', got ${JSON.stringify(o.face)}`, line);
      this.decor.push({ line, face: o.face, look });
    } else this.decor.push({ line, ref: (o.feature ?? o.body) as string | FeatureHandle, look });
    return this;
  }

  /**
   * Name the bodies a feature made (shown in the Bodies list).
   *
   * bodyName(handle, 'Tach lens') names the body the feature created; when it made several they are numbered 'Tach lens 1', 'Tach lens 2'. The target is a handle from part.handle() or an id like 'F12'.
   * @domain utilities
   * @param target handle or feature id
   * @param name the name shown in the Bodies list
   * @example
   * p.sketch('front', (s) => s.circle(0, 0, 20)).extrude(3);
   * p.bodyName(p.handle(), 'Lens');
   * @see part.appearance, part.handle
   */
  bodyName(target: string | FeatureHandle, name: string): this {
    const line = callerLine();
    if (typeof name !== 'string' || !name.trim()) throw new SelectorError('bodyName(): the name must be a non-empty string', line);
    this.decor.push({ line, ref: target, name: name.trim() });
    return this;
  }

  /**
   * Z-up or Y-up view hint.
   *
   * 'z' for a model built along Z (a bottle, a motor). Stored in the document as the field upAxis, not geometry: the app opens with the camera Z-up (or Y-up) so the model stands upright. The kernel ignores it; View > Up axis still switches.
   * @domain utilities
   * @param axis 'y' or 'z'
   * @example
   * const p = part('PET bottle');
   * p.upAxis('z');
   * @see part
   */
  upAxis(axis: 'y' | 'z'): this {
    if (axis !== 'y' && axis !== 'z') throw new SelectorError(`upAxis(): the axis is 'y' or 'z', got ${JSON.stringify(axis)}`, callerLine());
    this.up = axis;
    return this;
  }

  /**
   *   /**
   * Add a reference plane (workplane) feature without a sketch.
   *
   * workplane(base, offset, opts) adds the plane that at() would add, as a feature of its own (visible in the tree, reusable): base is 'front' | 'top' | 'right', face(...), a plane handle, or { origin, normal, xdir? }; opts.rotate tilts it about an axis line. Take part.handle() right after it, then sketch(at(handle), ...) any number of times; at(handle, 5) offsets it further.
   * @domain sketch
   * @param base 'front' | 'top' | 'right', face(sel), a plane handle or { origin, normal, xdir? }
   * @param offset distance along the normal in mm, default 0
   * @param opts { rotate: { axis, angle }, flip }
   * @example
   * const p = part('Wedge').sketch('front', (s) => s.rect(40, 40)).extrude(10);
   * p.workplane('front', 10, { rotate: { axis: 'x', angle: 30 } });
   * const tilted = p.handle();
   * p.sketch(at(tilted), (s) => s.circle(8)).extrude(6);
   * @see at, part.handle, part.sketch
   */
  workplane(base: PlaneBase, offset: Num = 0, opts: PlaneOpts = {}): this {
    const line = callerLine();
    this.steps.push({ line, label: 'workplane', run: (ctx) => {
      const b = buildPlane(base, offset, opts, { geo: ctx.geo, nextId: ctx.nextId, warn: ctx.warn }, line);
      ctx.lastFeature = b.ref.id;
      return b.ops;
    } });
    return this;
  }

  // ---- read back: the runner builds everything recorded so far on the scratch kernel, asks, and continues ----
  private readStep<T>(label: string, need: FactNeed, pick: (f: Facts) => T): Promise<T> {
    const line = callerLine();
    return new Promise<T>((resolve, reject) => {
      this.steps.push({ line, label: `read ${label}`, run: () => [], read: async (rt) => { try { resolve(pick(await rt.facts(need))); } catch (e) { reject(e); throw e; } } });
    });
  }
  /**
   * Read the volume (mm3) of the part built so far.
   *
   * await part.volume() makes the runner build everything recorded up to here on the scratch kernel (a full regeneration of the features so far, then a mass-properties query), returns the number and the script continues recording. Use it to compute the next dimension from a real result or to print a check. The script must use await (top level await is allowed). COST: every read forces an intermediate build; the answer is cached until the next feature is added, so read once, after a group of features, not inside a loop of features. Compare with the expect* helpers, which need no await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const v = await p.volume();   // 24000
   * p.expectVolume(v, { tol: 1e-6 });
   * @see part.expectVolume, part.area, part.bbox
   */
  volume(): Promise<number> { return this.readStep('volume', { mass: true }, (f) => f.volume ?? NaN); }
  /**
   * Read the total surface area (mm2) of the part built so far.
   *
   * Like volume(): forces a build of what is recorded so far and a mass-properties query, cached until the next feature. Needs await.
   * @domain utilities
   * @example
   * const p = part('Cube').sketch('front', (s) => s.rect(10, 10)).extrude(10);
   * const a = await p.area();   // 600
   * @see part.volume
   */
  area(): Promise<number> { return this.readStep('area', { mass: true }, (f) => f.area ?? NaN); }
  /**
   * Measure a string before drawing it: width, ink box and per-letter advances.
   *
   * await part.textMetrics(string, { font, height, spacing }) asks the kernel for the real layout of the text (the same one s.text() uses) and returns { width, advance, bbox: [x0, y0, x1, y1], capHeight, chars, advances, warnings }; width is the ink width in mm, bbox is relative to the pen start on the baseline. Use it to size a nameplate, centre a label or fit a font height to a space. It needs await and costs one kernel request; no build is forced.
   * @domain utilities
   * @param string the text
   * @param opts { font: 'gauge'|'engrave'|library id (default gauge), height: cap height mm (default 5), spacing: pitch factor (default 1) }
   * @example
   * const p = part('Plate');
   * const m = await p.textMetrics('SEA SPRITE', { font: 'engrave', height: 5 });
   * p.sketch('front', (s) => s.rect(m.width + 8, 12)).extrude(2);
   * @see sketch.text
   */
  textMetrics(string: string, opts: { font?: string; height?: Num; spacing?: Num } = {}): Promise<TextMetricsFact> {
    const line = callerLine();
    if (opts.font !== undefined && !isKnownFont(opts.font)) throw new Error(unknownFontMessage('textMetrics()', opts.font));
    const text = { string, font: opts.font ?? 'gauge', height: opts.height === undefined ? 5 : num(opts.height), ...(opts.spacing === undefined ? {} : { spacing: num(opts.spacing) }) };
    return new Promise<TextMetricsFact>((resolve, reject) => {
      this.steps.push({ line, label: 'read textMetrics', run: () => [], read: async (rt) => { try { const f = await rt.facts({ text }); if (!f.text) throw new SelectorError('textMetrics(): the kernel did not answer', 0); resolve(f.text); } catch (e) { reject(e); throw e; } } });
    });
  }
  /**
   * Read the bounding box of the part built so far.
   *
   * Returns { min: [x, y, z], max: [x, y, z], size: [dx, dy, dz] } in mm. Forces a view build of what is recorded so far (the display body carries the box); cached until the next feature. Needs await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const b = await p.bbox();   // size [40, 30, 20], min [-20, -15, 0]
   * @see part.volume, part.expectBBox
   */
  bbox(): Promise<{ min: Vec; max: Vec; size: Vec }> {
    return this.readStep('bbox', { geometry: true }, (f) => { if (!f.bbox) throw new SelectorError('bbox(): there is no body yet', 0); return { ...f.bbox, size: [0, 1, 2].map((k) => f.bbox!.max[k] - f.bbox!.min[k]) as Vec }; });
  }
  /**
   * Read the centre of mass of the part built so far.
   *
   * Returns [x, y, z] in mm (uniform density). Forces a build and a mass-properties query, cached until the next feature. Needs await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const c = await p.centreOfMass();   // [0, 0, 10]
   * @see part.volume
   */
  centreOfMass(): Promise<Vec> { return this.readStep('centre of mass', { mass: true }, (f) => f.com ?? [NaN, NaN, NaN]); }
  /**
   * Read mass, first moments, inertia tensor and principal axes so far.
   *
   * Returns { mass (g), centreOfMass (mm), firstMoment (mass x centre about the origin, g mm), tensor (3x3 rows about the centre of mass, world axes, g mm2), tensorOrigin (the same about the origin), principal (the three principal moments, smallest first, g mm2), axes (the unit principal axes in the same order) }. Exact for the kernel's analytic faces. A hole removes mass and never changes the signs: the diagonal stays positive and the products of inertia are minus the integral of x*y. Forces a build and a mass-properties query, cached until the next feature. Needs await.
   * @param density material density in g/cm3 (default 1)
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const m = await p.inertia(7.85);   // steel: m.mass, m.tensor, m.principal, m.axes
   * @see part.centreOfMass, part.volume
   */
  inertia(density = 1): Promise<{ mass: number; centreOfMass: Vec; firstMoment: Vec; tensor: number[][]; tensorOrigin: number[][]; principal: Vec; axes: Vec[] }> {
    const k = density / 1000;   // g/cm3 -> g/mm3
    return this.readStep('inertia', { mass: true }, (f) => {
      if (!f.inertia || f.volume == null || !f.com) throw new SelectorError('inertia(): the kernel gave no inertia numbers (is the kernel build older than inertia support, or is there no solid?)', 0);
      const i = f.inertia, sc = (m: number[][]) => m.map((r) => r.map((x) => x * k));
      return { mass: f.volume * k, centreOfMass: f.com, firstMoment: i.firstMoment.map((x) => x * k) as Vec, tensor: sc(i.tensor), tensorOrigin: sc(i.tensorOrigin), principal: i.principal.map((x) => x * k) as Vec, axes: i.axes };
    });
  }
  /**
   * Read the number of faces of the part built so far.
   *
   * Counts the faces of the display body; cached until the next feature. Needs await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const n = await p.faceCount();   // 6
   * @see part.faces, part.edgeCount
   */
  faceCount(): Promise<number> { return this.readStep('face count', { geometry: true }, (f) => f.faceCount); }
  /**
   * Read the number of edges of the part built so far.
   *
   * Counts the edges of the display body (seam-split arcs count once); cached until the next feature. Needs await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const n = await p.edgeCount();   // 12
   * @see part.faceCount
   */
  edgeCount(): Promise<number> { return this.readStep('edge count', { geometry: true }, (f) => f.edgeCount); }
  /**
   * Read whether the part built so far passes the kernel's validity check.
   *
   * true when the validator finds no issue; the issues come from part.issues(). Forces a build and a validate query, cached until the next feature. Needs await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const ok = await p.isValid();   // true
   * @see part.expectValid
   */
  isValid(): Promise<boolean> { return this.readStep('validity', { validate: true }, (f) => f.valid === true); }
  /**
   * Read the validator's issues for the part built so far.
   *
   * Returns a list of { code, entity, detail }, empty when the part is valid. Needs await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const issues = await p.issues();   // []
   * @see part.isValid
   */
  issues(): Promise<Array<{ code: string; entity: string; detail: string }>> { return this.readStep('issues', { validate: true }, (f) => f.issues); }
  /**
   * Read the part's faces: name, kind, area, normal, centre, radius, feature.
   *
   * Returns a list of { name, kind ('plane' | 'cylinder' | 'sphere' | 'other'), area, normal (planar faces), center, radius (round faces), feature }. The name works in face('F3.C1'). Use it to find the face you mean before selecting it; the surface kind and radius are fitted from the display mesh. Forces a view build of what is recorded so far, cached until the next feature. Needs await.
   * @domain utilities
   * @example
   * const p = part('Plate').sketch('front', (s) => s.rect(60, 40)).extrude(10).hole(face('>Z'), [0, 0], { diameter: 8 });
   * const bores = (await p.faces()).filter((f) => f.kind === 'cylinder');   // one R4 bore
   * @see face, faces, part.faceCount
   */
  faces(): Promise<FaceFact[]> { return this.readStep('faces', { geometry: true }, (f) => f.faces); }
  /**
   * Read the part's edges: key, midpoint, length, adjacent faces.
   *
   * Returns { key, mid, length, faces } per edge. The key (like 'F2.C0|F2.S.l1#0') is what the object form of fillet({ radius: { [key]: r } }) takes. Needs await.
   * @domain utilities
   * @example
   * const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20);
   * const es = await p.edges();   // 12 edges
   * @see part.fillet, edges
   */
  edges(): Promise<Array<{ key: string; mid: Vec; length: number; faces: string[] }>> { return this.readStep('edges', { geometry: true }, (f) => f.edges); }

  private expectStep(label: string, need: FactNeed, check: (f: Facts) => string | null, what: string = label): this {
    const line = callerLine();
    this.steps.push({ line, label: `expect ${label}`, run: () => [], read: async (rt) => { const msg = check(await rt.facts(need)); if (msg) rt.fail(msg, line); else rt.pass?.(what, line); } });
    return this;
  }
  /**
   * Check the part's volume so far; a mismatch is reported as an error.
   *
   * expectVolume(v, { tolerance }) compares the kernel's exact volume (mm3, all bodies together) with v: |got - v| <= v * tolerance, a RELATIVE tolerance, default 1e-3 (0.1 %). { abs } gives an absolute tolerance in mm3 instead; { body: 'Name' } measures one body made with newBody (an unknown name is an error that lists the bodies). tol is a short name for tolerance. No await needed: it is a step, checked when the runner reaches it (a build of what is recorded so far, cached with other reads). A failure is listed in the run errors, as 'Line N: expected volume 48000, got 47961.37 (tolerance 1e-6 relative)', so the run reports an error; later checks still run and are listed too. Analytic references (boxes, cylinders) match to 1e-6; a lofted or swept body only to the tolerance you can justify (0.5 % is typical).
   * @domain utilities
   * @param v expected volume in mm3
   * @param o.tolerance relative tolerance, default 1e-3 (alias tol)
   * @param o.abs absolute tolerance in mm3 (instead of tolerance)
   * @param o.body check one named body instead of all bodies
   * @example
   * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20).expectVolume(24000, { tolerance: 1e-6 });
   * @see part.volume, part.expectValid, part.expectBBox, part.expectMinFaceArea
   */
  expectVolume(v: number, o: { tolerance?: number; tol?: number; abs?: number; body?: string } = {}): this {
    return this.expectStep('volume', { mass: true }, (f) => {
      const b = pickBody(f, o.body);
      const got = (b ? b.volume : f.volume) ?? NaN;
      const rel = o.tolerance ?? o.tol ?? 1e-3, tol = o.abs !== undefined ? o.abs : Math.abs(v) * rel;
      return Math.abs(got - v) <= tol ? null : `expected ${o.body ? `volume of body '${o.body}'` : 'volume'} ${v}, got ${+got.toPrecision(8)} (tolerance ${o.abs !== undefined ? `${o.abs} mm3 absolute` : `${fmtTol(rel)} relative`})`;
    }, `volume ${o.body ? `of '${o.body}' ` : ''}${v} (${o.abs !== undefined ? `${o.abs} mm3` : fmtTol(o.tolerance ?? o.tol ?? 1e-3)})`);
  }
  /**
   * Check that the part built so far passes the kernel's validity check.
   *
   * expectValid() fails with the validator's first issue (code and entity) as an error with this line. No await needed.
   * @domain utilities
   * @example
   * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20).expectValid();
   * @see part.isValid, part.expectVolume
   */
  expectValid(): this {
    return this.expectStep('valid', { validate: true }, (f) => (f.valid === true ? null : `the part is not valid: ${f.issues.slice(0, 3).map((i) => `${i.code} on ${i.entity}`).join('; ') || 'no answer from the validator'}`));
  }
  /**
   * Check the bounding box of the part built so far.
   *
   * expectBBox({ min, max, size }, { tolerance }) checks the keys you give (each [x, y, z], world mm) to an ABSOLUTE tolerance in mm, default 1e-3 (tol is a short name). size checks the extents without caring where the part sits; { body: 'Name' } measures one body made with newBody. The box is the kernel's display box: the display mesh joined with the edge curves, never the control polygon of a spline or loft (a lofted body trimmed by a cylinder, the tapered disc, reads x and z within 60, y 0 to 18). It can fall short of a round or free-form face by the mesh's chord error: about 1e-3 on a radius-10 sphere, 5e-3 on a free-form extrusion, and up to 0.05 mm for a radius-5 cylinder inside a multi-body part (a per-body box comes from the mesh vertices and edge curves of that body's faces), so give the tolerance you can justify (0.05 for round bodies). No await needed. A failure is a run error: 'Line N: expected bbox max [60, 18, 60], got [60, 17.5, 60] (tolerance 0.001)'.
   * @domain utilities
   * @param box { min?, max?, size? } each [x, y, z]
   * @param o.tolerance absolute tolerance in mm, default 1e-3 (alias tol)
   * @param o.body check one named body instead of the whole part
   * @example
   * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20).expectBBox({ size: [40, 30, 20], min: [-20, -15, 0] });
   * @see part.bbox, plane, part.expectVolume
   */
  expectBBox(box: { min?: Vec; max?: Vec; size?: Vec }, o: { tolerance?: number; tol?: number; body?: string } = {}): this {
    const tol = o.tolerance ?? o.tol ?? 1e-3;
    return this.expectStep('bbox', { geometry: true, mass: !!o.body, ...(o.body !== undefined ? { body: o.body } : {}) }, (f) => {
      pickBody(f, o.body);
      const bb = f.bbox;
      if (!bb) return o.body ? `body '${o.body}' has no geometry to measure (a per-body box needs the batched run)` : 'there is no body to measure';
      const got: Record<string, Vec> = { min: bb.min, max: bb.max, size: [0, 1, 2].map((k) => bb.max[k] - bb.min[k]) as Vec };
      for (const key of ['min', 'max', 'size'] as const) {
        const want = box[key];
        if (want && want.some((w, k) => Math.abs(w - got[key][k]) > tol)) return `expected ${o.body ? `bbox of body '${o.body}'` : 'bbox'} ${key} [${want.join(', ')}], got [${got[key].map((x) => +x.toFixed(4)).join(', ')}] (tolerance ${tol})`;
      }
      return null;
    }, `bbox ${(['min', 'max', 'size'] as const).filter((k) => box[k]).map((k) => `${k} [${box[k]!.join(', ')}]`).join(', ')} (${tol} mm)`);
  }
  /**
   * Check that no face of the part is smaller than a given area (no slivers).
   *
   * expectMinFaceArea(a) fails and names the smallest face when it is smaller than a mm2 (the kernel's exact face areas; all faces of all bodies, or { body: 'Name' }). Use it after fillets, trims and booleans, which leave sliver faces when the numbers nearly coincide. Choose a from the part: 0.01 mm2 catches slivers of a machined part; a printed part may allow less. No await needed. A failure is a run error: 'Line N: expected every face to be at least 0.01 mm2, the smallest is face F12.S.l3 with 0.0004 mm2'.
   * @domain utilities
   * @param a smallest allowed face area in mm2
   * @param o.body check the faces of one named body instead of all faces
   * @example
   * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20).expectMinFaceArea(1);
   * @see part.faces, part.expectFaceCount, part.expectValid
   */
  expectMinFaceArea(a: number, o: { body?: string } = {}): this {
    if (typeof a !== 'number' || !(a >= 0)) throw new Error('expectMinFaceArea(a): a is the smallest allowed face area in mm2, a number of 0 or more');
    return this.expectStep('min face area', { geometry: true, mass: !!o.body, ...(o.body !== undefined ? { body: o.body } : {}) }, (f) => {
      const b = pickBody(f, o.body);
      const idx = b ? f.bodies.indexOf(b) : -1;
      if (o.body && !f.faces.some((x) => x.lump !== undefined)) { if (f.bodies.length > 1) return `expectMinFaceArea: the faces of body '${o.body}' are not known to this host (a per-body check needs the batched run)`; }
      const faces = b && f.bodies.length > 1 ? f.faces.filter((x) => x.lump === idx) : f.faces;
      if (!faces.length) return o.body ? `body '${o.body}' has no faces to measure` : 'there is no body to measure';
      const small = faces.reduce((m, x) => (x.area < m.area ? x : m));
      return small.area >= a ? null : `expected every ${o.body ? `face of body '${o.body}'` : 'face'} to be at least ${a} mm2, the smallest is face ${small.name} with ${+small.area.toPrecision(4)} mm2`;
    }, `every face at least ${a} mm2`);
  }
  /**
   * Check the number of faces of the part built so far.
   *
   * expectFaceCount(n) fails with the actual count when it differs. A cheap regression check after patterns and fillets. No await needed.
   * @domain utilities
   * @param n expected face count
   * @example
   * part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20).expectFaceCount(6);
   * @see part.faceCount
   */
  expectFaceCount(n: number): this { return this.expectStep('face count', { geometry: true }, (f) => (f.faceCount === n ? null : `expected ${n} faces, got ${f.faceCount}`)); }
}

/** A tolerance as written by a person: 0.001, 1e-6. */
const fmtTol = (x: number): string => (x >= 1e-3 ? String(x) : x.toExponential().replace('e+', 'e'));

/** The body a { body: 'Name' } option names, from the kernel's body list; no option: null (the whole part). Throws, listing the bodies, for an unknown name. */
function pickBody(f: Facts, name: string | undefined): Facts['bodies'][number] | null {
  if (name === undefined) return null;
  const b = f.bodies.find((x) => x.name === name);
  if (!b) throw new SelectorError(`no body named '${name}': the part has ${f.bodies.length ? f.bodies.map((x, i) => `'${x.name ?? `Body ${i + 1}`}'`).join(', ') : 'no named bodies (name them with newBody: \'Name\')'}`, 0);
  return b;
}

export type PatternSeed = 'last' | string | FeatureHandle | Array<string | FeatureHandle>;
/** The object a To Object direction reaches: a plane, at(plane, offset), a flat face, or a point [x, y, z]. */
export type ToObject = Plane | OffsetPlane | FaceSel | [number, number, number];
export interface LinearDir {
  count: number; spacing?: Num; totalLength?: Num; to?: ToObject; toOffset?: Num;
  direction?: 'x' | 'y' | 'z' | Vec | EdgeSel; axis?: 'x' | 'y' | 'z';
  reverse?: boolean;
}
export interface LinearOpts extends LinearDir { second?: LinearDir }
export interface PathOpts {
  path: SketchSpec; count: number; spacing?: Num; totalLength?: Num; start?: Num; startFraction?: Num; flip?: boolean; orientation?: 'fixed' | 'tangent';
}
/** A circular-pattern axis as an object: a point on it (default the origin) and its direction. */
export interface AxisSpec { point?: number[]; dir?: number[]; direction?: number[] }
export interface CircularOpts { count: number; axis?: 'x' | 'y' | 'z' | number[] | EdgeSel | AxisSpec; angle?: number; total?: number; equalSpacing?: boolean; reverse?: boolean }

/** The wire form of a To Object reference: a point stays [x, y, z]; planes and faces as a sketch plane takes them. */
function toObjectRef(ctx: Ctx, to: ToObject, pre: EditOp[], line: number): unknown {
  if (Array.isArray(to)) {
    if (to.length !== 3 || to.some((v) => typeof v !== 'number' || !Number.isFinite(v))) throw new SelectorError('linearPattern(): to as a point is [x, y, z]', line);
    return [...to];
  }
  return planeRef(ctx, to as Plane | OffsetPlane | FaceSel, pre);
}
function seedIds(seed: PatternSeed, ctx: Ctx, line: number, who: string): string[] {
  const list = Array.isArray(seed) ? seed : [seed];
  return list.map((x) => {
    if (x === 'last') { if (!ctx.lastFeature) throw new SelectorError(`${who}() needs a feature before it`, line); return ctx.lastFeature; }
    const id = typeof x === 'string' ? x : x.id;
    if (!id) throw new SelectorError(`${who}(): the feature handle is not resolved yet (take part.handle() after the feature)`, line);
    return id;
  });
}
const WORLD = ['x', 'y', 'z'] as const;
/** The world axis a vector runs along (index) or -1 when it is oblique (or zero). */
function worldIndex(v: number[]): number {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l < 1e-12 ? -1 : [0, 1, 2].find((i) => Math.abs(v[i]) / l > 1 - 1e-6) ?? -1;
}
function vec3(v: unknown, what: string, line: number, who: string): number[] {
  if (!Array.isArray(v) || v.length !== 3 || v.some((x) => typeof x !== 'number' || !Number.isFinite(x))) throw new SelectorError(`${who}(): ${what} is [x, y, z] (three numbers)`, line);
  if (Math.hypot(v[0], v[1], v[2]) < 1e-12) throw new SelectorError(`${who}(): ${what} is the zero vector`, line);
  return v as number[];
}
/** A straight edge as the kernel reads it: its two faces and a point on it, plus the direction first point to last (for the world-axis check). */
function edgeInfo(d: EdgeSel, ctx: Ctx, line: number, who: string): { dir: number[]; p: number[]; ref: Record<string, unknown> } {
  const e = resolveEdgeInfos(d.sel, ctx.geo, d.line, ctx.warn)[0];
  const pts = e.pts ?? [];
  if (pts.length < 2) throw new SelectorError(`${who}(): the edge has no direction`, line);
  const a = pts[0], b = pts[pts.length - 1];
  if (!e.faces || e.faces.length < 2) throw new SelectorError(`${who}(): the edge has no two faces to name it by`, line);
  return { dir: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], p: a, ref: { kind: 'edge', faces: [...e.faces], at: [...(e.mid ?? a)] } };
}
/**
 * A pattern direction for the kernel and a sign. A world axis (or a vector / edge along one) stays `{kind:'axis'}` plus a sign
 * in `reverse`; anything else goes to the kernel as it is: `{kind:'vector', dir}` or the edge's own reference (the kernel runs
 * the edge from its start to its end; `reverse` flips it).
 */
function patternDir(d: 'x' | 'y' | 'z' | Vec | EdgeSel | number[], ctx: Ctx, line: number, who: string): { ref: Record<string, unknown>; negative: boolean } {
  if (typeof d === 'string') { if (!WORLD.includes(d)) throw new SelectorError(`${who}(): direction must be 'x', 'y', 'z', a vector [x, y, z] or an edge`, line); return { ref: { kind: 'axis', axis: d }, negative: false }; }
  if (Array.isArray(d)) {
    const v = vec3(d, 'a direction vector', line, who);
    const k = worldIndex(v);
    return k < 0 ? { ref: { kind: 'vector', dir: [...v] }, negative: false } : { ref: { kind: 'axis', axis: WORLD[k] }, negative: v[k] < 0 };
  }
  const e = edgeInfo(d, ctx, line, who);
  const k = worldIndex(e.dir);
  return k < 0 ? { ref: e.ref, negative: false } : { ref: { kind: 'axis', axis: WORLD[k] }, negative: e.dir[k] < 0 };
}
/**
 * A circular-pattern axis: a world axis through the origin stays `{kind:'axis', axis}`; a point + direction away from the
 * origin or oblique goes as `{kind:'axis', point, dir}`; a straight edge off the world axes goes as the edge reference.
 */
function patternAxis(a: 'x' | 'y' | 'z' | number[] | EdgeSel | AxisSpec, ctx: Ctx, line: number): { ref: Record<string, unknown>; negative: boolean } {
  const who = 'circularPattern';
  const pointOf = (p: unknown, what: string, ln: number): number[] => {
    if (!Array.isArray(p) || p.length !== 3 || p.some((x) => typeof x !== 'number' || !Number.isFinite(x))) throw new SelectorError(`circularPattern(): ${what} is [x, y, z]`, ln);
    return p as number[];
  };
  const pointDir = (p: number[], v: number[]): { ref: Record<string, unknown>; negative: boolean } => {
    const k = worldIndex(v);
    if (k >= 0 && [0, 1, 2].every((i) => i === k || Math.abs(p[i]) <= 1e-6)) return { ref: { kind: 'axis', axis: WORLD[k] }, negative: v[k] < 0 };
    return { ref: { kind: 'axis', point: [...p], dir: [...v] }, negative: false };
  };
  if (typeof a === 'string') return patternDir(a, ctx, line, who);
  if (Array.isArray(a)) {
    if (a.length === 3) return patternDir(a, ctx, line, who);
    if (a.length !== 6) throw new SelectorError('circularPattern(): axis as [ox, oy, oz, dx, dy, dz] (a point on the axis, then its direction)', line);
    return pointDir(pointOf(a.slice(0, 3), 'the axis point', line), vec3(a.slice(3), 'the axis direction', line, who));
  }
  if ('kind' in a) {
    const e = edgeInfo(a, ctx, line, who);
    const k = worldIndex(e.dir);
    if (k >= 0 && [0, 1, 2].every((i) => i === k || Math.abs(e.p[i]) <= 1e-6)) return { ref: { kind: 'axis', axis: WORLD[k] }, negative: e.dir[k] < 0 };
    return { ref: e.ref, negative: false };
  }
  return pointDir(pointOf(a.point ?? [0, 0, 0], 'axis.point', line), vec3(a.dir ?? a.direction, 'axis.dir', line, who));
}

installFeatures({ callerLine, ref, num, SelectorError, resolveFace, resolveFaceSel, resolveFacesSel, resolveEdges, newSketch: () => new SketchBuilder() }, PartBuilder, SketchBuilder);

// ---- script-level state: the runner collects what the script built ----
export interface ScriptState { parts: PartBuilder[]; vars: Record<string, number>; varDefs: Array<{ name: string; expr: string }>;
  /** Variable values that win over the ones written in `variables({...})`: what the Variables tab holds after an edit. */
  overrides?: Record<string, string> }
export function makeApi(state: ScriptState) {
  const evalExpr = (text: string): number => {
    const names = Object.keys(state.vars);
    if (!/^[\w\s.+\-*/%()^,]*$/.test(text.replace(/Math\.\w+/g, ''))) throw new SelectorError(`expression "${text}" has characters that are not allowed`, callerLine());
    const v = new Function(...names, 'Math', `return (${text.replace(/\^/g, '**')});`)(...names.map((n) => state.vars[n]), Math);
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new SelectorError(`expression "${text}" is not a number`, callerLine());
    return v;
  };
  return {
    /**
     * Start a new part: the part the script builds; returns the fluent builder.
     *
     * Every script builds one part (the last wins); call part() to start a new part. Chain sketch, extrude, cut, holes, fillet, ... on the result. The name appears as the document name. Pass `{ autoFuse: true }` (or `{ implicitUnion: true }`) to opt into implicit boolean fusion for intersecting bodies.
     * @domain utilities
     * @param name part name, default "Script part"
     * @param opts optional `{ autoFuse?: boolean, implicitUnion?: boolean }`
     * @example
     * part('Bracket').sketch('front', (s) => s.rect(60, 40)).extrude(12);
     * @see part.sketch, part.autoFuse, variables
     */
    part: (name = 'Script part', opts?: PartOpts): PartBuilder => {
      const p = new PartBuilder(name, opts);
      state.parts.push(p);
      return p;
    },
    /**
     * Declare named values; strings are expressions over earlier ones.
     *
     * variables({ w: 60, t: 'w/10' }) defines document variables (editable in the Variables tab) and returns their numbers for use in the script. Use expr('w*2') to keep a feature parameter linked to a variable instead of a fixed number.
     * @domain utilities
     * @param defs { name: number | 'expression' }
     * @example
     * const { w, t } = variables({ w: 60, t: 'w/10' });
     * part('Bar').sketch('front', (s) => s.rect(w, 10)).extrude(expr('t'));
     * @see expr
     */
    variables: (defs: Record<string, number | string>): Record<string, number> => {
      for (const [name, v] of Object.entries(defs)) {
        const given = state.overrides?.[name];
        const text = given !== undefined ? given.replace(/^=/, '') : String(v).replace(/^=/, '');
        state.vars[name] = typeof v === 'number' && given === undefined ? v : evalExpr(text);
        state.varDefs.push({ name, expr: text });
      }
      return { ...state.vars };
    },
    /**
     * A parameter written as an expression over the variables.
     *
     * expr('w/2') keeps the feature parameter linked to the variable w (stored as =w/2). Inside a sketch an expr contributes its current number only. Characters are limited to arithmetic and Math.*.
     * @domain utilities
     * @param text expression string
     * @example
     * const { w } = variables({ w: 40 });
     * part('Bar').sketch('front', (s) => s.rect(w, 10)).extrude(expr('w/4'));
     * @see variables
     */
    expr: (text: string): Expr => new Expr(text, evalExpr(text)),
    /**
     * Put the features recorded inside `build` in a named folder of the feature tree.
     *
     * The free-function form of part.group: group('Tach gauge', () => { ... }) applies to the part started last with part().
     * @domain utilities
     * @param name folder name
     * @param build callback that records the features
     * @example
     * const p = part('Dash');
     * group('Panel', () => { p.sketch('front', (s) => s.rect(100, 50), 'Panel').extrude(5); });
     * @see part.group
     */
    group: (name: string, build: () => void): void => {
      const p = state.parts.at(-1);
      if (!p) throw new SelectorError('group() needs a part() before it', callerLine());
      p.group(name, build);
    },
    /**
     * Toggle opt-in implicit boolean fusion on the current part (or in a callback).
     *
     * The free-function form of `part.autoFuse`: `autoFuse(true)` enables implicit boolean fusion for subsequent steps on the part started last with `part()`, and `autoFuse(() => { ... })` enables it only for the steps inside the callback.
     * @domain utilities
     * @param enabled true (default) or false, or a callback whose steps run with autoFuse enabled
     * @example
     * const p = part('Block');
     * autoFuse(true);
     * p.sketch('front', (s) => s.rect(20, 20)).extrude(10, { newBody: 'A' })
     *   .moveBody('A', { translate: [10, 0, 0], copy: true });
     * @see part.autoFuse, fuseIntersecting
     */
    autoFuse: (enabled: boolean | (() => void) = true): PartBuilder => {
      const p = state.parts.at(-1);
      if (!p) throw new SelectorError('autoFuse() needs a part() before it', callerLine());
      return p.autoFuse(enabled);
    },
    /**
     * Fuse the part's intersecting or touching bodies; disjoint ones stay apart.
     *
     * The free-function form of `part.fuseIntersecting`: merges overlapping bodies on the part started last with `part()`.
     * @domain features
     * @param o optional `{ tolerance?: number }` bounding-box overlap tolerance in mm (default 1e-4)
     * @example
     * const p = part('Blocks')
     *   .sketch('front', (s) => s.rect(20, 20)).extrude(10, { newBody: 'A' })
     *   .sketch('front', (s) => s.rect(20, 20, [10, 0])).extrude(10, { newBody: 'B' });
     * fuseIntersecting();
     * @see part.fuseIntersecting, autoFuse
     */
    fuseIntersecting: (o: FuseIntersectingOpts = {}): PartBuilder => {
      const p = state.parts.at(-1);
      if (!p) throw new SelectorError('fuseIntersecting() needs a part() before it', callerLine());
      return p.fuseIntersecting(o);
    },
    /**
     * A screw or bolt as its own body (head, drive, shank), placed by origin and axis.
     *
     * The free-function form of part.screw: screw({ size: 'M3', length: 6, head: 'button', drive: 'hex' }) adds a screw to the current model and returns it. Sizes M2 to M16 fill in the head and drive; heads pan, button, countersunk, cheese, hex; drives slotted, hex, cross, torx, none. Cross and Torx are approximations. origin is the centre of the bearing face and axis the way the shank points (default [0, 0, -1]); thread: true is refused for now.
     * @domain features
     * @param o options object, see part.screw
     * @example
     * screw({ size: 'M3', length: 8, head: 'pan', drive: 'cross', origin: [10, 0, 5], axis: [0, 0, -1] });
     * @see part.screw
     */
    screw: (o: ScrewOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Screw'); state.parts.push(p); }
      return p.screw(o);
    },
    /**
     * A flat or split spring washer as its own body, placed by an origin and an axis.
     *
     * The free-function form of part.washer: washer({ inner: 8.4, outer: 16, thickness: 1.6 }) adds a flat washer to the current model (a new part when there is none) and returns it. kind: 'spring' splits it with a straight gap of width `gap` (no lift). The thickness runs from the centre `origin` along `axis` (default [0, 0, -1], so a washer at a screw's origin lies under its head).
     * @domain features
     * @param o options object, see part.washer
     * @example
     * washer({ inner: 8.4, outer: 16, thickness: 1.6, origin: [0, 0, 4], axis: [0, 0, 1] });
     * @see part.washer
     */
    washer: (o: WasherOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Washer'); state.parts.push(p); }
      return p.washer(o);
    },
    /**
     * A compression spring as its own body.
     *
     * The free-function form of part.spring: spring({ outer: 20, wire: 2, length: 40, coils: 10 }) adds a spring to the current model (a new part when there is none) and returns it. The spring fills `length` along the axis from `origin` (default [0, 0, 0], axis [0, 0, 1]); axis must lie along x, y or z. hand 'left' winds the other way. Plain wire ends, no ground ends yet.
     * @domain features
     * @param o options object, see part.spring
     * @example
     * spring({ outer: 20, wire: 2, length: 40, coils: 10 });
     * @see part.spring
     */
    spring: (o: SpringOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Spring'); state.parts.push(p); }
      return p.spring(o);
    },
    /**
     * An extension spring as its own body.
     *
     * The free-function form of part.extensionSpring: extensionSpring({ outer: 12, wire: 1, coils: 15 }) adds one to the current model (a new part when there is none). A machine hook stands on each end of a body of touching turns.
     * @domain features
     * @param o options object, see part.extensionSpring
     * @example
     * extensionSpring({ outer: 12, wire: 1, coils: 15 });
     * @see part.extensionSpring
     */
    extensionSpring: (o: ExtensionOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Extension spring'); state.parts.push(p); }
      return p.extensionSpring(o);
    },
    /**
     * A torsion spring as its own body.
     *
     * The free-function form of part.torsionSpring: torsionSpring({ outer: 14, wire: 1.2, coils: 5.25 }) adds one to the current model (a new part when there is none). The fraction of the turns sets the angle between the legs.
     * @domain features
     * @param o options object, see part.torsionSpring
     * @example
     * torsionSpring({ outer: 14, wire: 1.2, coils: 5.25 });
     * @see part.torsionSpring
     */
    torsionSpring: (o: TorsionOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Torsion spring'); state.parts.push(p); }
      return p.torsionSpring(o);
    },
    /**
     * A closed two-part case (Base and Lid with a lip joint) in one call.
     *
     * The free-function form of part.caseBox: caseBox({ width: 80, depth: 50, height: 30, lidHeight: 15 }) adds a closed hollow box split lidHeight below the top into two bodies with a tongue and groove, to the current model (a new part when there is none). Defaults: wall 2, tongue on the lid, clearance 0.2.
     * @domain features
     * @param o options object, see part.caseBox
     * @example
     * caseBox({ width: 80, depth: 50, height: 30, lidHeight: 15, tongueHeight: 1.5, tongueWidth: 1 });
     * @see part.caseBox
     */
    caseBox: (o: CaseBoxOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Case'); state.parts.push(p); }
      return p.caseBox(o);
    },
    /**
     * A tray or bin on a grid (Gridfinity-style sizes) as its own body.
     *
     * The free-function form of part.gridTray: gridTray({ widthUnits: 1, lengthUnits: 4, heightUnits: 4 }) adds a 42 x 168 x 28 mm block (each size 0.5 mm under) with a scooped cavity open at both ends to the current model (a new part when there is none). endWalls closes the ends for a bin; magnets adds magnet holes underneath.
     * @domain features
     * @param o options object, see part.gridTray
     * @example
     * gridTray({ widthUnits: 1, lengthUnits: 4, heightUnits: 4, scoopRadius: 10 });
     * @see part.gridTray
     */
    gridTray: (o: GridTrayOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Tray'); state.parts.push(p); }
      return p.gridTray(o);
    },
    /**
     * A Gridfinity baseplate: a plate of pockets a tray's foot seats in.
     *
     * The free-function form of part.gridBaseplate: gridBaseplate({ widthUnits: 3, lengthUnits: 4 }) adds a 126 x 168 mm plate, 5.95 mm thick, with a pocket per grid cell. See part.gridBaseplate.
     * @domain features
     * @param o options object, see part.gridBaseplate
     * @example
     * gridBaseplate({ widthUnits: 3, lengthUnits: 4 });
     * @see part.gridBaseplate
     */
    gridBaseplate: (o: GridBaseplateOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Baseplate'); state.parts.push(p); }
      return p.gridBaseplate(o);
    },
    /**
     * A hexagon nut as its own body.
     *
     * The free-function form of part.nut: nut({ size: 'M5', type: 'regular' }) adds a nut to the current model (a new part when there is none) and returns it. size M2 to M16; type 'regular' (default), 'thin' or 'style2'; thread 'plain' (default), 'cosmetic' or 'modeled' (the helical groove, clearance for a printed fit). The corners are chamfered at 30 degrees. origin is the centre of the first face and axis the way the thickness extends (default [0, 0, -1]).
     * @domain features
     * @param o options object, see part.nut
     * @example
     * nut({ size: 'M8', type: 'thin', thread: 'modeled', clearance: 0.1, origin: [0, 0, 20] });
     * @see part.nut
     */
    nut: (o: NutOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Nut'); state.parts.push(p); }
      return p.nut(o);
    },
    /**
     * A standoff as its own body.
     *
     * The free-function form of part.standoff: standoff({ size: 'M3', length: 10 }) adds a round female-female standoff to the current model (a new part when there is none) and returns it. kind 'round' or 'hex'; ends 'female-female' or 'male-female'; outer is the diameter (round) or the width across flats (hex); threadLength is the depth of each female thread and the length of the stud. origin is the centre of the first end and axis the way it extends (default [0, 0, 1]).
     * @domain features
     * @param o options object, see part.standoff
     * @example
     * standoff({ size: 'M3', length: 12, kind: 'hex', ends: 'male-female', threadLength: 6 });
     * @see part.standoff
     */
    standoff: (o: StandoffOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Standoff'); state.parts.push(p); }
      return p.standoff(o);
    },
    /**
     * A heat-set insert as its own body, optionally with its hole.
     *
     * The free-function form of part.heatSetInsert: heatSetInsert({ size: 'M3', hole: true, origin: [0, 0, 10], axis: [0, 0, -1] }) adds an M3 insert (typical catalogue dimensions, unverified) pressed into the face at the origin, and with hole: true cuts the recommended hole first. origin is the centre of the hole mouth and axis the way the insert goes in (default [0, 0, -1]).
     * @domain features
     * @param o options object, see part.heatSetInsert
     * @example
     * heatSetInsert({ size: 'M3', hole: true, origin: [0, 0, 10], axis: [0, 0, -1] });
     * @see part.heatSetInsert
     */
    heatSetInsert: (o: HeatSetInsertOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Insert'); state.parts.push(p); }
      return p.heatSetInsert(o);
    },
    /**
     * A ball bearing as separate bodies (rings, balls if open), placed by origin and axis.
     *
     * The free-function form of the bearing method: bearing({ designation: '608', seal: '2RS' }) adds a bearing to the current part (a new one when there is none) and returns it. Give a preset designation ('608', '6204', 'MR63', 'R2') or bore, od and width in mm. seal is '2Z' (default), '2RS' or 'open' (visible balls). origin is the centre of the first face and axis the way the bearing extends from it (default [0, 0, 1]). Each ring and ball is its own body.
     * @domain features
     * @param o options object, see part.bearing
     * @example
     * bearing({ designation: '6204', seal: 'open', origin: [0, 0, 10] });
     * @see part.bearing
     */
    bearing: (o: BearingOpts): PartBuilder => {
      let p = state.parts.at(-1);
      if (!p) { p = new PartBuilder('Bearing'); state.parts.push(p); }
      return p.bearing(o);
    },
    face, faces, edges, through, at, plane,
  };
}
export type ScriptApi = ReturnType<typeof makeApi>;

/** The seed features of a pattern feature (lpattern / cpattern), followed through patterns of patterns; [] for any other feature or an unknown id. */
function patternSeeds(doc: Record<string, unknown>, id: string, seen = new Set<string>()): string[] {
  const feats = (doc.features ?? []) as Array<{ id?: string; type?: string; seeds?: unknown }>;
  const f = feats.find((x) => x.id === id);
  if (!f || (f.type !== 'lpattern' && f.type !== 'cpattern') || !Array.isArray(f.seeds) || seen.has(id)) return [];
  seen.add(id);
  const out: string[] = [];
  for (const sd of f.seeds as unknown[]) { if (typeof sd !== 'string') continue; out.push(sd, ...patternSeeds(doc, sd, seen)); }
  return out;
}

/** Write what appearance() and bodyName() recorded into the document fields `appearance`, `faceAppearance` and `bodyNames`, now that handles have ids. Later calls win field by field. */
export function applyDecor(doc: Record<string, unknown>, part: PartBuilder, warn?: (message: string, line: number) => void, features?: Array<Record<string, unknown>>): void {
  const all = { features: features ?? doc.features };
  const appearance: Record<string, Record<string, unknown>> = {}, faceAppearance: Record<string, Record<string, unknown>> = {}, bodyNames: Record<string, string> = {};
  for (const d of part.decor) {
    if (d.face !== undefined) { faceAppearance[d.face] = { ...faceAppearance[d.face], ...d.look }; continue; }
    const id = typeof d.ref === 'string' ? d.ref : d.ref?.id ?? null;
    if (id && d.allFaces) { for (const key of (d.only ?? ['*']).map((r) => id + '.' + r)) faceAppearance[key] = { ...faceAppearance[key], ...d.look }; continue; }
    if (!id) { warn?.('appearance / bodyName: the feature handle is not resolved (take part.handle() after the feature)', d.line); continue; }
    if (d.look) {
      // a pattern's copies are the pattern's bodies, the seed's own body belongs to the seed feature: style the seeds too (a look given to a seed itself wins)
      for (const sd of patternSeeds(all, id)) appearance[sd] = { ...d.look, ...appearance[sd] };
      appearance[id] = { ...appearance[id], ...d.look };
    }
    if (d.name) bodyNames[id] = d.name;
  }
  if (Object.keys(appearance).length) doc.appearance = appearance; else delete doc.appearance;
  if (Object.keys(faceAppearance).length) doc.faceAppearance = faceAppearance; else delete doc.faceAppearance;
  if (Object.keys(bodyNames).length) doc.bodyNames = bodyNames; else delete doc.bodyNames;
  if (part.up) doc.upAxis = part.up; else delete doc.upAxis;
  if (part.cosmetic.length) doc.cosmeticKnurls = part.cosmetic.map((k) => ({ ...k, center: [...k.center] })); else delete doc.cosmeticKnurls;
  // library fonts the text entities name: the app loads them by id when it opens the document
  const ids = new Set<string>();
  for (const st of part.steps) for (const e of (st.sk?.entities ?? []) as Array<{ type?: string; font?: unknown }>) if (e.type === 'text' && typeof e.font === 'string' && CURATED_FONT_IDS.includes(e.font)) ids.add(e.font);
  if (ids.size) doc.fonts = [...ids].map((id) => ({ name: id, source: 'curated', id })); else delete doc.fonts;
}
