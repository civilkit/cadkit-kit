// Walks the syntax tree of a Python CAD program (never runs Python) and builds a part. Numbers stay symbolic: a program constant becomes a
// document variable and every dimension written with it stays "=expression". Anything the importer does not understand is skipped and listed.
import type { Expr, Program, Stmt } from './ast';
import { Builder, type LookJson, cloneSolid, isGroup, newSolid, solidFrame, type Att, type Group, type Solid } from './builder';
import { buildAssembly, type JointRec } from './art';
import { add, C, circleLoop, compose, cross, div, dot, norm3, type V3, ellipseLoop, superellipseLoop, Frame, inverse, isN, isWorld, mul, N, neg, pathCurve, pathFrames, polyLoop, rectLoop, regularPolygon, Skip, slotLoop, splineWithTangents, sub, worldFrame, type Loop, type P2, type Profile } from './geom';
import { lin } from './geom';
import { PyRandom } from './pyrandom';
import { castRay, outline, scatterOn, skins } from './surface';
import { convexHull, facetBall, facetCone, noise3, offsetPolygon, spike, type Mesh } from './poly';

type Fn = { fn: true; name: string; params: Array<{ name: string; default?: V; star?: boolean }>; body: Stmt[]; closure: Env } | { fn: true; name: string; params: string[]; defaults?: Array<V | undefined>; lambda: Expr; closure: Env };
type Verb = { verb: string; mod: 's3d' | 'math' | 'builtin' | 'np' | 'random' | 'nprandom' };
/** a module: sand3d, math, numpy (a few array helpers as plain lists), random (CPython's generator); `other` is any other module, named */
type Mod = { mod: 's3d' | 'math' | 'np' | 'random' | 'nprandom' | 'other'; name?: string };
/** a random.Random(seed) object */
type Rng = { rng: PyRandom };
type Arc = { arc: true; c: P2; r: N; start: N; end: N };
/** a 2D spline inside a poly() outline: through `pts`, with a tangent at each end when given */
type Spl2 = { spline2: P2[]; tangents?: [[number, number], [number, number]] };
/** a tangent_arc(to) run inside a poly outline */
type Tan = { tangentTo: P2 };
/** a shape (or frames) that could not be made: it passes through placements and materials, groups and joins leave it out; `gone` is why */
type Gone = { gone: string };
export type V = N | string | boolean | null | V[] | Frame | Profile | Solid | Group | Fn | Verb | Mod | Arc | Spl2 | Tan | Rng | Gone | { dict: Map<string, V> } | { ellipsis: true };

class Env {
  vars = new Map<string, V>();
  constructor(public parent: Env | null = null) {}
  get(id: string): V | undefined { return this.vars.has(id) ? this.vars.get(id) : this.parent?.get(id); }
  has(id: string): boolean { return this.vars.has(id) || !!this.parent?.has(id); }
}
class Return { constructor(public v: V) {} }
class Break {}
class Continue {}

export interface Report { built: string[]; skipped: string[]; notes: string[]; /** about how many triangles the view will draw (worked out from the features, on the high side) */ triangles?: number; /** set when the program was built lighter to fit the view: the step, 1 to 3 (the note in `notes` says how) */ lighter?: number }
/** `lines`: the line of the program (from 1) that made each body (by the id of its feature) and, for an assembly, each part (by the id of its component) */
export interface Result { part: Record<string, unknown>; report: Report; lines: Record<string, number> }

/** Most numbers one range() may make, and most loop steps a script may take in all: a script that asks for more stops with a plain error instead of freezing the app. */
const MAX_RANGE = 100_000;
const MAX_LOOP_STEPS = 1_000_000;
const MAX_CALL_DEPTH = 200;
/** most shapes in one part of an assembly before the part is made into several */
const PART_SHAPES = 60;
/** a station() made inside facets(n) with n up to this is a polygon of n sides */
const FACET_SIDES = 12;
/** named values on a list (the tips of branches()) */
const ATTRS = Symbol('attrs');
const isFn = (v: V): v is Fn => !!v && typeof v === 'object' && !Array.isArray(v) && 'fn' in v;
const isVerb = (v: V): v is Verb => !!v && typeof v === 'object' && !Array.isArray(v) && 'verb' in v;
const isMod = (v: V): v is Mod => !!v && typeof v === 'object' && !Array.isArray(v) && 'mod' in v && !('verb' in v);
const isFrame = (v: V): v is Frame => v instanceof Frame;
const isSolid = (v: V): v is Solid => !!v && typeof v === 'object' && !Array.isArray(v) && 'kind' in v && 'profile' in v;
const isGrp = (v: V): v is Group => isGroup(v);
const isProfile = (v: V): v is Profile => !!v && typeof v === 'object' && !Array.isArray(v) && 'loops' in v;
const isArc = (v: V): v is Arc => !!v && typeof v === 'object' && !Array.isArray(v) && 'arc' in v;
/** a tangent_arc(to) run inside a poly outline: an arc leaving the previous point along the outline, ending at `to` */
const isTan = (v: V): v is Tan => !!v && typeof v === 'object' && !Array.isArray(v) && 'tangentTo' in v;
const isSpl2 = (v: V): v is Spl2 => !!v && typeof v === 'object' && !Array.isArray(v) && 'spline2' in v;
const isGone = (v: V | undefined): v is Gone => !!v && typeof v === 'object' && !Array.isArray(v) && 'gone' in v;
const isRng = (v: V): v is Rng => !!v && typeof v === 'object' && !Array.isArray(v) && 'rng' in v;
const isDict = (v: V): v is { dict: Map<string, V> } => !!v && typeof v === 'object' && !Array.isArray(v) && 'dict' in v;
/** a numpy array is a plain list marked as one: arithmetic on it is element by element (on a Python list `+` joins and `*` repeats) */
const ND = Symbol('ndarray');
const nd = (xs: V[]): V[] => { Object.defineProperty(xs, ND, { value: true }); return xs; };
const isNd = (v: V): boolean => Array.isArray(v) && !!(v as unknown as Record<symbol, boolean>)[ND];

const KNOWN_VERBS = new Set(['hull', 'offset', 'shell', 'bbox', 'lay', 'tufts', 'branches', 'smooth', 'station', 'bend', 'vary', 'Frames', 'along', 'snap', 'scatter', 'displace', 'noise', 'scale', 'box', 'cylinder', 'tube', 'cone', 'sphere', 'torus', 'ellipse', 'intersect', 'loft', 'wire', 'sweep', 'tangent_arc', 'helix', 'spiral', 'wedge', 'dome', 'superellipse', 'knurl', 'thread', 'text', 'frame', 'spline', 'rect', 'circle', 'slot', 'polygon', 'poly', 'arc', 'extrude', 'revolve', 'Frame', 'grid', 'ring', 'at', 'transform', 'join', 'cut', 'hole', 'pocket', 'chamfer', 'fillet', 'soften', 'copy', 'delete', 'material', 'split', 'facets', 'units', 'group', 'assembly', 'local', 'joint', 'pose', 'seat', 'Handle', 'attach']);
const MATH_CONST = new Set(['pi']);
/** the verbs that give back a shape they were given that could not be made */
const PASS_GONE = new Set(['lay', 'shell', 'split', 'at', 'material', 'transform', 'copy', 'smooth', 'bend', 'displace', 'scale', 'fillet', 'chamfer', 'soften', 'hole', 'pocket', 'join', 'cut', 'intersect', 'delete', 'local', 'extrude', 'revolve']);
/** the verbs whose failure leaves their shape out (a gone value) instead of stopping the program */
/** the metric sizes of the kernel's thread tables: [major diameter, pitch] */
const METRIC_COARSE: Array<[number, number]> = [[1, 0.25], [1.1, 0.25], [1.2, 0.25], [1.4, 0.3], [1.6, 0.35], [1.8, 0.35], [2, 0.4], [2.2, 0.45], [2.5, 0.45], [3, 0.5], [3.5, 0.6], [4, 0.7], [4.5, 0.75], [5, 0.8], [6, 1], [7, 1], [8, 1.25], [9, 1.25], [10, 1.5], [11, 1.5], [12, 1.75], [14, 2], [16, 2], [18, 2.5], [20, 2.5], [22, 2.5], [24, 3], [27, 3], [30, 3.5], [33, 3.5], [36, 4], [39, 4], [42, 4.5], [45, 4.5], [48, 5], [52, 5], [56, 5.5]];
const METRIC_FINE: Array<[number, number]> = [[1, 0.2], [2, 0.25], [2.5, 0.35], [6, 0.5], [8, 0.75], [8, 1], [10, 0.75], [10, 1], [10, 1.25], [12, 1], [12, 1.25], [12, 1.5], [14, 1], [14, 1.5], [16, 1], [16, 1.5], [18, 1.5], [18, 2], [20, 1], [20, 1.5], [20, 2], [22, 1.5], [22, 2], [24, 1.5], [24, 2], [25, 1.5], [27, 1.5], [27, 2], [30, 1], [30, 1.5], [30, 2], [32, 1.5], [33, 1.5], [33, 2], [36, 1.5], [36, 2], [36, 3], [39, 1.5], [39, 3], [40, 1.5], [42, 1.5], [44, 1], [44, 1.5], [45, 1.5], [48, 0.75], [48, 1.5], [48, 2], [50, 1.5], [52, 1.5], [56, 1.5], [60, 1.5], [64, 2]];
const SOFT_VERBS = new Set(['wire', 'sweep', 'loft', 'station', 'along', 'scatter', 'hull', 'tufts']);
/** on a list snap() gave back with points left out: where those points were given (an index past the end reads one, as a placeholder) */
const SNAP_MISS = Symbol('snapMiss');

/** `off`: verbs to treat as not built (the importer's fallback when the kernel cannot build a part with them) */
export interface InterpretOptions { /** how light the shapes are made (0: as the program asks; each step up draws round and smooth shapes with fewer flat sides) */ light?: number; off?: readonly string[]; /** verbs to leave out of one part of an assembly, by part label */ partOff?: Record<string, readonly string[]>;
  /** told of every shape that became a body, as it is built: placed in its part (`label`: the part of an assembly, '' for a single part), with its feature id, colour and line (the preview mesh is made from these, see preview.ts) */
  shape?: (s: Solid, label: string) => void }
export function interpret(program: Program, name: string, opts: InterpretOptions = {}): Result {
  const off = new Set(opts.off ?? []);
  const report: Report = { built: [], skipped: [], notes: [] };
  const b = new Builder();
  const vars: Array<{ name: string; expr: string }> = [];
  const globals = new Env();
  const created: Solid[] = [];
  let steps = 0;

  /** the skips that stopped a statement (and so maybe the program): the first is named when only the last shape made is shown */
  const stops: string[] = [];
  const skip = (line: number, msg: string): void => { stops.push(`line ${line}: ${msg}`); if (report.skipped.length < 40) report.skipped.push(`line ${line}: ${msg}`); };
  /** a call that is left out but does not stop the program: one entry per line and reason, with how many times (and the largest amount) */
  const counted = new Map<string, { i: number; n: number; max: number }>();
  const skipKeep = (line: number, msg: string, amount?: { v: number; unit: string }): void => {
    const key = `${line}|${msg}`, hit = counted.get(key);
    const text = (n: number, max: number): string => `line ${line}: ${msg}${n > 1 ? ` (${n} times${amount ? `, up to ${Math.round(max * 1000) / 1000} ${amount.unit}` : ''})` : amount ? ` (${Math.round(max * 1000) / 1000} ${amount.unit})` : ''}`;
    if (hit) { hit.n += 1; if (amount) hit.max = Math.max(hit.max, Math.abs(amount.v)); report.skipped[hit.i] = text(hit.n, hit.max); return; }
    if (report.skipped.length >= 40) return;
    counted.set(key, { i: report.skipped.length, n: 1, max: Math.abs(amount?.v ?? 0) });
    report.skipped.push(text(1, Math.abs(amount?.v ?? 0)));
  };
  const built = (msg: string): void => { report.built.push(msg); };
  const noted = new Set<string>();
  /** a note said once per import */
  const note = (key: string, msg: string): void => { if (!noted.has(key)) { noted.add(key); report.notes.push(msg); } };

  // ---- values ---------------------------------------------------------------------------------------------------------------------------
  const num = (v: V, what = 'a dimension'): N => {
    if (isN(v)) return v;
    if (typeof v === 'boolean') return C(v ? 1 : 0);
    throw new Skip(`${what} was not a number`);
  };
  const vec = (v: V): V[] => { if (Array.isArray(v)) return v; throw new Skip('a list or point was expected'); };
  /** what a for loop walks: a list, the keys of a dictionary, the characters of a string */
  const items = (v: V): V[] => { if (Array.isArray(v)) return v; if (isDict(v)) return [...v.dict.keys()]; if (isGone(v)) return [] /* frames that could not be made (already reported): nothing to walk */; if (typeof v === 'string') return [...v]; throw new Skip('a list or point was expected'); };
  const fmt = (v: V): string => (typeof v === 'string' ? v : isN(v) ? (Number.isInteger(v.v) ? String(v.v) : String(v.v)) : v === null ? 'None' : String(v));
  const truthy = (v: V): boolean => (isN(v) ? v.v !== 0 : Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.length > 0 : isDict(v) ? v.dict.size > 0 : !!v);
  const same = (x: V, y: V): boolean => (isN(x) && isN(y) ? Math.abs(x.v - y.v) < 1e-12 : typeof x === 'boolean' && isN(y) ? Math.abs((x ? 1 : 0) - y.v) < 1e-12 : typeof y === 'boolean' && isN(x) ? same(y, x)
    : Array.isArray(x) && Array.isArray(y) ? x.length === y.length && x.every((q, i) => same(q, y[i])) : x === y);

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
      case 'trunc': return C(Math.trunc(x!.v));
      case 'round': return C(Math.round(x!.v));
      case 'fabs': case 'abs': return new N(`abs(${x!.t})`, Math.abs(x!.v));
      case 'sign': return C(Math.sign(x!.v));
      case 'exp': return C(Math.exp(x!.v));
      case 'log': return C(a[1] !== undefined ? Math.log(x!.v) / Math.log(num(a[1]).v) : Math.log(x!.v));
      case 'log10': return C(Math.log10(x!.v));
      case 'log2': return C(Math.log2(x!.v));
      case 'pow': return new N(`(${x!.t})^(${num(a[1]).t})`, x!.v ** num(a[1]).v);
      case 'copysign': return C(Math.abs(x!.v) * (Math.sign(num(a[1]).v) || 1));
      case 'fmod': return C(x!.v % num(a[1]).v);
      case 'isclose': return Math.abs(x!.v - num(a[1]).v) <= Math.max(1e-9 * Math.max(Math.abs(x!.v), Math.abs(num(a[1]).v)), 0);
      case 'dist': { const p = vec(a[0]), q = vec(a[1]); return new N(`sqrt(${p.map((_, i) => `((${num(p[i]).t})-(${num(q[i]).t}))^2`).join('+')})`, Math.sqrt(p.reduce((s: number, _, i) => s + (num(p[i]).v - num(q[i]).v) ** 2, 0))); }
      default: throw new Skip(`the function math.${fnName}`);
    }
  };

  let loopSteps = 0;
  /** the sides a round outline is drawn with inside `with s3d.facets(n):` (null outside one); `facetsSet`: what the last facets() call asked for */
  let facets: number | null = null, facetsSet: number | null | undefined;
  let callDepth = 0;
  /** a colour field is being read at one point: numpy's arrays are single numbers there (masks, where and stack work on them) */
  let fieldCall = false;
  const light = opts.light ?? 0;
  /** the flat sides a round or smooth shape is drawn with here (0: it stays round). The program's own facets(n) up to FACET_SIDES is followed;
   *  a lighter import (`light`) also follows larger counts as FACET_SIDES, and from step 2 draws every such shape with 8, then 6 sides */
  const sidesHere = (): number => {
    const f = facets !== null && facets >= 3 ? facets : 0;
    if (light >= 2) { const cap = light >= 3 ? 6 : 8; return f ? Math.min(f, cap) : cap; }
    if (light === 1) return f ? Math.min(f, FACET_SIDES) : 0;
    return f && f <= FACET_SIDES ? f : 0;
  };
  const polySolid = (name: string, mesh: Mesh[]): Solid => { const s = newSolid('poly', name, { loops: [] }); s.mesh = mesh; return s; };
  const builtin = (fnName: string, a: V[], kw: Record<string, V>, line: number): V => {
    switch (fnName) {
      case 'int': { if (typeof a[0] === 'string' && a[1] !== undefined) { const v = parseInt(a[0].trim().replace(/^([-+]?)0[xXoObB]/, '$1'), Math.trunc(num(a[1]).v) || 10); if (!Number.isFinite(v)) throw new Skip(`int('${a[0]}', ${fmt(a[1])})`); return C(v); } return typeof a[0] === 'string' && /^\s*[-+]?\d+\s*$/.test(a[0]) ? C(parseInt(a[0], 10)) : C(Math.trunc(num(a[0]).v)); }
      case 'float': return typeof a[0] === 'string' ? (/^\s*[-+]?(inf|infinity)\s*$/i.test(a[0]) ? C(a[0].includes('-') ? -Infinity : Infinity) : Number.isFinite(Number(a[0])) ? C(Number(a[0])) : (() => { throw new Skip(`float('${a[0]}')`); })()) : a[0] === undefined ? C(0) : num(a[0]);
      case 'bool': return truthy(a[0] ?? false);
      case 'abs': { const x = num(a[0]); return new N(`abs(${x.t})`, Math.abs(x.v)); }
      case 'min': case 'max': {
        const xs0 = a.length === 1 ? items(a[0]) : a;
        if (!xs0.length) { if (kw.default !== undefined) return kw.default; throw new Skip(`${fnName}() of an empty list`); }
        const key = kw.key;
        if (key !== undefined && key !== null) {
          if (!isFn(key) && !isVerb(key)) throw new Skip(`${fnName}() with a key that is not a function`);
          const ks = xs0.map((x) => num(isFn(key) ? callFn(key, [x], {}, line) : builtin((key as Verb).verb, [x], {}, line)).v);
          let bi = 0; ks.forEach((k, i) => { if (fnName === 'min' ? k < ks[bi] : k > ks[bi]) bi = i; });
          return xs0[bi];
        }
        if (xs0.every((x) => typeof x === 'string')) return (xs0 as string[]).reduce((p, q) => ((fnName === 'min' ? q < p : q > p) ? q : p));
        const xs = xs0.map((x) => num(x));
        const best = xs.reduce((p, q) => ((fnName === 'min' ? q.v < p.v : q.v > p.v) ? q : p));
        return new N(`${fnName}(${xs.map((x) => x.t).join(',')})`, best.v);
      }
      case 'round': {
        if (a[1] !== undefined && a[1] !== null) { const k = Math.trunc(num(a[1]).v), f = 10 ** k; return C(Math.round(num(a[0]).v * f) / f); }
        // Python rounds a half to the even neighbour
        const x = num(a[0]).v, r = Math.round(x);
        return C(Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r);
      }
      case 'len': return C(isDict(a[0]) ? a[0].dict.size : typeof a[0] === 'string' ? a[0].length : items(a[0]).length);
      case 'any': return items(a[0]).some(truthy);
      case 'all': return items(a[0]).every(truthy);
      case 'pow': return binop('**', a[0], a[1]);
      case 'divmod': { const x = num(a[0]).v, y = num(a[1]).v; return [C(Math.floor(x / y)), C(x - Math.floor(x / y) * y)]; }
      case 'dict': {
        const m = new Map<string, V>();
        if (a[0] !== undefined) { if (isDict(a[0])) for (const [k, v] of a[0].dict) m.set(k, v); else for (const kv of items(a[0])) { const p = vec(kv); m.set(fmt(p[0]), p[1]); } }
        for (const [k, v] of Object.entries(kw)) m.set(k, v);
        return { dict: m };
      }
      case 'set': { const out: V[] = []; for (const x of items(a[0] ?? [])) if (!out.some((y) => same(x, y))) out.push(x); return out; }
      case 'map': {
        const f = a[0];
        if (!isFn(f) && !isVerb(f)) throw new Skip('map() with something that is not a function');
        const ls = a.slice(1).map(items), n = Math.min(...ls.map((l) => l.length));
        return Array.from({ length: n }, (_, i) => (isFn(f) ? callFn(f, ls.map((l) => l[i]), {}, line) : callVerb(f, ls.map((l) => l[i]), {}, line)));
      }
      case 'filter': {
        const f = a[0];
        return items(a[1]).filter((x) => (f === null ? truthy(x) : isFn(f) ? truthy(callFn(f, [x], {}, line)) : truthy(callVerb(f as Verb, [x], {}, line))));
      }
      case 'hasattr': return false;
      case 'range': { const r = a.map((x) => num(x).v); const [s, e, st] = r.length === 1 ? [0, r[0], 1] : [r[0], r[1], r[2] ?? 1]; if (!(st !== 0) || !Number.isFinite(s + e + st)) throw new Skip(`range() needs a step that is not 0 (line ${line})`, line);
        const count = Math.ceil((e - s) / st);
        if (count > MAX_RANGE) throw new Skip(`range() of ${count > 1e15 ? 'more than 1000000000000000' : count} numbers is too many (the most is ${MAX_RANGE}) (line ${line})`, line);
        const out: V[] = []; for (let i = s; st > 0 ? i < e : i > e; i += st) out.push(C(i)); return out; }
      case 'enumerate': { const st = a[1] ?? kw.start; const s0 = st !== undefined ? Math.trunc(num(st).v) : 0; return items(a[0]).map((x, i) => [C(i + s0), x]); }
      case 'zip': { const ls = a.map(items); return Array.from({ length: Math.min(...ls.map((l) => l.length)) }, (_, i) => ls.map((l) => l[i])); }
      case 'reversed': return [...items(a[0])].reverse();
      case 'list': case 'tuple': return [...items(a[0] ?? [])];
      case 'str': return fmt(a[0] ?? '');
      case 'sum': return items(a[0]).reduce((s: N, x) => add(s, num(x)), a[1] !== undefined ? num(a[1]) : C(0));
      case 'sorted': {
        const xs = [...items(a[0])];
        const key = kw.key;
        const k = (x: V): V => (key && isFn(key) ? callFn(key, [x], {}, line) : x);
        const ks = new Map(xs.map((x) => [x, k(x)] as [V, V]));
        const cmp = (p: V, q: V): number => { const kp = ks.get(p) as V, kq = ks.get(q) as V; return typeof kp === 'string' && typeof kq === 'string' ? (kp < kq ? -1 : kp > kq ? 1 : 0) : Array.isArray(kp) && Array.isArray(kq) ? num(kp[0]).v - num(kq[0]).v : num(kp).v - num(kq).v; };
        xs.sort(cmp);
        return kw.reverse !== undefined && truthy(kw.reverse) ? xs.reverse() : xs;
      }
      case 'print': return null;
      case 'isinstance': return false;
      default: throw new Skip(`the Python function ${fnName}() (line ${line})`);
    }
  };
  const BUILTINS = ['int', 'float', 'bool', 'abs', 'min', 'max', 'round', 'len', 'range', 'enumerate', 'zip', 'reversed', 'list', 'tuple', 'str', 'sum', 'sorted', 'print', 'isinstance',
    'any', 'all', 'pow', 'divmod', 'dict', 'set', 'map', 'filter', 'hasattr'];

  // ---- profiles and solids ---------------------------------------------------------------------------------------------------------------
  const arcPoint = (a: Arc, deg: N): P2 => {
    // the angles of arc() are degrees (the kernel's cos and sin take degrees too); trigText takes the radians of Python's math
    const cs = (fn: 'cos' | 'sin'): N => {
      const val = (Math as unknown as Record<string, (n: number) => number>)[fn]((deg.v * Math.PI) / 180);
      return /^-?[0-9.]+$/.test(deg.t) ? C(Math.round(val * 1e12) / 1e12) : new N(`${fn}(${deg.t})`, val);
    };
    return [add(a.c[0], mul(a.r, cs('cos'))), add(a.c[1], mul(a.r, cs('sin')))];
  };
  const polyProfile = (items: V[], fillet: N | N[], chamfer: N | N[]): Profile => {
    if (items.some((x) => isArc(x) || isSpl2(x) || isTan(x))) {
      const ents: Loop['ents'] = [];
      let cur: P2 | null = null, first: P2 | null = null;
      // the direction the outline leaves `cur` in (for a tangent_arc): of the last line or arc; unknown after a spline
      let dir: [number, number] | null = null;
      const unit = (x: number, y: number): [number, number] | null => { const l = Math.hypot(x, y); return l > 1e-12 ? [x / l, y / l] : null; };
      const same = (p: P2, q: P2): boolean => Math.abs(p[0].v - q[0].v) < 1e-9 && Math.abs(p[1].v - q[1].v) < 1e-9;
      for (const it of items) {
        if (isArc(it)) {
          const pa = arcPoint(it, it.start), pb = arcPoint(it, it.end), ccw = it.end.v > it.start.v;
          if (cur && !same(cur, pa)) ents.push({ t: 'line', a: cur, b: pa });
          first ??= pa;
          ents.push(ccw ? { t: 'arc', c: it.c, a: pa, b: pb } : { t: 'arc', c: it.c, a: pb, b: pa });
          { const rx = pb[0].v - it.c[0].v, ry = pb[1].v - it.c[1].v; dir = ccw ? unit(-ry, rx) : unit(ry, -rx); }
          cur = pb;
        } else if (isSpl2(it)) {
          // the outline goes through the spline from its first point to its last; a gap to the point before it is closed by a line
          const ps = it.spline2, p0 = ps[0], pn = ps[ps.length - 1];
          if (cur && !same(cur, p0)) ents.push({ t: 'line', a: cur, b: p0 });
          first ??= p0;
          ents.push(it.tangents ? { t: 'spline', pts: ps, ...splineWithTangents(ps, it.tangents[0], it.tangents[1]) } : { t: 'spline', pts: ps });
          dir = null;
          cur = pn;
        } else if (isTan(it)) {
          if (!cur) throw new Skip('a tangent_arc at the start of an outline (it leaves the previous point)');
          if (!dir) throw new Skip('a tangent_arc after a spline (the direction it leaves in is not known)');
          const e = it.tangentTo, ex = e[0].v - cur[0].v, ey = e[1].v - cur[1].v, len2 = ex * ex + ey * ey;
          const side = dir[0] * ey - dir[1] * ex;   // > 0: the end lies to the left, the arc turns anticlockwise
          if (len2 < 1e-18) throw new Skip('a tangent_arc to the point it starts from');
          if (Math.abs(side) < 1e-9 * Math.sqrt(len2)) { ents.push({ t: 'line', a: cur, b: e }); dir = unit(ex, ey); cur = e; continue; }
          const nx = -dir[1], ny = dir[0], r = len2 / (2 * (ex * nx + ey * ny));   // signed: the centre is at cur + n * r
          const c: P2 = [C(cur[0].v + nx * r), C(cur[1].v + ny * r)];
          const ccw = r > 0;
          ents.push(ccw ? { t: 'arc', c, a: cur, b: e } : { t: 'arc', c, a: e, b: cur });
          const rx = e[0].v - c[0].v, ry = e[1].v - c[1].v;
          dir = ccw ? unit(-ry, rx) : unit(ry, -rx);
          cur = e;
        } else {
          const p = vec(it), q: P2 = [num(p[0]), num(p[1])];
          if (cur && !same(cur, q)) { ents.push({ t: 'line', a: cur, b: q }); dir = unit(q[0].v - cur[0].v, q[1].v - cur[1].v); }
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
  /**
   * A placement is a frame and six values (x, y, z, rx, ry, rz) read in it; at() sets the values it is given and keeps the others, and only on= changes the
   * frame. transform() moves the whole thing as a parent would, which this importer keeps as a moved frame (exact, and the values keep their expressions). So
   * before at() sets a value on something transform() has moved, the move is folded into the values: the same place, written as six values in the frame the
   * thing had before. at(transform(wheel, ry=90), y=-96, z=21.5) then puts the turned wheel at y = -96, z = 21.5 of the world, not along its turned axes.
   */
  const settle = (s: Solid | Group): void => {
    const home = s.home;
    if (!home) return;
    const local = compose(inverse(home), solidFrame(s)), R = local.axes();
    const deg = (v: number): number => { const d = (v * 180) / Math.PI, r = Math.round(d * 1e9) / 1e9; return Object.is(r, -0) ? 0 : r; };
    // the angles of Rz Ry Rx (the order at() turns by); looking straight along x the turn about z cannot be told from the one about x and is put into x
    const sy = -R[2][0];
    const rot: [number, number, number] = Math.abs(sy) > 1 - 1e-12 ? [deg(Math.atan2(-R[1][2], R[1][1])), sy > 0 ? 90 : -90, 0] : [deg(Math.atan2(R[2][1], R[2][2])), deg(Math.asin(sy)), deg(Math.atan2(R[1][0], R[0][0]))];
    s.base = home; s.tr = [local.o[0], local.o[1], local.o[2]]; s.rot = rot; s.home = undefined;
  };
  const place = (s: Solid | Group, kw: Record<string, V>, on: Frame | null): void => {
    if (['x', 'y', 'z', 'rx', 'ry', 'rz'].some((k) => kw[k] !== undefined) || on) settle(s);
    if (on) s.base = on;
    (['x', 'y', 'z'] as const).forEach((k, i) => { if (kw[k] !== undefined) s.tr[i] = num(kw[k]); });
    (['rx', 'ry', 'rz'] as const).forEach((k, i) => { if (kw[k] !== undefined) s.rot[i] = num(kw[k]).v; });
  };
  const track = (s: Solid): Solid => { created.push(s); return s; };
  /** the shapes one call made together (the pieces of a wire, the halves of a ring, tufts): a program without an assembly shows them together */
  const together = new Map<Solid, object>();
  const bundle = (ss: Solid[]): void => { const key = {}; for (const x of ss) together.set(x, key); };
  const absorbed = new Set<Solid>();
  /** the shapes of the part being built that a cut, an intersection or a split has already changed */
  let cutInto = new Set<Solid>();
  const joints: JointRec[] = [];
  /** every group() the program made, in order: what is shown when the program stops before its assembly() call */
  const groupsMade: Group[] = [];
  /** `root`: what assembly() gave back; a transform of it moves every part */
  let asm: { name: string; items: Array<Solid | Group>; root: Group } | null = null;
  const anyArg = (v: V | undefined, what: string): Solid | Group => { if (v && (isSolid(v) || isGrp(v))) return v; throw new Skip(`${what} needs a shape`); };
  const cloneAny = (x: Solid | Group): Solid | Group => {
    if (isGrp(x)) return { ...x, tr: [...x.tr] as [N, N, N], rot: [...x.rot], members: x.members.map((m) => cloneAny(m) as Solid | Group) };
    return track(cloneSolid(x));
  };
  // ---- mirror images: the world frame reflected, the shape's own x flipped so the frame stays right-handed ---------------------------------
  const flipX = (p: P2): P2 => [neg(p[0]), p[1]];
  const mirrorProfile = (pr: Profile): Profile => ({
    loops: pr.loops.map((l) => ({
      ...l,
      ...(l.corners ? { corners: l.corners.map(flipX) } : {}),
      ents: l.ents.map((e): Loop['ents'][number] => {
        switch (e.t) {
          case 'line': return { t: 'line', a: flipX(e.a), b: flipX(e.b) };
          case 'arc': return { t: 'arc', c: flipX(e.c), a: flipX(e.b), b: flipX(e.a) };   // still counter-clockwise from a to b
          case 'circle': return { t: 'circle', c: flipX(e.c), r: e.r };
          case 'ellipse': return { t: 'ellipse', c: flipX(e.c), a: e.a, b: e.b };
          case 'spline': return { t: 'spline', pts: e.pts.map(flipX), ...(e.cv ? { cv: e.cv.map(flipX), knots: e.knots } : {}) };
        }
      }),
    })),
  });
  /** the frame seen in its own mirror x -> -x: S F S (proper again) */
  const conjX = (f: Frame): Frame => new Frame([neg(f.o[0]), f.o[1], f.o[2]], [-f.z[0], f.z[1], f.z[2]], [-f.y[0], f.y[1], f.y[2]]);
  /** flips a shape's geometry across its own x = 0 (the frame it sits in is left as it is); returns a new shape */
  function mirrorLocal(x: Solid | Group): Solid | Group {
    if (isGrp(x)) {
      return { ...x, members: x.members.map((m) => { const mm = mirrorLocal(m); mm.base = conjX(solidFrame(m)); mm.tr = [C(0), C(0), C(0)]; mm.rot = [0, 0, 0]; return mm; }) };
    }
    const c = cloneSolid(x);
    if (c.kind === 'extrude') c.profile = mirrorProfile(c.profile);
    else if (c.kind === 'revolve') { if (Math.abs(c.angle.v - 360) > 1e-9) throw new Skip('a mirrored copy of a shape turned less than a full turn'); }
    else if (c.kind === 'wire') c.path = c.path?.map(([px, py, pz]) => [-px, py, pz] as [number, number, number]);
    else if (c.kind === 'poly') c.mesh = c.mesh?.map((m) => ({ v: m.v.map((q) => [-q[0], q[1], q[2]] as V3), f: m.f.map((face) => [...face].reverse()) }));
    else if (c.kind === 'loft') c.sections = c.sections?.map((sec) => ({ ...sec, profile: mirrorProfile(sec.profile), base: conjX(solidFrame(sec)), tr: [C(0), C(0), C(0)] as [N, N, N], rot: [0, 0, 0] as [number, number, number] }));
    if (c.attached) {
      c.attached = c.attached.map((e): Att => {
        if ('verb' in e) { if (e.verb === 'hole' || e.verb === 'pocket') throw new Skip(`a mirrored copy of a shape with a ${e.verb}`); return e; }
        return { s: mirrorLocal(e.s) as Solid, kind: e.kind, rel: conjX(e.rel), ...(e.with ? { with: e.with.map((w) => ({ s: mirrorLocal(w.s) as Solid, rel: conjX(w.rel) })) } : {}) };
      });
    }
    return c;
  }
  /** the image of a shape across the world plane `axis` = 0 (transform(..., mirror="x")): the object itself is changed, as in Sand3D */
  function mirrorWorld(x: Solid | Group, axis: 0 | 1 | 2): Solid | Group {
    const F = solidFrame(x);
    const R = (v: number[]): number[] => v.map((c, i) => (i === axis ? -c : c));
    const m = mirrorLocal(x);
    // the reflected frame with its x turned back: R F S
    m.base = new Frame(F.o.map((c, i) => (i === axis ? neg(c) : c)), R(F.z), R(F.y));
    m.tr = [C(0), C(0), C(0)]; m.rot = [0, 0, 0];
    return Object.assign(x, m);
  }
  // ---- a wire whose diameter changes along it: a loft through circles square to the path ----------------------------------------------
  function lawWire(name: string, path: number[][], straight: boolean, law0: V[], tip: V | undefined): Solid {
    const law = law0.map((q) => { const l = vec(q); if (l.length !== 2) throw new Skip('a wire diameter law entry that is not (fraction, diameter)'); return [num(l[0]).v, num(l[1]).v] as [number, number]; }).sort((p, q) => p[0] - q[0]);
    if (!law.length || law.some(([u, d]) => u < -1e-9 || u > 1 + 1e-9 || d < 0)) throw new Skip('a wire diameter law with a fraction outside 0 to 1 or a diameter below 0');
    if (straight && path.length > 2) throw new Skip('a wire with a changing diameter along a path of straight pieces with corners');
    if (tip !== undefined && tip !== null && tip !== 'sharp') throw new Skip(`a wire with tip="${fmt(tip)}"`);
    const dAt = (u: number): number => {
      if (u <= law[0][0]) return law[0][1];
      for (let i = 1; i < law.length; i++) if (u <= law[i][0]) { const [u0, d0] = law[i - 1], [u1, d1] = law[i]; return u1 - u0 < 1e-12 ? d1 : d0 + ((d1 - d0) * (u - u0)) / (u1 - u0); }
      return law[law.length - 1][1];
    };
    // the law's own fractions, and enough more for the loft to follow the path
    const sides = sidesHere();
    if (sides) facetNote();
    const us0 = [...law.map(([u]) => Math.min(Math.max(u, 0), 1)), ...(path.length === 2 ? [] : Array.from({ length: (sides ? 8 : 16) + 1 }, (_, k) => k / (sides ? 8 : 16))), 0, 1].sort((p, q) => p - q);
    const us: number[] = [];
    for (const u of us0) if (!us.length || u - us[us.length - 1] > 1e-4) us.push(u);
    if (us[us.length - 1] < 1 - 1e-9) us.push(1);
    const curve = pathCurve(path, straight);
    const fr = pathFrames(curve, us);
    const secs: Solid[] = fr.map((q, i) => {
      const d = dAt(us[i]);
      const zero = d < 1e-9;
      if (zero && i !== 0 && i !== fr.length - 1) throw new Skip('a wire whose diameter goes to 0 between its ends');
      const sec = newSolid('extrude', '', { loops: zero ? [] : [sides ? regularPolygon(sides, C(d)) : circleLoop(C(d))] });
      sec.section = true;
      if (zero) sec.point = true;
      sec.base = new Frame(q.o, q.z, cross(q.z, q.x));
      return sec;
    });
    const s = newSolid('loft', name, { loops: [] });
    s.sections = secs;
    s.verbs = ['wire'];
    return s;
  }

  // ---- snap: points dropped onto the shapes along a direction; scatter: places picked on them ------------------------------------------
  /** what snap() and scatter() work on: the shapes of the value as triangles in the world (see surface.ts) */
  const surfaceOf = (target: V | undefined): ReturnType<typeof skins> => {
    const drop = (v: V | undefined): V => (Array.isArray(v) ? v.filter((x) => !isGone(x)).map(drop) : isGone(v) || v === undefined ? [] : v);
    const sk = skins(drop(target));
    if (sk.length) note('surface', 'snap() and scatter() are worked out on the shapes as the program gives them (smooth between the sections of a loft; without displace, bend, holes and bevels, and of cuts only a straight shape cut into a straight shape)');
    return sk;
  };
  function snapFrames(target: V | undefined, pts: V | undefined, dir: V | undefined, line: number): V {
    const points = items(pts ?? []).map((pv) => {
      if (isFrame(pv)) return pv.o.map((c) => c.v);
      const q = vec(pv).map((c) => num(c).v);
      if (q.length < 2) throw new Skip('a snap point that is not (x, y, z)');
      return [q[0], q[1], q[2] ?? 0];
    });
    const asGiven = (q: number[]): Frame => new Frame(q);
    let d: number[] | null = null, why = '';
    if (dir === undefined || dir === null) d = [0, 0, -1];
    else if (typeof dir === 'string' && /^[+-]?[xyz]$/i.test(dir)) { d = [0, 0, 0]; d['xyz'.indexOf(dir.slice(-1).toLowerCase())] = dir.startsWith('-') ? -1 : 1; }
    else if (Array.isArray(dir) && dir.length === 3 && dir.every(isN) && Math.hypot(...dir.map((c) => num(c).v)) > 1e-12) { const l = Math.hypot(...dir.map((c) => num(c).v)); d = dir.map((c) => num(c).v / l); }
    else why = `the direction ${fmt(dir)} is not an axis or a vector`;
    const sk = d ? surfaceOf(target) : [];
    if (d && !sk.length) why = 'none of the shapes to drop onto could be made or worked out';
    // a snap that cannot be worked out does not stop the program: every point stays where it was given, as a placeholder
    if (!d || !sk.length) { skipKeep(line, `snap() was not worked out (${why}): each point is left where it was given, as a placeholder`); return points.map(asGiven); }
    const out: V[] = [], missed: Frame[] = [];
    for (const q of points) {
      const hit = castRay(sk, q as [number, number, number], d as [number, number, number]);
      if (hit) out.push(new Frame(hit.p, hit.n)); else missed.push(asGiven(q));
    }
    if (missed.length) {
      for (let k = 0; k < missed.length; k++) skipKeep(line, 'snap(): a point missed the shapes and was left out');
      Object.defineProperty(out, SNAP_MISS, { value: missed });
    }
    return out;
  }
  function scatterFrames(a: V[], kw: Record<string, V>, line: number): V {
    const n = Math.round(num(a[0] ?? kw.count ?? kw.n ?? C(0)).v);
    if (n < 0 || n > MAX_RANGE) throw new Skip('scatter() of too many places');
    const size = a[1] ?? kw.size;
    const r = new PyRandom(seedOf(kw.seed ?? a[2] ?? C(0)));
    if (Array.isArray(size) && size.length === 3 && size.every(isN)) {
      // three diameters: places in an ellipsoid about the origin (on its surface with surface=True), their normals pointing out from its middle
      const rad = size.map((c) => num(c).v / 2), onSurf = kw.surface !== undefined && truthy(kw.surface);
      const base = kw.on !== undefined && kw.on !== null ? (frameList(kw.on) ?? [worldFrame()])[0] : worldFrame();
      note('scatter', "scatter() places are random points, even by area, drawn from the importer's own generator: the count is the program's, the places differ from Sand3D's");
      return Array.from({ length: n }, () => {
        let d: V3;
        do { d = [r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1)]; } while (Math.hypot(d[0], d[1], d[2]) < 1e-9);
        d = norm3(d);
        const k = onSurf ? 1 : Math.cbrt(r.random());
        const q = d.map((c, i) => c * rad[i] * k), nr = norm3(d.map((c, i) => c / Math.max(rad[i], 1e-12)) as V3);
        const f0 = new Frame(q, nr);
        return compose(base, f0);
      });
    }
    const sk = surfaceOf(size ?? kw.on);
    if (!sk.length) throw new Skip('scatter() on something that is not a shape the importer can work out');
    for (const k of Object.keys(kw)) if (!['seed', 'count', 'n', 'on', 'size', 'surface'].includes(k)) skipKeep(line, `scatter() with ${k}=: the option was not used`);
    note('scatter', "scatter() places are random points, even by area, drawn from the importer's own generator: the count is the program's, the places differ from Sand3D's");
    return scatterOn(sk, n, () => r.random()).map((h) => new Frame(h.p, h.n));
  }

  // ---- a uniform scale about the shape's own origin ------------------------------------------------------------------------------------
  function scaleLocal(x: Solid | Group, k: number): Solid | Group {
    if (!(k > 0)) throw new Skip('a scale that is not above 0');
    const K = C(k), sN = (v: N): N => mul(v, K), sP = (p: P2): P2 => [sN(p[0]), sN(p[1])];
    const sFrameO = (f: Frame): Frame => new Frame(f.o.map(sN), f.z, f.y);
    if (isGrp(x)) return { ...x, members: x.members.map((m) => { const mm = scaleLocal(m, k); mm.base = sFrameO(solidFrame(m)); mm.tr = [C(0), C(0), C(0)]; mm.rot = [0, 0, 0]; return mm; }) };
    const sProf = (pr: Profile): Profile => ({ loops: pr.loops.map((l) => ({ ...l, ...(l.corners ? { corners: l.corners.map(sP) } : {}), ents: l.ents.map((e): Loop['ents'][number] => {
      switch (e.t) {
        case 'line': return { t: 'line', a: sP(e.a), b: sP(e.b) };
        case 'arc': return { t: 'arc', c: sP(e.c), a: sP(e.a), b: sP(e.b) };
        case 'circle': return { t: 'circle', c: sP(e.c), r: sN(e.r) };
        case 'ellipse': return { t: 'ellipse', c: sP(e.c), a: sN(e.a), b: sN(e.b) };
        case 'spline': return { t: 'spline', pts: e.pts.map(sP), ...(e.cv ? { cv: e.cv.map(sP), knots: e.knots?.map((u) => u * k) } : {}) };
      }
    }) })) });
    const c = cloneSolid(x);
    c.profile = sProf(c.profile);
    c.h = sN(c.h); c.d = sN(c.d);
    if (c.path) c.path = c.path.map((q) => q.map((v) => v * k) as [number, number, number]);
    if (c.mesh) c.mesh = c.mesh.map((m) => ({ v: m.v.map((q) => [q[0] * k, q[1] * k, q[2] * k] as V3), f: m.f }));
    if (c.sections) c.sections = c.sections.map((sec) => ({ ...sec, profile: sProf(sec.profile), base: sFrameO(solidFrame(sec)), tr: [C(0), C(0), C(0)] as [N, N, N], rot: [0, 0, 0] as [number, number, number] }));
    if (c.attached) c.attached = c.attached.map((e): Att => {
      if ('verb' in e) throw new Skip(`a scaled shape with a ${e.verb} on it`);
      return { s: scaleLocal(e.s, k) as Solid, kind: e.kind, rel: sFrameO(e.rel), ...(e.with ? { with: e.with.map((w) => ({ s: scaleLocal(w.s, k) as Solid, rel: sFrameO(w.rel) })) } : {}) };
    });
    return c;
  }

  const facetNote = (): void => note('station-facets', `inside facets(n) of ${FACET_SIDES} or fewer, round and smooth shapes (loft stations, cylinders, cones, balls, wires with a changing diameter) are drawn with that many flat sides, as Sand3D draws them (smooth ones there cost more triangles than the view holds once there are hundreds)`);

  /** a scale that differs by direction, about the shape's own origin and along its own axes: a new shape, or null when this kind cannot be */
  function stretch(x: Solid, k: V3): Solid | null {
    if (x.attached?.length) return null;
    const sp = (p: P2): P2 => [mul(p[0], C(k[0])), mul(p[1], C(k[1]))];
    const flat = (pr: Profile): Profile | null => {
      const loops: Loop[] = [];
      for (const l of pr.loops) {
        const ents: Loop['ents'] = [];
        for (const e of l.ents) {
          if (e.t === 'line') ents.push({ t: 'line', a: sp(e.a), b: sp(e.b) });
          else if (e.t === 'spline' && !e.cv) ents.push({ ...e, pts: e.pts.map(sp) });
          else if (e.t === 'circle' && l.ents.length === 1) { if (Math.abs(k[0] - k[1]) < 1e-12) ents.push({ t: 'circle', c: sp(e.c), r: mul(e.r, C(k[0])) }); else ents.push({ t: 'ellipse', c: sp(e.c), a: mul(e.r, C(k[0])), b: mul(e.r, C(k[1])) }); }
          else if (e.t === 'ellipse') ents.push({ t: 'ellipse', c: sp(e.c), a: mul(e.a, C(k[0])), b: mul(e.b, C(k[1])) });
          else return null;
        }
        const kind: Loop['kind'] = ents.length === 1 && ents[0].t === 'ellipse' ? 'ellipse' : l.kind;
        loops.push({ ...l, kind, ents, ...(l.corners ? { corners: l.corners.map(sp) } : {}) });
      }
      return { loops };
    };
    if (x.kind === 'sphere') { const n = Math.min(sidesHere() || 16, 24); const c = cloneSolid(x); c.kind = 'poly'; c.mesh = [facetBall(x.d.v, n, k)]; return c; }
    if (x.kind === 'poly') { const c = cloneSolid(x); c.mesh = (x.mesh ?? []).map((m) => ({ v: m.v.map((q) => [q[0] * k[0], q[1] * k[1], q[2] * k[2]] as V3), f: m.f })); return c; }
    if (x.kind === 'extrude' && !x.taper?.v) { const pr = flat(x.profile); if (!pr) return null; const c = cloneSolid(x); c.profile = pr; c.h = mul(x.h, C(k[2])); return c; }
    if (x.kind === 'loft' && x.sections?.every((sec) => sec.rot.every((r) => !r) && isWorld(sec.base))) {
      const secs: Solid[] = [];
      for (const sec of x.sections) { const pr = flat(sec.profile); if (!pr) return null; secs.push({ ...sec, profile: pr, tr: [mul(sec.tr[0], C(k[0])), mul(sec.tr[1], C(k[1])), mul(sec.tr[2], C(k[2]))], rot: [0, 0, 0] }); }
      const c = cloneSolid(x); c.sections = secs; return c;
    }
    return null;
  }

  // ---- the box round shapes: bbox(), face(), anchor= ---------------------------------------------------------------------------------------
  /** the box round the shapes of a value, in the space they are in (worked out on their triangle skin) */
  function boundsOf(v: V | undefined): [V3, V3] | null {
    const drop = (x: V | undefined): V => (Array.isArray(x) ? x.filter((q) => !isGone(q)).map(drop) : isGone(x) || x === undefined ? [] : x);
    const sk = skins(drop(v));
    if (!sk.length) return null;
    const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (const q of sk) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q.lo[i]); hi[i] = Math.max(hi[i], q.hi[i]); }
    return [lo, hi];
  }
  /** the signs a side, edge or corner name asks for on each axis ("+X-Y", "top", "bottom-front-left"), and the first direction named */
  const sideSigns = (which: string): { sg: V3; first: V3 } => {
    const WORDS: Record<string, string> = { top: '+Z', bottom: '-Z', left: '-X', right: '+X', front: '-Y', back: '+Y' };
    const toks = (which.match(/[+-][XYZxyz]|top|bottom|left|right|front|back/gi) ?? []).map((t) => WORDS[t.toLowerCase()] ?? t.toUpperCase());
    if (!toks.length) throw new Skip(`the side '${which}' of a box (a side is named by directions: "+Z", "+X-Y", "top")`);
    const sg: V3 = [0, 0, 0];
    let first: V3 | null = null;
    for (const t of toks) { const i = 'XYZ'.indexOf(t[1]), v = t[0] === '-' ? -1 : 1; sg[i] = v; if (!first) { first = [0, 0, 0]; first[i] = v; } }
    return { sg, first: first as V3 };
  };
  /** the frame on a side, edge or corner of a box, the box being in the frame `F`: its normal the first direction named */
  function boxFrame(bb: [V3, V3], which: string, F: Frame): Frame {
    const { sg, first } = sideSigns(which);
    const p = [0, 1, 2].map((i) => (sg[i] > 0 ? bb[1][i] : sg[i] < 0 ? bb[0][i] : (bb[0][i] + bb[1][i]) / 2));
    const ax = (v: V3): V3 => [0, 1, 2].map((i) => F.x[i] * v[0] + F.y[i] * v[1] + F.z[i] * v[2]) as V3;
    const o = F.point(C(p[0]), C(p[1]), C(p[2]));
    // on a side looking up or down x stays x; on any other side y is up
    return first[2] ? new Frame(o, ax(first), ax([0, first[2], 0])) : new Frame(o, ax(first), ax([0, 0, 1]));
  }
  /** a shape held so that the named point of its box is at the origin of what is returned (at(..., anchor=)) */
  function anchored(x: Solid | Group, anchor: string): Group {
    const bb = boundsOf(x);
    if (!bb) throw new Skip('a placement by anchor of a shape the importer cannot work out the box of');
    const { sg } = sideSigns(anchor);
    const p = [0, 1, 2].map((i) => (sg[i] > 0 ? bb[1][i] : sg[i] < 0 ? bb[0][i] : (bb[0][i] + bb[1][i]) / 2));
    x.base = compose(new Frame([-p[0], -p[1], -p[2]]), solidFrame(x)); x.tr = [C(0), C(0), C(0)]; x.rot = [0, 0, 0];
    return { kind: 'group', name: x.name, members: [x], tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() };
  }

  // ---- an outline grown or shrunk; a shape hollowed out ---------------------------------------------------------------------------------------
  function offsetLoop(l: Loop, t: number): Loop {
    if (Math.abs(t) < 1e-12) return l;
    const e0 = l.ents[0];
    if (l.kind === 'circle' && e0.t === 'circle') { if (e0.r.v + t <= 1e-9) throw new Skip('an offset that leaves nothing of the outline'); return { kind: 'circle', ents: [{ t: 'circle', c: e0.c, r: add(e0.r, C(t)) }] }; }
    if (l.kind === 'rect' && l.corners) { const w = l.corners[1][0].v - l.corners[0][0].v + 2 * t, d = l.corners[2][1].v - l.corners[1][1].v + 2 * t; if (w <= 1e-9 || d <= 1e-9) throw new Skip('an offset that leaves nothing of the outline'); const cx = (l.corners[0][0].v + l.corners[1][0].v) / 2, cy = (l.corners[1][1].v + l.corners[2][1].v) / 2; if (Math.abs(cx) < 1e-12 && Math.abs(cy) < 1e-12) return rectLoop(C(w), C(d)); }
    const poly = outline(l);
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const q = poly[i], r = poly[(i + 1) % poly.length]; area += q[0] * r[1] - r[0] * q[1]; }
    const out = offsetPolygon(poly, t);
    let area2 = 0;
    for (let i = 0; i < out.length; i++) { const q = out[i], r = out[(i + 1) % out.length]; area2 += q[0] * r[1] - r[0] * q[1]; }
    if (!(Math.abs(area2) > 1e-9) || Math.sign(area2) !== Math.sign(area) || out.some((q) => !Number.isFinite(q[0] + q[1]))) throw new Skip('an offset that leaves nothing of the outline');
    if (l.ents.some((e) => e.t !== 'line')) note('offset', 'offset() of an outline with arcs or splines follows it with short straight pieces');
    return polyLoop(out.map((q): P2 => [C(q[0]), C(q[1])]));
  }
  /** the outline of a loft section drawn in by `t` on every side, as the same kind of outline scaled about its middle (null: nothing is left of it) */
  function insetLoop(l: Loop, t: number): Loop | null {
    const pts: Array<[number, number]> = [];
    for (const e of l.ents) {
      if (e.t === 'circle') pts.push([e.c[0].v - e.r.v, e.c[1].v - e.r.v], [e.c[0].v + e.r.v, e.c[1].v + e.r.v]);
      else if (e.t === 'ellipse') pts.push([e.c[0].v - e.a.v, e.c[1].v - e.b.v], [e.c[0].v + e.a.v, e.c[1].v + e.b.v]);
      else if (e.t === 'spline') for (const q of e.pts) pts.push([q[0].v, q[1].v]);
      else if (e.t === 'line') pts.push([e.a[0].v, e.a[1].v], [e.b[0].v, e.b[1].v]);
      else return null;
    }
    const lo = [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1]))], hi = [Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))];
    const wd = hi[0] - lo[0], dp = hi[1] - lo[1];
    if (!(wd - 2 * t > 1e-6) || !(dp - 2 * t > 1e-6)) return null;
    const kx = (wd - 2 * t) / wd, ky = (dp - 2 * t) / dp, cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2;
    const sp = (q: P2): P2 => [C(cx + (q[0].v - cx) * kx), C(cy + (q[1].v - cy) * ky)];
    const e0 = l.ents[0];
    if (e0.t === 'circle') return Math.abs(kx - ky) < 1e-12 ? { kind: 'circle', ents: [{ t: 'circle', c: e0.c, r: C(e0.r.v * kx) }] } : { kind: 'ellipse', ents: [{ t: 'ellipse', c: e0.c, a: C(e0.r.v * kx), b: C(e0.r.v * ky) }] };
    if (e0.t === 'ellipse') return { kind: 'ellipse', ents: [{ t: 'ellipse', c: e0.c, a: C(e0.a.v * kx), b: C(e0.b.v * ky) }] };
    const ents: Loop['ents'] = [];
    for (const e of l.ents) {
      if (e.t === 'line') ents.push({ t: 'line', a: sp(e.a), b: sp(e.b) });
      else if (e.t === 'spline' && !e.cv) ents.push({ ...e, pts: e.pts.map(sp) });
      else return null;
    }
    return { kind: l.kind, ents, ...(l.corners ? { corners: l.corners.map(sp) } : {}) };
  }
  /**
   * shell() of a loft through stations. The kernel's own shell refuses a free-form skin, so the hollow is a second, smaller loft cut from the first: through the
   * same stations, each outline drawn in by the wall, the stations moved along the loft so that a closed end is the wall thick and an open end is cut through.
   * The wall is therefore measured in the planes of the stations, not square to the surface (thinner where the skin leans). Gives the reason when it cannot be made.
   */
  function shellLoft(t: Solid, w: number, open: V | undefined): string | null {
    const words = typeof open === 'string' ? open.trim().toLowerCase().split(/[\s,]+/).filter(Boolean) : open === undefined || open === null ? [] : ['?'];
    if (words.some((x) => !['top', 'bottom', '+z', '-z'].includes(x))) return `a loft is opened at "top" (its last section) or "bottom" (its first), not open="${fmt(open as V)}"`;
    const openTop = words.includes('top') || words.includes('+z'), openBottom = words.includes('bottom') || words.includes('-z');
    if (t.attached?.some((e) => !('verb' in e) || !['fillet', 'chamfer', 'soften'].includes(e.verb))) return 'the loft already has joins, cuts or holes';
    const secs = t.sections ?? [];
    if (secs.length < 2 || secs.some((x) => !x.point && x.profile.loops.length !== 1)) return 'the loft is not through plain outlines';
    if ((openBottom && secs[0].point) || (openTop && secs[secs.length - 1].point)) return 'an end that is a point cannot be opened';
    // where the stations sit along the loft (the length of the line through their middles), and where those of the hollow go: drawn together between the two ends
    const F = secs.map((x) => solidFrame(x)), P = F.map((f) => f.o.map((c) => c.v) as V3);
    const cum = [0];
    for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1], P[k][2] - P[k - 1][2]));
    const S = cum[cum.length - 1], over = Math.max(1, w * 0.05);
    const a = openBottom ? -over : w, b = openTop ? -over : w;
    if (!(S - a - b > 1e-6) || cum.some((c, k) => k > 0 && !(c - cum[k - 1] > 1e-9))) return 'the wall is too thick for the length of the loft';
    const at = (u: number): V3 => {
      let k = 1;
      while (k < cum.length - 1 && u > cum[k]) k++;
      const f = (u - cum[k - 1]) / (cum[k] - cum[k - 1]);
      return [0, 1, 2].map((i) => P[k - 1][i] + (P[k][i] - P[k - 1][i]) * f) as V3;
    };
    const inner: Solid[] = [];
    for (let k = 0; k < secs.length; k++) {
      const sec = secs[k], o = at(a + (cum[k] * (S - a - b)) / S);
      const lp = sec.point ? null : insetLoop(sec.profile.loops[0], w);
      if (!sec.point && !lp) return 'the wall is too thick for the shape';
      inner.push({ ...sec, profile: { loops: lp ? [lp] : [] }, base: new Frame(o, F[k].z, F[k].y), tr: [C(0), C(0), C(0)], rot: [0, 0, 0] });
    }
    const cav = newSolid('loft', `${t.name} inside`, { loops: [] });
    cav.sections = inner; cav.verbs = ['loft'];
    (t.attached ??= []).push({ s: cav, kind: 'cut', rel: new Frame([0, 0, 0]) });
    report.notes.push(`shell() of the loft ${t.name}: the wall of ${Math.round(w * 1000) / 1000} is approximate. The hollow is a smaller loft through the same stations, each outline drawn in by the wall, so the wall is measured in the planes of the stations, not square to the surface (it is thinner where the skin leans)`);
    built(`shell of ${t.name}${openTop || openBottom ? ` (open at the ${[openBottom ? 'bottom' : '', openTop ? 'top' : ''].filter(Boolean).join(' and ')})` : ' (closed)'}`);
    return null;
  }
  /** shell(ob, t, open="top"): the shape minus its inside, which the importer works out from the outline (the kernel is not asked to hollow it) */
  function shellOf(t: Solid, w: N, open: V | undefined, line: number): Solid {
    const leave = (why: string): Solid => { skipKeep(line, `shell() was not made (${why}): the shape is left solid`); return t; };
    if (!(w.v > 0)) return leave('a wall that is not above 0');
    if (t.kind === 'loft') {
      const why = shellLoft(t, w.v, open);
      return why ? leave(why) : t;
    }
    const op = typeof open === 'string' ? open.trim().toLowerCase() : open === undefined || open === null ? '' : '?';
    if (op !== 'top' && op !== '+z') return leave(op ? `only open="top" is made, not open="${fmt(open as V)}"` : 'a closed hollow cannot be seen or cut by the importer');
    if (t.attached?.length) return leave('the shape already has joins, cuts, holes or bevels');
    const lp = t.profile.loops[0];
    if (t.kind === 'revolve' && lp && t.profile.loops.length === 1 && Math.abs(t.angle.v - 360) < 1e-9) {
      // the outline (radius, height): every side moves in by the wall, but a side on the axis stays and the top side moves up so the inside is open
      const poly = outline(lp), top = Math.max(...poly.map((q) => q[1])), eps = 1e-7 * Math.max(1, top);
      if (poly.some((q) => q[0] < -eps)) return leave('its outline crosses the axis');
      const dist = poly.map((q, i) => { const r = poly[(i + 1) % poly.length]; return Math.abs(q[0]) < eps && Math.abs(r[0]) < eps ? 0 : Math.abs(q[1] - top) < eps && Math.abs(r[1] - top) < eps ? Math.max(1, w.v * 0.05) : -w.v; });
      if (!dist.some((d) => d > 0)) return leave('its top is not flat');
      let cav: Array<[number, number]>;
      try { cav = offsetPolygon(poly, dist); } catch { return leave('its inside could not be worked out'); }
      cav = cav.map((q) => [Math.max(q[0], 0), q[1]] as [number, number]).filter((q, i, arr) => { const r = arr[(i + arr.length - 1) % arr.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-7; });
      let area = 0;
      for (let i = 0; i < cav.length; i++) { const q = cav[i], r = cav[(i + 1) % cav.length]; area += q[0] * r[1] - r[0] * q[1]; }
      let a0 = 0;
      for (let i = 0; i < poly.length; i++) { const q = poly[i], r = poly[(i + 1) % poly.length]; a0 += q[0] * r[1] - r[0] * q[1]; }
      if (cav.length < 3 || !(Math.abs(area) > 1e-6) || Math.sign(area) !== Math.sign(a0) || Math.abs(area) >= Math.abs(a0) * 1.05) return leave('the wall is too thick for the shape');
      const tool = newSolid('revolve', `${t.name} inside`, { loops: [polyLoop(cav.map((q): P2 => [C(q[0]), C(q[1])]))] });
      (t.attached ??= []).push({ s: tool, kind: 'cut', rel: new Frame([0, 0, 0]) });
      note('shell', 'shell(open="top") is built as the shape minus its inside, worked out by the importer from the outline (a curved outline is followed by short straight pieces inside)');
      built(`shell of ${t.name}`);
      return t;
    }
    if (t.kind === 'extrude' && lp && t.profile.loops.length === 1 && !t.both && t.h.v > w.v) {
      const tau = ((t.taper?.v ?? 0) * Math.PI) / 180;
      let inner: Loop;
      try { inner = offsetLoop(lp, -w.v * Math.tan(tau) - w.v / Math.cos(tau)); } catch { return leave('the wall is too thick for the shape'); }
      const tool = newSolid('extrude', `${t.name} inside`, { loops: [inner] }, C(t.h.v - w.v + Math.max(1, w.v * 0.05)));
      if (t.taper?.v) tool.taper = t.taper;
      (t.attached ??= []).push({ s: tool, kind: 'cut', rel: new Frame([0, 0, w]) });
      note('shell', 'shell(open="top") is built as the shape minus its inside, worked out by the importer from the outline (a curved outline is followed by short straight pieces inside)');
      built(`shell of ${t.name}`);
      return t;
    }
    return leave('only a turned (revolve) or a straight (extrude, box, cylinder) shape is hollowed');
  }

  // ---- tufts: blades of grass as thin solid spikes; branches: the axes of a small tree -----------------------------------------------------
  function tuftsOf(a: V[], kw: Record<string, V>, line: number): V {
    const sv = a[1] ?? kw.sites;
    const sites = isFrame(sv as V) ? [sv as Frame] : items(sv ?? []).filter((x) => isFrame(x)) as Frame[];
    const one = (v: V | undefined, what: string, d?: number): number => { if (v === undefined || v === null) { if (d === undefined) throw new Skip(`tufts() without its ${what}`); return d; } if (isFn(v)) throw new Skip(`tufts() with a ${what} given as a function`); return num(v).v; };
    const height = one(a[2] ?? kw.height, 'height'), width = one(a[3] ?? kw.width, 'width'), lean = one(kw.lean, 'lean', 20);
    let blades = Math.round(one(kw.blades, 'blades', 5));
    if (kw.direction !== undefined && kw.direction !== null) skipKeep(line, 'tufts(direction=): the blades grow along the normal of their sites');
    if (!(height > 0) || !(width > 0) || blades < 1) throw new Skip('tufts() with no height, width or blades');
    if (!sites.length) return { gone: 'tufts() on no sites' };
    // every blade is a body: very many of them are thinned out (the kernel reads about 300 a second)
    const MOST = light >= 2 ? 1500 : light === 1 ? 3000 : 6000;
    if (sites.length * blades > MOST) {
      const b0 = blades; blades = Math.max(1, Math.floor(MOST / sites.length));
      const keep = Math.min(sites.length, MOST);
      skipKeep(line, `tufts(): ${sites.length * b0} blades are more than one part holds (${MOST}): ${blades} blade(s) instead of ${b0} on ${keep} of the ${sites.length} sites`);
      if (sites.length > keep) sites.length = keep;
    }
    const r = new PyRandom(seedOf(kw.seed ?? C(0)));
    const meshes: Mesh[] = [];
    for (const f of sites) {
      const o = f.o.map((c) => c.v) as V3, t0 = r.uniform(0, 360);
      for (let b = 0; b < blades; b++) {
        const az = ((t0 + (360 * b) / blades + r.uniform(-25, 25)) * Math.PI) / 180, tilt = (lean * Math.sqrt(r.random()) * Math.PI) / 180, h = height * r.uniform(0.7, 1);
        const rad = [0, 1, 2].map((i) => f.x[i] * Math.cos(az) + f.y[i] * Math.sin(az)) as V3;
        const d = [0, 1, 2].map((i) => f.z[i] * Math.cos(tilt) + rad[i] * Math.sin(tilt)) as V3;
        meshes.push(spike(o, [o[0] + d[0] * h, o[1] + d[1] * h, o[2] + d[2] * h], width, cross(d, rad)));
      }
    }
    note('tufts', "tufts() blades are thin three-sided spikes, each a body (Sand3D's are flat ribbons without thickness); their lean and turn are drawn from the importer's own generator");
    const name = typeof a[0] === 'string' ? a[0] : 'tufts';
    const parts: Solid[] = [];
    for (let i = 0; i < meshes.length; i += 400) parts.push(track(polySolid(name, meshes.slice(i, i + 400))));
    bundle(parts);
    return parts.length === 1 ? parts[0] : ({ kind: 'group', name, members: parts, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() } as Group);
  }
  function branchesOf(a: V[], kw: Record<string, V>, line: number): V {
    const g = (i: number, k: string, d: number): number => { const v = a[i] ?? kw[k]; return v === undefined || v === null ? d : num(v).v; };
    const length = g(0, 'length', 0), d0 = g(1, 'd', 0), levels = Math.round(g(2, 'levels', 3)), children = Math.round(g(3, 'children', 3));
    const att = kw.attach !== undefined && kw.attach !== null ? vec(kw.attach).map((c) => num(c).v) : [0.45, 0.9];
    const angle = g(99, 'angle', 45), azimuth = g(99, 'azimuth', 137.508), lr = g(99, 'length_ratio', 0.55), dr = g(99, 'diameter_ratio', 0.55), tipR = g(99, 'tip_ratio', 0.15), jit = g(99, 'jitter', 0);
    if (!(length > 0) || !(d0 > 0) || levels < 1 || children < 0 || att.length !== 2) throw new Skip('branches() without a length, a diameter or levels');
    if (children ** (levels - 1) > 4096) throw new Skip('branches() of more than 4096 axes');
    if (g(99, 'wander', 0) || g(99, 'droop', 0)) skipKeep(line, 'branches(wander=, droop=): the axes are straight');
    const r = new PyRandom(seedOf(kw.seed ?? C(0)));
    const j = (): number => (jit ? 1 + r.uniform(-jit, jit) : 1);
    const base = kw.on !== undefined && kw.on !== null ? (frameList(kw.on) ?? [worldFrame()])[0] : worldFrame();
    const axes: V[] = [], tips: Frame[] = [];
    const grow = (o: V3, z: V3, x: V3, len: number, d: number, level: number, parent: V): void => {
      const end: V3 = [o[0] + z[0] * len, o[1] + z[1] * len, o[2] + z[2] * len];
      const rec: V = { dict: new Map<string, V>([['name', `branch_level_${level}`], ['path', [o.map((c) => C(c)), end.map((c) => C(c))]], ['d', [[C(0), C(d)], [C(1), C(d * tipR)]]], ['level', C(level)], ['parent', parent]]) };
      axes.push(rec);
      if (level + 1 >= levels || !children) { tips.push(new Frame(end, z)); return; }
      const y = cross(z, x);
      for (let c = 0; c < children; c++) {
        const frac = att[0] + (att[1] - att[0]) * (children === 1 ? 0.5 : c / (children - 1));
        const az = (azimuth * c * j() * Math.PI) / 180, ln = (angle * j() * Math.PI) / 180;
        const rad = [0, 1, 2].map((i) => x[i] * Math.cos(az) + y[i] * Math.sin(az)) as V3;
        const dir = norm3([0, 1, 2].map((i) => z[i] * Math.cos(ln) + rad[i] * Math.sin(ln)) as V3);
        const side = norm3(cross(cross(dir, z), dir));
        grow([o[0] + z[0] * len * frac, o[1] + z[1] * len * frac, o[2] + z[2] * len * frac], dir, Math.hypot(...side) > 0.5 ? side : x, len * lr * j(), d * dr, level + 1, rec);
      }
    };
    grow(base.o.map((c) => c.v) as V3, base.z, base.x, length, d0, 0, null);
    note('branches', "branches() axes are straight, their turns and lengths drawn from the importer's own generator: the count and the sizes are the program's, the directions differ from Sand3D's");
    Object.defineProperty(axes, ATTRS, { value: { tips } });
    return axes;
  }

  /** a shape with everything joined into it, each placed in the world (a copy, nothing built) */
  const worldMembers = (s: Solid): Array<[Solid, 'add' | 'cut' | 'intersect']> => {
    const F = solidFrame(s), out: Array<[Solid, 'add' | 'cut' | 'intersect']> = [];
    const own = (c: Solid, base: Frame): Solid => { c.base = base; c.tr = [C(0), C(0), C(0)]; c.rot = [0, 0, 0]; c.fid = undefined; c.attached = undefined; return c; };
    out.push([own(cloneSolid(s), F), 'add']);
    for (const e of s.attached ?? []) {
      if (!('s' in e)) throw new Skip('a shape with holes or bevels was joined into another');
      if (e.with) throw new Skip('a shape made by intersecting was joined or cut into another one more than once removed');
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
      case 'facets': { const n = a[0] !== undefined && isN(a[0]) ? Math.round(a[0].v) : null; facetsSet = n; return null; }
      case 'units': return null;
      case 'smooth': note('smooth', 'smooth() only sets how a mesh is shaded: the shapes are exact, nothing to do'); return a[0] ?? null;
      case 'material': {
        const o = a[0];
        const kind = typeof a[1] === 'string' ? a[1] : undefined;
        const cv = kw.color;
        // a colour field (a function of the place on the shape) is read once, at the middle of the shape: one flat colour
        let field: string | undefined;
        if (cv && typeof cv === 'object' && isFn(cv)) {
          const first = ((): Solid | null => { let x: V = o as V; for (let g = 0; g < 8 && x; g++) { if (isSolid(x)) return x; x = isGrp(x) ? (x.members[0] as V) : Array.isArray(x) ? x[0] : null; } return null; })();
          const mid: number[] = first?.kind === 'extrude' ? [0, 0, first.h.v / 2] : first?.kind === 'sphere' ? [0, 0, first.d.v / 2] : first?.kind === 'loft' && first.sections?.length ? first.sections[Math.floor(first.sections.length / 2)].tr.map((c) => c.v) : [0, 0, 0];
          const np = 'params' in cv ? cv.params.length : 3;
          try {
            fieldCall = true;
            const out = callFn(cv, [C(mid[0]), C(mid[1]), C(mid[2]), nd([C(0), C(0), C(1)]), C(0.5)].slice(0, Math.max(3, np)), {}, line);
            const rgb = Array.isArray(out) ? flat(out).slice(0, 3).map((c) => c.v) : [];
            if (rgb.length === 3 && rgb.every((c) => Number.isFinite(c))) field = rgbHex(rgb.map((c) => Math.min(Math.max(c, 0), 1)));
          } catch (e) { if (!(e instanceof Skip) && !(e instanceof Return)) throw e; } finally { fieldCall = false; }
          if (field) note('colorfn', 'a colour given as a function (a colour field) is read once, at the middle of the shape: those shapes have that one flat colour');
          else note('colorfn2', 'a colour given as a function (a colour field) could not be read: those shapes have the flat colour of their material');
        }
        const preset = kind ? MATERIALS[kind] : undefined;
        if (kind && !preset) note(`material-${kind}`, `material '${kind}' is not a material the importer knows: those shapes keep the colour the call gives (or the default look)`);
        const col = field ?? (typeof cv === 'string' ? cv : Array.isArray(cv) && cv.length >= 3 && cv.slice(0, 3).every(isN) ? rgbHex(cv.slice(0, 3).map((c) => num(c).v)) : preset?.color);
        const fin = preset?.finish;
        // the values the call changes on the preset: roughness, metallic, opacity (Sand3D's own), and clearcoat (the app's glossy layer; not a Sand3D argument, read all the same)
        const unit = (k: string): number | undefined => { const v = kw[k]; return v !== undefined && v !== null && isN(v) && Number.isFinite(v.v) ? Math.min(Math.max(v.v, 0), 1) : undefined; };
        const look: NonNullable<Solid['look']> = {};
        for (const k of ['roughness', 'metallic', 'clearcoat', 'opacity'] as const) { const v = unit(k) ?? preset?.[k]; if (v !== undefined) look[k] = v; }
        if (kw.transmission !== undefined && kw.transmission !== null) note('transmission', 'material(transmission=) is not drawn (the app has no refraction): those shapes are opaque unless the call gives opacity=');
        if (look.opacity !== undefined && look.opacity >= 1) delete look.opacity;
        if (!look.clearcoat) delete look.clearcoat;
        if (kw.emission !== undefined && kw.emission !== null || kind === 'light') note('emission', "a surface that gives light (material 'light', emission=) is drawn in its colour only: the app has no glowing surfaces");
        const paint = (x: V): void => {
          if (isGrp(x)) x.members.forEach((m) => paint(m as V));
          else if (isSolid(x)) { if (!x.color && col) { x.color = col; x.finish = fin; if (Object.keys(look).length) x.look = { ...look }; } }
          else if (Array.isArray(x)) x.forEach(paint);
        };
        paint(o as V);
        return o;
      }
      case 'box': return track(Object.assign(newSolid('extrude', nameOf(a[0]), { loops: [rectLoop(num(a[1]), num(a[2]))] }, num(a[3]))));
      case 'cylinder': { const n = sidesHere(); if (n) facetNote(); return track(newSolid('extrude', nameOf(a[0]), { loops: [n ? regularPolygon(n, num(a[1])) : circleLoop(num(a[1]))] }, num(a[2]))); }
      case 'tube': { const n = sidesHere(); if (n) facetNote(); return track(newSolid('extrude', nameOf(a[0]), { loops: n ? [regularPolygon(n, num(a[1])), regularPolygon(n, num(a[2]))] : [circleLoop(num(a[1])), circleLoop(num(a[2]))] }, num(a[3]))); }
      case 'sphere': {
        const n = sidesHere();
        if (n) { facetNote(); const ps = polySolid(nameOf(a[0]), [facetBall(num(a[1]).v, n)]); ps.d = num(a[1]); return track(ps); }
        const s = newSolid('sphere', nameOf(a[0]), { loops: [] }); s.d = num(a[1]); return track(s);
      }
      case 'hull': {
        const pts = items(a[1] ?? kw.points ?? []).map((q) => (isFrame(q) ? q.o.map((c) => c.v) : vec(q).map((c) => num(c).v)));
        if (pts.some((q) => q.length !== 3)) throw new Skip('a hull through a point that is not (x, y, z)');
        return track(polySolid(nameOf(a[0]), [convexHull(pts as V3[])]));
      }
      case 'offset': {
        const pr = a[0], t = num(arg(1, 't') ?? C(0));
        if (!pr || !isProfile(pr)) throw new Skip('an offset of something that is not an outline');
        if (pr.loops.length !== 1) throw new Skip('an offset of an outline with holes');
        return { loops: [offsetLoop(pr.loops[0], t.v)] };
      }
      case 'shell': return shellOf(solidArg(a[0], 'shell'), num(arg(1, 't') ?? C(0)), kw.open ?? a[2], line);
      case 'bbox': {
        const bb = boundsOf(a[0]);
        if (!bb) throw new Skip('bbox() of something that is not a shape the importer can work out');
        const which = typeof a[1] === 'string' ? a[1] : typeof kw.which === 'string' ? kw.which : '+Z';
        const fr = boxFrame(bb, which, new Frame([0, 0, 0]));
        fr.part = a[0];
        return fr;
      }
      case 'lay': {
        const o = a[0];
        if (Array.isArray(o)) return o.map((x) => (isGone(x) ? x : s3d('lay', [x, a[1]], kw, line)));
        const sh = anyArg(o, 'lay');
        const sk = surfaceOf(a[1] ?? kw.over);
        if (!sk.length) { skipKeep(line, 'lay() was not worked out (the surface to lay on could not be made or worked out): the piece stays where it was placed'); return sh; }
        // the piece as a whole is moved along its own z until its origin is on the surface (Sand3D drapes every point; a solid stays rigid)
        const F = solidFrame(sh), o3 = F.o.map((c) => c.v) as V3, z = F.z;
        const far = 4 * Math.max(...sk.map((q) => Math.hypot(q.hi[0] - q.lo[0], q.hi[1] - q.lo[1], q.hi[2] - q.lo[2]))) + Math.hypot(o3[0], o3[1], o3[2]) + 1;
        const hit = castRay(sk, [o3[0] + z[0] * far, o3[1] + z[1] * far, o3[2] + z[2] * far], [-z[0], -z[1], -z[2]]) ?? castRay(sk, [o3[0] - z[0] * far, o3[1] - z[1] * far, o3[2] - z[2] * far], z);
        if (!hit) { skipKeep(line, 'lay(): the piece is not over the surface: it stays where it was placed'); return sh; }
        note('lay', 'lay() moves a piece as a whole along its own z onto the surface (Sand3D drapes every point of it; a solid stays rigid)');
        sh.base = new Frame(hit.p, F.z, F.y); sh.tr = [C(0), C(0), C(0)]; sh.rot = [0, 0, 0];
        return sh;
      }
      case 'tufts': return tuftsOf(a, kw, line);
      case 'branches': return branchesOf(a, kw, line);
      case 'cone': {
        const nSides = sidesHere();
        if (nSides) { facetNote(); return track(polySolid(nameOf(a[0]), [facetCone(num(a[1]).v, num(a[2]).v, num(arg(3, 'd2') ?? C(0)).v, nSides)])); }
        const d = num(a[1]), h = num(a[2]), d2 = num(arg(3, 'd2') ?? C(0));
        const pts: P2[] = [[C(0), C(0)], [div(d, C(2)), C(0)]];
        if (d2.v !== 0) pts.push([div(d2, C(2)), h]);
        pts.push([C(0), h]);
        return track(newSolid('revolve', nameOf(a[0]), { loops: [polyLoop(pts)] }));
      }
      case 'wedge': {
        // a box narrowed on top: the trapezoid (w wide at the bottom, `top` wide at height h) drawn in x and z, d deep and centred in y
        const w = num(a[1]), d = num(a[2]), h = num(a[3]), top = num(arg(4, 'top') ?? C(0));
        const hw = div(w, C(2)), ht = div(top, C(2));
        const pts: P2[] = [[neg(hw), C(0)], [hw, C(0)], [ht, h]];
        if (top.v !== 0) pts.push([neg(ht), h]);
        const sol = newSolid('extrude', nameOf(a[0]), { loops: [polyLoop(pts)] }, d);
        sol.both = true;
        sol.base = new Frame([C(0), C(0), C(0)], [0, -1, 0], [0, 0, 1]);
        return track(sol);
      }
      case 'dome': {
        // a spherical cap d across its base and h high, the base on z = 0: a quarter-turned profile with an arc, turned about z
        const d = num(a[1]).v, h = num(a[2]).v;
        if (!(d > 0) || !(h > 0)) throw new Skip('a dome with a diameter or height that is not more than 0');
        const r = (d * d / 4 + h * h) / (2 * h), base = (Math.atan2(r - h, d / 2) * 180) / Math.PI;
        const prof = polyProfile([[C(0), C(0)] as unknown as V, [C(d / 2), C(0)] as unknown as V, { arc: true, c: [C(0), C(h - r)], r: C(r), start: C(base), end: C(90) } as unknown as V], C(0), C(0));
        const sol = newSolid('revolve', nameOf(a[0]), prof);
        sol.angle = C(360);
        return track(sol);
      }
      case 'knurl': {
        // a knurled grip: a cylinder d over the teeth and h long from z = 0, with the kernel's diamond knurl band cut into it (teeth about a pitch apart,
        // two 30 degree helices crossing). Sand3D's teeth are 0.5 pitch deep; the kernel needs a land between the grooves, so they are 0.4 pitch deep
        const d = num(a[1]), h = num(a[2]), pv = arg(3, 'pitch'), st = arg(4, 'straight');
        if (st !== undefined && st !== null && truthy(st)) throw new Skip('a knurl with straight ridges (straight=True): the kernel\'s knurl band is diamond or pyramid');
        const pitch = pv !== undefined && pv !== null ? num(pv).v : 1;
        if (!(d.v > 0) || !(h.v > 0) || !(pitch > 0) || pitch >= d.v) throw new Skip('a knurl whose pitch is not smaller than its diameter');
        const count = Math.max(6, Math.round((Math.PI * d.v) / pitch));
        if (count > 2000) throw new Skip('a knurl with more than 2000 teeth round it');
        const sol = newSolid('extrude', nameOf(a[0]), { loops: [circleLoop(d)] }, h);
        sol.knurl = { count, depth: 0.4 * pitch, helix: 30 };
        note('knurl', 'knurl() is the kernel\'s diamond knurl band: teeth 0.4 pitch deep (Sand3D\'s are 0.5, which leaves no land between the grooves)');
        return track(sol);
      }
      case 'thread': {
        // a threaded rod: a cylinder over the crests with the kernel's modeled thread on it; only the sizes in the kernel's metric tables (coarse or fine)
        const d = num(a[1]), len = num(a[2]), pitch = num(a[3]), left = truthy(arg(4, 'left') ?? false);
        const same = (x: number, y: number): boolean => Math.abs(x - y) < 1e-6;
        const coarse = METRIC_COARSE.find(([dd, pp]) => same(dd, d.v) && same(pp, pitch.v));
        const fine = METRIC_FINE.find(([dd, pp]) => same(dd, d.v) && same(pp, pitch.v));
        if (!coarse && !fine) throw new Skip(`a thread of diameter ${fmt(d)} and pitch ${fmt(pitch)}: the kernel's thread has the metric sizes (coarse and fine) only`);
        if (!(len.v > 0)) throw new Skip('a thread with no length');
        const sol = newSolid('extrude', nameOf(a[0]), { loops: [circleLoop(d)] }, len);
        sol.thread = coarse ? { standard: 'metric', size: `M${fmt(d)}`, length: len.v, hand: left ? 'left' : 'right' } : { standard: 'metric-fine', size: `M${fmt(d)}x${fmt(pitch)}`, length: len.v, hand: left ? 'left' : 'right' };
        note('thread', 'thread() is the kernel\'s modeled metric thread on a cylinder: a trapezoidal groove with flat crests and roots (Sand3D draws a V thread)');
        return track(sol);
      }
      case 'torus': {
        const D = num(a[1]), d = num(a[2]);
        if (d.v <= 0 || D.v <= d.v) throw new Skip('a torus whose tube is not thinner than the ring');
        // a circle off the axis, turned about it; like the sphere and the cylinder the ring sits on the ground plane (z from 0 to the tube diameter).
        // Programs rely on it: at(torus(...), z=-tube/2) centres it, and an outer and an inner torus shifted by their own half tube stay concentric
        const ring: Loop = { kind: 'circle', ents: [{ t: 'circle', c: [div(D, C(2)), div(d, C(2))], r: div(d, C(2)) }] };
        return track(Object.assign(newSolid('revolve', nameOf(a[0]), { loops: [ring] }), { verbs: ['torus'] }));
      }
      case 'spline': {
        const pts = vec(a[0]).map((p) => vec(p).map((c) => num(c)));
        if (pts.length >= 2 && pts.every((p) => p.length === 2)) {
          // a 2D spline, for a poly() outline
          if (kw.closed !== undefined && truthy(kw.closed)) throw new Skip('a closed 2D spline');
          const out: Spl2 = { spline2: pts as P2[] };
          if (kw.tangents !== undefined && kw.tangents !== null) {
            const t = vec(kw.tangents);
            if (t.length !== 2 || t.some((x) => x === null)) throw new Skip('a 2D spline with tangents other than one at each end');
            out.tangents = t.map((x) => {
              const q = vec(x);
              if (q.length !== 2) throw new Skip('a 2D spline tangent that is not (x, y)');
              const d: [number, number] = [num(q[0]).v, num(q[1]).v];
              if (!(Math.hypot(d[0], d[1]) > 1e-12)) throw new Skip('a 2D spline tangent of length 0');
              return d;
            }) as Spl2['tangents'];
          }
          return out;
        }
        if (kw.tangents !== undefined && kw.tangents !== null) throw new Skip('a 3D spline with tangents');
        if (kw.closed !== undefined && truthy(kw.closed)) throw new Skip('a closed 3D spline (a profile)');
        if (pts.length < 2 || !pts.every((p) => p.length === 3)) throw new Skip('a spline that is not a path of 3D points');
        return { path3: pts, ...(kw.loop !== undefined && truthy(kw.loop) ? { loop: true } : {}) } as unknown as V;
      }
      case 'helix': {
        // a coil path up z from +x: sampled every 15 degrees (the wire or sweep along it is a smooth spline through the samples)
        const d = num(arg(0, 'd') ?? C(1)).v, pitch = num(arg(1, 'pitch') ?? C(1)).v, h = num(arg(2, 'h') ?? C(1)).v, sgn = truthy(kw.left ?? a[3] ?? false) ? -1 : 1;
        if (!(d > 0) || !(pitch > 0) || !(h > 0)) throw new Skip('a helix with a diameter, pitch or height that is not more than 0');
        const turns = h / pitch, n = Math.max(8, Math.ceil(turns * 24));
        if (n > 1500) throw new Skip('a helix of more than about 60 turns');
        const pts = Array.from({ length: n + 1 }, (_, i) => { const t = (sgn * 2 * Math.PI * turns * i) / n; return [C(Math.round((d / 2) * Math.cos(t) * 1e9) / 1e9), C(Math.round((d / 2) * Math.sin(t) * 1e9) / 1e9), C(Math.round(((h * i) / n) * 1e9) / 1e9)]; });
        return { path3: pts } as unknown as V;
      }
      case 'spiral': {
        // a spiral path from diameter d to d2 over `turns` turns, rising h: geometric in the radius like Sand3D's
        const d = num(arg(0, 'd') ?? C(1)).v, d2 = num(arg(1, 'd2') ?? C(1)).v, turns = num(arg(2, 'turns') ?? C(1)).v, h = num(arg(3, 'h') ?? C(0)).v, sgn = truthy(kw.left ?? a[4] ?? false) ? -1 : 1;
        if (!(d > 0) || !(d2 > 0) || !(turns > 0)) throw new Skip('a spiral with a diameter or number of turns that is not more than 0');
        const n = Math.max(8, Math.ceil(turns * 24)), q = d2 / d;
        if (n > 1500) throw new Skip('a spiral of more than about 60 turns');
        const pts = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, r = ((i === 0 ? d : i === n ? d2 : d * Math.pow(q, u)) / 2), t = sgn * 2 * Math.PI * turns * u; return [C(Math.round(r * Math.cos(t) * 1e9) / 1e9), C(Math.round(r * Math.sin(t) * 1e9) / 1e9), C(Math.round(h * u * 1e9) / 1e9)]; });
        return { path3: pts } as unknown as V;
      }
      case 'wire': {
        const p = a[1] as unknown as { path3?: N[][]; loop?: boolean } | V[] | undefined;
        let path: number[][], straight = false, loop = false;
        if (p && !Array.isArray(p) && p.path3) { path = p.path3.map((q) => q.map((c) => c.v)); loop = !!p.loop; straight = !!(p as { straight?: boolean }).straight; }
        else if (Array.isArray(p) && p.length >= 2 && p.every((q) => Array.isArray(q) && q.length === 3)) { path = (p as V[][]).map((q) => q.map((c) => num(c).v)); straight = true; }
        else if (p && isArc(p as unknown as V)) {
          // an arc as a path: points on it every 15 degrees or less, in the ground plane
          const ar = p as unknown as Arc, sweep = ar.end.v - ar.start.v, n = Math.max(2, Math.ceil(Math.abs(sweep) / 15));
          if (Math.abs(sweep) >= 360 - 1e-9) throw new Skip('a wire along a closed loop (the kernel sweeps open paths only)');
          path = Array.from({ length: n + 1 }, (_, k) => { const t = ((ar.start.v + (sweep * k) / n) * Math.PI) / 180; return [ar.c[0].v + ar.r.v * Math.cos(t), ar.c[1].v + ar.r.v * Math.sin(t), 0]; });
        }
        else throw new Skip('a wire along something that is not a spline, an arc or a list of 3D points');
        if (kw.closed !== undefined && kw.closed !== null && truthy(kw.closed)) loop = true;
        const dv = a[2] ?? kw.d;
        // wire(points, d, fillet=R): the path is lines with a tangent arc of radius R at each corner (the kernel's spatial line + arc sweep)
        const filletR = kw.fillet !== undefined && kw.fillet !== null && isN(kw.fillet) ? kw.fillet.v : 0;
        if (kw.fillet !== undefined && kw.fillet !== null && !isN(kw.fillet)) throw new Skip('wire(fillet=) with a radius for each corner (a list)');
        if (filletR !== 0 && path.length > 2) {
          if (!straight || loop) throw new Skip('wire(fillet=) on a path that is not a list of points (a spline, an arc, a loop)');
          if (Array.isArray(dv)) throw new Skip('wire(fillet=) with a changing diameter');
          if (!(filletR > 0)) throw new Skip('wire(fillet=) with a radius that is not more than 0');
          const w = newSolid('wire', nameOf(a[0]), { loops: [] });
          w.path = path as Array<[number, number, number]>; w.straight = true; w.d = num(dv); w.filletR = filletR; w.verbs = ['wire'];
          return track(w);
        }
        if (straight && path.length > 2 && !loop) {
          // straight pieces with corners: the kernel's sweep along them often fails to join its pieces. Gentle corners (30 degrees or less) are
          // followed by a smooth curve through the same points; sharper ones are built piece by piece with a ball in each corner
          let kink = 0;
          for (let i = 1; i + 1 < path.length; i++) {
            const u = [0, 1, 2].map((c) => path[i][c] - path[i - 1][c]), v = [0, 1, 2].map((c) => path[i + 1][c] - path[i][c]);
            const lu = Math.hypot(u[0], u[1], u[2]), lv = Math.hypot(v[0], v[1], v[2]);
            if (lu < 1e-9 || lv < 1e-9) throw new Skip('a wire with the same point twice in a row');
            kink = Math.max(kink, (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv)))) * 180) / Math.PI);
          }
          if (kink <= 30) { straight = false; note('wire-gentle', 'a wire through points whose corners are 30 degrees or less is swept along a smooth curve through the same points'); }
          else if (!Array.isArray(dv)) {
            const d = num(dv), members: Solid[] = [];
            for (let i = 0; i + 1 < path.length; i++) { const w = newSolid('wire', nameOf(a[0]), { loops: [] }); w.path = [path[i], path[i + 1]] as Array<[number, number, number]>; w.d = d; w.verbs = ['wire']; members.push(track(w)); }
            for (let i = 1; i + 1 < path.length; i++) { const ball = newSolid('sphere', nameOf(a[0]), { loops: [] }); ball.d = d; ball.base = new Frame([path[i][0], path[i][1], path[i][2] - d.v / 2]); members.push(track(ball)); }
            bundle(members);
            note('wire-corners', 'a wire through points with sharp corners is built as one straight piece between each two points and a ball in each corner (bodies of their own)');
            return { kind: 'group', name: nameOf(a[0]), members, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() } as Group;
          }
        }
        if (loop) {
          // the kernel sweeps open paths only, and two halves meeting cap to cap are too hard a union for its boolean (tried): the ring is built as
          // two open halves that meet end to end, each its own body, kept together as a group
          if (straight) throw new Skip('a wire along a closed loop of straight pieces');
          if (Array.isArray(dv)) throw new Skip('a wire along a closed loop with a changing diameter');
          const last = path[path.length - 1];
          if (path.length > 3 && Math.hypot(last[0] - path[0][0], last[1] - path[0][1], last[2] - path[0][2]) < 1e-9) path = path.slice(0, -1);
          if (path.length < 3) throw new Skip('a wire along a closed loop of fewer than three points');
          // the ring gone round three times: the middle turn of that curve closes on itself smoothly
          const n = path.length, curve = pathCurve([...path, ...path, ...path, path[0]]);
          // where the middle turn passes each of its points (and the first again), as a fraction of the curve's length: the nearest of a fine walk along it
          const us: number[] = [];
          for (let k = 0, j = 3000; k <= n; k++) {
            const q = path[k % n];
            let best = Infinity, bj = j;
            for (; j <= 7000; j++) { const c = curve.at(j / 9000).p, dd = Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]); if (dd < best) { best = dd; bj = j; } else if (dd > best * 4 + 1e-9 && j > bj + 20) break; }
            us.push(bj / 9000); j = bj + 1;
          }
          // the ring's own points and one between each two
          const ring: Array<[number, number, number]> = [];
          for (let k = 0; k < n; k++) ring.push(path[k] as [number, number, number], curve.at((us[k] + us[k + 1]) / 2).p as [number, number, number]);
          ring.push(ring[0]);
          // (inside facets(n) each half is a loft through polygons, as any wire along a curve there: see below)
          const halves = [ring.slice(0, n + 1), ring.slice(n)].map((h) => { if (sidesHere()) return track(lawWire(nameOf(a[0]), h, false, [[C(0), num(dv)], [C(1), num(dv)]], undefined)); const w = newSolid('wire', nameOf(a[0]), { loops: [] }); w.path = h; w.d = num(dv); w.verbs = ['wire']; return track(w); });
          bundle(halves);
          note('wire-loop', 'a wire along a closed loop is built as two halves that meet end to end (two bodies): the kernel sweeps open paths only');
          return { kind: 'group', name: nameOf(a[0]), members: halves, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() } as Group;
        }
        if (Array.isArray(dv)) return track(lawWire(nameOf(a[0]), path, straight, dv, kw.tip));
        // a round wire along a curve costs the kernel some ten thousand triangles (hundreds of them are more than the view holds): where the program
        // asks for flat sides (facets) it is a loft through polygons square to its path, a few hundred triangles. A straight wire stays a round sweep
        if (sidesHere() && path.length > 2) return track(lawWire(nameOf(a[0]), path, straight, [[C(0), num(dv)], [C(1), num(dv)]], undefined));
        const s = newSolid('wire', nameOf(a[0]), { loops: [] });
        s.path = path as Array<[number, number, number]>;
        s.straight = straight && path.length > 2;
        s.d = num(dv);
        s.verbs = ['wire'];
        return track(s);
      }
      case 'sweep': {
        for (const k of Object.keys(kw)) if (!['scale', 'twist', 'frenet', 'tip', 'rings'].includes(k)) throw new Skip(`a sweep with the option ${k}=`);
        const sc = kw.scale ?? a[3], tw = kw.twist ?? a[4];
        if (sc !== undefined && sc !== null && !(isN(sc) && sc.v === 1)) throw new Skip('a sweep whose section changes size along the path (scale=)');
        if (tw !== undefined && tw !== null && !(isN(tw) && tw.v === 0)) throw new Skip('a sweep whose section turns along the path (twist=)');
        if (kw.frenet !== undefined && kw.frenet !== null && truthy(kw.frenet)) throw new Skip('a sweep that follows the path\'s curvature (frenet=True)');
        const prof = a[1] as unknown as { loops?: Loop[] } | undefined;
        if (!prof || !Array.isArray(prof.loops) || !prof.loops.length) throw new Skip('a sweep of something that is not a flat outline');
        const p = a[2] as unknown as { path3?: N[][]; loop?: boolean } | V[] | undefined;
        let path: number[][], straight = false;
        if (p && !Array.isArray(p) && p.path3) { if (p.loop) throw new Skip('a sweep along a closed loop (the kernel sweeps open paths only)'); path = p.path3.map((q) => q.map((c) => c.v)); straight = !!(p as { straight?: boolean }).straight; }
        else if (Array.isArray(p) && p.length >= 2 && p.every((q) => Array.isArray(q) && q.length === 3)) { path = (p as V[][]).map((q) => q.map((c) => num(c).v)); straight = true; }
        else throw new Skip('a sweep along something that is not a spline or a list of 3D points');
        for (let i = 1; i < path.length; i++) if (Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]) < 1e-9) throw new Skip('a sweep along a path with the same point twice in a row');
        const s = newSolid('wire', nameOf(a[0]), { loops: prof.loops });
        s.path = path as Array<[number, number, number]>;
        s.straight = straight && path.length > 2;
        s.sweep = true;
        s.d = C(0);
        s.verbs = ['sweep'];
        return track(s);
      }
      case 'frame': {
        const toJson = (v: V): unknown => {
          if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
          if (isN(v)) return v.v;
          if (Array.isArray(v)) return v.map(toJson);
          if (isDict(v)) return Object.fromEntries([...v.dict.entries()].map(([k, val]) => [k, toJson(val)]));
          throw new Skip('a frame option with an unsupported value');
        };
        const segKey = (v: unknown): string => (typeof v === 'number' ? `L${Math.trunc(v)}` : String(v));
        const normProfile = (v: V | undefined): Record<string, unknown> => {
          if (v === undefined || v === null) throw new Skip('a frame without a profile');
          if (isN(v)) return { kind: 'rect', w: v.v, h: v.v };
          if (Array.isArray(v) && v.length === 2 && v.every(isN)) return { kind: 'rect', w: num(v[0]).v, h: num(v[1]).v };
          if (isDict(v)) return toJson(v) as Record<string, unknown>;
          throw new Skip('a frame profile that is not a dict, number, or (w, h) pair');
        };
        const rawLines = arg(1, 'lines');
        if (!Array.isArray(rawLines) || !rawLines.length) throw new Skip('a frame with no segments');
        const lines: Array<[[number, number, number], [number, number, number]]> = [];
        for (const seg of rawLines) {
          if (!Array.isArray(seg) || seg.length !== 2) throw new Skip('a frame segment that is not a pair of 3D points');
          const p0 = vec(seg[0]).map((c) => num(c).v), p1 = vec(seg[1]).map((c) => num(c).v);
          if (p0.length !== 3 || p1.length !== 3) throw new Skip('a frame segment whose endpoints are not 3D points');
          lines.push([[p0[0], p0[1], p0[2]], [p1[0], p1[1], p1[2]]]);
        }
        const profile = normProfile(arg(2, 'profile'));
        const rawCorner = arg(3, 'corner');
        let corner: 'mitre' | 'butt' | undefined;
        if (rawCorner !== undefined && rawCorner !== null) {
          const c = fmt(rawCorner).trim().toLowerCase();
          if (c === 'mitre' || c === 'miter') corner = 'mitre';
          else if (c === 'butt') corner = 'butt';
          else throw new Skip(`a frame corner '${c}' (mitre or butt)`);
        }
        const rawMembers = arg(4, 'members');
        let members: Array<Record<string, unknown>> | undefined;
        if (rawMembers !== undefined && rawMembers !== null) {
          if (!Array.isArray(rawMembers)) throw new Skip('frame members must be a list');
          members = rawMembers.map((m) => {
            const obj = toJson(m) as Record<string, unknown>;
            if (obj.segment !== undefined) obj.segment = segKey(obj.segment);
            return obj;
          });
        }
        const rawJoints = arg(5, 'joints');
        let joints: Array<Record<string, unknown>> | undefined;
        if (rawJoints !== undefined && rawJoints !== null) {
          if (!Array.isArray(rawJoints)) throw new Skip('frame joints must be a list');
          joints = rawJoints.map((j) => {
            const obj = toJson(j) as Record<string, unknown>;
            if (Array.isArray(obj.segments)) obj.segments = obj.segments.map(segKey);
            if (obj.through !== undefined) obj.through = segKey(obj.through);
            if (obj.corner === 'miter') obj.corner = 'mitre';
            return obj;
          });
        }
        const rawHw = arg(6, 'hardware');
        const hardware = rawHw !== undefined && rawHw !== null ? (toJson(rawHw) as Record<string, unknown>) : undefined;
        const s = newSolid('frame', nameOf(a[0]), { loops: [] });
        s.frameSpec = { lines, profile, ...(corner ? { corner } : {}), ...(members?.length ? { members } : {}), ...(joints?.length ? { joints } : {}), ...(hardware ? { hardware } : {}) };
        s.verbs = ['frame'];
        return track(s);
      }
      case 'superellipse': {
        const w = num(a[0]), d = num(a[1]), n = num(arg(2, 'n') ?? C(2)).v, tp = arg(3, 'taper');
        if (tp !== undefined && tp !== null && num(tp).v !== 0) throw new Skip('a superellipse with taper= (an egg shape)');
        if (!(w.v > 0) || !(d.v > 0)) throw new Skip('a superellipse with no width or no depth');
        note('superellipse', 'superellipse() outlines (n other than 2) are smooth outlines through 24 points on the curve (a rectangle from n = 20 up)');
        return { loops: [superellipseLoop(w, d, n)] };
      }
      case 'text': {
        // the outline of lettering `size` high (the em), centred on its ink: the kernel's text entity (cap height about 0.7 em), in its sans font
        const str = a[0], size = num(a[1]), font = arg(2, 'font');
        if (typeof str !== 'string' || !str.length) throw new Skip('a text that is not a string');
        if (font !== undefined && font !== null) throw new Skip('a text with a font file (font=): the kernel has its own fonts');
        if (!(size.v > 0)) throw new Skip('a text with no size');
        note('text', 'text() is lettering in the kernel\'s own sans font with a cap height of 0.7 of the size (Sand3D\'s size is the em): the letters differ from Blender\'s');
        return { loops: [{ kind: 'text', ents: [], text: { s: str, h: mul(size, C(0.7)), font: 'sans' } }] };
      }
      case 'station': {
        // a loft section: an ellipse w wide (along x) and d deep (along y) at height z, moved by x and y
        const z = num(a[0]), w = num(arg(1, 'w') ?? C(0)), d = num(arg(2, 'd') ?? w);
        const n = kw.n !== undefined && kw.n !== null ? num(kw.n).v : 2;
        if (w.v < 0 || d.v < 0) throw new Skip('a station of negative size');
        const zero = w.v < 1e-12 && d.v < 1e-12;
        if (!zero && (w.v < 1e-12 || d.v < 1e-12)) throw new Skip('a station of no width or no depth (a flat line)');
        if (kw.n === undefined) note('station', 'station() sections without n are built as ellipses (n = 2)');
        else if (n !== 2) note('station-n', 'superellipse station() sections (n other than 2) are smooth outlines through 24 points on the curve (a rectangle from n = 20 up)');
        // inside facets(FACET_SIDES or fewer) the program asks for a coarse shape (leaves, fronds, by the hundred): the section is the polygon of
        // that many sides on the outline, as Sand3D draws it. A smooth leaf costs the kernel some 4000 triangles, a thousand of them more than the view holds
        const sides = sidesHere();
        if (sides && !zero) facetNote();
        const polygon = (): Loop => { const e = 2 / n; return polyLoop(Array.from({ length: sides }, (_, k): P2 => { const t = (2 * Math.PI * k) / sides, c = Math.cos(t), sn = Math.sin(t); return [C((w.v / 2) * Math.sign(c) * Math.abs(c) ** e), C((d.v / 2) * Math.sign(sn) * Math.abs(sn) ** e)]; })); };
        const sec = newSolid('extrude', '', { loops: zero ? [] : [sides ? polygon() : superellipseLoop(w, d, n)] });
        sec.section = true;
        if (zero) sec.point = true;
        sec.tr = [kw.x !== undefined ? num(kw.x) : C(0), kw.y !== undefined ? num(kw.y) : C(0), z];
        (['rx', 'ry', 'rz'] as const).forEach((k, i) => { if (kw[k] !== undefined) sec.rot[i] = num(kw[k]).v; });
        return sec;
      }
      case 'bend': {
        const o = anyArg(a[0], 'bend'), ang = num(arg(1, 'angle') ?? C(0)).v;
        if (Math.abs(ang) > 1e-12) skipKeep(line, 'bend() was not made (the kernel has no bend): the shape is built straight', { v: ang, unit: 'degrees' });
        return o;
      }
      case 'displace': {
        const o = anyArg(a[0], 'displace');
        skipKeep(line, 'displace() was not made (the kernel cannot displace a surface by noise): the shape is built without it');
        return o;
      }
      case 'noise': {
        if (a.slice(0, 3).some((x) => Array.isArray(x))) throw new Skip('noise() of arrays');
        note('noise', "noise() is a smooth field of the importer's own (from -1 to 1, the same for the same seed): where its highs and lows fall differs from Sand3D's");
        return C(noise3(num(a[0] ?? C(0)).v, num(a[1] ?? C(0)).v, num(a[2] ?? C(0)).v, Math.trunc(num(kw.seed ?? a[3] ?? C(0)).v)));
      }
      case 'vary': {
        const mean = num(arg(0, 'mean') ?? C(0)), spread = num(arg(1, 'spread') ?? C(0)), n = Math.round(num(arg(2, 'n') ?? C(1)).v);
        if (n < 0 || n > MAX_RANGE) throw new Skip('vary() of too many values');
        const r = new PyRandom(seedOf(kw.seed ?? a[3] ?? C(0)));
        note('vary', "vary() and jitter() draw from a fixed generator of the importer's own (uniform within the spread): the values differ from Sand3D's, the spread is the same");
        return Array.from({ length: n }, () => C(mean.v + spread.v * r.uniform(-1, 1)));
      }
      case 'Frames': return items(a[0] ?? []).map((x) => (frameList(x) ?? [worldFrame()])[0]);
      case 'along': {
        const p = a[0] as unknown as { path3?: N[][] } | V[] | undefined;
        let path: number[][], straight = false, closed = false;
        if (p && !Array.isArray(p) && p.path3) { path = p.path3.map((q) => q.map((c) => c.v)); straight = !!(p as { straight?: boolean }).straight; closed = !!(p as { closed?: boolean }).closed; }
        else if (Array.isArray(p) && p.length >= 2 && p.every((q) => Array.isArray(q) && q.length === 3)) { path = (p as V[][]).map((q) => q.map((c) => num(c).v)); straight = true; }
        else throw new Skip('along() a path that is not a spline or a list of 3D points');
        const curve = pathCurve(path, straight);
        let us: number[];
        const cnt = arg(2, 'count'), pitch = arg(1, 'pitch');
        // round a closed path the last frame would fall on the first: the count is spread without it
        if (cnt !== undefined && cnt !== null) { const n = Math.round(num(cnt).v); if (n < 1 || n > MAX_RANGE) throw new Skip('along() of too many or no frames'); us = n === 1 ? [0] : Array.from({ length: n }, (_, i) => i / (closed ? n : n - 1)); }
        else if (pitch !== undefined && pitch !== null) { const pv = num(pitch).v; if (!(pv > 0)) throw new Skip('along() with a pitch that is not above 0'); const n = Math.floor(curve.length / pv + 1e-9) + 1; if (n > MAX_RANGE) throw new Skip('along() of too many frames'); us = Array.from({ length: n }, (_, i) => Math.min(1, (i * pv) / curve.length)); }
        else throw new Skip('along() without a count or a pitch');
        // span=(a, b): the frames lie between those fractions of the path; spin: each frame is turned that many degrees more than the one before, about the path
        if (kw.span !== undefined && kw.span !== null) {
          const sp = vec(kw.span).map((c) => num(c).v);
          if (sp.length !== 2 || !(sp[0] >= 0 && sp[1] <= 1 && sp[0] <= sp[1])) throw new Skip('along() with a span that is not two rising fractions from 0 to 1');
          us = us.map((u) => sp[0] + (sp[1] - sp[0]) * u);
          note('along-span', 'along(span=(a, b)) is read as: the frames lie between the fractions a and b of the path');
        }
        const spin = kw.spin !== undefined && kw.spin !== null ? num(kw.spin).v : 0;
        if (spin) note('along-spin', 'along(spin=) is read as: each frame is turned that many degrees more than the one before it, about the path');
        note('along', 'along() frames have their z along the path (their normal is the direction of travel)');
        return pathFrames(curve, us).map((q, i) => { const f = new Frame(q.o, q.z, cross(q.z, q.x)); return spin ? f.turn(0, 0, spin * i) : f; });
      }
      case 'snap': return snapFrames(a[0], arg(1, 'points'), kw.direction ?? a[2], line);
      case 'scatter': return scatterFrames(a, kw, line);
      case 'scale': {
        const o = anyArg(a[0], 'scale'), k = arg(1, 's');
        if (Array.isArray(k) && k.length === 3 && k.every(isN) && k.every((c) => Math.abs(num(c).v - num(k[0]).v) < 1e-12)) return Object.assign(o, scaleLocal(o, num(k[0]).v));
        if (Array.isArray(k) && k.length === 3 && k.every(isN) && k.every((c) => num(c).v > 0) && isSolid(o)) { const st = stretch(o, k.map((c) => num(c).v) as V3); if (st) return Object.assign(o, st); }
        if (k === undefined || Array.isArray(k)) { skipKeep(line, `scale() by ${Array.isArray(k) ? `(${k.map(fmt).join(', ')})` : 'nothing'} was not made (a scale that differs by direction is made for balls, hulls, boxes and lofts through stations only): the shape is built at its own size`); return o; }
        return Object.assign(o, scaleLocal(o, num(k).v));
      }
      case 'loft': {
        for (const k of Object.keys(kw)) if (!['tip', 'follow', 'loop'].includes(k)) throw new Skip(`a loft with the option ${k}=`);
        if (kw.follow !== undefined && truthy(kw.follow)) throw new Skip('a loft that turns its sections with the path (follow=True)');
        if (kw.loop !== undefined && truthy(kw.loop)) throw new Skip('a loft closed into a ring (loop=True)');
        if (kw.tip !== undefined && kw.tip !== null && kw.tip !== 'sharp') throw new Skip(`a loft with tip="${fmt(kw.tip)}"`);
        const secs = a.slice(1).flat(3).filter((x) => x !== undefined) as V[];
        if (secs.length < 2 || !secs.every((x) => isSolid(x) && x.section)) throw new Skip('a loft through something that is not a placed outline');
        const s = newSolid('loft', nameOf(a[0]), { loops: [] });
        s.sections = (secs as Solid[]).map((x) => ({ ...x, tr: [...x.tr] as [N, N, N], rot: [...x.rot] }));
        s.verbs = ['loft'];
        return track(s);
      }
      case 'ellipse': return { loops: [ellipseLoop(num(a[0]), num(a[1]))] };
      case 'intersect': {
        const t = solidArg(a[0], verb);
        const ops = a.slice(1).flat(3).map((x) => solidArg(x as V, verb));
        const Finv = inverse(solidFrame(t));
        const made: Att[] = [];
        for (const o of ops) {
          const mem = worldMembers(o);
          if (mem.length !== 1) throw new Skip('an intersect with a shape that has other operations on it');
          made.push({ s: mem[0][0], kind: 'intersect', rel: compose(Finv, mem[0][0].base) });
        }
        t.attached ??= [];
        ops.forEach((o) => absorbed.add(o));
        t.attached.push(...made);
        built(`intersect ${t.name} with ${ops.map((o) => o.name).join(', ')}`);
        return t;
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
      case 'tangent_arc': {
        const e = vec(a[0]);
        if (e.length !== 2) throw new Skip('a tangent_arc end point that is not (x, y)');
        return { tangentTo: [num(e[0]), num(e[1])] } as unknown as V;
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
        if (s.taper?.v && prof.loops.some((l) => l.ents.some((e) => e.t === 'spline'))) throw new Skip('a tapered extrude of an outline with a spline (the kernel cannot draft a spline side yet)');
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
        const s = isProfile(o) ? Object.assign(newSolid('extrude', '', o), { section: true }) : anyArg(o, 'at');
        const anchor = kw.anchor !== undefined && kw.anchor !== null ? fmt(kw.anchor) : '';
        const sc = kw.scale;
        if (sc !== undefined && sc !== null && !isN(sc) && !(Array.isArray(sc) && sc.every(isN))) throw new Skip('a placement with a scale that is not a number');
        const on = kw.on;
        if (Array.isArray(on) && on.length && on.every((x) => isFrame(x))) {
          if (Array.isArray(sc) && sc.length !== on.length) throw new Skip('a placement with a scale per frame that has not one value per frame');
          return (on as Frame[]).map((f, i) => { let c = cloneAny(s); if (sc !== undefined && sc !== null) c = Object.assign(c, scaleLocal(c, num(Array.isArray(sc) ? sc[i] : sc).v)); if (anchor) c = anchored(c, anchor); place(c, kw, f); return c; });
        }
        if (Array.isArray(on) && !on.length) return [];
        if (Array.isArray(sc)) throw new Skip('a placement with a list of scales but one frame');
        const fl = frameList(on);
        if (sc !== undefined && sc !== null) Object.assign(s, scaleLocal(s, num(sc).v));
        if (anchor) { const w = anchored(s, anchor); place(w, kw, fl ? fl[0] : null); return w; }
        place(s, kw, fl ? fl[0] : null);
        return s;
      }
      case 'transform': {
        const o = a[0];
        if (Array.isArray(o)) return o.map((x) => s3d('transform', [x], kw, line));
        const s = anyArg(o, 'transform');
        if (kw.mirror !== undefined && kw.mirror !== null) {
          const ax = typeof kw.mirror === 'string' ? ['x', 'y', 'z'].indexOf(kw.mirror.replace(/^[+-]/, '').toLowerCase()) : -1;
          if (ax < 0) throw new Skip(`a mirror across '${fmt(kw.mirror)}' (only x, y or z = 0)`);
          if (['x', 'y', 'z', 'rx', 'ry', 'rz'].some((k) => kw[k] !== undefined && num(kw[k]).v !== 0)) throw new Skip('a transform that both mirrors and moves');
          return mirrorWorld(s, ax as 0 | 1 | 2);
        }
        const [rx, ry, rz] = (['rx', 'ry', 'rz'] as const).map((k) => (kw[k] !== undefined ? num(kw[k]).v : 0));
        if ((rx || ry || rz || (['x', 'y', 'z'] as const).some((k) => kw[k] !== undefined && num(kw[k]).v !== 0)) && !s.home) s.home = s.base;   // the frame its values are read in (see settle)
        if (rx || ry || rz) s.base = compose(new Frame([0, 0, 0]).turn(rx, ry, rz), s.base);
        (['x', 'y', 'z'] as const).forEach((k, i) => { if (kw[k] !== undefined) s.base = new Frame(s.base.o.map((c, j) => (j === i ? add(c, num(kw[k])) : c)), s.base.z, s.base.y); });
        return s;
      }
      case 'copy': { const cp = (x: V | undefined): V => (Array.isArray(x) ? x.map(cp) : isGone(x) ? x : cloneAny(anyArg(x, 'copy'))); return cp(a[0]); }
      case 'delete': return null;
      case 'join': case 'cut': {
        const t = solidArg(a[0], verb);
        const ops = a.slice(1).flat(3).map((x) => solidArg(x as V, `${verb}`));
        const Finv = inverse(solidFrame(t));
        // every operand is read before anything changes: a join that cannot be made leaves the shapes as they were
        const adds: Att[] = [];
        for (const o of ops) {
          const mem = worldMembers(o);
          if (mem.some(([, m]) => m === 'intersect')) {
            // a shape made by intersecting: kept together, built as its own body and then joined or cut
            if (mem.some(([, m], i) => (i === 0 ? m !== 'add' : m !== 'intersect'))) throw new Skip(`a shape that is an intersection and has other operations was used in ${verb}`);
            adds.push({ s: mem[0][0], kind: verb === 'join' ? 'add' : 'cut', rel: compose(Finv, mem[0][0].base), with: mem.slice(1).map(([c]) => ({ s: c, rel: compose(Finv, c.base) })) });
            continue;
          }
          for (const [c, mop] of mem) {
            if (verb === 'cut' && mop !== 'add') continue;
            adds.push({ s: c, kind: verb === 'join' && mop === 'add' ? 'add' : 'cut', rel: compose(Finv, c.base) });
          }
        }
        ops.forEach((o) => absorbed.add(o));
        (t.attached ??= []).push(...adds);
        built(`${verb} ${t.name}${ops.length ? ` with ${ops.map((o) => o.name).join(', ')}` : ''}`);
        return t;
      }
      case 'hole': case 'pocket': case 'chamfer': case 'fillet': case 'soften': {
        const t = solidArg(a[0], verb);
        t.attached ??= [];
        t.attached.push({ verb, a, kw, line, f0: solidFrame(t) });   // f0: where the shape was when the call was made (a later transform moves the hole with it)
        return t;
      }
      case 'split': {
        // split(ob, frame, keep='above'): cut by the frame's plane; above is the side its normal points to. Made as a cut with a block on the side that goes
        // (the kernel's own split refused some planes through a lofted body); keep='both' is two copies of the shape, one cut each way
        const t = solidArg(a[0], verb);
        const fl = frameList(arg(1, 'frame'));
        if (!fl || fl.length !== 1) throw new Skip('a split without one frame to cut by');
        const keep = fmt((kw.keep ?? a[2] ?? 'above') as V).trim().toLowerCase();
        if (!['above', 'below', 'both'].includes(keep)) throw new Skip(`a split with keep='${keep}' (above, below or both)`);
        note('split', "split() is made as a cut with a block on the side that goes (keep='both': two copies of the shape, one cut each way, given back as a group)");
        const half = (x: Solid, side: 'above' | 'below'): void => { (x.attached ??= []).push({ verb: 'split', a: [x, fl[0], side], kw: {}, line, f0: solidFrame(x) }); };
        if (keep !== 'both') { half(t, keep as 'above' | 'below'); return t; }
        const whole = t.name || 'Body', lo = track(cloneSolid(t));
        t.name = `${whole}_above`; lo.name = `${whole}_below`;
        half(t, 'above'); half(lo, 'below');
        bundle([t, lo]);
        return { kind: 'group', name: whole, members: [t, lo], tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() } as Group;
      }
      case 'group': {
        const items = a.slice(1).flat(3).filter((x) => x !== null) as V[];
        for (const it of items) if (!isSolid(it) && !isGrp(it)) throw new Skip('a group member that is not a shape');
        const g: Group = { kind: 'group', name: nameOf(a[0]) === 'Body' ? 'group' : nameOf(a[0]), members: items as Array<Solid | Group>, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() };
        groupsMade.push(g);
        return g;
      }
      case 'assembly': {
        const items = a.slice(1).flat(3).filter((x) => x !== null) as V[];
        for (const it of items) if (!isSolid(it) && !isGrp(it)) throw new Skip('an assembly member that is not a shape');
        const root: Group = { kind: 'group', name: typeof a[0] === 'string' ? a[0] : 'assembly', members: items as Array<Solid | Group>, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() };
        asm = { name: root.name, items: root.members, root };
        return root;
      }
      case 'local': {
        const part = anyArg(a[0], 'local');
        const f = solidFrame(part);
        const [x, y, z] = [0, 1, 2].map((i) => (a[1 + i] !== undefined ? num(a[1 + i]) : kw['xyz'[i]] !== undefined ? num(kw['xyz'[i]]) : C(0)));
        let fr = new Frame(f.point(x, y, z), f.z, f.y);
        const rr = [0, 1, 2].map((i) => (kw[['rx', 'ry', 'rz'][i]] !== undefined ? num(kw[['rx', 'ry', 'rz'][i]]) : a[4 + i] !== undefined ? num(a[4 + i]) : C(0)));
        if (rr.some((v) => v.v)) fr = fr.turn(rr[0].v, rr[1].v, rr[2].v);
        fr.part = part;
        return fr;
      }
      case 'Handle': return anyArg(a[0], 'Handle');   // the root with named places: the places are not kept
      case 'attach': {
        // a detail hung under an assembly (or a group): one more part of it
        const host = anyArg(a[0], 'attach');
        const items = a.slice(2).flat(3).filter((x) => x !== null && !isGone(x as V)) as V[];
        for (const it of items) if (!isSolid(it) && !isGrp(it)) throw new Skip('an attached member that is not a shape');
        const g: Group = { kind: 'group', name: typeof a[1] === 'string' ? a[1] : 'detail', members: items as Array<Solid | Group>, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() };
        groupsMade.push(g);
        if (isGrp(host)) host.members.push(g);   // (the assembly's parts are the members of its root, so a detail of the assembly is a part)
        else skipKeep(line, 'attach() to a single shape: the detail was made but is not part of it');
        return g;
      }
      case 'pose': {
        // the parts are built at rest; the posed value goes to the joint's Motion driver and to a "Posed" study
        const child = anyArg(a[0], 'pose');
        const val = num(a[1] ?? kw.value, 'a pose value').v;
        const which = a[2] ?? kw.joint;
        const mine = joints.filter((j) => (which !== undefined && which !== null ? j.name === String(which) : j.child === child));
        if (!mine.length) { skipKeep(line, 'pose() of a part that has no joint yet: the mechanism is shown at rest'); return child; }
        for (const j of mine) {
          j.initialValue = val;
          for (const f of joints) if (f.follows === j.name || f.follows === child) f.initialValue = val * (f.ratio ?? 1);
        }
        return child;
      }
      case 'seat': { skipKeep(line, 'seat(): the cavity a part leaves in its host was not cut'); return anyArg(a[0], 'seat'); }
      case 'joint': {
        // a joint that cannot be made is left out and said; the part it would move stays in the assembly, fixed
        const child = a[1] as V;
        if (!child || (!isSolid(child) && !isGrp(child))) { skipKeep(line, `joint ${String(a[0])}: the part it moves is not a shape, so the joint was left out`); return child ?? null; }
        const on = a[2] ?? kw.on;
        if (!on || !isFrame(on)) { skipKeep(line, `joint ${String(a[0])}: it is not placed on a frame made by local(), bbox() or face(), so the joint was left out and the part does not move`); return child; }
        const rng = kw.range ?? a[5];
        const fol = kw.follows ?? a[6];
        const rec: JointRec = { name: String(a[0]), child, frame: on, kind: String(kw.kind ?? a[3] ?? 'revolute'), axis: String(kw.axis ?? a[4] ?? 'normal'), range: Array.isArray(rng) && rng.length === 2 ? [num(rng[0]).v, num(rng[1]).v] : null };
        // a joint that follows another keeps its own hinge or slide; the coupling (this value = ratio x the other joint's) goes with it
        // (the joint followed is given by its name, or by the part it moves)
        if (fol !== undefined && fol !== null) {
          if (typeof fol === 'string' || isSolid(fol as V) || isGrp(fol as V)) { rec.follows = fol as string | Solid | Group; rec.ratio = kw.ratio !== undefined || a[7] !== undefined ? num(kw.ratio ?? a[7], 'a joint ratio').v : 1; }
          else skipKeep(line, `joint ${String(a[0])}: follows= must be a joint name or a jointed part, so it is not coupled`);
        }
        joints.push(rec);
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
    if ('lambda' in f) { f.params.forEach((p, i) => env.vars.set(p, args[i] ?? kw[p] ?? f.defaults?.[i] ?? null)); return ev(f.lambda, env); }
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
    if ((isFrame(base) || (Array.isArray(base) && base.length && base.every((x) => isFrame(x)))) && name === 'jitter') {
      // each frame moved and turned by a random amount within the given ones (x, y, z in its own axes, rx, ry, rz in degrees)
      const r = new PyRandom(seedOf(kw.seed ?? C(0)));
      note('vary', "vary() and jitter() draw from a fixed generator of the importer's own (uniform within the spread): the values differ from Sand3D's, the spread is the same");
      const amt = (k: string): number => (kw[k] !== undefined ? num(kw[k]).v : 0);
      const one = (f: Frame): Frame => {
        const d = ['x', 'y', 'z', 'rx', 'ry', 'rz'].map((k) => (amt(k) ? r.uniform(-amt(k), amt(k)) : 0));
        return f.move(C(d[0]), C(d[1]), C(d[2])).turn(d[3], d[4], d[5]);
      };
      return isFrame(base) ? one(base) : (base as Frame[]).map(one);
    }
    if (Array.isArray(base) && !base.length && ['move', 'turn', 'offset', 'jitter'].includes(name)) return [];
    if (Array.isArray(base) && base.every((x) => isFrame(x)) && base.length) {
      if (name === 'move') return (base as Frame[]).map((f) => f.move(num(kw.x ?? C(0)), num(kw.y ?? C(0)), num(kw.z ?? C(0))));
      if (name === 'turn') return (base as Frame[]).map((f) => f.turn(num(kw.rx ?? C(0)).v, num(kw.ry ?? C(0)).v, num(kw.rz ?? C(0)).v));
      if (name === 'offset') return (base as Frame[]).map((f) => f.offset(num(a[0])));
    }
    if (Array.isArray(base)) {
      if (name === 'append') { base.push(a[0]); return null; }
      if (name === 'extend') { base.push(...items(a[0])); return null; }
      if (name === 'insert') { const i = Math.trunc(num(a[0]).v); base.splice(i < 0 ? Math.max(0, base.length + i) : i, 0, a[1]); return null; }
      if (name === 'pop') { if (!base.length) throw new Skip('pop() from an empty list'); const i = a[0] !== undefined ? Math.trunc(num(a[0]).v) : base.length - 1; return base.splice(i < 0 ? base.length + i : i, 1)[0]; }
      if (name === 'index') { const i = base.findIndex((x) => same(x, a[0])); if (i < 0) throw new Skip('index() of a value that is not in the list'); return C(i); }
      if (name === 'count') return C(base.filter((x) => same(x, a[0])).length);
      if (name === 'remove') { const i = base.findIndex((x) => same(x, a[0])); if (i < 0) throw new Skip('remove() of a value that is not in the list'); base.splice(i, 1); return null; }
      if (name === 'reverse') { base.reverse(); return null; }
      if (name === 'sort') { const s2 = builtin('sorted', [base], kw, line) as V[]; base.splice(0, base.length, ...s2); return null; }
      if (name === 'copy' || name === 'tolist') return [...base];
      if (name === 'clear') { base.length = 0; return null; }
    }
    if (isDict(base)) {
      const m = base.dict, key = (v: V): string => fmt(v);
      if (name === 'get') return m.has(key(a[0])) ? m.get(key(a[0]))! : (a[1] ?? null);
      if (name === 'items') return [...m].map(([k, v]) => [k, v]);
      if (name === 'keys') return [...m.keys()];
      if (name === 'values') return [...m.values()];
      if (name === 'setdefault') { if (!m.has(key(a[0]))) m.set(key(a[0]), a[1] ?? null); return m.get(key(a[0]))!; }
      if (name === 'update') { if (a[0] !== undefined && isDict(a[0])) for (const [k, v] of a[0].dict) m.set(k, v); for (const [k, v] of Object.entries(kw)) m.set(k, v); return null; }
      if (name === 'pop') { const k = key(a[0]); if (!m.has(k)) { if (a[1] !== undefined) return a[1]; throw new Skip(`pop() of the key '${k}' that is not there`); } const v = m.get(k)!; m.delete(k); return v; }
      if (name === 'copy') return { dict: new Map(m) };
    }
    if (typeof base === 'string') {
      const str = (i: number): string => { const v = a[i]; if (typeof v !== 'string') throw new Skip(`the string method .${name}() with something that is not a string`); return v; };
      switch (name) {
        case 'replace': return base.split(str(0)).join(str(1));
        case 'upper': return base.toUpperCase();
        case 'lower': return base.toLowerCase();
        case 'title': return base.replace(/\b\w/g, (c) => c.toUpperCase());
        case 'capitalize': return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase();
        case 'strip': { if (a[0] === undefined || a[0] === null) return base.trim(); const cs = str(0); let i0 = 0, i1 = base.length; while (i0 < i1 && cs.includes(base[i0])) i0++; while (i1 > i0 && cs.includes(base[i1 - 1])) i1--; return base.slice(i0, i1); }
        case 'lstrip': return base.replace(/^\s+/, '');
        case 'rstrip': return base.replace(/\s+$/, '');
        case 'split': return a[0] === undefined || a[0] === null ? base.trim().split(/\s+/).filter(Boolean) : base.split(str(0));
        case 'join': return items(a[0]).map((x) => { if (typeof x !== 'string') throw new Skip('join() of something that is not a string'); return x; }).join(base);
        case 'startswith': return base.startsWith(str(0));
        case 'endswith': return base.endsWith(str(0));
        case 'find': return C(base.indexOf(str(0)));
        case 'count': return C(base.split(str(0)).length - 1);
        case 'zfill': return base.padStart(Math.trunc(num(a[0]).v), '0');
        case 'format': { let k = 0; return base.replace(/\{([^{}:!]*)(?:[!:][^{}]*)?\}/g, (_, nm: string) => fmt(nm === '' ? a[k++] : /^\d+$/.test(nm) ? a[Number(nm)] : kw[nm])); }
        default: break;
      }
    }
    if (isRng(base)) return rngCall(base.rng, name, a, kw);
    if (isSolid(base) && name === 'face' && base.kind === 'extrude' && (a[0] === 'top' || a[0] === 'bottom')) {
      const f = solidFrame(base), top = a[0] === 'top';
      const z = top ? (base.both ? div(base.h, C(2)) : base.h) : (base.both ? neg(div(base.h, C(2))) : C(0));
      const o = f.point(0, 0, z);
      const fr = top ? new Frame(o, f.z, f.y) : new Frame(o, [-f.z[0], -f.z[1], -f.z[2]], f.y);
      fr.part = base;   // (a joint placed on a face hangs from that shape)
      return fr;
    }
    if ((isSolid(base) || isGrp(base)) && name === 'face') {
      // a side of any other shape: the side of the box round it in its own space, where its own origin projects onto that side
      const which = typeof a[0] === 'string' ? a[0] : '';
      const F = solidFrame(base), keep = { base: base.base, tr: base.tr, rot: base.rot };
      base.base = worldFrame(); base.tr = [C(0), C(0), C(0)]; base.rot = [0, 0, 0];
      let bb: [V3, V3] | null;
      try { bb = boundsOf(base); } finally { Object.assign(base, keep); }
      if (!bb) throw new Skip(`the face '${which}' of a shape the importer cannot work out`);
      const { first } = sideSigns(which);
      const i = first.findIndex((c) => c !== 0), flat: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
      flat[0][i] = bb[0][i]; flat[1][i] = bb[1][i];
      const fr = boxFrame(flat, ['+X', '+Y', '+Z'][i].replace('+', first[i] > 0 ? '+' : '-'), F);
      fr.part = base;
      return fr;
    }
    if (isSolid(base) && name === 'edge') {
      // the edges round the top or the bottom of a straight shape, as a closed path of straight pieces in the space the shape is in
      const which = typeof a[0] === 'string' ? a[0] : '';
      const lp = base.profile.loops[0];
      if (base.kind !== 'extrude' || !lp || (which !== 'top' && which !== 'bottom')) throw new Skip(`the edge '${which}' of a shape (only the top or bottom edge of a straight shape is read)`);
      const f = solidFrame(base), z = which === 'top' ? (base.both ? base.h.v / 2 : base.h.v) : (base.both ? -base.h.v / 2 : 0);
      const pts = outline(lp).map(([x, y]) => f.point(C(x), C(y), C(z)));
      return { path3: [...pts, pts[0]], straight: true, closed: true } as unknown as V;
    }
    throw new Skip(`the method .${name}() (line ${line})`);
  }

  function ev(e: Expr, env: Env): V {
    switch (e.k) {
      case 'num': return C(e.v);
      case 'const': return e.v;
      case 'ellipsis': return { ellipsis: true };
      case 'str': return e.v;
      case 'fstr': return e.parts.map((p) => (typeof p === 'string' ? p : fmt(ev(p, env)))).join('');
      case 'name': {
        if (e.id === 'True') return true; if (e.id === 'False') return false; if (e.id === 'None') return null;
        if (env.has(e.id)) return env.get(e.id) as V;
        if (e.id === 's3d') return { mod: 's3d' };
        if (e.id === 'math') return { mod: 'math' };
        if (BUILTINS.includes(e.id)) return { verb: e.id, mod: 'builtin' };
        throw new Skip(`the name '${e.id}' is not defined`, e.line);
      }
      case 'list': case 'tuple': return evalArgs(e.items, env);
      case 'set': return builtin('set', [evalArgs(e.items, env)], {}, e.line);
      case 'dict': { const m = new Map<string, V>(); for (const [k, v] of e.entries) m.set(fmt(ev(k, env)), ev(v, env)); return { dict: m }; }
      case 'dictcomp': { const m = new Map<string, V>(); comprehend(e.gens, env, e.line, (env2) => { m.set(fmt(ev(e.key, env2)), ev(e.value, env2)); }); return { dict: m }; }
      case 'unary': {
        const v = ev(e.e, env);
        if (e.op === 'not') return !truthy(v);
        if (e.op === '~') { if (typeof v === 'boolean') return !v; if (isN(v) && Number.isInteger(v.v)) return C(~v.v); throw new Skip("the operator '~' on something that is not a whole number"); }
        if (isNd(v)) return map1(v, (x) => (e.op === '-' ? neg(x) : x));
        if (Array.isArray(v)) return e.op === '-' ? v.map((x) => neg(num(x))) : v;
        return e.op === '-' ? neg(num(v)) : num(v);
      }
      case 'bin': return binop(e.op, ev(e.l, env), ev(e.r, env));
      case 'cmp': {
        let l = ev(e.items[0], env);
        for (let i = 0; i < e.ops.length; i++) {
          const r = ev(e.items[i + 1], env), op = e.ops[i];
          let ok: boolean;
          if (op === 'in' || op === 'not in') {
            const inn = typeof r === 'string' ? typeof l === 'string' && r.includes(l) : isDict(r) ? r.dict.has(fmt(l)) : vec(r).some((x) => same(x, l));
            ok = op === 'in' ? inn : !inn;
          }
          else if (op === 'is' || op === 'is not') ok = (op === 'is') === (l === r);
          else if (typeof l === 'string' && typeof r === 'string') ok = op === '==' ? l === r : op === '!=' ? l !== r : op === '<' ? l < r : op === '>' ? l > r : op === '<=' ? l <= r : l >= r;
          else if (typeof l === 'string' || typeof r === 'string' || l === null || r === null || Array.isArray(l) || Array.isArray(r)) { if (op !== '==' && op !== '!=') throw new Skip(`a comparison ${op} of values that are not numbers`); ok = (op === '==') === same(l, r); }
          else { const a = num(l).v, c = num(r).v; ok = op === '<' ? a < c : op === '>' ? a > c : op === '<=' ? a <= c : op === '>=' ? a >= c : op === '==' ? a === c : a !== c; }
          if (!ok) return false;
          l = r;
        }
        return true;
      }
      case 'bool': { let v: V = e.op === 'and'; for (const x of e.items) { v = ev(x, env); if (e.op === 'and' ? !truthy(v) : truthy(v)) return v; } return v; }
      case 'ifexp': return truthy(ev(e.test, env)) ? ev(e.body, env) : ev(e.orelse, env);
      case 'lambda': return { fn: true, name: 'lambda', params: e.params, ...(e.defaults ? { defaults: e.defaults.map((d) => (d ? ev(d, env) : undefined)) } : {}), lambda: e.body, closure: env };
      case 'star': throw new Skip('a starred value outside a call');
      case 'slice': throw new Skip('a slice outside an index');
      case 'index': {
        const base = ev(e.e, env);
        if (fieldCall && (isN(base) || typeof base === 'boolean')) return base;   // a mask or a value of one point: x[:, None], x[..., None]
        if (e.idx.k === 'slice') {
          const l = typeof base === 'string' ? [...base] : vec(base), lo = e.idx.lo ? Math.trunc(num(ev(e.idx.lo, env)).v) : undefined, hi = e.idx.hi ? Math.trunc(num(ev(e.idx.hi, env)).v) : undefined;
          const st = e.idx.step ? Math.trunc(num(ev(e.idx.step, env)).v) : 1;
          let out: V[];
          if (st === 1) out = l.slice(lo, hi);
          else {
            if (st === 0) throw new Skip('a slice with a step of 0', e.line);
            const n = l.length, norm = (x: number | undefined, d: number): number => (x === undefined ? d : x < 0 ? Math.max(x + n, st < 0 ? -1 : 0) : Math.min(x, st < 0 ? n - 1 : n));
            const a0 = norm(lo, st > 0 ? 0 : n - 1), a1 = norm(hi, st > 0 ? n : -1);
            out = [];
            for (let i = a0; st > 0 ? i < a1 : i > a1; i += st) out.push(l[i]);
          }
          return typeof base === 'string' ? out.join('') : isNd(base) ? nd(out) : out;
        }
        if (isDict(base)) { const k = fmt(ev(e.idx, env)); if (!base.dict.has(k)) throw new Skip(`the key '${k}' is not in the dictionary`, e.line); return base.dict.get(k)!; }
        const iv = ev(e.idx, env);
        if (iv === null || (iv && typeof iv === 'object' && 'ellipsis' in iv) || (Array.isArray(iv) && iv.some((x) => x === null || (!!x && typeof x === 'object' && 'ellipsis' in x)))) throw new Skip('numpy-style indexing (... or None)', e.line);
        if (Array.isArray(iv)) {
          // a[i, j] on a list of lists (numpy)
          let cur: V = base;
          for (const x of iv) { const l = vec(cur), i = Math.trunc(num(x).v); cur = l[i < 0 ? l.length + i : i]; if (cur === undefined) throw new Skip('an index outside a list', e.line); }
          return cur;
        }
        const i = Math.trunc(num(iv).v);
        if (typeof base === 'string') { const c = base[i < 0 ? base.length + i : i]; if (c === undefined) throw new Skip('an index outside a string', e.line); return c; }
        const l = vec(base);
        const v = l[i < 0 ? l.length + i : i];
        if (v === undefined) { const miss = (l as unknown as Record<symbol, Frame[] | undefined>)[SNAP_MISS]; if (miss?.length && i >= l.length) { skipKeep(e.line, 'a snap point that missed the shapes is read here: the point as it was given is used, as a placeholder'); return miss[Math.min(i - l.length, miss.length - 1)]; } throw new Skip('an index outside a list', e.line); }
        return v;
      }
      case 'comp': {
        const out: V[] = [];
        comprehend(e.gens, env, e.line, (env2) => { out.push(ev(e.elt, env2)); });
        return out;
      }
      case 'attr': {
        const base = ev(e.e, env);
        if (isMod(base)) return modAttr(base, e.name);
        // the x, y and z of a point (a frame's origin)
        if (Array.isArray(base) && base.length === 3 && base.every(isN) && (e.name === 'x' || e.name === 'y' || e.name === 'z')) return base[['x', 'y', 'z'].indexOf(e.name)];
        if (isDict(base) && base.dict.has(e.name) && !['get', 'items', 'keys', 'values', 'setdefault', 'update', 'pop', 'copy'].includes(e.name)) return base.dict.get(e.name) as V;
        if (Array.isArray(base)) { const at = (base as unknown as Record<symbol, Record<string, V> | undefined>)[ATTRS]; if (at && e.name in at) return at[e.name]; }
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

  function comprehend(gens: Array<{ target: Expr; iter: Expr; ifs: Expr[] }>, env: Env, line: number, each: (env2: Env) => void): void {
    const gen = (k: number, env2: Env): void => {
      if (k === gens.length) { each(env2); return; }
      const g = gens[k];
      for (const item of items(ev(g.iter, env2))) { if (++loopSteps > MAX_LOOP_STEPS) throw new Skip(`the loops run more than ${MAX_LOOP_STEPS} steps in all: make the ranges smaller`, line); const env3 = new Env(env2); bind(g.target, item, env3); if (g.ifs.every((c) => truthy(ev(c, env3)))) gen(k + 1, env3); }
    };
    gen(0, env);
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
    if (isVerb(f)) return callVerb(f, a, kw, e.line);
    throw new Skip('something that is not a function was called', e.line);
  }
  /** the line of the call that made a shape, kept on it (a shape that has one keeps it) */
  function stampLine(v: V, line: number): V {
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') stampLine(x, line); }
    else if (isGrp(v)) { if (v.line === undefined) { v.line = line; for (const m of v.members) stampLine(m as V, line); } }
    else if (isSolid(v) && v.line === undefined) v.line = line;
    return v;
  }
  function callVerb(f: Verb, a: V[], kw: Record<string, V>, line: number): V {
    if (f.mod === 'math') return mathCall(f.verb, a);
    if (f.mod === 'builtin') return builtin(f.verb, a, kw, line);
    if (f.mod === 'np') return npCall(f.verb, a, kw);
    if (f.mod === 'random') return randomCall(f.verb, a, kw);
    if (f.mod === 'nprandom') {
      // numpy's generators: the importer's own numbers in the same range (numpy's differ from Python's random and are not reproduced)
      if (f.verb !== 'default_rng' && f.verb !== 'RandomState') throw new Skip(`the function numpy.random.${f.verb}()`, line);
      note('nprandom', "numpy's random generator (np.random.default_rng) gives the importer's own numbers in the range asked for, not numpy's");
      return { rng: new PyRandom(seedOf(a[0] ?? kw.seed)) };
    }
    if (!KNOWN_VERBS.has(f.verb)) throw new Skip(`the Sand3D call ${f.verb}() is not supported yet`, line);
    // a dropped intersect leaves its first shape as the part, not the tool shapes it was given (which would otherwise be the last shape made)
    if (off.has(f.verb)) { if (f.verb === 'intersect') a.slice(1).flat(3).forEach((x) => { if (isSolid(x as V)) absorbed.add(x as Solid); }); throw new Skip(`${f.verb}() skipped: the kernel could not combine it`, line); }
    // a shape that could not be made: placing, painting, bending or rounding it gives it back; a group or a join leaves it out
    if (isGone(a[0]) && PASS_GONE.has(f.verb)) return a[0];
    if (isGone(kw.on) && (f.verb === 'at' || f.verb === 'extrude')) return kw.on;
    if (f.verb === 'group' || f.verb === 'assembly' || f.verb === 'join' || f.verb === 'cut' || f.verb === 'loft') {
      const drop = (v: V): V => (Array.isArray(v) ? v.filter((x) => !isGone(x)).map(drop) : v);
      if (f.verb === 'loft' && a.slice(1).flat(3).some((x) => isGone(x as V))) { const g = a.slice(1).flat(3).find((x) => isGone(x as V)) as Gone; skipKeep(line, `the loft was not made: one of its sections could not be (${g.gone})`); return { gone: 'a section of the loft could not be made' }; }
      a = a.map((x, i) => (i === 0 && f.verb !== 'group' && f.verb !== 'assembly' ? x : drop(x))).filter((x, i) => i === 0 || !isGone(x));
    }
    try { return stampLine(s3d(f.verb, a, kw, line), line); } catch (err) {
      if (err instanceof Skip && !err.line) err.line = line;
      // a shape or a set of frames that cannot be made does not stop the program: it is left out where it is used
      if (err instanceof Skip && SOFT_VERBS.has(f.verb)) { skipKeep(err.line || line, `${f.verb}(): ${err.message}`); return { gone: err.message }; }
      throw err;
    }
  }

  // ---- random: CPython's generator for integer seeds ----------------------------------------------------------------------------------
  let globalRng: PyRandom | null = null;
  const seedOf = (v: V | undefined): number => {
    if (v === undefined || v === null) throw new Skip('a random generator without a seed (its numbers would change on every run)');
    const x = typeof v === 'boolean' ? (v ? 1 : 0) : num(v, 'a random seed').v;
    if (!Number.isInteger(x) || Math.abs(x) > 2 ** 53) throw new Skip('a random seed that is not a whole number');
    return x;
  };
  function rngCall(r: PyRandom, name: string, a: V[], kw: Record<string, V>): V {
    const n = (i: number, k: string, d?: number): number => { const v = a[i] ?? kw[k]; if (v === undefined) { if (d === undefined) throw new Skip(`random.${name}() without its ${k}`); return d; } return num(v).v; };
    switch (name) {
      case 'random': return C(r.random());
      case 'uniform': return C(r.uniform(n(0, 'a', 0), n(1, 'b', 1)));
      case 'normal': return C(r.gauss(n(0, 'loc', 0), n(1, 'scale', 1)));
      case 'integers': return C(a.length > 1 ? r.randrange(n(0, 'low'), n(1, 'high')) : r.randrange(n(0, 'high')));
      case 'randint': return C(r.randint(n(0, 'a'), n(1, 'b')));
      case 'randrange': return C(a.length > 1 ? r.randrange(n(0, 'start'), n(1, 'stop'), a[2] !== undefined ? n(2, 'step') : 1) : r.randrange(n(0, 'stop')));
      case 'choice': return r.choice(vec(a[0]));
      case 'shuffle': r.shuffle(vec(a[0])); return null;
      case 'gauss': return C(r.gauss(n(0, 'mu', 0), n(1, 'sigma', 1)));
      case 'normalvariate': return C(r.normalvariate(n(0, 'mu', 0), n(1, 'sigma', 1)));
      case 'seed': r.seed(seedOf(a[0])); return null;
      default: throw new Skip(`the function random.${name}()`);
    }
  }
  function randomCall(name: string, a: V[], kw: Record<string, V>): V {
    if (name === 'Random') return { rng: new PyRandom(seedOf(a[0] ?? kw.x)) };
    if (name === 'seed') { globalRng = new PyRandom(seedOf(a[0] ?? kw.a)); return null; }
    if (!globalRng) throw new Skip(`random.${name}() without random.seed() first (its numbers would change on every run)`);
    return rngCall(globalRng, name, a, kw);
  }

  // ---- numpy: arrays are lists, a few functions element by element -----------------------------------------------------------------------
  const NP_UNARY: Record<string, string> = { sin: 'sin', cos: 'cos', tan: 'tan', arcsin: 'asin', arccos: 'acos', arctan: 'atan', sqrt: 'sqrt', radians: 'radians', deg2rad: 'radians', degrees: 'degrees', rad2deg: 'degrees', floor: 'floor', ceil: 'ceil', abs: 'abs', absolute: 'abs', exp: 'exp', log: 'log', sign: 'sign', round: 'round' };
  const map1 = (v: V, f: (x: N) => V): V => (Array.isArray(v) ? nd(v.map((x) => map1(x, f))) : f(num(v)));
  const map2 = (x: V, y: V, f: (p: N, q: N) => V): V => {
    if (Array.isArray(x) && Array.isArray(y)) { if (x.length !== y.length) throw new Skip('numpy arithmetic on arrays of different lengths'); return nd(x.map((p, i) => map2(p, y[i], f))); }
    if (Array.isArray(x)) return nd(x.map((p) => map2(p, y, f)));
    if (Array.isArray(y)) return nd(y.map((q) => map2(x, q, f)));
    return f(num(x), num(y));
  };
  const flat = (v: V): N[] => (Array.isArray(v) ? v.flatMap(flat) : [num(v)]);
  function npCall(name: string, a: V[], kw: Record<string, V>): V {
    if (NP_UNARY[name]) return map1(a[0], (x) => mathCall(NP_UNARY[name], [x]));
    const deep = (v: V): V => (Array.isArray(v) ? nd(v.map(deep)) : v);
    switch (name) {
      case 'array': case 'asarray': return deep(a[0]);
      case 'linspace': {
        const lo = num(a[0]), hi = num(a[1]), n = Math.trunc(num(a[2] ?? kw.num ?? C(50)).v), end = kw.endpoint === undefined || truthy(kw.endpoint);
        if (n < 0 || n > MAX_RANGE) throw new Skip('np.linspace() of too many numbers');
        const d = end ? n - 1 : n;
        return nd(Array.from({ length: n }, (_, i) => (i === 0 ? lo : end && i === n - 1 ? hi : add(lo, div(mul(sub(hi, lo), C(i)), C(d))))));
      }
      case 'arange': { const r = builtin('range', a, {}, curLine); return nd(vec(r)); }
      case 'zeros': case 'ones': { const n = Math.trunc(num(a[0]).v); if (n > MAX_RANGE) throw new Skip(`np.${name}() of too many numbers`); return nd(Array.from({ length: n }, () => C(name === 'ones' ? 1 : 0))); }
      case 'clip': return map1(a[0], (x) => C(Math.min(Math.max(x.v, num(a[1]).v), num(a[2]).v)));
      case 'minimum': case 'maximum': return map2(a[0], a[1], (p, q) => ((name === 'minimum' ? q.v < p.v : q.v > p.v) ? q : p));
      case 'hypot': return map2(a[0], a[1], (p, q) => mathCall('hypot', [p, q]));
      case 'arctan2': return map2(a[0], a[1], (p, q) => mathCall('atan2', [p, q]));
      case 'sum': return flat(a[0]).reduce((p, q) => add(p, q), C(0));
      case 'mean': { const xs = flat(a[0]); if (!xs.length) throw new Skip('np.mean() of nothing'); return div(xs.reduce((p, q) => add(p, q), C(0)), C(xs.length)); }
      case 'min': case 'amin': case 'max': case 'amax': return builtin(name.replace(/^a/, ''), [flat(a[0])], {}, curLine);
      case 'cumsum': { let acc = C(0); return nd(flat(a[0]).map((x) => (acc = add(acc, x)))); }
      case 'interp': {
        const x = num(a[0]).v, xp = flat(a[1]).map((q) => q.v), fp = flat(a[2]).map((q) => q.v);
        if (x <= xp[0]) return C(fp[0]);
        for (let i = 1; i < xp.length; i++) if (x <= xp[i]) return C(fp[i - 1] + ((fp[i] - fp[i - 1]) * (x - xp[i - 1])) / (xp[i] - xp[i - 1]));
        return C(fp[fp.length - 1]);
      }
      case 'dot': { const p = flat(a[0]), q = flat(a[1]); return p.reduce((acc, x, i) => add(acc, mul(x, q[i])), C(0)); }
      case 'cross': { const p = flat(a[0]), q = flat(a[1]); return nd([sub(mul(p[1], q[2]), mul(p[2], q[1])), sub(mul(p[2], q[0]), mul(p[0], q[2])), sub(mul(p[0], q[1]), mul(p[1], q[0]))]); }
      case 'norm': { const p = flat(a[0]); return new N(`sqrt(${p.map((x) => `(${x.t})^2`).join('+')})`, Math.hypot(...p.map((x) => x.v))); }
      case 'concatenate': case 'hstack': return nd(vec(a[0]).flatMap((x) => vec(x)));
      case 'where': {
        if (a.length !== 3) throw new Skip('np.where() with one argument');
        if (Array.isArray(a[0])) throw new Skip('np.where() on an array');
        return truthy(a[0]) ? a[1] : a[2];
      }
      case 'stack': case 'vstack': case 'column_stack': {
        if (vec(a[0]).every((x) => !Array.isArray(x))) return nd([...vec(a[0])]);
        const ls = vec(a[0]).map(vec);
        return name === 'column_stack' || (name === 'stack' && kw.axis !== undefined && num(kw.axis).v === 1) ? nd(Array.from({ length: ls[0]?.length ?? 0 }, (_, i) => nd(ls.map((l) => l[i])))) : nd(ls.map((l) => nd([...l])));
      }
      default: throw new Skip(`the numpy function np.${name}()`);
    }
  }
  const npAttr = (name: string): V => {
    if (name === 'pi') return new N('pi', Math.PI);
    if (name === 'e') return C(Math.E);
    if (name === 'inf') return C(Infinity);
    if (name === 'newaxis') return null;
    if (name === 'linalg') return { mod: 'np', name: 'numpy.linalg' };
    if (name === 'random') return { mod: 'nprandom' };
    return { verb: name, mod: 'np' };
  };
  const modValue = (m: { name: string; mod: string; attr?: string }): V => {
    const root = m.mod.split('.')[0];
    const mod: Mod = root === 'sand3d' ? { mod: 's3d' } : root === 'math' ? { mod: 'math' } : root === 'numpy' ? { mod: 'np' } : root === 'random' ? { mod: 'random' } : { mod: 'other', name: m.mod };
    if (!m.attr) return mod;
    return modAttr(mod, m.attr);
  };
  function modAttr(base: Mod, name: string): V {
    if (base.mod === 'math') return MATH_CONST.has(name) ? new N('pi', Math.PI) : name === 'tau' ? new N('2*pi', 2 * Math.PI) : name === 'e' ? C(Math.E) : name === 'inf' ? C(Infinity) : { verb: name, mod: 'math' };
    if (base.mod === 'np') return npAttr(name);
    if (base.mod === 'random') return { verb: name, mod: 'random' };
    if (base.mod === 'nprandom') return { verb: name, mod: 'nprandom' };
    if (base.mod === 'other') throw new Skip(`the module ${base.name} (${name})`);
    return { verb: name, mod: 's3d' };
  }

  /** outline minus outline (a washer, a pipe section): the second one's loops become holes of the first, when each lies clearly inside it */
  function profileDifference(l: Profile, r: Profile): Profile {
    const bbox = (lp: Loop): [number, number, number, number] => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const see = (x: number, y: number): void => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
      for (const e of lp.ents) {
        if (e.t === 'circle') { see(e.c[0].v - e.r.v, e.c[1].v - e.r.v); see(e.c[0].v + e.r.v, e.c[1].v + e.r.v); }
        else if (e.t === 'ellipse') { see(e.c[0].v - e.a.v, e.c[1].v - e.b.v); see(e.c[0].v + e.a.v, e.c[1].v + e.b.v); }
        else if (e.t === 'line') { see(e.a[0].v, e.a[1].v); see(e.b[0].v, e.b[1].v); }
        else if (e.t === 'spline') for (const q of e.pts) see(q[0].v, q[1].v);
        else throw new Skip('a difference of outlines with an arc outline (only whole circles, ellipses and straight-sided outlines)');
      }
      return [x0, y0, x1, y1];
    };
    if (l.loops.length !== 1) throw new Skip('a difference of outlines where the first already has holes');
    const outer = l.loops[0], [ox0, oy0, ox1, oy1] = bbox(outer);
    for (const h of r.loops) {
      const [x0, y0, x1, y1] = bbox(h);
      const corners: Array<[number, number]> = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      const e = outer.ents[0];
      const hc = h.ents.length === 1 ? h.ents[0] : null;
      const inside = outer.ents.length === 1 && e.t === 'circle' && hc && hc.t === 'circle' ? Math.hypot(hc.c[0].v - e.c[0].v, hc.c[1].v - e.c[1].v) + hc.r.v < e.r.v - 1e-9
        : outer.ents.length === 1 && e.t === 'circle' ? corners.every(([x, y]) => Math.hypot(x - e.c[0].v, y - e.c[1].v) < e.r.v - 1e-9)
        : outer.ents.length === 1 && e.t === 'ellipse' ? corners.every(([x, y]) => ((x - e.c[0].v) / e.a.v) ** 2 + ((y - e.c[1].v) / e.b.v) ** 2 < 1 - 1e-9)
        : outer.kind === 'rect' ? x0 > ox0 + 1e-9 && x1 < ox1 - 1e-9 && y0 > oy0 + 1e-9 && y1 < oy1 - 1e-9 : false;
      if (!inside) throw new Skip('a difference of outlines where the second is not clearly inside the first (a circle or ellipse holding its cut-out, or a rectangle)');
    }
    return { loops: [outer, ...r.loops] };
  }
  function binop(op: string, l: V, r: V): V {
    if (op === '-' && isProfile(l) && isProfile(r)) return profileDifference(l, r);
    if (op === '|' || op === '&' || op === '^' || op === '<<' || op === '>>' || op === '@') {
      if (typeof l === 'boolean' && typeof r === 'boolean' && op !== '<<' && op !== '>>' && op !== '@') return op === '|' ? l || r : op === '&' ? l && r : l !== r;
      const iv = (v: V): number | null => (typeof v === 'boolean' ? (v ? 1 : 0) : isN(v) && Number.isInteger(v.v) ? v.v : null);
      const x = iv(l), y = iv(r);
      if (x === null || y === null || op === '@') throw new Skip(`the operator '${op}' on ${op === '@' ? 'matrices' : 'values that are not whole numbers or True/False'}`);
      return C(op === '|' ? x | y : op === '&' ? x & y : op === '^' ? x ^ y : op === '<<' ? x * 2 ** y : Math.floor(x / 2 ** y));
    }
    if (typeof l === 'string' && op === '*' && isN(r)) return l.repeat(Math.max(0, Math.trunc(r.v)));
    if (typeof l === 'string' || typeof r === 'string') { if (op === '+' && typeof l === 'string' && typeof r === 'string') return l + r; if (op === '+') return fmt(l) + fmt(r); if (op === '%' && typeof l === 'string') return fmtPercent(l, r); throw new Skip('a string operation'); }
    if (isNd(l) || isNd(r)) return map2(l, r, (p, q) => binop(op, p, q) as N);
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
      case '//': if (c.v === 0) throw new Skip('a division by zero'); return C(Math.floor(a.v / c.v));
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
    if (t.k === 'tuple' || t.k === 'list') {
      const l = items(v), si = t.items.findIndex((x) => x.k === 'star');
      if (si < 0) { t.items.forEach((x, i) => bind(x, l[i] ?? null, env)); return; }
      const after = t.items.length - si - 1;
      if (l.length < t.items.length - 1) throw new Skip(`${l.length} values were unpacked into ${t.items.length - 1} or more names`);
      t.items.forEach((x, i) => { if (i < si) bind(x, l[i], env); else if (i === si) bind((x as Extract<Expr, { k: 'star' }>).e, l.slice(si, l.length - after), env); else bind(x, l[l.length - (t.items.length - i)], env); });
      return;
    }
    if (t.k === 'index') {
      const base = ev(t.e, env);
      if (isDict(base)) { base.dict.set(fmt(ev(t.idx, env)), v); return; }
      if (Array.isArray(base) && t.idx.k !== 'slice') { const i = Math.trunc(num(ev(t.idx, env)).v), j = i < 0 ? base.length + i : i; if (j < 0 || j >= base.length) throw new Skip('an assignment to an index outside a list'); base[j] = v; return; }
      throw new Skip('an assignment into something that is not a list or a dictionary');
    }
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
  let curLine = 0;   // the line of the statement being run, for a skip that carries none
  function run1(s: Stmt, env: Env): void {
    curLine = s.line;
    switch (s.k) {
      case 'pass': return;
      case 'import': for (const m of s.mods ?? []) env.vars.set(m.name, modValue(m)); return;
      case 'with': {
        // `with s3d.facets(n):` sets how many sides a round outline is drawn with, for the block only
        const before = facets;
        for (const it of s.items) { facetsSet = undefined; const v = ev(it.e, env); if (facetsSet !== undefined) facets = facetsSet; if (it.as) bind(it.as, v, env); }
        facetsSet = undefined;
        // the body of a with block at the top of the program runs statement by statement, as the program does
        try { if (env === globals) exec(s.body, env); else exec2(s.body, env); } finally { facets = before; }
        return;
      }
      case 'raise': {
        let why = '';
        if (s.e) { try { const v = ev(s.e, env); why = typeof v === 'string' ? `: ${v}` : ''; } catch { /* the error's own text is not needed */ } }
        if (!why && s.e?.k === 'call' && s.e.args[0]?.k === 'str') why = `: ${s.e.args[0].v}`;
        throw new Skip(`the program raises an error here${why}`, s.line);
      }
      case 'assign': {
        const v = ev(s.value, env);
        if (topLevelNumber(s, v, env)) return;
        for (const t of s.targets) bind(t, v, env);
        return;
      }
      case 'augassign': {
        if (s.target.k !== 'name' && s.target.k !== 'index') throw new Skip('an update of something other than a name', s.line);
        const cur = ev(s.target, env), rhs = ev(s.value, env);
        if (Array.isArray(cur) && !isNd(cur) && s.op === '+') { cur.push(...items(rhs)); return; }
        const nv = binop(s.op, cur, rhs);
        if (s.target.k === 'name') env.vars.set(s.target.id, nv); else bind(s.target, nv, env);
        return;
      }
      case 'expr': {
        // a bare s3d.facets(n) sets the count for the rest of the program
        facetsSet = undefined;
        ev(s.e, env);
        if (facetsSet !== undefined) { facets = facetsSet; facetsSet = undefined; }
        return;
      }
      case 'def': env.vars.set(s.name, { fn: true, name: s.name, params: s.params.map((p) => ({ name: p.name, default: p.default ? ev(p.default, env) : undefined, star: p.star })), body: s.body, closure: env }); return;
      case 'return': throw new Return(s.e ? ev(s.e, env) : null);
      case 'break': throw new Break();
      case 'continue': throw new Continue();
      case 'if': exec2(truthy(ev(s.test, env)) ? s.body : s.orelse, env); return;
      case 'for': {
        for (const item of items(ev(s.iter, env))) {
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
        let stopped = false;
        try { callFn(v, [], {}, 0); } catch (e) { if (e instanceof Skip) { stopped = true; skip(e.line || curLine, `${nm}(): ${e.message}`); } else if (!(e instanceof Return)) throw e; }
        if (asm) break;
        // the function stopped before its assembly() call: the groups it had made are the parts, and the shapes in no group go together in one more
        if (stopped && groupsMade.length) {
          const inner = new Set<Solid | Group>();
          const walk = (g: Group): void => { for (const m of g.members) { inner.add(m); if (isGrp(m)) walk(m); } };
          groupsMade.forEach(walk);
          const tops: Array<Solid | Group> = groupsMade.filter((g) => !inner.has(g) && g.members.length);
          const rest = created.filter((x) => !absorbed.has(x) && !inner.has(x));
          if (rest.length) tops.push({ kind: 'group', name: 'other shapes', members: rest, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() });
          const root: Group = { kind: 'group', name: nm, members: tops, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: worldFrame() };
          asm = { name: nm, items: root.members, root };
          report.notes.push(`${nm}() stopped before it made its assembly: the ${groupsMade.length === 1 ? 'group' : 'groups'} it had made by then ${rest.length ? `and ${rest.length} shape(s) in no group ` : ''}are shown as the assembly`);
          break;
        }
      }
    }
  }
  const varList = vars.map((x) => ({ name: x.name, expr: x.expr }));
  if (asm) {
    // the assembly itself was moved or turned after it was made: every part goes with it
    const A = asm as { name: string; items: Array<Solid | Group>; root: Group };   // (set inside the verbs: the compiler cannot see it)
    const RF = solidFrame(A.root);
    if (!isWorld(RF)) {
      for (const it of A.items) { it.base = compose(RF, solidFrame(it)); it.tr = [C(0), C(0), C(0)]; it.rot = [0, 0, 0]; }
      if (joints.length) report.notes.push('the assembly was moved after its joints were made: the joints are where they were before the move');
    }
    // a part of very many bodies is slow in the kernel (each new body costs more than the last) and can run it out of memory: a group of more
    // than PART_SHAPES shapes becomes several parts, cut between its members. Not when the program has joints (they name whole parts).
    if (!joints.length) {
      // (a shape of flat faces is read from text and costs the kernel a tenth of a built one)
      const count = (x: Solid | Group): number => (isGrp(x) ? x.members.reduce((n, m) => n + count(m), 0) : x.kind === 'poly' ? 0.1 : 1);
      const chunks = (g: Group, F: Frame): Group[] => {
        const out: Group[] = [];
        let cur: Array<Solid | Group> = [], n = 0;
        const flush = (): void => { if (cur.length) out.push({ kind: 'group', name: g.name, members: cur, tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: F, line: g.line }); cur = []; n = 0; };
        for (const m of g.members) {
          const c = count(m);
          if (isGrp(m) && c > PART_SHAPES) { flush(); out.push(...chunks(m, compose(F, solidFrame(m))).map((x) => ({ ...x, name: g.name }))); continue; }
          if (n + c > PART_SHAPES) flush();
          cur.push(m); n += c;
        }
        flush();
        return out;
      };
      let split = 0;
      A.items = A.items.flatMap((it) => { if (!isGrp(it) || count(it) <= PART_SHAPES) return [it]; const cs = chunks(it, solidFrame(it)); if (cs.length > 1) split += 1; return cs; });
      if (split) report.notes.push(`${split} group(s) of more than ${PART_SHAPES} shapes were made into several parts each (name, name_2, ...): the kernel builds a part of very many bodies slowly`);
    }
    const res = buildAssembly({ name, asm: A, joints, vars: varList, report, emitPart: (bld, members, label) => emitItems(bld, leaves(members), report, new Set(opts.partOff?.[label] ?? []), label) });
    return { part: res.part, report, lines: res.lines };
  }
  // a single part: the shapes that others were joined or cut into (or the last shape made)
  const roots = created.filter((x) => !absorbed.has(x) && x.attached?.length);
  const lastMade = [...created].reverse().filter((x) => !absorbed.has(x)).slice(0, 1);
  const picked = roots.length ? roots : lastMade.length && together.has(lastMade[0]) ? created.filter((x) => !absorbed.has(x) && together.get(x) === together.get(lastMade[0])) : lastMade;
  // no shape was joined or cut into another and a statement stopped the program: the only shape shown is the last one made, which may be a tool shape, not the part
  if (!roots.length && stops.length && created.length > 1) report.skipped.push(`the program stopped early (${stops[0]}), so only the last shape made is shown, not the finished part`);
  const bld = new Builder();
  let face: Record<string, LookJson> = {};
  try { face = emitItems(bld, leaves(picked), report); } catch (e) { if (e instanceof Skip) skip(e.line, e.message); else throw e; }
  if (!bld.feats.length) { report.skipped.push('nothing was built'); }
  const loose = created.filter((x) => !absorbed.has(x) && !picked.includes(x) && !x.attached?.length);
  if (loose.length && picked.length) report.notes.push(`${loose.length} shape(s) were made but not used in the part: ${loose.slice(0, 4).map((x) => x.name).join(', ')}${loose.length > 4 ? ', ...' : ''}`);
  const part: Record<string, unknown> = {
    format: 'ck-part', version: 1, name, upAxis: 'z', material: 'steel', rollback: null, counters: {},
    variables: varList, features: bld.feats, seq: bld.n + 1, bodyNames: { ...bld.names },
  };
  if (Object.keys(face).length) part.faceAppearance = face;
  if (Object.keys(bld.looks).length) part.appearance = { ...bld.looks };
  void steps;
  return { part, report, lines: { ...bld.lines } };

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
        const inner = solidFrame(m), moved = new Map<Solid, Solid>();
        for (const it of leaves(m.members)) {
          if ('verb' in it) {
            // the hole or bevel goes with its shape: where the shape was when the call was made is carried into the group's place too
            const tg = moved.get(it.target);
            if (tg) out.push({ ...it, target: tg, ...(it.f0 ? { f0: compose(inner, it.f0) } : {}) });
            continue;
          }
          const c = composeSolid(inner, it.s);
          if (it.op === 'add' && !it.root) moved.set(it.s, c);
          const root = it.root ? moved.get(it.root) : undefined;
          out.push({ s: c, op: it.op, ...(it.s.kind === 'poly' && it.op === 'cut' && root ? { root } : {}) });
        }
        continue;
      }
      out.push({ s: m, op: 'add' });
      const F = solidFrame(m);
      for (const e of m.attached ?? []) {
        if ('verb' in e) { out.push({ ...e, target: m }); continue; }
        const placed = (x: Solid, rel: Frame): Solid => { const c = cloneSolid(x); c.base = compose(F, rel); c.tr = [C(0), C(0), C(0)]; c.rot = [0, 0, 0]; c.fid = undefined; c.attached = undefined; return c; };
        out.push({ s: placed(e.s, e.rel), op: e.kind, root: m, ...(e.with ? { with: e.with.map((w) => placed(w.s, w.rel)) } : {}) });
      }
    }
    return out;
  }
  function runOp(bld: Builder, it: Extract<Item, { verb: string }>, rep0: Report = report): void {
    const t = it.target, a = it.a as V[], kw = it.kw as Record<string, V>;
    switch (it.verb) {
      case 'hole': {
        const d = num(a[1]), on = kw.on ?? a[2];
        const pointLike = on === undefined || (Array.isArray(on) && (on.length === 0 || on.every((x) => isN(x) || (Array.isArray(x) && x.every(isN)))));
        const frames0 = frameList(on === undefined ? [C(0), C(0)] : on) ?? [];
        // the places were given where the shape was at the call; if it was moved afterwards the hole moved with it
        const F1 = solidFrame(t), moved = it.f0 && !(it.f0.o.every((c, i) => Math.abs(c.v - F1.o[i].v) < 1e-9) && it.f0.x.every((c, i) => Math.abs(c - F1.x[i]) < 1e-9) && it.f0.y.every((c, i) => Math.abs(c - F1.y[i]) < 1e-9));
        const frames = moved ? frames0.map((fr) => compose(compose(F1, inverse(it.f0!)), fr)) : frames0;
        const csk = kw.csk, cb = kw.cbore;
        bld.hole(t, d, frames, pointLike, {
          depth: kw.depth !== undefined ? num(kw.depth) : undefined,
          cbore: cb ? [num(vec(cb)[0]), num(vec(cb)[1])] : undefined,
          csk: csk ? (isN(csk) ? [csk, C(90)] : [num(vec(csk)[0]), num(vec(csk)[1])]) : undefined,
        });
        built(`hole of diameter ${d.v} in ${t.name}${frames.length > 1 ? ` (${frames.length} places)` : ''}`);
        return;
      }
      case 'split': {
        const F1 = solidFrame(t), fr0 = a[1] as Frame, side = a[2] as 'above' | 'below';
        const moved = it.f0 && !(it.f0.o.every((c, i) => Math.abs(c.v - F1.o[i].v) < 1e-9) && it.f0.x.every((c, i) => Math.abs(c - F1.x[i]) < 1e-9) && it.f0.y.every((c, i) => Math.abs(c - F1.y[i]) < 1e-9));
        const fr = moved ? compose(compose(F1, inverse(it.f0!)), fr0) : fr0;
        const did = bld.halfCut(t, fr, side);
        if (did === 'whole') { rep0.skipped.push(`line ${it.line}: split(): the plane does not cross ${t.name}: it is left whole`); return; }
        built(`split of ${t.name} (the part ${side} the plane is kept)`);
        return;
      }
      case 'pocket': {
        const prof = a[1]; if (!prof || !isProfile(prof)) throw new Skip('a pocket of something that is not an outline');
        bld.pocket(t, prof, frameList(kw.on), kw.depth !== undefined ? num(kw.depth) : a[2] !== undefined ? num(a[2]) : null);
        built(`pocket in ${t.name}`);
        return;
      }
      default: {
        // soften(ob, r): every sharp edge rounded, which for a shape as its maker left it is the fillet of all its edges
        const soft = it.verb === 'soften';
        const verb = (soft ? 'fillet' : it.verb) as 'chamfer' | 'fillet', d = num(a[1]);
        const edges = soft ? 'all' : kw.edges ?? a[2] ?? 'all';
        const names = typeof edges === 'string' ? edges.split(/[\s,]+/).filter(Boolean) : Array.isArray(edges) ? edges.map((x) => String(x)) : [];
        // the importer has no kernel to check the result with, so a loft is rounded only where the kernel is known to do it right: as its maker left it. After a
        // cut or a split the kernel refuses the rim of a loft (blendFailed) or, on a lofted dome with a flat side, gives back a solid that fails its own validity check
        if (t.kind === 'loft' && cutInto.has(t)) throw new Skip(`${it.verb}() of ${t.name} after it was cut or split was not made: the kernel cannot round the rim of a cut loft (it fails with blendFailed, or returns a solid that fails its validity check with EDGE_OFF_SURFACE). Put the ${it.verb} before the cut`);
        if (t.kind === 'loft' && verb === 'chamfer' && t.sections?.some((x) => !x.point && x.profile.loops[0]?.ents.some((e) => e.t !== 'line'))) throw new Skip(`chamfer() of the rim of the smooth loft ${t.name} was not made: the kernel cannot chamfer that edge (blendUnsupported)`);
        bld.bevel(verb, t, d, names, { d2: kw.d2 !== undefined ? num(kw.d2) : undefined, angle: kw.angle !== undefined ? num(kw.angle) : undefined });
        built(`${soft ? 'soften (a fillet' : verb} of ${names.length === 1 && names[0] === 'all' ? 'all the' : `the ${names.join(' ')}`} edges of ${t.name}${soft ? ')' : ''}`);
      }
    }
  }
  function emitItems(bld: Builder, items0: Item[], rep: Report, left: Set<string> = new Set(), label = ''): Record<string, LookJson> {
    const colors: Record<string, LookJson> = {};
    // verbs left out of this part (the checked import's fallback): what they would have built is simply not there, as when the call is skipped
    let items = items0;
    if (left.size) {
      const dropped = new Set<string>();
      items = items0.filter((it) => {
        if ('verb' in it) { const prof = (it.a as unknown[])[1]; if (left.has('ellipse') && prof && typeof prof === 'object' && 'loops' in prof && (prof as Profile).loops.some((l) => l.kind === 'ellipse')) { dropped.add('ellipse'); return false; } return true; }
        const uses = [...(it.s.verbs ?? []), ...(it.s.profile.loops.some((l) => l.kind === 'ellipse') ? ['ellipse'] : []), ...(it.op === 'intersect' || it.with ? ['intersect'] : [])];
        const hit = uses.find((u) => left.has(u));
        if (hit) { dropped.add(hit); return false; }
        return true;
      });
      for (const v of dropped) rep.skipped.push(`${label}: ${v}() skipped: the kernel could not combine it`);
    }
    let acc: [number[], number[]] | null = null;
    let missed = 0, first = true;
    const polyCut = (x: Item): boolean => 's' in x && x.s.kind === 'poly' && x.op === 'cut';
    const named = new Set<Solid>(items.flatMap((x) => ('s' in x && x.root && (x.op === 'intersect' || x.with || polyCut(x)) ? [x.root] : 'verb' in x && x.verb === 'split' ? [x.target] : [])));   // shapes a boolean of bodies refers to
    cutInto = new Set<Solid>();
    for (const it of items) {
      if ('verb' in it) {
        try { runOp(bld, it, rep); } catch (e) { if (e instanceof Skip) rep.skipped.push(`line ${it.line}: ${e.message}`); else throw e; }
        if (it.verb === 'split') cutInto.add(it.target);
        continue;
      }
      const { s, op } = it;
      if (it.root && (op === 'cut' || op === 'intersect')) cutInto.add(it.root);
      if (s.kind === 'extrude' && Math.abs(s.h.v) < 1e-12) continue;
      if (op === 'intersect' || it.with) {
        // an intersection is made of whole bodies: each shape is its own body, the bodies are intersected, and a composite one is then joined or cut
        const root = it.root;
        if (!root?.bodyName) { rep.skipped.push(`${s.name}: an intersect with a shape that was not built`); continue; }
        const overlap = (a: Solid, b: Solid): void => { if (a.bb && b.bb) a.bb = [a.bb[0].map((v, i) => Math.max(v, b.bb![0][i])), a.bb[1].map((v, i) => Math.min(v, b.bb![1][i]))]; };
        try {
          bld.emit(s, 'newBody', true);
          for (const w of it.with ?? []) bld.emit(w, 'newBody', true);
        } catch (e) { if (e instanceof Skip) { rep.skipped.push(`${s.name}: ${e.message}`); continue; } throw e; }
        if (op === 'intersect') { bld.combine('intersect', root.bodyName, [s.bodyName!]); overlap(root, s); rep.built.push(`intersection with ${s.name}`); continue; }
        if (it.with?.length) { bld.combine('intersect', s.bodyName!, it.with.map((w) => w.bodyName!)); for (const w of it.with) overlap(s, w); }
        bld.combine(op === 'cut' ? 'cut' : 'union', root.bodyName, [s.bodyName!]);
        if (op === 'add' && s.bb && root.bb) root.bb = [root.bb[0].map((v, i) => Math.min(v, s.bb![0][i])), root.bb[1].map((v, i) => Math.max(v, s.bb![1][i]))];
        rep.built.push(`${op === 'cut' ? 'cut' : 'join'} of the intersection of ${[s, ...(it.with ?? [])].map((x) => x.name).join(', ')}`);
        continue;
      }
      if (polyCut(it)) {
        // a faceted tool is a body of its own (read from STEP text), cut from the body of the shape it was cut from
        const root = it.root;
        if (!root?.bodyName) { rep.skipped.push(`${s.name}: a cut with a faceted shape from a shape that was not built`); continue; }
        try { bld.emit(s, 'newBody', true); } catch (e) { if (e instanceof Skip) { rep.skipped.push(`${s.name}: ${e.message}`); continue; } throw e; }
        // (its box is known once it is placed: a tool that misses the body is taken back)
        if (s.bb && root.bb && [0, 1, 2].some((i) => s.bb![0][i] >= root.bb![1][i] - 1e-9 || s.bb![1][i] <= root.bb![0][i] + 1e-9)) { missed += 1; bld.dropLast(s); continue; }
        bld.combine('cut', root.bodyName, [s.bodyName!]);
        continue;
      }
      if (op === 'cut' && acc && bld.misses(s, acc)) { missed += 1; continue; }
      // a shape the program did not join to another is its own body (a group does not weld its members): the kernel does not have to try a union with everything before it
      const own = op === 'add' && (named.has(s) || (!it.root && !first));
      try { bld.emit(s, own ? 'newBody' : op, named.has(s)); } catch (e) { if (e instanceof Skip) { rep.skipped.push(`${s.name}: ${e.message}`); continue; } throw e; }
      if (op === 'add') first = false;
      if (op === 'add' && s.bb && it.root?.bb) it.root.bb = [it.root.bb[0].map((v, i) => Math.min(v, s.bb![0][i])), it.root.bb[1].map((v, i) => Math.max(v, s.bb![1][i]))];
      if (op === 'add' && s.bb) acc = acc ? [acc[0].map((v, i) => Math.min(v, s.bb![0][i])), acc[1].map((v, i) => Math.max(v, s.bb![1][i]))] : s.bb;
      if (op === 'add') rep.built.push(`${s.kind === 'extrude' ? 'extrusion' : s.kind === 'poly' ? 'faceted shape' : s.kind} ${s.name}`);
      if (op === 'add' && s.fid) { if (s.line) bld.lines[s.fid] = s.line; opts.shape?.(s, label); }
      if (op === 'add' && s.fid && s.color) {
        // the faces of this shape carry its colour (a shape joined into another keeps its own); the body it starts carries the whole look (clear coat and
        // opacity are a body's, and the faces later cuts make take the body's look too). Keyed by the feature: the app reads a body's look from the feature that made it
        const pbr = { ...(s.look?.roughness !== undefined ? { roughness: s.look.roughness } : {}), ...(s.look?.metallic !== undefined ? { metallic: s.look.metallic } : {}) };
        colors[`${s.fid}.*`] = { color: s.color, ...(s.finish ? { finish: s.finish } : {}), ...pbr };
        if (!it.root && !bld.looks[s.fid]) bld.looks[s.fid] = { color: s.color, ...(s.finish ? { finish: s.finish } : {}), ...s.look };
      }
    }
    if (missed) rep.notes.push(`${missed} cut(s) that missed the body were left out`);
    return colors;
  }
}

export type Item = { s: Solid; op: 'add' | 'cut' | 'intersect'; root?: Solid; with?: Solid[] } | { verb: string; a: unknown[]; kw: Record<string, unknown>; line: number; target: Solid; f0?: Frame };

/** (r, g, b) from 0 to 1 (or 0 to 255) as #rrggbb */
const rgbHex = (c: number[]): string => { const big = c.some((x) => x > 1); return '#' + c.map((x) => Math.round(Math.min(Math.max(big ? x : x * 255, 0), 255)).toString(16).padStart(2, '0')).join(''); };
/** What a material is drawn with: a colour, the nearest of the app's five finishes, and the PBR values (roughness and metallic 0..1, a clear coat, an opacity below 1 for see-through ones).
 *  The first 22 are Sand3D's presets; the rest are the nature names its programs use. */
export type MaterialLook = { color: string; finish?: 'matte' | 'plastic' | 'chrome' | 'glass' | 'brushed'; roughness?: number; metallic?: number; clearcoat?: number; opacity?: number };
export const MATERIALS: Record<string, MaterialLook> = {
  oak: { color: '#8a5a2b', finish: 'matte', roughness: 0.65, metallic: 0 }, walnut: { color: '#5a3a24', finish: 'matte', roughness: 0.6, metallic: 0 },
  pine: { color: '#c9a26b', finish: 'matte', roughness: 0.7, metallic: 0 }, birch: { color: '#d7c08f', finish: 'matte', roughness: 0.65, metallic: 0 },
  steel: { color: '#8b939c', finish: 'brushed', roughness: 0.35, metallic: 1 }, brushed_steel: { color: '#a3a8ad', finish: 'brushed', roughness: 0.45, metallic: 1 },
  chrome: { color: '#d9dde0', finish: 'chrome', roughness: 0.06, metallic: 1 }, aluminium: { color: '#c9ccd0', finish: 'brushed', roughness: 0.3, metallic: 1 },
  brass: { color: '#b8923f', finish: 'brushed', roughness: 0.3, metallic: 1 }, copper: { color: '#b46a3c', finish: 'brushed', roughness: 0.3, metallic: 1 },
  painted_metal: { color: '#6e7378', finish: 'plastic', roughness: 0.5, metallic: 0 }, plastic: { color: '#2b2d31', finish: 'plastic', roughness: 0.45, metallic: 0 },
  glossy_plastic: { color: '#2b2d31', finish: 'plastic', roughness: 0.15, metallic: 0, clearcoat: 1 }, rubber: { color: '#1c1c1e', finish: 'matte', roughness: 0.8, metallic: 0 },
  glass: { color: '#9fb4c4', finish: 'glass', roughness: 0.05, metallic: 0, opacity: 0.35 }, ceramic: { color: '#e8e6df', finish: 'plastic', roughness: 0.25, metallic: 0, clearcoat: 0.5 },
  fabric: { color: '#6f6a63', finish: 'matte', roughness: 0.95, metallic: 0 }, velvet: { color: '#5a2338', finish: 'matte', roughness: 0.9, metallic: 0 },
  leather: { color: '#5b3a29', finish: 'matte', roughness: 0.6, metallic: 0 }, marble: { color: '#d8d6d0', finish: 'plastic', roughness: 0.25, metallic: 0 },
  concrete: { color: '#9a9a96', finish: 'matte', roughness: 0.9, metallic: 0 }, light: { color: '#fff4d6', finish: 'matte', roughness: 0.5, metallic: 0 },
  leaf: { color: '#5f8a3a', finish: 'matte', roughness: 0.6, metallic: 0 }, bark: { color: '#6b4a2f', finish: 'matte', roughness: 0.9, metallic: 0 }, soil: { color: '#7a5535', finish: 'matte', roughness: 0.95, metallic: 0 },
  stone: { color: '#8d8a84', finish: 'matte', roughness: 0.85, metallic: 0 }, rock: { color: '#8d8a84', finish: 'matte', roughness: 0.85, metallic: 0 }, wood: { color: '#9c6b3c', finish: 'matte', roughness: 0.65, metallic: 0 },
  moss: { color: '#5d7a32', finish: 'matte', roughness: 0.95, metallic: 0 }, petal: { color: '#c9a0dc', finish: 'matte', roughness: 0.6, metallic: 0 }, sand: { color: '#d8c39a', finish: 'matte', roughness: 0.95, metallic: 0 },
  water: { color: '#4f86b0', finish: 'glass', roughness: 0.1, metallic: 0 }, snow: { color: '#f2f4f7', finish: 'matte', roughness: 0.8, metallic: 0 }, ice: { color: '#cfe3ee', finish: 'glass', roughness: 0.1, metallic: 0 },
  grass: { color: '#5f8a3a', finish: 'matte', roughness: 0.7, metallic: 0 }, rope: { color: '#a18359', finish: 'matte', roughness: 0.9, metallic: 0 }, clay: { color: '#b0643e', finish: 'matte', roughness: 0.8, metallic: 0 },
};
export const SAND3D_PRESETS = ['oak', 'walnut', 'pine', 'birch', 'steel', 'brushed_steel', 'chrome', 'aluminium', 'brass', 'copper', 'painted_metal', 'plastic', 'glossy_plastic', 'rubber', 'glass', 'ceramic', 'fabric', 'velvet', 'leather', 'marble', 'concrete', 'light'] as const;
