// Walks the syntax tree of a Python CAD program (never runs Python) and builds a part. Numbers stay symbolic: a program constant becomes a
// document variable and every dimension written with it stays "=expression". Anything the importer does not understand is skipped and listed.
import type { Expr, Program, Stmt } from './ast';
import { Builder, cloneSolid, isGroup, newSolid, solidFrame, type Att, type Group, type Solid } from './builder';
import { buildAssembly, type JointRec } from './art';
import { add, C, circleLoop, compose, div, Frame, inverse, isN, isWorld, mul, N, neg, polyLoop, rectLoop, regularPolygon, Skip, slotLoop, sub, worldFrame, type Loop, type P2, type Profile } from './geom';
import { lin } from './geom';

type Fn = { fn: true; name: string; params: Array<{ name: string; default?: V; star?: boolean }>; body: Stmt[]; closure: Env } | { fn: true; name: string; params: string[]; lambda: Expr; closure: Env };
type Verb = { verb: string; mod: 's3d' | 'math' | 'builtin' };
type Mod = { mod: 's3d' | 'math' };
type Arc = { arc: true; c: P2; r: N; start: N; end: N };
export type V = N | string | boolean | null | V[] | Frame | Profile | Solid | Group | Fn | Verb | Mod | Arc | { dict: Map<string, V> };

class Env {
  vars = new Map<string, V>();
  constructor(public parent: Env | null = null) {}
  get(id: string): V | undefined { return this.vars.has(id) ? this.vars.get(id) : this.parent?.get(id); }
  has(id: string): boolean { return this.vars.has(id) || !!this.parent?.has(id); }
}
class Return { constructor(public v: V) {} }
class Break {}
class Continue {}

export interface Report { built: string[]; skipped: string[]; notes: string[] }
export interface Result { part: Record<string, unknown>; report: Report }

/** Most numbers one range() may make, and most loop steps a script may take in all: a script that asks for more stops with a plain error instead of freezing the app. */
const MAX_RANGE = 100_000;
const MAX_LOOP_STEPS = 1_000_000;
const MAX_CALL_DEPTH = 200;
const isFn = (v: V): v is Fn => !!v && typeof v === 'object' && !Array.isArray(v) && 'fn' in v;
const isVerb = (v: V): v is Verb => !!v && typeof v === 'object' && !Array.isArray(v) && 'verb' in v;
const isMod = (v: V): v is Mod => !!v && typeof v === 'object' && !Array.isArray(v) && 'mod' in v && !('verb' in v);
const isFrame = (v: V): v is Frame => v instanceof Frame;
const isSolid = (v: V): v is Solid => !!v && typeof v === 'object' && !Array.isArray(v) && 'kind' in v && 'profile' in v;
const isGrp = (v: V): v is Group => isGroup(v);
const isProfile = (v: V): v is Profile => !!v && typeof v === 'object' && !Array.isArray(v) && 'loops' in v;
const isArc = (v: V): v is Arc => !!v && typeof v === 'object' && !Array.isArray(v) && 'arc' in v;

const KNOWN_VERBS = new Set(['box', 'cylinder', 'tube', 'cone', 'sphere', 'rect', 'circle', 'slot', 'polygon', 'poly', 'arc', 'extrude', 'revolve', 'Frame', 'grid', 'ring', 'at', 'transform', 'join', 'cut', 'hole', 'pocket', 'chamfer', 'fillet', 'soften', 'copy', 'delete', 'material', 'facets', 'units', 'group', 'assembly', 'local', 'joint']);
const MATH_CONST = new Set(['pi']);

export function interpret(program: Program, name: string): Result {
  const report: Report = { built: [], skipped: [], notes: [] };
  const b = new Builder();
  const vars: Array<{ name: string; expr: string }> = [];
  const globals = new Env();
  const created: Solid[] = [];
  let steps = 0;

  const skip = (line: number, msg: string): void => { if (report.skipped.length < 40) report.skipped.push(`line ${line}: ${msg}`); };
  const built = (msg: string): void => { report.built.push(msg); };

  // ---- values ---------------------------------------------------------------------------------------------------------------------------
  const num = (v: V, what = 'a dimension'): N => {
    if (isN(v)) return v;
    if (typeof v === 'boolean') return C(v ? 1 : 0);
    throw new Skip(`${what} was not a number`);
  };
  const vec = (v: V): V[] => { if (Array.isArray(v)) return v; throw new Skip('a list or point was expected'); };
  const fmt = (v: V): string => (typeof v === 'string' ? v : isN(v) ? (Number.isInteger(v.v) ? String(v.v) : String(v.v)) : v === null ? 'None' : String(v));
  const truthy = (v: V): boolean => (isN(v) ? v.v !== 0 : Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.length > 0 : !!v);

  const trigText = (fn: string, x: N): N => {
    const val = (Math as unknown as Record<string, (n: number) => number>)[fn](x.v);
    return /^-?[0-9.]+$/.test(x.t) ? C(Math.round(val * 1e12) / 1e12) : new N(`${fn}((${x.t})*180/pi)`, val);
  };
  const mathCall = (fnName: string, a: V[]): V => {
    const x = a.length && !Array.isArray(a[0]) ? num(a[0]) : null;
    switch (fnName) {
      case 'sqrt': return new N(`sqrt(${x!.t})`, Math.sqrt(x!.v));
      case 'radians': return new N(`(${x!.t})*pi/180`, (x!.v * Math.PI) / 180);
      case 'degrees': return new N(`(${x!.t})*180/pi`, (x!.v * 180) / Math.PI);
      case 'sin': case 'cos': case 'tan': return trigText(fnName, x!);
      case 'asin': case 'acos': case 'atan': return new N(`${fnName}(${x!.t})*180/pi`, (Math as unknown as Record<string, (n: number) => number>)[fnName](x!.v) * 180 / Math.PI * Math.PI / 180);
      case 'atan2': { const y = num(a[1]); return new N(`atan2(${x!.t},${y.t})*pi/180`, Math.atan2(x!.v, y.v)); }
      case 'hypot': { const y = num(a[1]); return new N(`sqrt((${x!.t})^2+(${y.t})^2)`, Math.hypot(x!.v, y.v)); }
      case 'floor': return C(Math.floor(x!.v));
      case 'ceil': return C(Math.ceil(x!.v));
      case 'dist': { const p = vec(a[0]), q = vec(a[1]); return new N(`sqrt(${p.map((_, i) => `((${num(p[i]).t})-(${num(q[i]).t}))^2`).join('+')})`, Math.sqrt(p.reduce((s: number, _, i) => s + (num(p[i]).v - num(q[i]).v) ** 2, 0))); }
      default: throw new Skip(`the function math.${fnName}`);
    }
  };

  let loopSteps = 0;
  let callDepth = 0;
  const builtin = (fnName: string, a: V[], kw: Record<string, V>, line: number): V => {
    switch (fnName) {
      case 'int': return C(Math.trunc(num(a[0]).v));
      case 'float': return a[0];
      case 'abs': { const x = num(a[0]); return new N(`abs(${x.t})`, Math.abs(x.v)); }
      case 'min': case 'max': {
        const xs = (a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map((x) => num(x));
        const best = xs.reduce((p, q) => ((fnName === 'min' ? q.v < p.v : q.v > p.v) ? q : p));
        return new N(`${fnName}(${xs.map((x) => x.t).join(',')})`, best.v);
      }
      case 'round': return C(Math.round(num(a[0]).v));
      case 'len': return C(vec(a[0]).length);
      case 'range': { const r = a.map((x) => num(x).v); const [s, e, st] = r.length === 1 ? [0, r[0], 1] : [r[0], r[1], r[2] ?? 1]; if (!(st !== 0) || !Number.isFinite(s + e + st)) throw new Skip(`range() needs a step that is not 0 (line ${line})`, line);
        const count = Math.ceil((e - s) / st);
        if (count > MAX_RANGE) throw new Skip(`range() of ${count > 1e15 ? 'more than 1000000000000000' : count} numbers is too many (the most is ${MAX_RANGE}) (line ${line})`, line);
        const out: V[] = []; for (let i = s; st > 0 ? i < e : i > e; i += st) out.push(C(i)); return out; }
      case 'enumerate': return vec(a[0]).map((x, i) => [C(i), x]);
      case 'zip': { const ls = a.map(vec); return Array.from({ length: Math.min(...ls.map((l) => l.length)) }, (_, i) => ls.map((l) => l[i])); }
      case 'reversed': return [...vec(a[0])].reverse();
      case 'list': case 'tuple': return [...vec(a[0] ?? [])];
      case 'str': return fmt(a[0]);
      case 'sum': return vec(a[0]).reduce((s: N, x) => add(s, num(x)), C(0));
      case 'sorted': return [...vec(a[0])].sort((p, q) => num(p).v - num(q).v);
      case 'print': return null;
      case 'isinstance': return false;
      default: throw new Skip(`the Python function ${fnName}() (line ${line})`);
    }
  };

  // ---- profiles and solids ---------------------------------------------------------------------------------------------------------------
  const arcPoint = (a: Arc, deg: N): P2 => {
    const t = (v: N): N => (/^-?[0-9.]+$/.test(v.t) ? v : v);
    const cs = (fn: 'cos' | 'sin'): N => trigText(fn, t(deg));
    return [add(a.c[0], mul(a.r, cs('cos'))), add(a.c[1], mul(a.r, cs('sin')))];
  };
  const polyProfile = (items: V[], fillet: N | N[], chamfer: N | N[]): Profile => {
    if (items.some(isArc)) {
      const ents: Loop['ents'] = [];
      let cur: P2 | null = null, first: P2 | null = null;
      const same = (p: P2, q: P2): boolean => Math.abs(p[0].v - q[0].v) < 1e-9 && Math.abs(p[1].v - q[1].v) < 1e-9;
      for (const it of items) {
        if (isArc(it)) {
          const pa = arcPoint(it, it.start), pb = arcPoint(it, it.end), ccw = it.end.v > it.start.v;
          if (cur && !same(cur, pa)) ents.push({ t: 'line', a: cur, b: pa });
          first ??= pa;
          ents.push(ccw ? { t: 'arc', c: it.c, a: pa, b: pb } : { t: 'arc', c: it.c, a: pb, b: pa });
          cur = pb;
        } else {
          const p = vec(it), q: P2 = [num(p[0]), num(p[1])];
          if (cur && !same(cur, q)) ents.push({ t: 'line', a: cur, b: q });
          first ??= q; cur = q;
        }
      }
      if (cur && first && !same(cur, first)) ents.push({ t: 'line', a: cur, b: first });
      return { loops: [{ kind: 'poly', ents }] };
    }
    const pts: P2[] = items.map((it) => { const p = vec(it); if (p.length !== 2) throw new Skip('an outline point that is not (x, y)'); return [num(p[0]), num(p[1])]; });
    return { loops: [polyLoop(pts, fillet, chamfer)] };
  };
  const frameList = (v: V | undefined): Frame[] | null => {
    if (v === undefined || v === null) return null;
    if (isFrame(v)) return [v];
    if (Array.isArray(v)) {
      if (v.length && v.every((x) => isFrame(x))) return v as Frame[];
      if (v.length >= 2 && v.every((x) => isN(x))) return [new Frame([num(v[0]), num(v[1]), v.length > 2 ? num(v[2]) : C(0)])];
      if (v.every((x) => Array.isArray(x))) return (v as V[][]).map((p) => new Frame([num(p[0]), num(p[1]), p.length > 2 ? num(p[2]) : C(0)]));
    }
    throw new Skip('a place that is not a frame or a point');
  };
  const place = (s: Solid | Group, kw: Record<string, V>, on: Frame | null): void => {
    if (on) s.base = on;
    (['x', 'y', 'z'] as const).forEach((k, i) => { if (kw[k] !== undefined) s.tr[i] = num(kw[k]); });
    (['rx', 'ry', 'rz'] as const).forEach((k, i) => { if (kw[k] !== undefined) s.rot[i] = num(kw[k]).v; });
  };
  const track = (s: Solid): Solid => { created.push(s); return s; };
  const absorbed = new Set<Solid>();
  const joints: JointRec[] = [];
  let asm: { name: string; items: Array<Solid | Group> } | null = null;
  const anyArg = (v: V | undefined, what: string): Solid | Group => { if (v && (isSolid(v) || isGrp(v))) return v; throw new Skip(`${what} needs a shape`); };
  const cloneAny = (x: Solid | Group): Solid | Group => {
    if (isGrp(x)) return { ...x, tr: [...x.tr] as [N, N, N], rot: [...x.rot], members: x.members.map((m) => cloneAny(m) as Solid | Group) };
    return track(cloneSolid(x));
  };
  /** a shape with everything joined into it, each placed in the world (a copy, nothing built) */
  const worldMembers = (s: Solid): Array<[Solid, 'add' | 'cut']> => {
    const F = solidFrame(s), out: Array<[Solid, 'add' | 'cut']> = [];
    const own = (c: Solid, base: Frame): Solid => { c.base = base; c.tr = [C(0), C(0), C(0)]; c.rot = [0, 0, 0]; c.fid = undefined; c.attached = undefined; return c; };
    out.push([own(cloneSolid(s), F), 'add']);
    for (const e of s.attached ?? []) {
      if (!('s' in e)) throw new Skip('a shape with holes or bevels was joined into another');
      out.push([own(cloneSolid(e.s), compose(F, e.rel)), e.kind]);
    }
    return out;
  };

  // ---- the s3d verbs ---------------------------------------------------------------------------------------------------------------------
  const s3d = (verb: string, a: V[], kw: Record<string, V>, line: number): V => {
    const arg = (i: number, key: string): V | undefined => (a.length > i ? a[i] : kw[key]);
    const nameOf = (v: V | undefined): string => (typeof v === 'string' ? v : 'Body');
    const solidArg = (v: V | undefined, what: string): Solid => { if (v && isSolid(v)) return v; throw new Skip(`${what} needs a solid`); };
    switch (verb) {
      case 'facets': case 'units': return null;
      case 'material': {
        const o = a[0];
        const kind = typeof a[1] === 'string' ? a[1] : undefined;
        const col = typeof kw.color === 'string' ? kw.color : kind ? MATERIAL_COLOR[kind] : undefined;
        const fin = kind ? MATERIAL_FINISH[kind] : undefined;
        const paint = (x: V): void => {
          if (isGrp(x)) x.members.forEach((m) => paint(m as V));
          else if (isSolid(x)) { if (!x.color && col) { x.color = col; x.finish = fin; } }
          else if (Array.isArray(x)) x.forEach(paint);
        };
        paint(o as V);
        return o;
      }
      case 'box': return track(Object.assign(newSolid('extrude', nameOf(a[0]), { loops: [rectLoop(num(a[1]), num(a[2]))] }, num(a[3]))));
      case 'cylinder': return track(newSolid('extrude', nameOf(a[0]), { loops: [circleLoop(num(a[1]))] }, num(a[2])));
      case 'tube': return track(newSolid('extrude', nameOf(a[0]), { loops: [circleLoop(num(a[1])), circleLoop(num(a[2]))] }, num(a[3])));
      case 'sphere': { const s = newSolid('sphere', nameOf(a[0]), { loops: [] }); s.d = num(a[1]); return track(s); }
      case 'cone': {
        const d = num(a[1]), h = num(a[2]), d2 = num(arg(3, 'd2') ?? C(0));
        const pts: P2[] = [[C(0), C(0)], [div(d, C(2)), C(0)]];
        if (d2.v !== 0) pts.push([div(d2, C(2)), h]);
        pts.push([C(0), h]);
        return track(newSolid('revolve', nameOf(a[0]), { loops: [polyLoop(pts)] }));
      }
      case 'rect': return { loops: [rectLoop(num(a[0]), num(a[1]), kw.r !== undefined ? num(kw.r) : a[2] !== undefined ? num(a[2]) : undefined, kw.chamfer !== undefined ? num(kw.chamfer) : undefined)] };
      case 'circle': return { loops: [circleLoop(num(a[0]))] };
      case 'slot': return { loops: [slotLoop(num(a[0]), num(a[1]))] };
      case 'polygon': return { loops: [regularPolygon(Math.round(num(a[0]).v), num(a[1]))] };
      case 'arc': {
        if (kw.through !== undefined || kw.to !== undefined) throw new Skip('an arc given by through and to points');
        const c = vec(kw.center ?? a[0] ?? [C(0), C(0)]);
        return { arc: true, c: [num(c[0]), num(c[1])], r: num(kw.r ?? a[1] ?? C(1)), start: num(kw.start ?? a[2] ?? C(0)), end: num(kw.end ?? a[3] ?? C(360)) };
      }
      case 'poly': {
        const f = kw.fillet ?? a[1] ?? C(0), c = kw.chamfer ?? C(0);
        const listOrN = (v: V): N | N[] => (Array.isArray(v) ? v.map((x) => num(x)) : num(v));
        return polyProfile(vec(a[0]), listOrN(f), listOrN(c));
      }
      case 'extrude': {
        const prof = a[1];
        if (!prof || !isProfile(prof)) throw new Skip('an extrude of something that is not an outline');
        if (kw.until !== undefined) throw new Skip('an extrude up to another shape');
        if (kw.twist !== undefined && num(kw.twist).v) throw new Skip('a twisted extrude');
        const s = newSolid('extrude', nameOf(a[0]), prof, num(arg(2, 'h') ?? C(0)));
        s.both = truthy(kw.both ?? false);
        if (kw.h2 !== undefined && num(kw.h2).v) throw new Skip('an extrude with a second depth');
        if (kw.taper !== undefined) s.taper = num(kw.taper);
        if (kw.on !== undefined) { const fl = frameList(kw.on); if (fl) s.base = fl[0]; }
        return track(s);
      }
      case 'revolve': {
        const p = a[1];
        const prof = Array.isArray(p) ? polyProfile(p, C(0), C(0)) : p;
        if (!prof || !isProfile(prof)) throw new Skip('a revolve of something that is not an outline');
        const s = newSolid('revolve', nameOf(a[0]), prof);
        s.angle = num(arg(2, 'angle') ?? C(360));
        return track(s);
      }
      case 'Frame': {
        const o = (kw.origin ?? a[0] ?? [C(0), C(0), C(0)]) as V; const origin = vec(o).map((x) => num(x));
        const nrm = kw.normal ?? a[1], up = kw.up ?? a[2];
        return new Frame(origin, nrm ? vec(nrm).map((x) => num(x).v) : [0, 0, 1], up ? vec(up).map((x) => num(x).v) : undefined);
      }
      case 'grid': {
        const nx = Math.round(num(a[0]).v), ny = Math.round(num(arg(1, 'ny') ?? C(1)).v), px = num(arg(2, 'px') ?? C(0)), py = num(arg(3, 'py') ?? C(0));
        if (kw.stagger !== undefined && truthy(kw.stagger)) throw new Skip('a staggered grid');
        const base = kw.on ? (frameList(kw.on) ?? [worldFrame()])[0] : worldFrame();
        const out: Frame[] = [];
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push(base.move(mul(C(i - (nx - 1) / 2), px), mul(C(j - (ny - 1) / 2), py), 0));
        return out;
      }
      case 'ring': {
        const n = Math.round(num(a[0]).v), r = num(a[1]), start = num(arg(2, 'start') ?? C(0)).v, ang = num(arg(3, 'angle') ?? C(360)).v;
        const base = kw.on ? (frameList(kw.on) ?? [worldFrame()])[0] : worldFrame();
        const step = Math.abs(ang - 360) < 1e-9 ? ang / n : n > 1 ? ang / (n - 1) : 0;
        const out: Frame[] = [];
        for (let k = 0; k < n; k++) {
          const t = ((start + step * k) * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
          const rad: [number, number, number] = [0, 1, 2].map((i) => base.x[i] * c + base.y[i] * s) as [number, number, number];
          const org = [0, 1, 2].map((i) => add(base.o[i], mul(C(rad[i]), r)));
          const z = base.z;
          out.push(new Frame(org, z, [z[1] * rad[2] - z[2] * rad[1], z[2] * rad[0] - z[0] * rad[2], z[0] * rad[1] - z[1] * rad[0]]));
        }
        return out;
      }
      case 'at': {
        const o = a[0];
        if (Array.isArray(o)) return o.map((x) => s3d('at', [x], kw, line));
        const s = anyArg(o, 'at');
        if (kw.anchor !== undefined || kw.scale !== undefined) throw new Skip('a placement by anchor or scale');
        const on = kw.on;
        if (Array.isArray(on) && on.length && on.every((x) => isFrame(x))) {
          return (on as Frame[]).map((f) => { const c = cloneAny(s); place(c, kw, f); return c; });
        }
        const fl = frameList(on);
        place(s, kw, fl ? fl[0] : null);
        return s;
      }
      case 'transform': {
        const o = a[0];
        if (Array.isArray(o)) return o.map((x) => s3d('transform', [x], kw, line));
        if (kw.mirror !== undefined) throw new Skip('a mirrored copy');
        const s = anyArg(o, 'transform');
        const [rx, ry, rz] = (['rx', 'ry', 'rz'] as const).map((k) => (kw[k] !== undefined ? num(kw[k]).v : 0));
        if (rx || ry || rz) s.base = compose(new Frame([0, 0, 0]).turn(rx, ry, rz), s.base);
        (['x', 'y', 'z'] as const).forEach((k, i) => { if (kw[k] !== undefined) s.base = new Frame(s.base.o.map((c, j) => (j === i ? add(c, num(kw[k])) : c)), s.base.z, s.base.y); });
        return s;
      }
      case 'copy': return cloneAny(anyArg(a[0], 'copy'));
      case 'delete': return null;
      case 'join': case 'cut': {
        const t = solidArg(a[0], verb);
        const ops = a.slice(1).flat(3).map((x) => solidArg(x as V, `${verb}`));
        const Finv = inverse(solidFrame(t));
        t.attached ??= [];
        for (const o of ops) {
          absorbed.add(o);
          for (const [c, mop] of worldMembers(o)) {
            if (verb === 'cut' && mop !== 'add') continue;
            t.attached.push({ s: c, kind: verb === 'join' && mop === 'add' ? 'add' : 'cut', rel: compose(Finv, c.base) });
          }
        }
        built(`${verb} ${t.name}${ops.length ? ` with ${ops.map((o) => o.name).join(', ')}` : ''}`);
        return t;
      }
      case 'hole': case 'pocket': case 'chamfer': case 'fillet': case 'soften': {
        const t = solidArg(a[0], verb);
        t.attached ??= [];
        t.attached.push({ verb, a, kw, line });
        return t;
      }
      case 'group': {
        const items = a.slice(1).flat(3).filter((x) => x !== null) as V[];
        for (const it of items) if (!isSolid(it) && !isGrp(it)) throw new Skip('a group member that is not a shape');
        return { kind: 'group', name: nameOf(a[0]) === 'Body' ? 'group' : nameOf(a[0]), members: items as Array<Solid | Group>, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() };
      }
      case 'assembly': {
        const items = a.slice(1).flat(3).filter((x) => x !== null) as V[];
        asm = { name: typeof a[0] === 'string' ? a[0] : 'assembly', items: items as Array<Solid | Group> };
        return null;
      }
      case 'local': {
        const part = anyArg(a[0], 'local');
        const f = solidFrame(part);
        const [x, y, z] = [0, 1, 2].map((i) => (a[1 + i] !== undefined ? num(a[1 + i]) : C(0)));
        let fr = new Frame(f.point(x, y, z), f.z, f.y);
        const rr = [0, 1, 2].map((i) => (kw[['rx', 'ry', 'rz'][i]] !== undefined ? num(kw[['rx', 'ry', 'rz'][i]]) : a[4 + i] !== undefined ? num(a[4 + i]) : C(0)));
        if (rr.some((v) => v.v)) fr = fr.turn(rr[0].v, rr[1].v, rr[2].v);
        fr.part = part;
        return fr;
      }
      case 'joint': {
        const child = anyArg(a[1], 'joint');
        const on = a[2];
        if (!on || !isFrame(on)) throw new Skip('a joint not placed on a frame made by local()');
        if (kw.follows !== undefined) throw new Skip('a joint that follows another');
        const rng = kw.range;
        joints.push({ name: String(a[0]), child, frame: on, kind: String(kw.kind ?? a[3] ?? 'revolute'), axis: String(kw.axis ?? 'normal'), range: Array.isArray(rng) && rng.length === 2 ? [num(rng[0]).v, num(rng[1]).v] : null });
        return child;
      }
      default: throw new Skip(`the Sand3D call ${verb}()`);
    }
  };

  // ---- expressions -----------------------------------------------------------------------------------------------------------------------
  const evalArgs = (args: Expr[], env: Env): V[] => { const out: V[] = []; for (const x of args) { if (x.k === 'star') out.push(...vec(ev(x.e, env))); else out.push(ev(x, env)); } return out; };

  function callFn(f: Fn, args: V[], kw: Record<string, V>, line: number): V {
    if (callDepth >= MAX_CALL_DEPTH) throw new Skip(`a function calls itself without end (more than ${MAX_CALL_DEPTH} calls deep): add a condition that stops it`, line);
    callDepth++;
    try { return callFn1(f, args, kw); } finally { callDepth--; }
  }
  function callFn1(f: Fn, args: V[], kw: Record<string, V>): V {
    const env = new Env(f.closure);
    if ('lambda' in f) { f.params.forEach((p, i) => env.vars.set(p, args[i] ?? null)); return ev(f.lambda, env); }
    let i = 0;
    for (const p of f.params) {
      if (p.star) { env.vars.set(p.name, args.slice(i)); i = args.length; continue; }
      env.vars.set(p.name, i < args.length ? args[i] : kw[p.name] !== undefined ? kw[p.name] : p.default !== undefined ? p.default : null);
      i += 1;
    }
    try { exec(f.body, env); } catch (e) { if (e instanceof Return) return e.v; throw e; }
    return null;
  }

  function method(base: V, name: string, a: V[], kw: Record<string, V>, line: number): V {
    if (isFrame(base)) {
      if (name === 'move') return base.move(num(kw.x ?? a[0] ?? C(0)), num(kw.y ?? a[1] ?? C(0)), num(kw.z ?? a[2] ?? C(0)));
      if (name === 'offset') return base.offset(num(a[0]));
      if (name === 'turn') return base.turn(num(kw.rx ?? a[0] ?? C(0)).v, num(kw.ry ?? a[1] ?? C(0)).v, num(kw.rz ?? a[2] ?? C(0)).v);
      if (name === 'point') return base.point(num(a[0] ?? C(0)), num(a[1] ?? C(0)), num(a[2] ?? C(0)));
    }
    if (Array.isArray(base) && base.every((x) => isFrame(x)) && base.length) {
      if (name === 'move') return (base as Frame[]).map((f) => f.move(num(kw.x ?? C(0)), num(kw.y ?? C(0)), num(kw.z ?? C(0))));
      if (name === 'turn') return (base as Frame[]).map((f) => f.turn(num(kw.rx ?? C(0)).v, num(kw.ry ?? C(0)).v, num(kw.rz ?? C(0)).v));
      if (name === 'offset') return (base as Frame[]).map((f) => f.offset(num(a[0])));
    }
    if (Array.isArray(base)) {
      if (name === 'append') { base.push(a[0]); return null; }
      if (name === 'extend') { base.push(...vec(a[0])); return null; }
    }
    if (isSolid(base) && name === 'face') {
      b.cut; // (the face frames below need the solid's size)
      if (!base.fid) { const tmp = cloneSolid(base); new Builder().emit(tmp, 'add'); base.bb = tmp.bb; }
      const f = solidFrame(base), top = a[0] === 'top';
      if (a[0] !== 'top' && a[0] !== 'bottom') throw new Skip(`the face '${fmt(a[0])}' of a shape`);
      const z = top ? (base.both ? div(base.h, C(2)) : base.h) : (base.both ? neg(div(base.h, C(2))) : C(0));
      const o = f.point(0, 0, z);
      return top ? new Frame(o, f.z, f.y) : new Frame(o, [-f.z[0], -f.z[1], -f.z[2]], f.y);
    }
    throw new Skip(`the method .${name}() (line ${line})`);
  }

  function ev(e: Expr, env: Env): V {
    switch (e.k) {
      case 'num': return C(e.v);
      case 'const': return e.v;
      case 'str': return e.v;
      case 'fstr': return e.parts.map((p) => (typeof p === 'string' ? p : fmt(ev(p, env)))).join('');
      case 'name': {
        if (e.id === 'True') return true; if (e.id === 'False') return false; if (e.id === 'None') return null;
        if (env.has(e.id)) return env.get(e.id) as V;
        if (e.id === 's3d') return { mod: 's3d' };
        if (e.id === 'math') return { mod: 'math' };
        if (['int', 'float', 'abs', 'min', 'max', 'round', 'len', 'range', 'enumerate', 'zip', 'reversed', 'list', 'tuple', 'str', 'sum', 'sorted', 'print', 'isinstance'].includes(e.id)) return { verb: e.id, mod: 'builtin' };
        throw new Skip(`the name '${e.id}' is not defined`, e.line);
      }
      case 'list': case 'tuple': return evalArgs(e.items, env);
      case 'dict': { const m = new Map<string, V>(); for (const [k, v] of e.entries) m.set(fmt(ev(k, env)), ev(v, env)); return { dict: m }; }
      case 'unary': {
        const v = ev(e.e, env);
        if (e.op === 'not') return !truthy(v);
        if (Array.isArray(v)) return e.op === '-' ? v.map((x) => neg(num(x))) : v;
        return e.op === '-' ? neg(num(v)) : num(v);
      }
      case 'bin': return binop(e.op, ev(e.l, env), ev(e.r, env));
      case 'cmp': {
        let l = ev(e.items[0], env);
        for (let i = 0; i < e.ops.length; i++) {
          const r = ev(e.items[i + 1], env), op = e.ops[i];
          let ok: boolean;
          if (op === 'in' || op === 'not in') { const inn = vec(r).some((x) => (isN(x) && isN(l) ? Math.abs(x.v - l.v) < 1e-12 : x === l)); ok = op === 'in' ? inn : !inn; }
          else if (op === 'is' || op === 'is not') ok = (op === 'is') === (l === r);
          else if (typeof l === 'string' || typeof r === 'string') ok = op === '==' ? l === r : op === '!=' ? l !== r : false;
          else { const a = num(l).v, c = num(r).v; ok = op === '<' ? a < c : op === '>' ? a > c : op === '<=' ? a <= c : op === '>=' ? a >= c : op === '==' ? a === c : a !== c; }
          if (!ok) return false;
          l = r;
        }
        return true;
      }
      case 'bool': { let v: V = e.op === 'and'; for (const x of e.items) { v = ev(x, env); if (e.op === 'and' ? !truthy(v) : truthy(v)) return v; } return v; }
      case 'ifexp': return truthy(ev(e.test, env)) ? ev(e.body, env) : ev(e.orelse, env);
      case 'lambda': return { fn: true, name: 'lambda', params: e.params, lambda: e.body, closure: env };
      case 'star': throw new Skip('a starred value outside a call');
      case 'slice': throw new Skip('a slice outside an index');
      case 'index': {
        const base = ev(e.e, env);
        if (e.idx.k === 'slice') { const l = vec(base), lo = e.idx.lo ? Math.trunc(num(ev(e.idx.lo, env)).v) : undefined, hi = e.idx.hi ? Math.trunc(num(ev(e.idx.hi, env)).v) : undefined; return l.slice(lo, hi); }
        const i = Math.trunc(num(ev(e.idx, env)).v), l = vec(base);
        const v = l[i < 0 ? l.length + i : i]; if (v === undefined) throw new Skip('an index outside a list', e.line);
        return v;
      }
      case 'comp': {
        const out: V[] = [];
        const gen = (k: number, env2: Env): void => {
          if (k === e.gens.length) { out.push(ev(e.elt, env2)); return; }
          const g = e.gens[k];
          for (const item of vec(ev(g.iter, env2))) { const env3 = new Env(env2); bind(g.target, item, env3); if (g.ifs.every((c) => truthy(ev(c, env3)))) gen(k + 1, env3); }
        };
        gen(0, env);
        return out;
      }
      case 'attr': {
        const base = ev(e.e, env);
        if (isMod(base)) {
          if (base.mod === 'math') return MATH_CONST.has(e.name) ? new N('pi', Math.PI) : { verb: e.name, mod: 'math' };
          return { verb: e.name, mod: 's3d' };
        }
        if (isFrame(base)) {
          if (e.name === 'origin') return [...base.o];
          if (e.name === 'normal' || e.name === 'z') return base.z.map((c) => C(c));
          if (e.name === 'x' || e.name === 'y') return (base as unknown as Record<string, number[]>)[e.name].map((c) => C(c));
        }
        return { verb: e.name, mod: 'builtin', self: base } as unknown as V;
      }
      case 'call': return call(e, env);
    }
  }

  function call(e: Extract<Expr, { k: 'call' }>, env: Env): V {
    const kw: Record<string, V> = {};
    for (const k of e.kwargs) kw[k.name] = ev(k.value, env);
    const a = evalArgs(e.args, env);
    // method call on a value: obj.method(...)
    if (e.fn.k === 'attr') {
      const base = ev(e.fn.e, env);
      if (!isMod(base)) return method(base, e.fn.name, a, kw, e.line);
    }
    const f = ev(e.fn, env);
    if (isFn(f)) return callFn(f, a, kw, e.line);
    if (isVerb(f)) {
      if (f.mod === 'math') return mathCall(f.verb, a);
      if (f.mod === 'builtin') return builtin(f.verb, a, kw, e.line);
      if (!KNOWN_VERBS.has(f.verb)) throw new Skip(`the Sand3D call ${f.verb}() is not supported yet`, e.line);
      try { return s3d(f.verb, a, kw, e.line); } catch (err) { if (err instanceof Skip && !err.line) err.line = e.line; throw err; }
    }
    throw new Skip('something that is not a function was called', e.line);
  }

  function binop(op: string, l: V, r: V): V {
    if (typeof l === 'string' || typeof r === 'string') { if (op === '+') return fmt(l) + fmt(r); if (op === '%' && typeof l === 'string') return fmtPercent(l, r); throw new Skip('a string operation'); }
    if (Array.isArray(l) || Array.isArray(r)) {
      if (op === '+' && Array.isArray(l) && Array.isArray(r)) return [...l, ...r];
      if (op === '*' && Array.isArray(l) && isN(r)) return Array.from({ length: Math.max(0, Math.trunc(r.v)) }, () => l).flat();
      if (Array.isArray(l) && Array.isArray(r) && (op === '+' || op === '-')) return l.map((x, i) => (op === '+' ? add(num(x), num(r[i])) : sub(num(x), num(r[i]))));
      if (Array.isArray(l) && isN(r) && (op === '*' || op === '/')) return l.map((x) => (op === '*' ? mul(num(x), r) : div(num(x), r)));
      if (isN(l) && Array.isArray(r) && op === '*') return r.map((x) => mul(num(x), l));
      throw new Skip('arithmetic on lists');
    }
    const a = num(l), c = num(r);
    switch (op) {
      case '+': return add(a, c);
      case '-': return sub(a, c);
      case '*': return mul(a, c);
      case '/': return div(a, c);
      case '//': return C(Math.floor(a.v / c.v));
      case '%': return new N(`mod(${a.t},${c.t})`, ((a.v % c.v) + c.v) % c.v);
      case '**': return new N(`(${a.t})^(${c.t})`, a.v ** c.v);
      default: throw new Skip(`the operator ${op}`);
    }
  }
  function fmtPercent(s: string, r: V): string {
    const vals = Array.isArray(r) ? r : [r]; let k = 0;
    return s.replace(/%[sd]/g, (m) => { const v = vals[k++]; return m === '%d' && isN(v) ? String(Math.trunc(v.v)) : fmt(v); });
  }

  // ---- statements ------------------------------------------------------------------------------------------------------------------------
  function bind(t: Expr, v: V, env: Env): void {
    if (t.k === 'name') { env.vars.set(t.id, v); return; }
    if (t.k === 'tuple' || t.k === 'list') { const l = vec(v); t.items.forEach((x, i) => bind(x, l[i] ?? null, env)); return; }
    throw new Skip('an assignment to something other than a name');
  }
  function topLevelNumber(s: Extract<Stmt, { k: 'assign' }>, v: V, env: Env): boolean {
    const t = s.targets[0];
    if (env !== globals || t.k !== 'name' || !isN(v) || s.targets.length !== 1) return false;
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(t.id) && !['pi', 'e', 'sqrt', 'sin', 'cos', 'tan', 'min', 'max', 'abs', 'mod'].includes(t.id)) {
      vars.push({ name: t.id, expr: v.t });
      env.vars.set(t.id, new N(t.id, v.v));
      return true;
    }
    return false;
  }
  function exec(body: Stmt[], env: Env): void {
    for (const s of body) {
      if (env === globals) {
        try { run1(s, env); } catch (e) { if (e instanceof Skip) skip(e.line || s.line, e.message); else if (e instanceof Return || e instanceof Break || e instanceof Continue) throw e; else throw e; }
      } else run1(s, env);
    }
  }
  function run1(s: Stmt, env: Env): void {
    switch (s.k) {
      case 'import': case 'pass': return;
      case 'assign': {
        const v = ev(s.value, env);
        if (topLevelNumber(s, v, env)) return;
        for (const t of s.targets) bind(t, v, env);
        return;
      }
      case 'augassign': {
        if (s.target.k !== 'name') throw new Skip('an update of something other than a name', s.line);
        const cur = ev(s.target, env), rhs = ev(s.value, env);
        if (Array.isArray(cur) && s.op === '+') { cur.push(...vec(rhs)); return; }
        env.vars.set(s.target.id, binop(s.op, cur, rhs));
        return;
      }
      case 'expr': ev(s.e, env); return;
      case 'def': env.vars.set(s.name, { fn: true, name: s.name, params: s.params.map((p) => ({ name: p.name, default: p.default ? ev(p.default, env) : undefined, star: p.star })), body: s.body, closure: env }); return;
      case 'return': throw new Return(s.e ? ev(s.e, env) : null);
      case 'break': throw new Break();
      case 'continue': throw new Continue();
      case 'if': exec2(truthy(ev(s.test, env)) ? s.body : s.orelse, env); return;
      case 'for': {
        for (const item of vec(ev(s.iter, env))) {
          if (++loopSteps > MAX_LOOP_STEPS) throw new Skip(`the loops run more than ${MAX_LOOP_STEPS} steps in all: make the ranges smaller`, s.line);
          bind(s.target, item, env);
          try { exec2(s.body, env); } catch (e) { if (e instanceof Break) return; if (e instanceof Continue) continue; throw e; }
        }
        exec2(s.orelse, env);
        return;
      }
      case 'while': { let guard = 0; while (truthy(ev(s.test, env))) { if (++guard > 100000 || ++loopSteps > MAX_LOOP_STEPS) throw new Skip('a loop that does not end', s.line); try { exec2(s.body, env); } catch (e) { if (e instanceof Break) return; if (e instanceof Continue) continue; throw e; } } return; }
    }
  }
  // nested blocks run statements directly so a skipped statement inside a loop or function stops that block with its reason
  function exec2(body: Stmt[], env: Env): void { for (const s of body) run1(s, env); }

  exec(program.body, globals);

  // a program that defines its work in a function (the entry) and builds an assembly there: run that function
  if (!asm) {
    for (const [nm, v] of globals.vars) {
      if (isFn(v) && 'body' in v && v.params.every((p) => p.default !== undefined || p.star) && mentionsAssembly(v.body)) {
        try { callFn(v, [], {}, 0); } catch (e) { if (e instanceof Skip) skip(e.line, `${nm}(): ${e.message}`); else if (!(e instanceof Return)) throw e; }
        if (asm) break;
      }
    }
  }
  const varList = vars.map((x) => ({ name: x.name, expr: x.expr }));
  if (asm) {
    const res = buildAssembly({ name, asm, joints, vars: varList, report, emitPart: (bld, members) => emitItems(bld, leaves(members), report) });
    return { part: res, report };
  }
  // a single part: the shapes that others were joined or cut into (or the last shape made)
  const roots = created.filter((x) => !absorbed.has(x) && x.attached?.length);
  const picked = roots.length ? roots : [...created].reverse().filter((x) => !absorbed.has(x)).slice(0, 1);
  const bld = new Builder();
  let face: Record<string, { color: string; finish?: string }> = {};
  try { face = emitItems(bld, leaves(picked), report); } catch (e) { if (e instanceof Skip) skip(e.line, e.message); else throw e; }
  if (!bld.feats.length) { report.skipped.push('nothing was built'); }
  const loose = created.filter((x) => !absorbed.has(x) && !picked.includes(x) && !x.attached?.length);
  if (loose.length && picked.length) report.notes.push(`${loose.length} shape(s) were made but not used in the part: ${loose.slice(0, 4).map((x) => x.name).join(', ')}${loose.length > 4 ? ', ...' : ''}`);
  const part: Record<string, unknown> = {
    format: 'ck-part', version: 1, name, upAxis: 'z', material: 'steel', rollback: null, counters: {},
    variables: varList, features: bld.feats, seq: bld.n + 1, bodyNames: { ...bld.names },
  };
  if (Object.keys(face).length) part.faceAppearance = face;
  void steps;
  return { part, report };

  // ---- part building: expansion of shapes into placed members, and running the deferred holes, pockets and bevels --------------------------
  function mentionsAssembly(body: Stmt[]): boolean {
    const hit = (e: unknown): boolean => {
      if (!e || typeof e !== 'object') return false;
      if (Array.isArray(e)) return e.some(hit);
      const o = e as Record<string, unknown>;
      if (o.k === 'attr' && o.name === 'assembly') return true;
      return Object.values(o).some(hit);
    };
    return hit(body);
  }
  function composeSolid(inner: Frame, s: Solid): Solid {
    const c = cloneSolid(s);
    c.attached = undefined;
    c.base = isWorld(s.base) ? inner : compose(inner, s.base);
    return c;
  }
  /** the shapes of a list of members, in order, each as (shape, op), or a deferred hole / pocket / bevel; nested groups are flattened */
  function leaves(members: Array<Solid | Group>): Item[] {
    const out: Item[] = [];
    for (const m of members) {
      if (isGrp(m)) {
        const inner = solidFrame(m);
        for (const it of leaves(m.members)) {
          if ('verb' in it) throw new Skip('a hole or bevel on a shape inside a nested group');
          out.push({ s: composeSolid(inner, it.s), op: it.op });
        }
        continue;
      }
      out.push({ s: m, op: 'add' });
      const F = solidFrame(m);
      for (const e of m.attached ?? []) {
        if ('verb' in e) { out.push({ ...e, target: m }); continue; }
        const c = cloneSolid(e.s); c.base = compose(F, e.rel); c.tr = [C(0), C(0), C(0)]; c.rot = [0, 0, 0]; c.fid = undefined; c.attached = undefined;
        out.push({ s: c, op: e.kind, root: m });
      }
    }
    return out;
  }
  function runOp(bld: Builder, it: Extract<Item, { verb: string }>): void {
    const t = it.target, a = it.a as V[], kw = it.kw as Record<string, V>;
    switch (it.verb) {
      case 'hole': {
        const d = num(a[1]), on = kw.on ?? a[2];
        const pointLike = on === undefined || (Array.isArray(on) && (on.length === 0 || on.every((x) => isN(x) || (Array.isArray(x) && x.every(isN)))));
        const frames = frameList(on === undefined ? [C(0), C(0)] : on) ?? [];
        const csk = kw.csk, cb = kw.cbore;
        bld.hole(t, d, frames, pointLike, {
          depth: kw.depth !== undefined ? num(kw.depth) : undefined,
          cbore: cb ? [num(vec(cb)[0]), num(vec(cb)[1])] : undefined,
          csk: csk ? (isN(csk) ? [csk, C(90)] : [num(vec(csk)[0]), num(vec(csk)[1])]) : undefined,
        });
        built(`hole of diameter ${d.v} in ${t.name}${frames.length > 1 ? ` (${frames.length} places)` : ''}`);
        return;
      }
      case 'pocket': {
        const prof = a[1]; if (!prof || !isProfile(prof)) throw new Skip('a pocket of something that is not an outline');
        bld.pocket(t, prof, frameList(kw.on), kw.depth !== undefined ? num(kw.depth) : a[2] !== undefined ? num(a[2]) : null);
        built(`pocket in ${t.name}`);
        return;
      }
      default: {
        if (it.verb === 'soften') throw new Skip('softening of all sharp edges');
        const verb = it.verb as 'chamfer' | 'fillet', d = num(a[1]);
        const edges = kw.edges ?? a[2] ?? 'all';
        const names = typeof edges === 'string' ? edges.split(/[\s,]+/).filter(Boolean) : Array.isArray(edges) ? edges.map((x) => String(x)) : [];
        bld.bevel(verb, t, d, names, { d2: kw.d2 !== undefined ? num(kw.d2) : undefined, angle: kw.angle !== undefined ? num(kw.angle) : undefined });
        built(`${verb} of the ${names.join(' ')} edges of ${t.name}`);
      }
    }
  }
  function emitItems(bld: Builder, items: Item[], rep: Report): Record<string, { color: string; finish?: string }> {
    const colors: Record<string, { color: string; finish?: string }> = {};
    let acc: [number[], number[]] | null = null;
    let missed = 0;
    for (const it of items) {
      if ('verb' in it) {
        try { runOp(bld, it); } catch (e) { if (e instanceof Skip) rep.skipped.push(`line ${it.line}: ${e.message}`); else throw e; }
        continue;
      }
      const { s, op } = it;
      if (s.kind === 'extrude' && Math.abs(s.h.v) < 1e-12) continue;
      if (op === 'cut' && acc && bld.misses(s, acc)) { missed += 1; continue; }
      try { bld.emit(s, op); } catch (e) { if (e instanceof Skip) { rep.skipped.push(`${s.name}: ${e.message}`); continue; } throw e; }
      if (op === 'add' && s.bb && it.root?.bb) it.root.bb = [it.root.bb[0].map((v, i) => Math.min(v, s.bb![0][i])), it.root.bb[1].map((v, i) => Math.max(v, s.bb![1][i]))];
      if (op === 'add' && s.bb) acc = acc ? [acc[0].map((v, i) => Math.min(v, s.bb![0][i])), acc[1].map((v, i) => Math.max(v, s.bb![1][i]))] : s.bb;
      if (op === 'add') rep.built.push(`${s.kind === 'extrude' ? 'extrusion' : s.kind} ${s.name}`);
      if (op === 'add' && s.fid && s.color) colors[`${s.fid}.*`] = { color: s.color, ...(s.finish ? { finish: s.finish } : {}) };
    }
    if (missed) rep.notes.push(`${missed} cut(s) that missed the body were left out`);
    return colors;
  }
}

export type Item = { s: Solid; op: 'add' | 'cut'; root?: Solid } | { verb: string; a: unknown[]; kw: Record<string, unknown>; line: number; target: Solid };

const MATERIAL_COLOR: Record<string, string> = { steel: '#8b939c', brushed_steel: '#a3a8ad', aluminium: '#c9ccd0', chrome: '#d9dde0', painted_metal: '#6e7378', plastic: '#2b2d31', glossy_plastic: '#2b2d31', rubber: '#1c1c1e', glass: '#9fb4c4', oak: '#8a5a2b', walnut: '#5a3a24', pine: '#c9a26b', birch: '#d7c08f', brass: '#b8923f', copper: '#b46a3c', ceramic: '#e8e6df', fabric: '#6f6a63', leather: '#5b3a29', concrete: '#9a9a96', marble: '#d8d6d0' };
const MATERIAL_FINISH: Record<string, string> = { steel: 'brushed', brushed_steel: 'brushed', aluminium: 'brushed', chrome: 'chrome', painted_metal: 'matte', plastic: 'plastic', glossy_plastic: 'plastic', rubber: 'matte', glass: 'glass' };
