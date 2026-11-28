// Turns solids and outlines into ck-part features: sketches with dimensions that carry the expression text, extrudes, revolves, spheres, holes,
// pockets and bevels. Ids are F<number> (the app reads the owning feature from ids of that shape).
import { add, asN, axisOf, C, compose, cross, dot, div, Frame, isN, lin, mul, N, neg, rotmat, matmul, Skip, sub, worldFrame, type Ent, type Loop, type P2, type Profile } from './geom';

type Json = Record<string, unknown>;

export interface Solid {
  kind: 'extrude' | 'revolve' | 'sphere';
  name: string;
  profile: Profile;
  h: N; both: boolean; taper: N | null; angle: N; d: N;
  tr: [N, N, N]; rot: [number, number, number]; base: Frame;
  fid?: string;
  bb?: [number[], number[]];
  info?: Array<{ kind: 'line' | 'circle' | 'arc'; eid: string; a: P2 | N; b: P2 | N }>;
  color?: string; finish?: string;
  /** shapes joined or cut into this one (placed relative to it) and holes / pockets / bevels made on it, kept until the part is built */
  attached?: Att[];
}
export type Att = { s: Solid; kind: 'add' | 'cut'; rel: Frame } | { verb: string; a: unknown[]; kw: Record<string, unknown>; line: number };
export interface Group { kind: 'group'; name: string; members: Array<Solid | Group>; tr: [N, N, N]; rot: [number, number, number]; base: Frame }
export const isGroup = (x: unknown): x is Group => !!x && typeof x === 'object' && (x as { kind?: string }).kind === 'group';
export const newSolid = (kind: Solid['kind'], name: string, profile: Profile, h = C(0)): Solid =>
  ({ kind, name, profile, h, both: false, taper: null, angle: C(360), d: C(0), tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() });

export function solidFrame(s: { base: Frame; tr: [N, N, N]; rot: [number, number, number] }): Frame {
  const o = s.base.point(s.tr[0], s.tr[1], s.tr[2]);
  const M = matmul(s.base.axes(), rotmat(s.rot[0], s.rot[1], s.rot[2]));
  return new Frame(o, [M[0][2], M[1][2], M[2][2]], [M[0][1], M[1][1], M[2][1]]);
}
export function cloneSolid(s: Solid): Solid {
  return { ...s, tr: [...s.tr] as [N, N, N], rot: [...s.rot], fid: undefined, bb: undefined, info: undefined, attached: s.attached ? [...s.attached] : undefined };
}

const PLANES: Record<'x' | 'y' | 'z', { id: string; x: [number, number, number]; y: [number, number, number] }> = {
  z: { id: 'front', x: [1, 0, 0], y: [0, 1, 0] },
  y: { id: 'top', x: [1, 0, 0], y: [0, 0, -1] },
  x: { id: 'right', x: [0, 0, -1], y: [0, 1, 0] },
};
const r9 = (v: number): number => Math.round(v * 1e9) / 1e9;

export class Builder {
  feats: Json[] = [];
  n = 0;
  names: Record<string, string> = {};
  private planes = new Map<string, Json>();
  private org: N[] | null = null;
  constructor(private idBase = 0) {}
  fid(): string { this.n += 1; return `F${this.idBase + this.n}`; }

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
    for (const e of s.profile.loops[0]?.ents ?? []) {
      if (e.t === 'circle') { const r = e.r.v; for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) pts.push([e.c[0].v + dx, e.c[1].v + dy]); }
      else { pts.push([e.a[0].v, e.a[1].v], [e.b[0].v, e.b[1].v]); if (e.t === 'arc') pts.push([e.c[0].v, e.c[1].v]); }
    }
    const lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18];
    for (const [a, b] of pts) for (const z of [zlo, zhi]) for (let i = 0; i < 3; i++) {
      const w = f.x[i] * a + f.y[i] * b + f.z[i] * z + f.o[i].v;
      lo[i] = Math.min(lo[i], w); hi[i] = Math.max(hi[i], w);
    }
    return [lo, hi];
  }

  emit(s: Solid, op: 'add' | 'cut' | 'newBody'): void {
    if (s.fid) return;
    const f = solidFrame(s);
    if (s.kind === 'sphere') {
      const cen = f.point(0, 0, div(s.d, C(2)));
      s.fid = this.fid(); this.names[s.fid] = s.name || 'Sphere';
      this.feats.push({ type: 'sphere', id: s.fid, name: s.name || 'Sphere', op, center: cen.map((c) => r9(c.v)), radius: r9(s.d.v / 2) });
      const r = s.d.v / 2, cw = [0, 1, 2].map((i) => f.o[i].v + f.z[i] * r);
      s.bb = [cw.map((c) => c - r), cw.map((c) => c + r)]; s.info = [];
      return;
    }
    if (s.kind === 'revolve') return this.emitRevolve(s, op, f);
    const sk = this.sketch(f, s.profile.loops);
    s.fid = this.fid(); this.names[s.fid] = s.name || 'Body';
    const ex: Json = { type: 'extrude', id: s.fid, name: s.name || 'Body', op, sketch: sk.id, end: s.both ? 'mid' : 'blind', depth: '=' + s.h.t };
    if (s.taper && s.taper.v) { if (s.taper.v < 0) { ex.draft = `=-(${s.taper.t})`; ex.draftOut = true; } else ex.draft = '=' + s.taper.t; }
    if (op === 'cut') ex.flip = true;
    this.feats.push(ex);
    s.info = sk.info;
    s.bb = this.aabb(s, f);
  }

  private emitRevolve(s: Solid, op: 'add' | 'cut' | 'newBody', f: Frame): void {
    if (!axisOf(f.z) || !axisOf(f.y) || !axisOf(f.x) || s.profile.loops.length !== 1) throw new Skip('a revolved shape that is not turned a quarter-turn multiple');
    const G = new Frame(f.o, [-f.y[0], -f.y[1], -f.y[2]], f.z);
    const sk = this.sketch(G, s.profile.loops, { axis: true });
    s.fid = this.fid(); this.names[s.fid] = s.name || 'Body';
    this.feats.push({ type: 'revolve', id: s.fid, name: s.name || 'Body', op, sketch: sk.id, axis: 'eax', angle: '=' + s.angle.t });
    const qs: Array<[number, number]> = [];
    for (const e of s.profile.loops[0].ents) { if (e.t === 'circle') continue; qs.push([e.a[0].v, e.a[1].v], [e.b[0].v, e.b[1].v]); }
    const rmax = Math.max(...qs.map((q) => Math.abs(q[0])));
    const zl = Math.min(...qs.map((q) => q[1])), zh = Math.max(...qs.map((q) => q[1]));
    const pts: number[][] = [];
    for (const x of [-rmax, rmax]) for (const y of [-rmax, rmax]) for (const z of [zl, zh]) pts.push([0, 1, 2].map((i) => f.o[i].v + f.x[i] * x + f.y[i] * y + f.z[i] * z));
    s.bb = [[0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]))), [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])))];
    s.info = [];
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

  /** `at`: the frames a hole or pocket is made on, as frames in the world */
  hole(ob: Solid, d: N, frames: Frame[], pointLike: boolean, opts: { depth?: N; cbore?: [N, N]; csk?: [N, N] }): void {
    this.emit(ob, 'add');
    if (!ob.bb) throw new Skip('a hole in a shape whose size is not known');
    const groups = new Map<string, Array<{ ef: Frame; fr: Frame }>>();
    for (let fr of frames) {
      if (pointLike) fr = new Frame([fr.o[0], fr.o[1], C(ob.bb[1][2])], [0, 0, 1]);
      const a = axisOf(fr.z);
      if (!a) throw new Skip('a hole whose direction is not along an axis');
      const ai = ['x', 'y', 'z'].indexOf(a.axis);
      const top = a.sign > 0 ? ob.bb[1][ai] : ob.bb[0][ai];
      const o: N[] = [...fr.o]; o[ai] = C(top);
      const ef = new Frame(o, fr.z, fr.y);
      const key = `${ef.z.join(',')}|${a.axis}|${o[ai].t}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push({ ef, fr });
    }
    for (const lst of groups.values()) {
      const ef0 = lst[0].ef;
      const pts = lst.map(({ fr }) => { const dd = [0, 1, 2].map((i) => sub(fr.o[i], ef0.o[i])); return [lin(ef0.x, dd), lin(ef0.y, dd)] as [N, N]; });
      const sk = this.sketch(ef0, [], { extraPts: pts });
      const hole: Json = { type: 'hole', id: this.fid(), name: 'Holes', sketch: sk.id, diameter: '=' + d.t };
      if (opts.depth) { hole.end = 'blind'; hole.depth = '=' + opts.depth.t; } else hole.end = 'through';
      if (opts.cbore) Object.assign(hole, { kind: 'cbore', cboreDiameter: '=' + opts.cbore[0].t, cboreDepth: '=' + opts.cbore[1].t });
      if (opts.csk) Object.assign(hole, { kind: 'csink', cskDiameter: '=' + opts.csk[0].t, cskAngle: '=' + opts.csk[1].t });
      this.feats.push(hole);
    }
  }

  pocket(ob: Solid, profile: Profile, frames: Frame[] | null, depth: N | null): void {
    this.emit(ob, 'add');
    const fs = frames ?? [new Frame([0, 0, C(ob.bb ? ob.bb[1][2] : 0)], [0, 0, 1])];
    for (const fr of fs) {
      const sk = this.sketch(fr, profile.loops);
      this.feats.push({ type: 'extrude', id: this.fid(), name: 'Pocket', op: 'cut', sketch: sk.id, ...(depth ? { end: 'blind', depth: '=' + depth.t } : { end: 'through' }) });
    }
  }

  /** chamfer / fillet of the named edges (top, bottom, side) of a plain extruded body, picked from its own sketch */
  bevel(verb: 'chamfer' | 'fillet', ob: Solid, d: N, names: string[], opts: { d2?: N; angle?: N }): void {
    this.emit(ob, 'add');
    if (ob.kind !== 'extrude' || !ob.info?.length || !ob.fid) throw new Skip(`${verb} on a shape other than a plain extruded one`);
    const f = solidFrame(ob), zlo = ob.both ? -ob.h.v / 2 : 0, zhi = ob.both ? ob.h.v / 2 : ob.h.v;
    const want = names.length === 1 && names[0] === 'all' ? ['top', 'bottom', 'side'] : names;
    if (want.some((n) => !['top', 'bottom', 'side'].includes(n))) throw new Skip(`${verb} of the edges named '${want.join(' ')}'`);
    const groups: Record<string, Json[]> = {};
    const info = ob.info;
    for (const nm of want) {
      const picks: Json[] = (groups[nm] = []);
      if (nm === 'top' || nm === 'bottom') {
        const z = nm === 'top' ? zhi : zlo;
        for (const e of info) {
          const mid: [N, N] = e.kind === 'circle' ? [add((e.a as P2)[0], e.b as N), (e.a as P2)[1]] : [div(add((e.a as P2)[0], (e.b as P2)[0]), C(2)), div(add((e.a as P2)[1], (e.b as P2)[1]), C(2))];
          const p = f.point(mid[0], mid[1], z);
          picks.push({ faces: [`${ob.fid}.${nm === 'top' ? 'C1' : 'C0'}`, `${ob.fid}.S.${e.eid}`], at: p.map((c) => r9(c.v)) });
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
          picks.push({ faces: [`${ob.fid}.S.${e.eid}`, `${ob.fid}.S.${nx.eid}`], at: p.map((c) => r9(c.v)) });
        }
      }
    }
    const picks = Object.values(groups).flat();
    if (!picks.length) throw new Skip(`${verb} of edges that this shape does not have`);
    if (verb === 'fillet') { this.feats.push({ type: 'fillet', id: this.fid(), radius: '=' + d.t, edges: picks }); return; }
    const ang = opts.angle;
    const d2 = ang ? new N(`(${d.t})*tan(${ang.t})`, d.v * Math.tan((ang.v * Math.PI) / 180)) : opts.d2;
    if (!d2 || Math.abs(d2.v - d.v) < 1e-9) { this.feats.push({ type: 'chamfer', id: this.fid(), chamferType: 'equal', distance: '=' + d.t, edges: picks }); return; }
    // two different legs: one feature per group, the first distance on the cap face for top/bottom; side edges use one equal leg of the same removed volume
    for (const [nm, pk] of Object.entries(groups)) {
      if (!pk.length) continue;
      if (nm === 'side') this.feats.push({ type: 'chamfer', id: this.fid(), chamferType: 'equal', distance: `=sqrt((${d.t})*(${d2.t}))`, edges: pk });
      else this.feats.push({ type: 'chamfer', id: this.fid(), chamferType: 'distances', distance: '=' + d.t, distance2: '=' + d2.t, face: `${ob.fid}.${nm === 'top' ? 'C1' : 'C0'}`, edges: pk });
    }
  }
}

export { compose, cross, mul, asN, isN };
