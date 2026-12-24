// Turns solids and outlines into ck-part features: sketches with dimensions that carry the expression text, extrudes, revolves, spheres, holes,
// pockets and bevels. Ids are F<number> (the app reads the owning feature from ids of that shape).
import { add, asN, axisOf, C, circleLoop, compose, rectLoop, cross, dot, div, Frame, isN, lin, mul, N, neg, rotmat, matmul, Skip, sub, worldFrame, bsplineAt, insideLoops, type Ent, type Loop, type P2, type Profile, type V3 } from './geom';
import { stepOf, type Mesh } from './poly';

type Json = Record<string, unknown>;
/** a look as the document stores it (appearance / faceAppearance entries) */
export type LookJson = { color: string; finish?: string; roughness?: number; metallic?: number; clearcoat?: number; opacity?: number };

export interface FrameSpec {
  lines: Array<[[number, number, number], [number, number, number]]>;
  profile: Record<string, unknown>;
  corner?: 'mitre' | 'butt';
  members?: Array<Record<string, unknown>>;
  joints?: Array<Record<string, unknown>>;
  hardware?: Record<string, unknown>;
}

type V3Plain = [number, number, number];
/** The unit tangents of a ground-plane arc at its start and end angles (degrees; end below start runs clockwise). */
export const arcTangents = (start: number, end: number): [V3Plain, V3Plain] => {
  const sg = end < start ? -1 : 1, tg = (deg: number): V3Plain => { const t = (deg * Math.PI) / 180; return [-sg * Math.sin(t), sg * Math.cos(t), 0]; };
  return [tg(start), tg(end)];
};
export const mirrorTangents = (t: [V3Plain, V3Plain]): [V3Plain, V3Plain] => [[-t[0][0], t[0][1], t[0][2]], [-t[1][0], t[1][1], t[1][2]]];

export interface Solid {
  kind: 'extrude' | 'revolve' | 'sphere' | 'loft' | 'wire' | 'poly' | 'frame';
  /** a faceted ball (a sphere drawn with flat sides, or stretched by scale()): its diameter, sides and stretch, to hollow it again */
  ball?: { d: number; n: number; k: [number, number, number] };
  /** a structural frame (weldment): straight segments, section profile, corner rule, and optional overrides */
  frameSpec?: FrameSpec;
  /** a shape of flat faces only (a hull of points, a faceted ball, blades of grass): one or more closed solids, in the shape's own frame */
  mesh?: Mesh[];
  /** a wire: the 3D points of its path (in the shape's own frame); `d` is the wire's diameter */
  path?: Array<[number, number, number]>;
  /** a wire along a 2D/3D chain of explicit lines, minor arcs (< 180 deg) and splines (in the shape's own frame) */
  pathEnts?: Array<{ t: 'line'; a: [number, number, number]; b: [number, number, number] } | { t: 'arc'; c: [number, number, number]; a: [number, number, number]; b: [number, number, number]; ccw?: boolean } | { t: 'spline'; pts: Array<[number, number, number]> }>;
  /** a wire along an arc: the arc's true unit tangents at the path's first and last point (in the shape's own frame); the sampled points alone would leave the spline half a sample step off them */
  tan?: [V3Plain, V3Plain];
  /** a flat outline placed in space, only to be lofted through (never built on its own) */
  section?: boolean;
  /** a section of no size: the loft ends in a point there (its frame's origin) */
  point?: boolean;
  /** a wire: its path is the straight pieces between the points (not a spline through them) */
  straight?: boolean;
  /** a knurled grip (knurl()): the cylinder this extrude makes gets a `knurlBand` of this many diamond grooves, this deep (mm), turning this many degrees from the axis */
  knurl?: { count: number; depth: number; helix: number };
  /** a threaded rod (thread()): the cylinder this extrude makes gets a modeled `thread` of this standard size, this long (mm), this hand */
  thread?: { standard: string; size: string; length: number; hand: 'right' | 'left' };
  /** a wire along straight pieces whose corners are rounded with a tangent arc of this radius (wire(points, d, fillet=R)) */
  filletR?: number;
  /** starting azimuth in degrees about the local z axis for a mirrored partial revolve */
  revolveSpin?: number;
  /** a wire made by sweep(): its section is `profile` (any outline, carried along the path square to it) instead of a round of diameter `d` */
  sweep?: boolean;
  /** the placed outlines a loft passes through (placed relative to the loft's own frame) */
  sections?: Solid[];
  name: string;
  profile: Profile;
  h: N; both: boolean; taper: N | null; angle: N; d: N;
  tr: [N, N, N]; rot: [number, number, number]; base: Frame;
  /** set once transform() has moved the shape: the frame it was placed in before (its values are read in that one, see settle in interpret.ts) */
  home?: Frame;
  fid?: string;
  /** the newer verbs this shape was made with (the checked import can leave them out of one part) */
  verbs?: string[];
  /** the lump name given when a boolean of whole bodies refers to this shape */
  bodyName?: string;
  bb?: [number[], number[]];
  /** for a spline `a` and `b` are both one point on it (an edge pick lands there) */
  info?: Array<{ kind: 'line' | 'circle' | 'arc' | 'ellipse' | 'spline'; eid: string; a: P2 | N; b: P2 | N }>;
  /** a built loft: per end cap, the side faces it meets and a point on each of those edges (what a fillet or chamfer of its rims picks) */
  caps?: Array<{ face: 'C0' | 'C1'; picks: Array<{ side: string; at: number[] }> }>;
  /** a built loft through polygons: the edges that run along it, between two side faces */
  seams?: Array<{ sides: [string, string]; at: number[] }>;
  color?: string; finish?: string;
  /** what material() set besides the colour: PBR values, a clear coat, an opacity below 1 */
  look?: { roughness?: number; metallic?: number; clearcoat?: number; opacity?: number };
  /** the line of the program (from 1) of the call that made this shape; a copy keeps the line of the shape it was copied from */
  line?: number;
  /** shapes joined or cut into this one (placed relative to it) and holes / pockets / bevels made on it, kept until the part is built */
  attached?: Att[];
}
/** `with`: for a shape that is itself an intersection (the first shape and the ones it was intersected with), joined or cut as one body */
export type Att = { s: Solid; kind: 'add' | 'cut' | 'intersect'; rel: Frame; with?: Array<{ s: Solid; rel: Frame }>; /** the `with` shapes are cut from this one (a tool with cuts of its own), not intersected with it */ minus?: boolean; /** the fillets and chamfers the shape had when it was joined or cut: made on it as a body of its own before the boolean */ ops?: BevelOp[]; /** cuts of one call made as one boolean: each tool its own body, all cut at once */ batch?: number } | BevelOp;
export type BevelOp = { verb: string; a: unknown[]; kw: Record<string, unknown>; line: number; f0?: Frame };
export interface Group { kind: 'group'; name: string; members: Array<Solid | Group>; tr: [N, N, N]; rot: [number, number, number]; base: Frame; home?: Frame; /** the line of the program (from 1) of the call that made the group */ line?: number }
export const isGroup = (x: unknown): x is Group => !!x && typeof x === 'object' && (x as { kind?: string }).kind === 'group';
export const newSolid = (kind: Solid['kind'], name: string, profile: Profile, h = C(0)): Solid =>
  ({ kind, name, profile, h, both: false, taper: null, angle: C(360), d: C(0), tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() });

export function solidFrame(s: { base: Frame; tr: [N, N, N]; rot: [number, number, number] }): Frame {
  const o = s.base.point(s.tr[0], s.tr[1], s.tr[2]);
  const M = matmul(s.base.axes(), rotmat(s.rot[0], s.rot[1], s.rot[2]));
  return new Frame(o, [M[0][2], M[1][2], M[2][2]], [M[0][1], M[1][1], M[2][1]]);
}
/** a shape with cuts of its own, joined into another (a rim cut hollow, then joined to a plate): its cuts are taken from it alone before the join, as Sand3D
 *  does (cut from the merged body they would take away the plate too). `mem`: its members, the shape first; null when it has other operations */
export function joinWithOwnCuts(mem: Array<[Solid, 'add' | 'cut' | 'intersect', BevelOp[]?]>, Finv: Frame): Att | null {
  if (!mem.some(([, m], i) => i > 0 && m === 'cut') || mem.some(([, m, bev], i) => bev?.length || (i > 0 && m !== 'cut') || (i === 0 && m !== 'add'))) return null;
  return { s: mem[0][0], kind: 'add', rel: compose(Finv, mem[0][0].base), with: mem.slice(1).map(([c]) => ({ s: c, rel: compose(Finv, c.base) })), minus: true };
}
export function cloneSolid(s: Solid): Solid {
  return { ...s, tr: [...s.tr] as [N, N, N], rot: [...s.rot], fid: undefined, bodyName: undefined, bb: undefined, info: undefined, caps: undefined, seams: undefined, attached: s.attached ? [...s.attached] : undefined };
}

const PLANES: Record<'x' | 'y' | 'z', { id: string; x: [number, number, number]; y: [number, number, number] }> = {
  z: { id: 'front', x: [1, 0, 0], y: [0, 1, 0] },
  y: { id: 'top', x: [1, 0, 0], y: [0, 0, -1] },
  x: { id: 'right', x: [0, 0, -1], y: [0, 1, 0] },
};
const r9 = (v: number): number => Math.round(v * 1e9) / 1e9;
/** directions all round a point (the corners and the faces of a cube, turned a little so that none lies in the plane of a face along an axis) */
const NEAR: number[][] = (() => {
  const M = rotmat(31, 17, 23), out: number[][] = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    if (!x && !y && !z) continue;
    const n = Math.hypot(x, y, z);
    out.push([0, 1, 2].map((i) => (M[i][0] * x + M[i][1] * y + M[i][2] * z) / n));
  }
  return out;
})();

/** a point on a spline away from its ends: its middle through point, or for two points the middle of the curve */
function splineMid(e: Extract<Ent, { t: 'spline' }>): P2 {
  const n = e.pts.length;
  if (n > 2) return e.pts[Math.floor(n / 2)];
  if (!e.cv || !e.knots) return [div(add(e.pts[0][0], e.pts[1][0]), C(2)), div(add(e.pts[0][1], e.pts[1][1]), C(2))];
  const q = bsplineAt(e.cv.map((p) => [p[0].v, p[1].v]), e.knots, 3, e.knots[e.knots.length - 1] / 2);
  return [C(q[0]), C(q[1])];
}
const info_hasEllipse = (s: Solid): boolean => !!s.info?.some((e) => e.kind === 'ellipse');

export class Builder {
  feats: Json[] = [];
  n = 0;
  names: Record<string, string> = {};
  /** the look of the body a feature starts, by feature id (the document's `appearance`) */
  looks: Record<string, LookJson> = {};
  /** the line of the program (from 1) that made each body, by the id of its feature */
  lines: Record<string, number> = {};
  private planes = new Map<string, Json>();
  private org: N[] | null = null;
  constructor(private idBase = 0) {}
  fid(): string { this.n += 1; return `F${this.idBase + this.n}`; }
  private bodySeq = 0;

  // ---- planes and sketches -------------------------------------------------------------------------------------------------------------
  private planeFor(frame: Frame): { ref: Json; xP: number[]; yP: number[] } {
    this.org = null;
    const az = axisOf(frame.z), ay = axisOf(frame.y), ax = axisOf(frame.x);
    if (!az || !ay || !ax) {
      const key = `frame|${frame.o.map((c) => r9(c.v)).join(',')}|${frame.x.map(r9).join(',')}|${frame.y.map(r9).join(',')}`;
      this.org = frame.o;
      const hit = this.planes.get(key);
      if (hit) return { ref: hit, xP: frame.x, yP: frame.y };
      const id = this.fid();
      this.feats.push({ type: 'plane', id, mode: 'frame', origin: frame.o.map((c) => r9(c.v)), xDir: frame.x.map(r9), yDir: frame.y.map(r9), visible: false });
      const ref = { kind: 'feature', id };
      this.planes.set(key, ref);
      return { ref, xP: frame.x, yP: frame.y };
    }
    const pl = PLANES[az.axis];
    const c = frame.o[['x', 'y', 'z'].indexOf(az.axis)];
    const flip = az.sign < 0;
    const xP = flip ? pl.x.map((v) => -v) : pl.x;
    if (Math.abs(c.v) < 1e-12 && !flip) return { ref: { kind: 'std', id: pl.id }, xP, yP: pl.y };
    const offset = flip ? neg(c) : c;
    const key = `${pl.id}|${flip}|${offset.t}`;
    const hit = this.planes.get(key);
    if (hit) return { ref: hit, xP, yP: pl.y };
    const id = this.fid();
    this.feats.push({ type: 'plane', id, mode: 'offset', base: { kind: 'std', id: pl.id }, offset: '=' + offset.t, visible: false, ...(flip ? { flip: true } : {}) });
    const ref = { kind: 'feature', id };
    this.planes.set(key, ref);
    return { ref, xP, yP: pl.y };
  }
  private toPlane(frame: Frame, a: N, b: N, xP: number[], yP: number[]): [N, N] {
    let p: N[] = frame.point(a, b, 0);
    if (this.org) p = p.map((v, i) => sub(v, this.org![i]));
    return [lin(xP, p), lin(yP, p)];
  }

  /** a sketch of the loops on the plane of `frame`; returns its id and, per entity, what the edge picks need */
  sketch(frame: Frame, loops: Loop[], opts: { extraPts?: Array<[N, N]>; axis?: boolean } = {}): { id: string; info: NonNullable<Solid['info']> } {
    const { ref, xP, yP } = this.planeFor(frame);
    const id = this.fid();
    const pts: Json[] = [{ id: 'O', x: 0, y: 0, fixed: true }];
    const ents: Json[] = [], cons: Json[] = [];
    const info: NonNullable<Solid['info']> = [];
    let pc = 0, ec = 0, kc = 0;
    const P = (u: N, v: N): string => { pc += 1; pts.push({ id: `p${pc}`, x: r9(u.v), y: r9(v.v) }); return `p${pc}`; };
    const K = (type: string, refs: string[], value: number, expr: string): void => { kc += 1; cons.push({ id: `k${kc}`, type, refs, value: r9(Math.abs(value)), expr: '=' + expr }); };
    const posCons = (pid: string, u: N, v: N): void => { K('hdist', ['O', pid], u.v, `abs(${u.t})`); K('vdist', ['O', pid], v.v, `abs(${v.t})`); };
    for (const loop of loops) {
      if (loop.kind === 'text' && loop.text) {
        // lettering: one text entity at the origin of the outline, centred on its ink; the kernel draws the letters (its fonts, cap height h)
        const [u, v] = this.toPlane(frame, C(0), C(0), xP, yP);
        ec += 1; const eid = `e${ec}`;
        const det = dot(xP, frame.x) * dot(yP, frame.y) - dot(xP, frame.y) * dot(yP, frame.x);
        ents.push({ type: 'text', id: eid, string: loop.text.s, font: loop.text.font, height: r9(loop.text.h.v), at: [r9(u.v), r9(v.v)], anchor: ['center', 'middle'], ...(det < 0 ? { mirror: true } : {}) });
        continue;
      }
      if (loop.kind === 'circle') {
        const e = loop.ents[0] as Extract<Ent, { t: 'circle' }>;
        const [u, v] = this.toPlane(frame, e.c[0], e.c[1], xP, yP);
        const pid = P(u, v); ec += 1; const eid = `e${ec}`;
        ents.push({ type: 'circle', id: eid, c: pid, r: r9(e.r.v) });
        K('diameter', [eid], 2 * e.r.v, `2*(${e.r.t})`);
        posCons(pid, u, v);
        info.push({ kind: 'circle', eid, a: e.c, b: e.r });
        continue;
      }
      if (loop.kind === 'ellipse') {
        const e = loop.ents[0] as Extract<Ent, { t: 'ellipse' }>;
        const [u, v] = this.toPlane(frame, e.c[0], e.c[1], xP, yP);
        // Always place the ellipse's axis vertex `p` along sketch +u (angle 0) so its seam aligns with `circle`
        // sections in a loft (preventing a 90-degree twist / hourglass pinch when lofting circle <-> ellipse).
        const [ua, va] = this.toPlane(frame, add(e.c[0], e.a), e.c[1], xP, yP);
        const aOnU = Math.abs(ua.v - u.v) >= Math.abs(va.v - v.v);
        const uSemi = aOnU ? e.a : e.b;
        const vSemi = aOnU ? e.b : e.a;
        const cid = P(u, v);
        const pid = P(add(u, uSemi), v);
        ec += 1; const eid = `e${ec}`;
        ents.push({ type: 'ellipse', id: eid, c: cid, p: pid, r: r9(vSemi.v) });
        kc += 1; cons.push({ id: `k${kc}`, type: 'horizontal', refs: [cid, pid] });
        K('distance', [cid, pid], uSemi.v, uSemi.t);
        K('radius', [eid], vSemi.v, vSemi.t);
        posCons(cid, u, v);
        info.push({ kind: 'ellipse', eid, a: e.c, b: e.a });
        continue;
      }
      if (loop.kind === 'rect' && loop.corners) {
        const corners = loop.corners.map((c) => this.toPlane(frame, c[0], c[1], xP, yP));
        const ids = corners.map(([u, v]) => P(u, v));
        const eids: string[] = [];
        for (let i = 0; i < 4; i++) {
          ec += 1; const eid = `e${ec}`;
          ents.push({ type: 'line', id: eid, p1: ids[i], p2: ids[(i + 1) % 4] });
          eids.push(eid);
          const e = loop.ents[i] as Extract<Ent, { t: 'line' }>;
          info.push({ kind: 'line', eid, a: e.a, b: e.b });
        }
        for (let i = 0; i < 4; i++) {
          const du = Math.abs(corners[(i + 1) % 4][0].v - corners[i][0].v), dv = Math.abs(corners[(i + 1) % 4][1].v - corners[i][1].v);
          if (du < 1e-9 || dv < 1e-9) { kc += 1; cons.push({ id: `k${kc}`, type: du < 1e-9 ? 'vertical' : 'horizontal', refs: [eids[i]] }); }
        }
        for (const i of [0, 2]) posCons(ids[i], corners[i][0], corners[i][1]);
        continue;
      }
      const idmap = new Map<string, string>();
      const ptId = (p: P2): string => {
        const [u, v] = this.toPlane(frame, p[0], p[1], xP, yP);
        const key = `${Math.round(u.v * 1e6)},${Math.round(v.v * 1e6)}`;
        let id2 = idmap.get(key);
        if (!id2) { id2 = P(u, v); idmap.set(key, id2); }
        return id2;
      };
      for (const e of loop.ents) {
        ec += 1; const eid = `e${ec}`;
        if (e.t === 'line') { ents.push({ type: 'line', id: eid, p1: ptId(e.a), p2: ptId(e.b) }); info.push({ kind: 'line', eid, a: e.a, b: e.b }); }
        else if (e.t === 'arc') {
          const det = dot(xP, frame.x) * dot(yP, frame.y) - dot(xP, frame.y) * dot(yP, frame.x);
          const [p1, p2] = det > 0 ? [ptId(e.a), ptId(e.b)] : [ptId(e.b), ptId(e.a)];
          ents.push({ type: 'arc', id: eid, c: ptId(e.c), p1, p2 });
          info.push({ kind: 'arc', eid, a: e.a, b: e.b });
        } else if (e.t === 'spline') {
          // the end points are shared with the neighbours; the points between are its own
          const own = (p: P2): string => { const [u, v] = this.toPlane(frame, p[0], p[1], xP, yP); return P(u, v); };
          const cps = e.cv ?? e.pts;
          const ids = cps.map((p, i) => (!e.closed && (i === 0 || i === cps.length - 1) ? ptId(p) : own(p)));
          ents.push(e.cv ? { type: 'cvspline', id: eid, pts: ids, degree: 3, knots: e.knots } : { type: 'spline', id: eid, pts: ids, ...(e.closed ? { closed: true } : {}) });
          const on = splineMid(e);
          info.push({ kind: 'spline', eid, a: on, b: on });
        }
      }
    }
    if (opts.axis) {
      const [u0, v0] = this.toPlane(frame, C(0), C(0), xP, yP), [u1, v1] = this.toPlane(frame, C(0), C(1), xP, yP);
      pts.push({ id: 'pa', x: r9(u0.v), y: r9(v0.v) }, { id: 'pb', x: r9(u1.v), y: r9(v1.v) });
      ents.push({ type: 'line', id: 'eax', p1: 'pa', p2: 'pb', construction: true });
    }
    for (const ep of opts.extraPts ?? []) {
      const [u, v] = this.toPlane(frame, ep[0], ep[1], xP, yP);
      const pid = P(u, v); ec += 1;
      ents.push({ type: 'point', id: `e${ec}`, p: pid });
      posCons(pid, u, v);
    }
    this.feats.push({ type: 'sketch', id, plane: ref, points: pts, entities: ents, constraints: cons });
    return { id, info };
  }

  // ---- solids ------------------------------------------------------------------------------------------------------------------------
  private aabb(s: Solid, f: Frame): [number[], number[]] {
    const zlo = s.both ? -s.h.v / 2 : 0, zhi = s.both ? s.h.v / 2 : s.h.v;
    const pts: Array<[number, number]> = [];
    const tx = s.profile.loops[0]?.text;
    // lettering is laid out by the kernel: its box is estimated from the letter count (about 0.7 cap heights a letter)
    if (tx) { const w = (Math.max(1, tx.s.length) * 0.7 * tx.h.v) / 2, hh = tx.h.v / 2; pts.push([-w, -hh], [w, hh]); }
    for (const e of s.profile.loops[0]?.ents ?? []) {
      if (e.t === 'circle') { const r = e.r.v; for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) pts.push([e.c[0].v + dx, e.c[1].v + dy]); }
      else if (e.t === 'ellipse') { for (const [dx, dy] of [[e.a.v, 0], [-e.a.v, 0], [0, e.b.v], [0, -e.b.v]]) pts.push([e.c[0].v + dx, e.c[1].v + dy]); }
      else if (e.t === 'spline') { for (const p of [...e.pts, ...(e.cv ?? [])]) pts.push([p[0].v, p[1].v]); }
      else { pts.push([e.a[0].v, e.a[1].v], [e.b[0].v, e.b[1].v]); if (e.t === 'arc') pts.push([e.c[0].v, e.c[1].v]); }
    }
    const lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18];
    for (const [a, b] of pts) for (const z of [zlo, zhi]) for (let i = 0; i < 3; i++) {
      const w = f.x[i] * a + f.y[i] * b + f.z[i] * z + f.o[i].v;
      lo[i] = Math.min(lo[i], w); hi[i] = Math.max(hi[i], w);
    }
    return [lo, hi];
  }

  /** `named`: the lump this makes gets a name that a later `combine` refers to. `target`: the name of the body an add or cut acts on alone
   *  (without it the kernel joins the shape to, or cuts it from, every body it meets; Sand3D joins or cuts one shape) */
  emit(s: Solid, op: 'add' | 'cut' | 'newBody', named = false, target?: string): void {
    if (s.fid) return;
    if (named) s.bodyName = `${s.name || 'Body'} #${++this.bodySeq}`;
    try { this.emitShape(s, op, target); } catch (e) { if (!s.fid) s.bodyName = undefined; throw e; }   // a shape that could not be made has no body to name
  }
  private emitShape(s: Solid, op: 'add' | 'cut' | 'newBody', target?: string): void {
    const nm: Json = { ...(s.bodyName ? { body: s.bodyName } : {}), ...(target && op !== 'newBody' && s.kind !== 'poly' ? { target: { body: target } } : {}) };
    const f = solidFrame(s);
    if (s.kind === 'sphere') {
      const cen = f.point(0, 0, div(s.d, C(2)));
      s.fid = this.fid(); this.names[s.fid] = s.name || 'Sphere';
      this.feats.push({ type: 'sphere', id: s.fid, name: s.name || 'Sphere', op, ...nm, center: cen.map((c) => r9(c.v)), radius: r9(s.d.v / 2) });
      const r = s.d.v / 2, cw = [0, 1, 2].map((i) => f.o[i].v + f.z[i] * r);
      s.bb = [cw.map((c) => c - r), cw.map((c) => c + r)]; s.info = [];
      return;
    }
    if (s.kind === 'revolve') return this.emitRevolve(s, op, f, nm);
    if (s.kind === 'loft') return this.emitLoft(s, op, f, nm);
    if (s.kind === 'wire') return this.emitWire(s, op, f, nm);
    if (s.kind === 'poly') return this.emitPoly(s, op, f, nm);
    if (s.kind === 'frame') return this.emitFrame(s, op, f, nm);
    const sk = this.sketch(f, s.profile.loops);
    s.fid = this.fid(); this.names[s.fid] = s.name || 'Body';
    const ex: Json = { type: 'extrude', id: s.fid, name: s.name || 'Body', op, ...nm, sketch: sk.id, end: s.both ? 'mid' : 'blind', depth: '=' + s.h.t };
    if (s.taper && s.taper.v) { if (s.taper.v < 0) { ex.draft = `=-(${s.taper.t})`; ex.draftOut = true; } else ex.draft = '=' + s.taper.t; }
    if (op === 'cut') ex.flip = true;
    this.feats.push(ex);
    if (s.knurl) {
      if (op !== 'add' && op !== 'newBody') throw new Skip('a knurled grip that is cut from a body');
      if (s.both || Math.abs(f.z[0]) > 1e-9 || Math.abs(f.z[1]) > 1e-9 || f.z[2] < 1 - 1e-9) throw new Skip('a knurled grip that does not stand along +z (the kernel\'s knurl band is cut on the axis x, y or z of the world: turn it by hand)');
      const loop = s.profile.loops[0].ents[0] as { t: string; c: P2; r: N };
      const kid = this.fid(); this.names[kid] = (s.name || 'Knurl') + ' knurl';
      this.feats.push({ type: 'knurlBand', id: kid, name: this.names[kid], axis: 'z', center: [r9(f.o[0].v + loop.c[0].v), r9(f.o[1].v + loop.c[1].v)], radius: r9(loop.r.v), from: r9(f.o[2].v), to: r9(f.o[2].v + s.h.v), pattern: 'diamond', count: s.knurl.count, depth: r9(s.knurl.depth), angle: 90, helixAngle: s.knurl.helix });
    }
    if (s.thread) {
      if (op !== 'add' && op !== 'newBody') throw new Skip('a threaded rod that is cut from a body');
      const wall = sk.info.find((i) => i.kind === 'circle');
      if (!wall) throw new Skip('a threaded rod without a round wall');
      const tid = this.fid(); this.names[tid] = (s.name || 'Thread') + ' thread';
      this.feats.push({ type: 'thread', id: tid, name: this.names[tid], face: `${s.fid}.S.${wall.eid}`, standard: s.thread.standard, size: s.thread.size, length: r9(s.thread.length), hand: s.thread.hand, start: 'bottom', modeled: true });
    }
    s.info = sk.info;
    s.bb = this.aabb(s, f);
  }

  /** the import feature that shapes of flat faces are being added to: shapes of one colour that follow each other share one feature */
  private polyOpen: { feat: Json; key: string; solids: Array<{ name: string; mesh: Mesh }> } | null = null;
  /** a shape of flat faces: its solids written as STEP text in the world, read by the kernel as bodies (never joined to or cut from what is there) */
  private emitPoly(s: Solid, op: 'add' | 'cut' | 'newBody', f: Frame, nm: Json = {}): void {
    if (op === 'cut') throw new Skip('a cut with a faceted shape outside a body it was cut from');
    const o = f.o.map((c) => c.v);
    const world = (m: Mesh): Mesh => ({ v: m.v.map((p) => [0, 1, 2].map((i) => o[i] + f.x[i] * p[0] + f.y[i] * p[1] + f.z[i] * p[2]) as V3), f: m.f });
    const ms = (s.mesh ?? []).map(world);
    if (!ms.length) throw new Skip('a faceted shape with nothing in it');
    const key = `${s.color ?? ''}|${s.finish ?? ''}|${s.look ? JSON.stringify(s.look) : ''}`, name = s.name || 'Body';
    const open = this.polyOpen;
    if (!s.bodyName && open && open.key === key && this.feats[this.feats.length - 1] === open.feat && open.solids.length + ms.length <= 400) {
      open.solids.push(...ms.map((mesh) => ({ name, mesh })));
      s.fid = open.feat.id as string;
    } else {
      s.fid = this.fid(); this.names[s.fid] = name;
      const solids = ms.map((mesh) => ({ name, mesh }));
      const feat: Json = { type: 'importStep', id: s.fid, name, ...nm };
      // the text is written when the part is read (more solids may still join this feature)
      let text = '', count = -1;
      Object.defineProperty(feat, 'step', { enumerable: true, get: () => { if (count !== solids.length) { text = stepOf(solids); count = solids.length; } return text; } });
      this.feats.push(feat);
      this.polyOpen = s.bodyName ? null : { feat, key, solids };
    }
    const lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18];
    for (const m of ms) for (const p of m.v) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
    s.bb = [lo, hi]; s.info = [];
  }

  /** a round wire along a path of points: a circle swept along a 3D spline (a line for two points); the spline leaves its first point along the chord to the second */
  /** a wire round a closed path of straight pieces with rounded corners (a ring, Sand3D rounds every corner, the closing one too): the kernel
   *  sweeps open paths only, so it is two open wires, each from the middle of a straight piece to the middle of another, joined */
  private emitRing(s: Solid, op: 'add' | 'cut' | 'newBody', f: Frame, nm: Json): void {
    const P = (s.path ?? []).slice(0, -1), n = P.length, r = s.filletR!;
    const at = (i: number): number[] => P[((i % n) + n) % n];
    // how far the rounding of corner i reaches along its two pieces
    const cut = (i: number): number => {
      const a = at(i - 1), b = at(i), c = at(i + 1), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - b[k]);
      const cs = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (Math.hypot(...u) * Math.hypot(...w));
      return r * Math.tan(Math.acos(Math.max(-1, Math.min(1, cs))) / 2);
    };
    // the middle of the straight part of the piece from corner i to corner i + 1
    const mid = (i: number): [number, number, number] => {
      const a = at(i), b = at(i + 1), L = Math.hypot(...b.map((v, k) => v - a[k])), t = (cut(i) + (L - cut(i) - cut(i + 1)) / 2) / L;
      return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t) as [number, number, number];
    };
    const j = Math.floor(n / 2), s0 = mid(0), q = mid(j);
    const half = (pts: Array<[number, number, number]>): Solid => ({ ...s, path: pts, fid: undefined, bodyName: undefined, bb: undefined, info: undefined });
    const A = half([s0, ...P.slice(1, j + 1), q]), B = half([q, ...P.slice(j + 1), P[0], s0]);
    let nm1 = nm;
    if (op === 'newBody' && !nm.body) { s.bodyName = `${s.name || 'Wire'} #${++this.bodySeq}`; nm1 = { ...nm, body: s.bodyName }; }
    this.emitWire(A, op, f, nm1);
    const { body, ...rest } = nm1;
    this.emitWire(B, op === 'newBody' ? 'add' : op, f, op === 'newBody' ? { ...rest, target: { body } } : rest);
    s.fid = A.fid; s.info = [];
    s.bb = [[0, 1, 2].map((i) => Math.min(A.bb![0][i], B.bb![0][i])), [0, 1, 2].map((i) => Math.max(A.bb![1][i], B.bb![1][i]))];
  }
  private emitWire(s: Solid, op: 'add' | 'cut' | 'newBody', f: Frame, nm: Json = {}): void {
    const P = s.path ?? [];
    const PE = s.pathEnts;
    if ((!PE?.length && P.length < 2) || (!s.sweep && !(s.d.v > 0))) throw new Skip('a wire with fewer than two points or no thickness');
    if (!PE?.length && s.straight && s.filletR && P.length >= 4 && Math.hypot(...P[0].map((c, k) => c - P[P.length - 1][k])) < 1e-9 * Math.max(1, ...P.flat().map(Math.abs))) return this.emitRing(s, op, f, nm);
    const ptW = (p: [number, number, number]): number[] => f.point(C(p[0]), C(p[1]), C(p[2])).map((c) => c.v);
    const W = PE?.length ? [] as number[][] : P.map(ptW);
    let pStart: number[], dir: number[];
    if (PE?.length) {
      const e0 = PE[0];
      if (e0.t === 'line') {
        const a = ptW(e0.a), b = ptW(e0.b);
        pStart = a; dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      } else if (e0.t === 'arc') {
        const a = ptW(e0.a), b = ptW(e0.b), c = ptW(e0.c);
        pStart = a;
        // tangent at `a` along the minor arc towards `b`: project (b - a) perpendicular to radial (a - c)
        const ra = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const r2 = ra[0] * ra[0] + ra[1] * ra[1] + ra[2] * ra[2];
        const k = r2 > 1e-18 ? (ab[0] * ra[0] + ab[1] * ra[1] + ab[2] * ra[2]) / r2 : 0;
        dir = [ab[0] - k * ra[0], ab[1] - k * ra[1], ab[2] - k * ra[2]];
      } else {
        const a = ptW(e0.pts[0]), b = ptW(e0.pts[1]);
        pStart = a; dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      }
      for (const e of PE) {
        if (e.t === 'line') W.push(ptW(e.a), ptW(e.b));
        else if (e.t === 'arc') W.push(ptW(e.a), ptW(e.b), ptW(e.c));
        else for (const q of e.pts) W.push(ptW(q));
      }
    } else {
      pStart = W[0];
      dir = [W[1][0] - W[0][0], W[1][1] - W[0][1], W[1][2] - W[0][2]];
    }
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    if (len < 1e-9) throw new Skip('a wire whose first two points are the same');
    // a wire along an arc leaves its first point along the arc's true tangent (carried from the interpreter), not along the chord to the second sample
    const toWorld = (t: [number, number, number] | undefined): number[] | undefined => {
      if (!t) return undefined;
      const w = [0, 1, 2].map((i) => f.x[i] * t[0] + f.y[i] * t[1] + f.z[i] * t[2]), l = Math.hypot(w[0], w[1], w[2]);
      return l > 1e-9 ? w.map((c) => c / l) : undefined;
    };
    const t0 = !s.straight ? toWorld(s.tan?.[0]) : undefined, t1 = !s.straight ? toWorld(s.tan?.[1]) : undefined;
    const u = t0 ?? dir.map((c) => c / len);
    const [xd, yd] = ((): [number[], number[]] => {
      const t = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const x = cross(t as [number, number, number], u as [number, number, number]), xl = Math.hypot(x[0], x[1], x[2]);
      const xn = x.map((c) => c / xl);
      return [xn, cross(u as [number, number, number], xn as [number, number, number])];
    })();
    const tid = this.fid(), wid = this.fid();
    const R = (v: number): number => Math.round(v * 1e6) / 1e6;
    let sid: string;
    let reach = s.d.v / 2;
    if (s.sweep) {
      // the section sits at the path start with its x along the shortest turn of +x to the path direction (what Sand3D does), its y = direction x x
      const zc = u, c = zc[2], k = cross([0, 0, 1], zc as [number, number, number]), sn = Math.hypot(k[0], k[1], k[2]);
      let xa: number[] = [1, 0, 0];
      if (sn > 1e-9) { const kk = k.map((v) => v / sn); const kx = cross(kk as [number, number, number], [1, 0, 0]); xa = [0, 1, 2].map((i) => (i === 0 ? c : 0) + kx[i] * sn + kk[i] * kk[0] * (1 - c)); }
      const ya = cross(zc as [number, number, number], xa as [number, number, number]);
      sid = this.sketch(new Frame(pStart, zc, ya), s.profile.loops).id;
      reach = 0;
      for (const lp of s.profile.loops) for (const en of lp.ents) {
        if (en.t === 'circle') reach = Math.max(reach, Math.hypot(en.c[0].v, en.c[1].v) + en.r.v);
        else if (en.t === 'ellipse') reach = Math.max(reach, Math.hypot(en.c[0].v, en.c[1].v) + Math.max(en.a.v, en.b.v));
        else if (en.t === 'line') reach = Math.max(reach, Math.hypot(en.a[0].v, en.a[1].v), Math.hypot(en.b[0].v, en.b[1].v));
        else if (en.t === 'spline') for (const q of en.pts) reach = Math.max(reach, Math.hypot(q[0].v, q[1].v));
        else if (en.t === 'arc') reach = Math.max(reach, Math.hypot(en.c[0].v, en.c[1].v) + Math.hypot(en.a[0].v - en.c[0].v, en.a[1].v - en.c[1].v));   // (a turn of it can reach no farther than its circle)
        else reach = Math.max(reach, 1e6);
      }
    } else {
      const pid = this.fid(); sid = this.fid();
      this.feats.push(
        { type: 'plane', id: pid, mode: 'frame', origin: pStart.map(R), xDir: xd.map(r9), yDir: yd.map(r9), visible: false },
        { type: 'sketch', id: sid, plane: { kind: 'feature', id: pid }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'c', r: r9(s.d.v / 2) }], constraints: [{ id: 'k1', type: 'diameter', refs: ['e1'], value: r9(s.d.v), expr: '=' + s.d.t }] },
      );
    }
    const pts: Json[] = PE?.length ? [] : W.map((p, i) => ({ id: `q${i}`, x: R(p[0]), y: R(p[1]), z: R(p[2]) }));
    const ents: Json[] = [], cons: Json[] = [];
    if (PE?.length) {
      let np = 0, ne = 0, prevId: string | null = null, prevPt: number[] | null = null;
      const addPt = (p: number[], reusePrev = false): string => {
        if (reusePrev && prevId && prevPt && Math.hypot(p[0] - prevPt[0], p[1] - prevPt[1], p[2] - prevPt[2]) < 1e-6) return prevId;
        const id = `q${np++}`;
        pts.push({ id, x: R(p[0]), y: R(p[1]), z: R(p[2]) });
        return id;
      };
      for (const e of PE) {
        if (e.t === 'line') {
          const a = ptW(e.a), b = ptW(e.b);
          const p1 = addPt(a, true), p2 = addPt(b, false);
          ents.push({ type: 'line', id: `e${++ne}`, p1, p2 });
          prevId = p2; prevPt = b;
        } else if (e.t === 'arc') {
          const a = ptW(e.a), b = ptW(e.b), c = ptW(e.c);
          const p1 = addPt(a, true), pc = addPt(c, false), p2 = addPt(b, false);
          ents.push({ type: 'arc', id: `e${++ne}`, c: pc, p1, p2 });
          prevId = p2; prevPt = b;
        } else {
          const wpts = e.pts.map(ptW);
          const ids = wpts.map((q, k) => addPt(q, k === 0));
          ents.push({ type: 'spline', id: `e${++ne}`, pts: ids });
          prevId = ids[ids.length - 1]; prevPt = wpts[wpts.length - 1];
        }
      }
    }
    else if (W.length === 2) ents.push({ type: 'line', id: 'e1', p1: 'q0', p2: 'q1' });
    else if (s.straight && s.filletR) {
      // lines cut back at each corner by r tan(turn / 2), a tangent arc between the two cut points about the centre r from them (towards the inside of the corner)
      const r = s.filletR, n = W.length, pts2: Json[] = [], ents2: Json[] = [];
      const dirs = W.slice(1).map((p, i) => { const d = p.map((c, k) => c - W[i][k]); const l = Math.hypot(d[0], d[1], d[2]); return d.map((c) => c / l); });
      const cut: number[] = W.map(() => 0);
      for (let i = 1; i + 1 < n; i++) {
        const u = dirs[i - 1], v = dirs[i], dt = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])), ang = Math.acos(dt);
        if (ang > Math.PI - 1e-6) throw new Skip('a wire whose path turns back on itself');
        cut[i] = ang < 1e-6 ? 0 : r * Math.tan(ang / 2);
      }
      for (let i = 0; i + 1 < n; i++) {
        const len = Math.hypot(W[i + 1][0] - W[i][0], W[i + 1][1] - W[i][1], W[i + 1][2] - W[i][2]);
        if (cut[i] + cut[i + 1] > len * (1 - 1e-9)) throw new Skip(`wire(fillet=${R(r)}): the corners at points ${i + 1} and ${i + 2} need more of the ${R(len)} long piece between them than it has (a smaller radius fits)`);
      }
      const pid = (k: number): string => `q${k}`;
      let np = 0; const addPt = (p: number[]): string => { const id = pid(np++); pts2.push({ id, x: R(p[0]), y: R(p[1]), z: R(p[2]) }); return id; };
      let prev = addPt(W[0]), ne = 0;
      for (let i = 1; i + 1 < n; i++) {
        const u = dirs[i - 1], v = dirs[i];
        if (cut[i] === 0) continue;
        const a0 = [0, 1, 2].map((k) => W[i][k] - u[k] * cut[i]), a1 = [0, 1, 2].map((k) => W[i][k] + v[k] * cut[i]);
        const dv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], w2 = v.map((c, k) => c - dv * u[k]), lw = Math.hypot(w2[0], w2[1], w2[2]), cen = [0, 1, 2].map((k) => a0[k] + (w2[k] / lw) * r);   // the centre is r from the cut point, square to the incoming line, towards the outgoing one
        const p0 = addPt(a0); ents2.push({ type: 'line', id: `e${++ne}`, p1: prev, p2: p0 });
        const c = addPt(cen), p1 = addPt(a1);
        ents2.push({ type: 'arc', id: `e${++ne}`, c, p1: p0, p2: p1 });
        prev = p1;
      }
      const last = addPt(W[n - 1]); ents2.push({ type: 'line', id: `e${++ne}`, p1: prev, p2: last });
      pts.length = 0; pts.push(...pts2); ents.push(...ents2);
    }
    else if (s.straight) for (let i = 1; i < W.length; i++) ents.push({ type: 'line', id: `e${i}`, p1: `q${i - 1}`, p2: `q${i}` });
    else {
      ents.push({ type: 'spline', id: 'e1', pts: W.map((_, i) => `q${i}`) });
      pts.push({ id: 't', x: R(W[0][0] - u[0]), y: R(W[0][1] - u[1]), z: R(W[0][2] - u[2]) });
      ents.push({ type: 'line', id: 'e2', p1: 'q0', p2: 't', construction: true });
      cons.push({ type: 'tangent', id: 'k1', refs: ['e1', 'e2'] });
      if (t1 && W.length > 2) {
        // the end tangent: a construction line from the last point back along it (the spline leaves its last point along last - t2)
        const L = W[W.length - 1];
        pts.push({ id: 't2', x: R(L[0] - t1[0]), y: R(L[1] - t1[1]), z: R(L[2] - t1[2]) });
        ents.push({ type: 'line', id: 'e3', p1: `q${W.length - 1}`, p2: 't2', construction: true });
        cons.push({ type: 'tangent', id: 'k2', refs: ['e1', 'e3'] });
      }
    }
    this.feats.push({ type: 'sketch3d', id: tid, points: pts, entities: ents, constraints: cons });
    s.fid = wid; this.names[wid] = s.name || 'Wire';
    this.feats.push({ type: 'sweep', id: wid, name: s.name || (s.sweep ? 'Sweep' : 'Wire'), op, ...nm, sketch: sid, path: { kind: 'sketch', id: tid } });
    const r = reach;
    s.bb = [[0, 1, 2].map((i) => Math.min(...W.map((p) => p[i])) - r), [0, 1, 2].map((i) => Math.max(...W.map((p) => p[i])) + r)];
    s.info = [];
  }

  /** a structural frame (weldment): straight segments in world coordinates with a standard section profile and mitred/butted/tee joints */
  private emitFrame(s: Solid, _op: 'add' | 'cut' | 'newBody', f: Frame, _nm: Json = {}): void {
    const spec = s.frameSpec;
    if (!spec || !spec.lines.length) throw new Skip('a frame with no segments');
    const W = spec.lines.map(([p0, p1]) => [
      f.point(C(p0[0]), C(p0[1]), C(p0[2])).map((c) => r9(c.v)),
      f.point(C(p1[0]), C(p1[1]), C(p1[2])).map((c) => r9(c.v)),
    ]);
    s.fid = this.fid(); this.names[s.fid] = s.name || 'Frame';
    const feat: Json = {
      type: 'frame',
      id: s.fid,
      name: s.name || 'Frame',
      lines: W,
      profile: spec.profile,
      ...(spec.corner ? { corner: spec.corner } : {}),
      ...(spec.members?.length ? { members: spec.members } : {}),
      ...(spec.joints?.length ? { joints: spec.joints } : {}),
      ...(spec.hardware ? { hardware: spec.hardware } : {}),
    };
    this.feats.push(feat);
    const pts = W.flat();
    const prof = spec.profile;
    const pad = Math.max(Number(prof.w) || 0, Number(prof.h) || 0, Number(prof.d) || 0, Number(prof.s) || 0) / 2;
    s.bb = [[0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i])) - pad), [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])) + pad)];
    s.info = [];
  }

  private emitLoft(s: Solid, op: 'add' | 'cut' | 'newBody', f: Frame, nm: Json = {}): void {
    const secs = s.sections ?? [];
    if (secs.length < 2) throw new Skip('a loft through fewer than two outlines');
    const ids: string[] = [], pts: number[][] = [];
    secs.forEach((sec, k) => { if (sec.point && k !== 0 && k !== secs.length - 1) throw new Skip('a loft through a section of no size between its ends'); });
    if (secs.every((sec) => sec.point)) throw new Skip('a loft whose sections all have no size');
    for (const sec of secs) {
      const sf = compose(f, solidFrame(sec));
      if (sec.point) { ids.push(this.sketch(sf, [], { extraPts: [[C(0), C(0)]] }).id); pts.push(sf.o.map((c) => c.v)); continue; }
      const lp = sec.profile.loops;
      const closedSpline = lp.length === 1 && lp[0].ents.length === 1 && lp[0].ents[0].t === 'spline' && !!lp[0].ents[0].closed;
      if (lp.length !== 1 || !(lp[0].kind === 'rect' || lp[0].kind === 'circle' || lp[0].kind === 'ellipse' || lp[0].kind === 'slot' || closedSpline || (lp[0].kind === 'poly' && lp[0].ents.every((en) => en.t === 'line' || en.t === 'arc' || (en.t === 'spline' && !en.closed))))) throw new Skip('a loft through an outline that is not a rectangle, circle, ellipse, superellipse or polygon');
      ids.push(this.sketch(sf, lp).id);
      const e = lp[0].ents;
      const q: Array<[number, number]> = [];
      for (const en of e) {
        if (en.t === 'circle') q.push([en.c[0].v + en.r.v, en.c[1].v + en.r.v], [en.c[0].v - en.r.v, en.c[1].v - en.r.v]);
        else if (en.t === 'ellipse') q.push([en.c[0].v + en.a.v, en.c[1].v + en.b.v], [en.c[0].v - en.a.v, en.c[1].v - en.b.v]);
        else if (en.t === 'line') q.push([en.a[0].v, en.a[1].v], [en.b[0].v, en.b[1].v]);
        else if (en.t === 'arc') {
          const r = Math.hypot(en.a[0].v - en.c[0].v, en.a[1].v - en.c[1].v);
          q.push([en.a[0].v, en.a[1].v], [en.b[0].v, en.b[1].v], [en.c[0].v + r, en.c[1].v + r], [en.c[0].v - r, en.c[1].v - r]);
        }
        else if (en.t === 'spline') for (const p of en.pts) q.push([p[0].v, p[1].v]);
      }
      for (const [x, y] of q) pts.push([0, 1, 2].map((i) => sf.o[i].v + sf.x[i] * x + sf.y[i] * y));
    }
    s.fid = this.fid(); this.names[s.fid] = s.name || 'Loft';
    this.feats.push({ type: 'loft', id: s.fid, name: s.name || 'Loft', op, ...nm, sketches: ids });
    this.loftEdges(s, f);
    s.bb = [[0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])))];
    s.info = [];
  }

  /** the rims of a loft's end caps and (through polygons) the edges along it, by the names the kernel gives the faces: `C0` / `C1` the caps, `S.e<k>` the side
   *  over the k-th line of the outline, `S.e1~1` and `S.e1~2` the two halves of a smooth side. Only when every section is of one kind (else the names are not known). */
  private loftEdges(s: Solid, f: Frame): void {
    const secs = s.sections ?? [], real = secs.filter((x) => !x.point);
    const linesOf = (x: Solid): number => { const l = x.profile.loops[0]; return l && l.ents.every((e) => e.t === 'line') ? l.ents.length : 0; };
    const n = linesOf(real[0]);
    if (!real.every((x) => linesOf(x) === n)) return;
    const world = (sec: Solid, p: [number, number]): number[] => { const sf = compose(f, solidFrame(sec)); return [0, 1, 2].map((i) => r9(sf.o[i].v + sf.x[i] * p[0] + sf.y[i] * p[1])); };
    s.caps = [];
    for (const [sec, face] of [[secs[0], 'C0'], [secs[secs.length - 1], 'C1']] as const) {
      if (sec.point) continue;
      const ents = sec.profile.loops[0].ents;
      if (n) { s.caps.push({ face, picks: ents.map((e, k) => { const l = e as Extract<Ent, { t: 'line' }>; return { side: `S.e${k + 1}`, at: world(sec, [(l.a[0].v + l.b[0].v) / 2, (l.a[1].v + l.b[1].v) / 2]) }; }) }); continue; }
      const e = ents[0];
      const two: Array<[number, number]> = e.t === 'circle' ? [[e.c[0].v, e.c[1].v + e.r.v], [e.c[0].v, e.c[1].v - e.r.v]] : e.t === 'ellipse' ? [[e.c[0].v, e.c[1].v + e.b.v], [e.c[0].v, e.c[1].v - e.b.v]]
        : e.t === 'spline' ? [e.pts[Math.floor(e.pts.length / 4)], e.pts[Math.floor((3 * e.pts.length) / 4)]].map((p): [number, number] => [p[0].v, p[1].v]) : [];
      if (two.length === 2) s.caps.push({ face, picks: [{ side: 'S.e1~1', at: world(sec, two[0]) }, { side: 'S.e1~2', at: world(sec, two[1]) }] });
    }
    if (n && !secs[0].point) s.seams = secs[0].profile.loops[0].ents.map((e, k) => { const l = e as Extract<Ent, { t: 'line' }>; return { sides: [`S.e${k + 1}`, `S.e${((k + 1) % n) + 1}`] as [string, string], at: world(secs[0], [l.b[0].v, l.b[1].v]) }; });
  }

  private emitRevolve(s: Solid, op: 'add' | 'cut' | 'newBody', f: Frame, nm: Json = {}): void {
    if (s.profile.loops.length !== 1) throw new Skip('a revolved shape of more than one outline');
    let fy = f.y;
    if (s.revolveSpin) {
      const th = (s.revolveSpin * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th);
      fy = [0, 1, 2].map((i) => -f.x[i] * sn + f.y[i] * c) as V3;
    }
    const G = new Frame(f.o, [-fy[0], -fy[1], -fy[2]], f.z);
    const sk = this.sketch(G, s.profile.loops, { axis: true });
    s.fid = this.fid(); this.names[s.fid] = s.name || 'Body';
    this.feats.push({ type: 'revolve', id: s.fid, name: s.name || 'Body', op, ...nm, sketch: sk.id, axis: 'eax', angle: '=' + s.angle.t });
    const qs: Array<[number, number]> = [];
    for (const e of s.profile.loops[0].ents) {
      if (e.t === 'circle') qs.push([e.c[0].v + e.r.v, e.c[1].v + e.r.v], [e.c[0].v - e.r.v, e.c[1].v - e.r.v]);   // a circle counts by its extent (a circle-only profile used to give an empty box)
      else if (e.t === 'ellipse') qs.push([e.c[0].v + e.a.v, e.c[1].v + e.b.v], [e.c[0].v - e.a.v, e.c[1].v - e.b.v]);
      else if (e.t === 'spline') for (const p of [...e.pts, ...(e.cv ?? [])]) qs.push([p[0].v, p[1].v]);
      else qs.push([e.a[0].v, e.a[1].v], [e.b[0].v, e.b[1].v]);
    }
    const rmax = Math.max(...qs.map((q) => Math.abs(q[0])));
    const zl = Math.min(...qs.map((q) => q[1])), zh = Math.max(...qs.map((q) => q[1]));
    const pts: number[][] = [];
    for (const x of [-rmax, rmax]) for (const y of [-rmax, rmax]) for (const z of [zl, zh]) pts.push([0, 1, 2].map((i) => f.o[i].v + f.x[i] * x + f.y[i] * y + f.z[i] * z));
    s.bb = [[0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])))];
    s.info = sk.info;
  }

  /** the box of a straight (extruded) shape along its own axes, or of a ball: centre, axes and half sizes in the world; null for other kinds */
  private obb(s: Solid): { c: number[]; ax: number[][]; h: number[] } | null {
    const f = solidFrame(s);
    if (s.kind === 'sphere') { const r = s.d.v / 2; return { c: [0, 1, 2].map((i) => f.o[i].v + f.z[i] * r), ax: [f.x, f.y, f.z], h: [r, r, r] }; }
    if (s.kind !== 'extrude' || !s.profile.loops.length || s.profile.loops[0].text) return null;
    const [lo, hi] = this.aabb(s, new Frame([0, 0, 0]));
    if (lo.some((v, i) => !(v <= hi[i]))) return null;
    const m = lo.map((v, i) => (v + hi[i]) / 2);
    return { c: [0, 1, 2].map((i) => f.o[i].v + f.x[i] * m[0] + f.y[i] * m[1] + f.z[i] * m[2]), ax: [f.x, f.y, f.z], h: lo.map((v, i) => (hi[i] - v) / 2) };
  }
  /** whether two shapes can share any volume, from their boxes along their own axes (separating axes): false when they surely miss each other
   *  or only touch; true when they may meet, or when the importer cannot tell (a kind other than a straight shape or a ball) */
  mayOverlap(a: Solid, b: Solid): boolean {
    const A = this.obb(a), B = this.obb(b);
    if (!A || !B) return true;
    const d = [0, 1, 2].map((i) => B.c[i] - A.c[i]);
    const axes: number[][] = [...A.ax, ...B.ax];
    for (const u of A.ax) for (const v of B.ax) { const w = cross(u as V3, v as V3); if (Math.hypot(...w) > 1e-9) axes.push(w); }
    const tol = 1e-6 * Math.max(1, ...A.h, ...B.h);
    for (const L of axes) {
      const n = Math.hypot(L[0], L[1], L[2]), l = L.map((c) => c / n);
      const r = (o: { ax: number[][]; h: number[] }): number => o.ax.reduce((acc, u, k) => acc + o.h[k] * Math.abs(u[0] * l[0] + u[1] * l[1] + u[2] * l[2]), 0);
      if (Math.abs(d[0] * l[0] + d[1] * l[1] + d[2] * l[2]) >= r(A) + r(B) - tol) return false;
    }
    return true;
  }

  /** takes back the feature just made for `s` (a tool that turned out to miss the body it was to cut) */
  dropLast(s: Solid): void {
    const last = this.feats[this.feats.length - 1];
    if (last && last.id === s.fid) { this.feats.pop(); delete this.names[s.fid as string]; s.fid = undefined; s.bodyName = undefined; }
  }

  /** a boolean of whole bodies: `target` and `tools` are lump names (`bodyName` of the shapes that made them) */
  combine(op: 'union' | 'cut' | 'intersect', target: string, tools: string[]): void {
    this.feats.push({ type: 'combine', id: this.fid(), name: op === 'intersect' ? 'Intersect' : op === 'cut' ? 'Cut bodies' : 'Join bodies', op, target: { body: target }, tools: tools.map((t) => ({ body: t })) });
  }

  // ---- booleans, holes, pockets, bevels -----------------------------------------------------------------------------------------------
  /** whether a tool shape that has not been built misses the box (so a cut with it removes nothing) */
  misses(o: Solid, bb: [number[], number[]]): boolean {
    if (o.kind !== 'extrude' || o.fid) return false;
    const tb = this.aabb(o, solidFrame(o));
    return [0, 1, 2].some((i) => tb[0][i] >= bb[1][i] - 1e-9 || tb[1][i] <= bb[0][i] + 1e-9);
  }
  join(target: Solid, ops: Solid[]): void {
    this.emit(target, 'add');
    for (const o of ops) {
      this.emit(o, 'add');
      if (target.bb && o.bb) target.bb = [target.bb[0].map((v, i) => Math.min(v, o.bb![0][i])), target.bb[1].map((v, i) => Math.max(v, o.bb![1][i]))];
    }
  }
  cut(target: Solid, tools: Solid[]): number {
    this.emit(target, 'add');
    let missed = 0;
    for (const o of tools) {
      if (o.kind === 'extrude' && !o.fid && target.bb) {
        const tb = this.aabb(o, solidFrame(o));
        if ([0, 1, 2].some((i) => tb[0][i] >= target.bb![1][i] - 1e-9 || tb[1][i] <= target.bb![0][i] + 1e-9)) { missed += 1; continue; }   // misses the body: a cut of nothing
      }
      this.emit(o, 'cut');
    }
    return missed;
  }

  /** whether the world point lies in the material of `ob` once `ops` (the shapes joined into it, cut from it or intersected with it so far) are done:
   *  null when the importer cannot tell (a shape it cannot read, or one with cuts of its own that the point is near) */
  materialAt(ob: Solid, ops: Array<{ s: Solid; op: 'add' | 'cut' | 'intersect'; with?: Solid[] }>, p: number[]): boolean | null {
    const or = (a: boolean | null, b: boolean | null): boolean | null => (a === true || b === true ? true : a === null || b === null ? null : false);
    const and = (a: boolean | null, b: boolean | null): boolean | null => (a === false || b === false ? false : a === null || b === null ? null : true);
    let r = this.holds(ob, p);
    for (const o of ops) {
      let h = this.holds(o.s, p);
      if (o.with?.length) { h = and(h, null); if (h === false) continue; }   // a shape that is itself an intersection or has cuts of its own: only a miss is certain
      r = o.op === 'add' ? or(r, h) : o.op === 'cut' ? and(r, h === null ? null : !h) : and(r, h);
    }
    return r;
  }
  /** where Sand3D starts a hole whose frame is at `o` facing `n`: the point of the frame's axis where it enters the part from the side the normal points to.
   *  On a face looking that way it stays; inside the material it goes up to the face the axis leaves by; in the air it goes down to the first face it meets.
   *  An axis that meets nothing leaves the frame where it is. Returns the distance along `n` (0 on a face), or null when the importer cannot tell. `inside` is the material test of the shape. */
  entryAlong(inside: (p: number[]) => boolean | null, o: number[], n: number[], bb: [number[], number[]]): number | null {
    const size = Math.max(1, ...[0, 1, 2].map((i) => bb[1][i] - bb[0][i])), e = 1e-6 * size;
    const at = (t: number): number[] => o.map((c, i) => c + n[i] * t);
    const below = inside(at(-e)), above = inside(at(e));
    if (below === null || above === null) return null;
    if (below && !above) return 0;                               // on a face that looks the way the normal points
    // the distance the axis can run inside the box of the part, from the point
    const reach = Math.hypot(...[0, 1, 2].map((i) => bb[1][i] - bb[0][i])) + Math.hypot(...[0, 1, 2].map((i) => Math.max(Math.abs(o[i] - bb[0][i]), Math.abs(o[i] - bb[1][i]))));
    const step = reach / 4000, dir = above ? 1 : -1;             // inside: walk up to where the material ends; in the air: walk down to where it starts
    const flipped = (t: number): boolean | null => { const m = inside(at(t)); return m === null ? null : m === !above; };
    let prev = 0;
    for (let k = 1; k * step <= reach; k++) {
      const t = dir * k * step, f = flipped(t);
      if (f === null) return null;
      if (f) {
        let lo = prev, hi = t;                                   // bisect where it changes between the last two samples
        for (let j = 0; j < 50; j++) {
          const mid = (lo + hi) / 2, g = flipped(mid);
          if (g === null) return null;
          if (g) hi = mid; else lo = mid;
        }
        return r9((lo + hi) / 2);
      }
      prev = t;
    }
    return 0;                                                    // the axis meets no face: the frame stays where it is
  }

  /** where Sand3D starts a hole of this shape from a frame, given the shapes joined, cut or intersected into it before the call (null: not known) */
  entryFor(t: Solid, before: Array<{ s: Solid; op: 'add' | 'cut' | 'intersect' } | { verb: string }>): ((fr: Frame) => number | null) | undefined {
    if (!t.bb) return undefined;
    const prior = before.filter((x): x is { s: Solid; op: 'add' | 'cut' | 'intersect'; root?: Solid; with?: Solid[] } => 's' in x && (x as { root?: Solid }).root === t), bb = t.bb;
    return (fr) => this.entryAlong((p) => this.materialAt(t, prior, p), fr.o.map((c) => c.v), fr.z, bb);
  }

  /** `at`: the frames a hole or pocket is made on, as frames in the world */
  hole(ob: Solid, d: N, frames: Frame[], pointLike: boolean, opts: { depth?: N; cbore?: [N, N]; csk?: [N, N]; /** how far along the normal Sand3D starts the hole from a frame (null: not known) */ entry?: (fr: Frame) => number | null }): void {
    this.emit(ob, 'add');
    if (!ob.bb) throw new Skip('a hole in a shape whose size is not known');
    const groups = new Map<string, Array<{ ef: Frame; fr: Frame }>>();
    for (let fr of frames) {
      if (pointLike) fr = new Frame([fr.o[0], fr.o[1], C(ob.bb[1][2])], [0, 0, 1]);
      const a = axisOf(fr.z);
      let o: N[];
      let key: string;
      // a blind hole, or one with a counterbore or countersink, is measured from where its axis enters the part (as Sand3D does), not from the box of the part
      const t = !pointLike && opts.entry && (opts.depth || opts.cbore || opts.csk) ? opts.entry(fr) : null;
      if (t !== null) {
        o = t === 0 ? [...fr.o] : [0, 1, 2].map((i) => C(r9(fr.o[i].v + fr.z[i] * t)));
        key = `${fr.z.map(r9).join(',')}|${r9(o[0].v * fr.z[0] + o[1].v * fr.z[1] + o[2].v * fr.z[2])}`;
      } else if (a) {
        const ai = ['x', 'y', 'z'].indexOf(a.axis);
        const top = a.sign > 0 ? ob.bb[1][ai] : ob.bb[0][ai];
        o = [...fr.o]; o[ai] = C(top);
        key = `${fr.z.join(',')}|${a.axis}|${o[ai].t}`;
      } else if (opts.depth) {
        o = [...fr.o];
        key = `${fr.z.map(r9).join(',')}|${r9(o[0].v * fr.z[0] + o[1].v * fr.z[1] + o[2].v * fr.z[2])}`;
      } else {
        let maxD = 0;
        const [lo, hi] = ob.bb;
        for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) {
          const d0 = (x - fr.o[0].v) * fr.z[0] + (y - fr.o[1].v) * fr.z[1] + (z - fr.o[2].v) * fr.z[2];
          if (d0 > maxD) maxD = d0;
        }
        o = [0, 1, 2].map((i) => C(r9(fr.o[i].v + fr.z[i] * maxD)));
        key = `${fr.z.map(r9).join(',')}|${r9(o[0].v * fr.z[0] + o[1].v * fr.z[1] + o[2].v * fr.z[2])}`;
      }
      const ef = new Frame(o, fr.z, fr.y);
      (groups.get(key) ?? groups.set(key, []).get(key)!).push({ ef, fr });
    }
    for (const lst of groups.values()) {
      const ef0 = lst[0].ef;
      const pts = lst.map(({ fr }) => { const dd = [0, 1, 2].map((i) => sub(fr.o[i], ef0.o[i])); return [lin(ef0.x, dd), lin(ef0.y, dd)] as [N, N]; });
      const sk = this.sketch(ef0, [], { extraPts: pts });
      const hole: Json = { type: 'hole', id: this.fid(), name: 'Holes', sketch: sk.id, diameter: '=' + d.t, ...(ob.bodyName ? { target: { body: ob.bodyName } } : {}) };
      if (opts.depth) { hole.end = 'blind'; hole.depth = '=' + opts.depth.t; } else hole.end = 'through';
      if (opts.cbore) Object.assign(hole, { kind: 'cbore', cboreDiameter: '=' + opts.cbore[0].t, cboreDepth: '=' + opts.cbore[1].t });
      if (opts.csk) Object.assign(hole, { kind: 'csink', cskDiameter: '=' + opts.csk[0].t, cskAngle: '=' + opts.csk[1].t });
      this.feats.push(hole);
    }
  }

  /** split by a plane, one side kept: a block on the other side of the plane of `fr` (above is the side its normal points to) is cut away. The block is sized
   *  from the box of the shape. 'whole': the plane does not reach the shape and nothing is cut. */
  halfCut(ob: Solid, fr: Frame, keep: 'above' | 'below'): 'cut' | 'whole' {
    this.emit(ob, 'add');
    if (!ob.bb) throw new Skip('a split of a shape whose size is not known');
    const [lo, hi] = ob.bb, o = fr.o.map((c) => c.v), sg = keep === 'above' ? 1 : -1;
    const cen = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2), diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    // how far the corners of the box are on the side that is kept (the kept side counts positive)
    const ds: number[] = [];
    for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) ds.push(sg * ((x - o[0]) * fr.z[0] + (y - o[1]) * fr.z[1] + (z - o[2]) * fr.z[2]));
    const eps = 1e-9 * Math.max(1, diag);
    if (Math.min(...ds) >= -eps) return 'whole';
    if (Math.max(...ds) <= eps) throw new Skip('a split that leaves nothing of the shape');
    // the block: a square on the plane around the point under the middle of the shape, going away from the kept side
    const dc = (cen[0] - o[0]) * fr.z[0] + (cen[1] - o[1]) * fr.z[1] + (cen[2] - o[2]) * fr.z[2];
    const foot = [0, 1, 2].map((i) => r9(cen[i] - dc * fr.z[i]));
    const side = r9(Math.ceil(diag * 1.2 + 2)), depth = r9(Math.ceil(-Math.min(...ds) + diag * 0.1 + 1));
    const tool = newSolid('extrude', `${ob.name || 'Body'} split`, { loops: [rectLoop(C(side), C(side))] }, C(depth));
    tool.base = new Frame(foot, fr.z.map((c) => -sg * c), fr.y);
    // in a part of several bodies a cut feature would reach the others too: the block is a body of its own, cut from this shape's body by name
    if (ob.bodyName) { this.emit(tool, 'newBody', true); this.combine('cut', ob.bodyName, [tool.bodyName!]); }
    else this.emit(tool, 'cut');
    // the box of what is left, where the plane lies along an axis
    const ax = axisOf(fr.z);
    if (ax) { const i = ['x', 'y', 'z'].indexOf(ax.axis), up = ax.sign * sg > 0; ob.bb = [lo.map((v, j) => (j === i && up ? Math.max(v, o[i]) : v)), hi.map((v, j) => (j === i && !up ? Math.min(v, o[i]) : v))]; }
    return 'cut';
  }

  /** a hole or pocket of a shape that is its own body (it is then joined into another): made as tool bodies cut from that body alone, so the
   *  shape it is joined into keeps its material (a hole feature would drill through every body in its way). `profile` null: round holes of `d` */
  cutTools(ob: Solid, profile: Profile | null, d: N | null, frames: Frame[], pointLike: boolean, depth: N | null): void {
    this.emit(ob, 'newBody', true);
    if (!ob.bb || !ob.bodyName) throw new Skip('a hole in a shape whose size is not known');
    const [lo, hi] = ob.bb, diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), over = Math.max(1, diag * 0.05);
    const tools: string[] = [];
    frames.forEach((fr0, i) => {
      let fr = fr0;
      if (pointLike) fr = new Frame([fr.o[0], fr.o[1], C(hi[2])], [0, 0, 1]);
      let o = fr.o;
      if (!profile) {
        // a hole starts where its axis enters the shape's box, as the hole feature does
        const a = axisOf(fr.z);
        if (a) {
          const ai = ['x', 'y', 'z'].indexOf(a.axis);
          o = [...fr.o]; o[ai] = C(a.sign > 0 ? hi[ai] : lo[ai]);
        } else if (!depth) {
          let maxD = 0;
          for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) {
            const d0 = (x - fr.o[0].v) * fr.z[0] + (y - fr.o[1].v) * fr.z[1] + (z - fr.o[2].v) * fr.z[2];
            if (d0 > maxD) maxD = d0;
          }
          o = [0, 1, 2].map((i) => C(r9(fr.o[i].v + fr.z[i] * maxD))) as [N, N, N];
        }
      }
      // the tool runs from just outside the face down into the shape: as deep as asked, else through the whole box
      const len = depth ? depth.v + over : diag + 2 * over;
      const start = [0, 1, 2].map((k) => C(o[k].v + fr.z[k] * over));
      const tool = newSolid('extrude', `${ob.name || 'Body'} ${profile ? 'pocket' : 'hole'} ${i + 1}`, profile ?? { loops: [circleLoop(d!)] }, C(len));
      tool.base = new Frame(start, fr.z.map((c) => -c), fr.y);
      this.emit(tool, 'newBody', true);
      tools.push(tool.bodyName!);
    });
    if (tools.length) this.combine('cut', ob.bodyName, tools);
  }
  pocket(ob: Solid, profile: Profile, frames: Frame[] | null, depth: N | null): void {
    this.emit(ob, 'add');
    const fs = frames ?? [new Frame([0, 0, C(ob.bb ? ob.bb[1][2] : 0)], [0, 0, 1])];
    for (const fr of fs) {
      const sk = this.sketch(fr, profile.loops);
      this.feats.push({ type: 'extrude', id: this.fid(), name: 'Pocket', op: 'cut', ...(ob.bodyName ? { target: { body: ob.bodyName } } : {}), sketch: sk.id, ...(depth ? { end: 'blind', depth: '=' + depth.t } : { end: 'through' }) });
    }
  }

  /** chamfer / fillet of the named edges (top, bottom, side) of a plain extruded body, picked from its own sketch */
  /** `keep`: whether an edge, by its pick point, is still there (a split took away the part of the shape on one side of a plane): edges it
   *  says are gone are left out. `joined`: the shapes joined into this one before the call (built already). Sand3D names the edges of the
   *  joined shape: the top edges of every piece that are still there after the join, so the edges of each piece are picked, and those the join
   *  buried (or that meet another piece) are left out. Returns how many were left out by the split (`gone`), by the join (`buried`), and the
   *  joined pieces whose edges the importer cannot name (`unnamed`) */
  bevel(verb: 'chamfer' | 'fillet', ob: Solid, d: N, names: string[], opts: { d2?: N; angle?: N; keep?: (p: number[]) => boolean; joined?: Array<{ s: Solid; edges: boolean }> }): { gone: number; buried: number; unnamed: string[] } {
    this.emit(ob, 'add');
    const raw = names.length === 1 && names[0] === 'all' ? ['top', 'bottom', 'side'] : names;
    const want = [...new Set(raw.map((n) => (n === 'start' ? 'bottom' : n === 'end' ? 'top' : n)))];
    const own = this.edgeGroups(verb, ob, d, want);
    const capFaces = (p: Solid, g: { capOf: { C0: string; C1: string } | null }, key: (nm: string) => string): Record<string, string> =>
      Object.fromEntries(g.capOf ? (['C0', 'C1'] as const).map((c) => [key(g.capOf![c]), `${p.fid}.${c}`]) : []);
    const joined = (opts.joined ?? []).filter((p) => p.s.fid && p.s !== ob), pieces = [ob, ...joined.map((p) => p.s)];
    if (pieces.length === 1) {
      const gone = this.dropGone(own.groups, opts.keep);
      this.blend(verb, d, own.groups, opts, capFaces(ob, own, (n) => n));
      return { gone, buried: 0, unnamed: [] };
    }
    const groups: Record<string, Json[]> = {}, caps: Record<string, string> = {}, unnamed: string[] = [];
    let buried = 0;
    pieces.forEach((p, k) => {
      let g = own;
      if (k) {
        if (!joined[k - 1].edges) { unnamed.push(p.name || 'a shape'); return; }
        try { g = this.edgeGroups(verb, p, d, want); } catch (e) { if (e instanceof Skip) { unnamed.push(p.name || 'a shape'); return; } throw e; }
      }
      const key = (nm: string): string => (k ? `${nm} ${k}` : nm);
      for (const nm of want) groups[key(nm)] = (g.groups[nm] ?? []).filter((pk) => {
        const at = [pk.at as number[], ...((pk.alt as number[][] | undefined) ?? [])].find((q) => this.edgeFree(p, pieces, q));
        if (!at) { buried++; return false; }
        pk.at = at;
        return true;
      });
      Object.assign(caps, capFaces(p, g, key));
    });
    const gone = this.dropGone(groups, opts.keep);
    if (!Object.values(groups).some((x) => x.length)) throw new Skip(`${verb} of the ${want.join(' ')} edges of ${ob.name || 'a shape'} with other shapes joined into it: the join buried every one of them${unnamed.length ? `, and the importer cannot name the edges of ${unnamed.join(', ')}` : ''}`);
    this.blend(verb, d, groups, opts, caps);
    return { gone, buried, unnamed };
  }

  /** the named edges of one shape, by group (top, bottom, side) with a pick each, and which group lies on which cap face */
  private edgeGroups(verb: 'chamfer' | 'fillet', ob: Solid, d: N, want: string[]): { groups: Record<string, Json[]>; capOf: { C0: string; C1: string } | null } {
    if (ob.fid && (ob.kind === 'revolve' || ob.kind === 'loft')) {
      if (want.some((n) => !['top', 'bottom', 'side'].includes(n))) throw new Skip(`${verb} of the edges named '${want.join(' ')}'`);
      const groups = ob.kind === 'revolve' ? this.revolveEdges(ob, verb) : this.loftPicks(ob, verb, d);
      return { groups: Object.fromEntries(want.map((n) => [n, groups[n as 'top' | 'bottom' | 'side'] ?? []])), capOf: ob.kind === 'loft' ? { C0: 'bottom', C1: 'top' } : null };
    }
    if (ob.kind !== 'extrude' || !ob.info?.length || !ob.fid) throw new Skip(`${verb} on a ${ob.kind === 'sphere' ? 'ball (it has no edges)' : ob.kind === 'wire' ? 'wire' : ob.kind === 'poly' ? 'faceted shape' : 'shape that is not a plain extruded, turned or lofted one'}`);
    const f = solidFrame(ob), zlo = ob.both ? -ob.h.v / 2 : 0, zhi = ob.both ? ob.h.v / 2 : ob.h.v;
    if (want.some((n) => !['top', 'bottom', 'side'].includes(n))) throw new Skip(`${verb} of the edges named '${want.join(' ')}'`);
    const groups: Record<string, Json[]> = {};
    const info = ob.info;
    for (const nm of want) {
      const picks: Json[] = (groups[nm] = []);
      if (nm === 'top' || nm === 'bottom') {
        const z = nm === 'top' ? zhi : zlo;
        for (const e of info) {
          const mid: [N, N] = e.kind === 'spline' ? (e.a as P2) : e.kind === 'circle' || e.kind === 'ellipse' ? [add((e.a as P2)[0], e.b as N), (e.a as P2)[1]] : [div(add((e.a as P2)[0], (e.b as P2)[0]), C(2)), div(add((e.a as P2)[1], (e.b as P2)[1]), C(2))];
          const p = f.point(mid[0], mid[1], z);
          // (other points along the edge, for a pick the joined shapes leave only part of: a point of it still outside them is picked)
          const alt: Array<[number, number]> = [];
          if (e.kind === 'circle') { const c = e.a as P2, r = (e.b as N).v; for (let k = 1; k < 8; k++) alt.push([c[0].v + r * Math.cos((k * Math.PI) / 4), c[1].v + r * Math.sin((k * Math.PI) / 4)]); }
          else if (e.kind === 'ellipse') alt.push([(e.a as P2)[0].v - (e.b as N).v, (e.a as P2)[1].v]);
          else if (e.kind === 'line') { const a = e.a as P2, b = e.b as P2; for (const t of [0.25, 0.75, 0.1, 0.9]) alt.push([a[0].v + t * (b[0].v - a[0].v), a[1].v + t * (b[1].v - a[1].v)]); }
          picks.push({ faces: [`${ob.fid}.${nm === 'top' ? 'C1' : 'C0'}`, `${ob.fid}.S.${e.eid}`], at: p.map((c) => r9(c.v)), alt: alt.map((q) => f.point(q[0], q[1], z).map((c) => r9(c.v))) });
        }
      } else {
        for (let i = 0; i < info.length; i++) {
          const e = info[i], nx = info[(i + 1) % info.length];
          if (e.kind !== 'line' || nx.kind !== 'line') continue;
          const b = e.b as P2, a2 = nx.a as P2;
          if (Math.abs(b[0].v - a2[0].v) > 1e-7 || Math.abs(b[1].v - a2[1].v) > 1e-7) continue;
          const d1 = [(e.b as P2)[0].v - (e.a as P2)[0].v, (e.b as P2)[1].v - (e.a as P2)[1].v], d2 = [(nx.b as P2)[0].v - a2[0].v, (nx.b as P2)[1].v - a2[1].v];
          if (Math.abs(d1[0] * d2[1] - d1[1] * d2[0]) < 1e-9 * Math.hypot(...d1) * Math.hypot(...d2)) continue;
          const p = f.point(b[0], b[1], C((zlo + zhi) / 2));
          picks.push({ faces: [`${ob.fid}.S.${e.eid}`, `${ob.fid}.S.${nx.eid}`], at: p.map((c) => r9(c.v)), alt: [0.25, 0.75, 0.1, 0.9].map((t) => f.point(b[0], b[1], C(zlo + t * (zhi - zlo))).map((c) => r9(c.v))) });
        }
      }
    }
    return { groups, capOf: { C0: 'bottom', C1: 'top' } };
  }

  /** whether the world point lies inside the shape: null when the importer cannot tell (it reads straight shapes without a taper, and full turns) */
  private holds(s: Solid, p: number[]): boolean | null {
    const f = solidFrame(s), w = [0, 1, 2].map((i) => p[i] - f.o[i].v);
    const l = [f.x, f.y, f.z].map((ax) => ax[0] * w[0] + ax[1] * w[1] + ax[2] * w[2]);
    if (s.kind === 'extrude' && !s.taper && !s.profile.cutouts?.length && !s.knurl && !s.thread) {
      const z0 = s.both ? -s.h.v / 2 : 0, z1 = s.both ? s.h.v / 2 : s.h.v;
      if (l[2] <= Math.min(z0, z1) || l[2] >= Math.max(z0, z1)) return false;
      return insideLoops(s.profile.loops, [l[0], l[1]]);
    }
    if (s.kind === 'revolve' && Math.abs(s.angle.v - 360) < 1e-9 && s.profile.loops.length === 1) {
      const r = Math.hypot(l[0], l[1]), a = insideLoops(s.profile.loops, [r, l[2]]), b = insideLoops(s.profile.loops, [-r, l[2]]);
      return a === null || b === null ? null : a || b;
    }
    if (s.bb && [0, 1, 2].some((i) => p[i] < s.bb![0][i] - 1e-9 || p[i] > s.bb![1][i] + 1e-9)) return false;
    return null;
  }
  /** whether the edge of `own` through the point is still an edge of it once `pieces` are joined: no other piece reaches the point (a piece
   *  that covers the face next to the edge buries it; one that meets it, or has a face flush with a face next to it, leaves an edge the kernel
   *  may have merged away or named after the other piece) */
  private edgeFree(own: Solid, pieces: Solid[], at: number[]): boolean {
    const size = own.bb ? Math.max(1, ...[0, 1, 2].map((i) => own.bb![1][i] - own.bb![0][i])) : 1, eps = 1e-5 * size;
    return NEAR.every((u) => { const q = at.map((c, i) => c + eps * u[i]); return pieces.every((p) => p === own || this.holds(p, q) === false); });
  }
  /** the picks whose point is no longer on the shape taken out of their groups; how many */
  private dropGone(groups: Record<string, Json[]>, keep?: (p: number[]) => boolean): number {
    if (!keep) return 0;
    let n = 0;
    for (const k of Object.keys(groups)) { const before = groups[k].length; groups[k] = groups[k].filter((pk) => keep(pk.at as number[])); n += before - groups[k].length; }
    return n;
  }

  /** the fillet or chamfer feature(s) of the picked edges, by group (top, bottom, side); `caps`: the cap face a group lies on (a chamfer of two legs measures the first on it) */
  private blend(verb: 'chamfer' | 'fillet', d: N, groups: Record<string, Json[]>, opts: { d2?: N; angle?: N }, caps: Record<string, string>): void {
    for (const pk of Object.values(groups).flat()) delete pk.alt;
    const picks = Object.values(groups).flat();
    if (!picks.length) throw new Skip(`${verb} of edges that this shape does not have`);
    if (verb === 'fillet') { this.feats.push({ type: 'fillet', id: this.fid(), radius: '=' + d.t, edges: picks }); return; }
    const ang = opts.angle;
    const d2 = ang ? new N(`(${d.t})*tan(${ang.t})`, d.v * Math.tan((ang.v * Math.PI) / 180)) : opts.d2;
    if (!d2 || Math.abs(d2.v - d.v) < 1e-9) { this.feats.push({ type: 'chamfer', id: this.fid(), chamferType: 'equal', distance: '=' + d.t, edges: picks }); return; }
    // two different legs: one feature per group, the first distance on the cap face for top/bottom; the other edges use one equal leg of the same removed volume
    for (const [nm, pk] of Object.entries(groups)) {
      if (!pk.length) continue;
      const cap = caps[nm];
      if (!cap) this.feats.push({ type: 'chamfer', id: this.fid(), chamferType: 'equal', distance: `=sqrt((${d.t})*(${d2.t}))`, edges: pk });
      else this.feats.push({ type: 'chamfer', id: this.fid(), chamferType: 'distances', distance: '=' + d.t, distance2: '=' + d2.t, face: cap, edges: pk });
    }
  }

  /** the circular edges of a fully turned shape, from its outline (radius, height): one where two sides of the outline meet off the axis at an angle. top / bottom:
   *  the edges at the highest / lowest level of the outline; side: the others */
  private revolveEdges(ob: Solid, verb: string): Record<'top' | 'bottom' | 'side', Json[]> {
    if (Math.abs(ob.angle.v - 360) > 1e-9) throw new Skip(`${verb} of a shape turned through less than a full turn`);
    const info = (ob.info ?? []).filter((e) => e.kind === 'line' || e.kind === 'arc');
    const lp = ob.profile.loops[0];
    if (!lp || info.length !== lp.ents.length || info.length < 2) throw new Skip(`${verb} of a turned shape whose outline is not lines and arcs`);
    const f = solidFrame(ob), P = (p: P2): [number, number] => [p[0].v, p[1].v];
    const all = info.flatMap((e) => [P(e.a as P2), P(e.b as P2)]);
    const zhi = Math.max(...all.map((q) => q[1])), zlo = Math.min(...all.map((q) => q[1])), eps = 1e-7 * Math.max(1, zhi - zlo);
    // the direction an outline entity leaves or reaches a point with (an arc: square to its radius there)
    const dirAt = (k: number, q: [number, number]): [number, number] => {
      const e = lp.ents[k];
      if (e.t === 'arc') { const r: [number, number] = [q[0] - e.c[0].v, q[1] - e.c[1].v], n = Math.hypot(r[0], r[1]) || 1; return [-r[1] / n, r[0] / n]; }
      const a = P(info[k].a as P2), b2 = P(info[k].b as P2), n = Math.hypot(b2[0] - a[0], b2[1] - a[1]) || 1;
      return [(b2[0] - a[0]) / n, (b2[1] - a[1]) / n];
    };
    const out: Record<'top' | 'bottom' | 'side', Json[]> = { top: [], bottom: [], side: [] };
    const onAxis = (k: number): boolean => Math.abs(P(info[k].a as P2)[0]) < eps && Math.abs(P(info[k].b as P2)[0]) < eps;
    for (let i = 0; i < info.length; i++) {
      const j = (i + 1) % info.length;
      // the point the two entities share (an arc's ends may be stored either way round)
      const ends = [P(info[i].a as P2), P(info[i].b as P2)], next = [P(info[j].a as P2), P(info[j].b as P2)];
      const q = ends.find((p) => next.some((m) => Math.hypot(p[0] - m[0], p[1] - m[1]) < eps));
      if (!q || Math.abs(q[0]) < eps || onAxis(i) || onAxis(j)) continue;   // on the axis there is no edge, and a side on the axis makes no face
      const d1 = dirAt(i, q), d2 = dirAt(j, q);
      if (Math.abs(d1[0] * d2[1] - d1[1] * d2[0]) < 1e-6) continue;   // the two sides run on smoothly: no edge
      const at = f.point(C(Math.abs(q[0])), C(0), C(q[1])).map((c) => r9(c.v));
      const grp = Math.abs(q[1] - zhi) < eps ? 'top' : Math.abs(q[1] - zlo) < eps ? 'bottom' : 'side';
      const alt = Array.from({ length: 7 }, (_, k) => f.point(C(Math.abs(q[0]) * Math.cos(((k + 1) * Math.PI) / 4)), C(Math.abs(q[0]) * Math.sin(((k + 1) * Math.PI) / 4)), C(q[1])).map((c) => r9(c.v)));
      out[grp].push({ faces: [`${ob.fid}.S.${info[i].eid}`, `${ob.fid}.S.${info[j].eid}`], at, alt });
    }
    return out;
  }

  /** the rims of the two ends of a loft (bottom: its first section, top: its last) and, through polygons, the edges along it */
  private loftPicks(ob: Solid, verb: string, d: N): Record<'top' | 'bottom' | 'side', Json[]> {
    if (!ob.caps) throw new Skip(`${verb} of a loft through outlines of different kinds (the importer cannot name its edges)`);
    void d;
    const out: Record<'top' | 'bottom' | 'side', Json[]> = { top: [], bottom: [], side: [] };
    for (const c of ob.caps) out[c.face === 'C1' ? 'top' : 'bottom'].push(...c.picks.map((p) => ({ faces: [`${ob.fid}.${c.face}`, `${ob.fid}.${p.side}`], at: p.at })));
    out.side = (ob.seams ?? []).map((e) => ({ faces: e.sides.map((x) => `${ob.fid}.${x}`), at: e.at }));
    return out;
  }
}

export { compose, cross, mul, asN, isN };
