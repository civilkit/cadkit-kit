// Reader for OCCT's BRep text format ("CASCADE Topology V1", the *.brp files inside an FCStd), only as far as needed to turn FreeCAD's
// "EdgeN" / "FaceN" names into places in space. The element order is OCCT's TopExp::MapShapes(shape, TopAbs_EDGE | TopAbs_FACE):
// depth first, children in order, unique by shape and location. An edge is described by the middle of it (lines and circles exact; other
// curves fall back to the vertex midpoint, flagged `approx`); a face by its surface (plane, cylinder, cone, sphere, torus), for a plane
// its outward normal, and a point inside it (the boundary-weighted centre).
type V3 = [number, number, number];
type M = number[]; // 3x4 row-major

export const IDENT: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const mul = (a: M, b: M): M => {
  const r: M = new Array(12).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j];
    r[i * 4 + 3] = a[i * 4] * b[3] + a[i * 4 + 1] * b[7] + a[i * 4 + 2] * b[11] + a[i * 4 + 3];
  }
  return r;
};
const inv = (m: M): M => { // rigid or uniformly scaled: rotation transpose
  const t: M = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0];
  t[3] = -(t[0] * m[3] + t[1] * m[7] + t[2] * m[11]); t[7] = -(t[4] * m[3] + t[5] * m[7] + t[6] * m[11]); t[11] = -(t[8] * m[3] + t[9] * m[7] + t[10] * m[11]);
  return t;
};
export const apply = (m: M, p: V3): V3 => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
export const applyDir = (m: M, p: V3): V3 => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]];

export interface Kid { idx: number; loc: number; sign: 1 | -1; /** inside its parent, not on its boundary */ within?: true }
interface Shape { type: string; xyz?: V3; curve?: { idx: number; loc: number; t0: number; t1: number }; /** edges: one without length (the pole of a ball) */ point?: true; /** edges: the curves in the coordinates of the surfaces they lie on (`back`: the one of a seam on its way back) */ flat?: Array<{ idx: number; back?: number; surf: number; loc: number; t0: number; t1: number }>; /** faces: surface index and location */ surf?: { idx: number; loc: number }; kids: Kid[] }
type Curve = { k: 'line' | 'circle'; v: number[] } | null;
type Surface = { k: 'plane' | 'cylinder' | 'cone' | 'sphere' | 'torus'; v: number[] } | null;
/** A curve or surface as it is written: type and numbers; `base`: what it is made from (an extruded or turned curve, an offset). */
export interface Written { type: number; v: number[]; base?: Written }
interface Parsed { /** every curve as it is written: its type and numbers */ all: Array<Written | null>; /** and every surface */ skins: Array<Written | null>; locs: M[]; curves: Curve[]; surfaces: Surface[]; shapes: Shape[]; root: Kid }

/** Reads the numbers of a geometry table one after the other: records are not one per line (poles and knots may be written several to a line). */
class Tokens {
  private i = 0;
  private readonly t: string[];
  constructor(text: string) { this.t = text.split(/\s+/).filter(Boolean); }
  next(): number { if (this.i >= this.t.length) throw new Error('the table ends too early'); return Number(this.t[this.i++]); }
  take(n: number): number[] { if (this.i + n > this.t.length) throw new Error('the table ends too early'); const r = this.t.slice(this.i, this.i + n).map(Number); this.i += n; return r; }
  skip(n: number): void { this.i += n; }
}
/** Numbers after the type of the curves that are a frame and radii (line, circle, ellipse, parabola, hyperbola). */
const CURVE_SIZE = [0, 6, 13, 14, 13, 14];
const SURFACE_SIZE = [0, 12, 13, 14, 13, 14];
/** One record of the public BRep text format; its type and its own numbers (none for the free-form ones). */
function curveRecord(t: Tokens): Written {
  const type = t.next();
  if (type >= 1 && type <= 5) return { type, v: t.take(CURVE_SIZE[type]) };
  if (type === 6) { const h = t.take(2); return { type, v: [...h, ...t.take((h[1] + 1) * (3 + h[0]))] }; }
  if (type === 7) { const h = t.take(5); return { type, v: [...h, ...t.take(h[3] * (3 + h[0]) + h[4] * 2)] }; }
  if (type === 8) { t.skip(2); return curveRecord(t); } // trimmed: the parameters stay those of the curve
  if (type === 9) return { type, v: t.take(4), base: curveRecord(t) };
  throw new Error(`curve type ${type}`);
}
function surfaceRecord(t: Tokens): Written {
  const type = t.next();
  if (type >= 1 && type <= 5) return { type, v: t.take(SURFACE_SIZE[type]) };
  if (type === 6 || type === 7) return { type, v: t.take(type === 6 ? 3 : 6), base: curveRecord(t) };
  if (type === 8) { const h = t.take(4); return { type, v: [...h, ...t.take((h[2] + 1) * (h[3] + 1) * (h[0] || h[1] ? 4 : 3))] }; }
  if (type === 9) { const h = t.take(10); return { type, v: h.concat(t.take(h[6] * h[7] * (h[0] || h[1] ? 4 : 3) + (h[8] + h[9]) * 2)) }; }
  if (type === 10) { t.skip(4); return surfaceRecord(t); }
  if (type === 11) return { type, v: t.take(1), base: surfaceRecord(t) };
  throw new Error(`surface type ${type}`);
}
/** The curves in surface coordinates, from 1. */
export const flatCurves = (text: string): Array<Written | null> => table(text, 'Curve2ds', flatRecord);
function flatRecord(t: Tokens): Written {
  const type = t.next();
  if (type >= 1 && type <= 5) return { type, v: t.take([4, 7, 8, 7, 8][type - 1]) };
  if (type === 6) { const h = t.take(2); return { type, v: [...h, ...t.take((h[1] + 1) * (2 + h[0]))] }; }
  if (type === 7) { const h = t.take(5); return { type, v: [...h, ...t.take(h[3] * (2 + h[0]) + h[4] * 2)] }; }
  if (type === 8) { t.skip(2); return flatRecord(t); }
  if (type === 9) return { type, v: t.take(1), base: flatRecord(t) };
  throw new Error(`curve type ${type}`);
}
/** The records of a table, from 1; a record that cannot be read ends it (the rest is null). */
function table<T>(text: string, head: string, read: (t: Tokens) => T | null): Array<T | null> {
  const m = new RegExp(`(?:^|\\n)${head} (\\d+)[^\\n]*\\n`).exec(text), out: Array<T | null> = [null];
  if (!m) return out;
  const from = m.index + m[0].length, rest = text.slice(from), stop = /\n(?:Polygon3D|PolygonOnTriangulations|Triangulations|TShapes|Surfaces|Curves) \d+/.exec(rest);
  const t = new Tokens(stop ? rest.slice(0, stop.index) : rest), n = Number(m[1]);
  try { while (out.length <= n) out.push(read(t)); } catch { while (out.length <= n) out.push(null); }
  return out;
}

/** A stored shape that cannot be read must not stop an import: it has no edges and no faces then, and whoever asks for one says so. */
export function parseBrep(text: string): Parsed | null { try { return readBrep(text); } catch { return null; } }
function readBrep(text: string): Parsed | null {
  const L = (text = text.replace(/\r\n?/g, '\n')).split('\n');
  let i = 0;
  const find = (h: string) => { while (i < L.length && !L[i].startsWith(h)) i++; return i < L.length; };
  // locations
  i = 0; if (!find('Locations')) return null;
  const nLoc = Number(L[i].split(/\s+/)[1]); i++;
  const locs: M[] = [IDENT];
  const rawLocs: Array<M | Array<[number, number]>> = [];
  for (let k = 0; k < nLoc; k++) {
    const kind = Number(L[i].trim().split(/\s+/)[0]);
    if (kind === 1) { rawLocs.push([...L[i + 1].trim().split(/\s+/), ...L[i + 2].trim().split(/\s+/), ...L[i + 3].trim().split(/\s+/)].map(Number)); i += 4; } else {
      const t = L[i].trim().split(/\s+/).map(Number).slice(1); const pairs: Array<[number, number]> = [];
      for (let q = 0; q + 1 < t.length && t[q] !== 0; q += 2) pairs.push([t[q], t[q + 1]]);
      rawLocs.push(pairs); i++;
    }
  }
  const pow = (m: M, n: number) => { let r = IDENT; const b = n < 0 ? inv(m) : m; for (let q = 0; q < Math.abs(n); q++) r = mul(r, b); return r; };
  for (const r of rawLocs) {
    if (r.length === 12 && typeof r[0] === 'number') locs.push(r as M);
    else { let m = IDENT; for (const [li, p] of r as Array<[number, number]>) m = mul(pow(locs[li] ?? IDENT, p), m); locs.push(m); } // listed innermost first
  }
  // curves and surfaces (1-based): the lines, circles and analytic surfaces are kept
  const all = table(text, 'Curves', curveRecord);
  const curves: Curve[] = all.map((c) => { return !c ? null : c.type === 1 ? { k: 'line' as const, v: c.v } : c.type === 2 ? { k: 'circle' as const, v: c.v } : null; });
  const KIND = ['', 'plane', 'cylinder', 'cone', 'sphere', 'torus'] as const;
  const skins = table(text, 'Surfaces', surfaceRecord), surfaces: Surface[] = skins.map((c) => { const k = c && KIND[c.type]; return k ? { k, v: c.v } : null; });
  // shapes
  i = 0; if (!find('TShapes')) return null;
  const N = Number(L[i].split(/\s+/)[1]); i++;
  const shapes: Shape[] = [];
  for (let k = 0; k < N; k++) {
    const type = L[i++].trim();
    const sh: Shape = { type, kids: [] };
    const body: string[] = [];
    while (i < L.length && !/^[01]{7}$/.test(L[i].trim())) body.push(L[i++]);
    i++; // flags
    let kidText = '';
    for (;;) { kidText += ' ' + L[i]; if (L[i++].includes('*')) break; }
    if (type === 'Ve') sh.xyz = body[1].trim().split(/\s+/).slice(0, 3).map(Number) as V3;
    if (type === 'Ed' && /^\s*\S+ +[01] +[01] +1\s*$/.test(body.find((l) => l.trim()) ?? '')) sh.point = true;
    if (type === 'Ed') for (const line of body) { const t = line.trim().split(/\s+/); if (t[0] === '1' && t.length >= 5 && !sh.curve) sh.curve = { idx: Number(t[1]), loc: Number(t[2]), t0: Number(t[3]), t1: Number(t[4]) };
      const f = /^([23])\s+(\d+)(?:\s+(\d+)\s*[CG][0-3N])?\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)$/.exec(line.trim());
      if (f && (f[1] === '3') === !!f[3]) (sh.flat ??= []).push({ idx: Number(f[2]), ...(f[3] ? { back: Number(f[3]) } : {}), surf: Number(f[4]), loc: Number(f[5]), t0: Number(f[6]), t1: Number(f[7]) }); }
    if (type === 'Fa') { const t = body[0].trim().split(/\s+/); sh.surf = { idx: Number(t[2]), loc: Number(t[3]) }; }
    for (const m of kidText.matchAll(/([+\-ie])(\d+)\s+(\d+)/g)) sh.kids.push({ idx: N - Number(m[2]), loc: Number(m[3]), sign: m[1] === '-' ? -1 : 1, ...(/[ie]/.test(m[1]) ? { within: true as const } : {}) });
    shapes.push(sh);
  }
  const root = L.slice(i).join(' ').match(/([+\-ie])(\d+)\s+(\d+)/);
  if (!root) return null;
  return { all, skins, locs, curves, surfaces, shapes, root: { idx: N - Number(root[2]), loc: Number(root[3]), sign: root[1] === '-' ? -1 : 1 } };
}

/** The placements of the file by number (0: none), and how two of them go together (the outer one first). */
export function brepPlaces(text: string): { places: number[][]; both: (outer: number[], inner: number[]) => number[] } | null { const P = parseBrep(text); return P && { places: P.locs, both: mul }; }

export interface BrepEdge { at: V3; curve: 'line' | 'circle' | 'other'; approx: boolean }

/** Points on a curve edge (several, for the centre of a face boundary) in world coordinates. */
function edgePoints(P: Parsed, sh: Shape, world: M, count: number): V3[] {
  const { locs, curves, shapes } = P;
  const cv = sh.curve && curves[sh.curve.idx];
  const vs = sh.kids.map((c) => shapes[c.idx]).filter((s) => s?.type === 'Ve').map((s) => s.xyz!);
  if (sh.curve && cv) {
    const lm = mul(world, locs[sh.curve.loc] ?? IDENT);
    const out: V3[] = [];
    for (let q = 0; q < count; q++) {
      const tm = sh.curve.t0 + ((sh.curve.t1 - sh.curve.t0) * (q + 0.5)) / count, v = cv.v;
      if (cv.k === 'line') out.push(apply(lm, [v[0] + v[3] * tm, v[1] + v[4] * tm, v[2] + v[5] * tm]));
      else {
        const [cx, cy, cz, , , , xx, xy, xz, yx, yy, yz, r] = v;
        out.push(apply(lm, [cx + r * (Math.cos(tm) * xx + Math.sin(tm) * yx), cy + r * (Math.cos(tm) * xy + Math.sin(tm) * yy), cz + r * (Math.cos(tm) * xz + Math.sin(tm) * yz)]));
      }
    }
    return out;
  }
  const a = vs[0] ?? [0, 0, 0], b = vs[1] ?? a;
  return [apply(world, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2])];
}

export function brepEdges(text: string): BrepEdge[] { try { return edgesOf(text); } catch { return []; } }
function edgesOf(text: string): BrepEdge[] {
  const P = parseBrep(text);
  if (!P) return [];
  const { locs, curves, shapes } = P;
  // MapShapes(EDGE): depth first, children in order, unique by shape + location
  const seen = new Set<string>();
  const out: BrepEdge[] = [];
  const key = (idx: number, m: M) => idx + ':' + m.map((v) => v.toFixed(6)).join(',');
  const walk = (ref: { idx: number; loc: number }, parent: M) => {
    const sh = shapes[ref.idx]; if (!sh) return;
    const world = mul(parent, locs[ref.loc] ?? IDENT);
    if (sh.type === 'Ed') {
      const k = key(ref.idx, world); if (seen.has(k)) return; seen.add(k);
      const cv = sh.curve && curves[sh.curve.idx];
      out.push({ at: edgePoints(P, sh, world, 1)[0], curve: cv ? cv.k : 'other', approx: !(sh.curve && cv) });
      return;
    }
    if (sh.type === 'Ve') return;
    for (const c of sh.kids) walk(c, world);
  };
  walk(P.root, IDENT);
  return out;
}

export interface BrepFace {
  surface: 'plane' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'other';
  /** planes: the outward unit normal (the surface normal, reversed when the face is) */
  normal?: V3;
  /** a point on a plane, the axis point of a cylinder / cone, the centre of a sphere / torus */
  origin?: V3;
  /** a point in the face: the centre of its boundary (for a plane, projected on it); used to tell faces of the same kind apart */
  at: V3;
  /** points on its edges (planes only) */
  rim?: V3[];
}

export function brepFaces(text: string): BrepFace[] { try { return facesOf(text); } catch { return []; } }
function facesOf(text: string): BrepFace[] {
  const P = parseBrep(text);
  if (!P) return [];
  const { locs, surfaces, shapes } = P;
  const seen = new Set<string>();
  const out: BrepFace[] = [];
  const key = (idx: number, m: M) => idx + ':' + m.map((v) => v.toFixed(6)).join(',');
  const walk = (ref: Kid, parent: M, orient: 1 | -1) => {
    const sh = shapes[ref.idx]; if (!sh) return;
    const world = mul(parent, locs[ref.loc] ?? IDENT);
    const o = (orient * ref.sign) as 1 | -1;
    if (sh.type === 'Fa') {
      const k = key(ref.idx, world); if (seen.has(k)) return; seen.add(k);
      // the boundary: every edge of every wire, sampled
      const pts: V3[] = []; const w: number[] = [];
      const edges = new Set<number>();
      for (const wire of sh.kids) for (const e of shapes[wire.idx]?.kids ?? []) {
        const es = shapes[e.idx]; if (es?.type !== 'Ed' || edges.has(e.idx * 1000 + e.loc)) continue;
        edges.add(e.idx * 1000 + e.loc);
        const ew = mul(mul(world, locs[wire.loc] ?? IDENT), locs[e.loc] ?? IDENT);
        const ps = edgePoints(P, es, ew, es.curve && P.curves[es.curve.idx]?.k === 'circle' ? 8 : 1);
        for (const p of ps) { pts.push(p); w.push(1 / ps.length); }
        if (ps.length === 1 && es.kids.length) { // a straight or unknown edge: weight by its length (end vertices)
          const vs = es.kids.map((c) => shapes[c.idx]).filter((s) => s?.type === 'Ve').map((s) => apply(ew, s.xyz!));
          if (vs.length === 2) w[w.length - 1] = Math.hypot(vs[0][0] - vs[1][0], vs[0][1] - vs[1][1], vs[0][2] - vs[1][2]);
        }
      }
      let sum = 0, c: V3 = [0, 0, 0];
      pts.forEach((p, q) => { sum += w[q]; c = [c[0] + p[0] * w[q], c[1] + p[1] * w[q], c[2] + p[2] * w[q]]; });
      const at: V3 = sum > 0 ? [c[0] / sum, c[1] / sum, c[2] / sum] : [0, 0, 0];
      const su = sh.surf && surfaces[sh.surf.idx];
      if (su && sh.surf) {
        const sm = mul(world, locs[sh.surf.loc] ?? IDENT);
        const v = su.v;
        const origin = apply(sm, [v[0], v[1], v[2]]);
        if (su.k === 'plane') {
          const n = applyDir(sm, [v[3], v[4], v[5]]);
          const nn: V3 = [n[0] * o, n[1] * o, n[2] * o];
          const len = Math.hypot(...nn) || 1;
          const un: V3 = [nn[0] / len, nn[1] / len, nn[2] / len];
          const d = (at[0] - origin[0]) * un[0] + (at[1] - origin[1]) * un[1] + (at[2] - origin[2]) * un[2];
          out.push({ surface: 'plane', normal: un, origin, at: [at[0] - un[0] * d, at[1] - un[1] * d, at[2] - un[2] * d], rim: pts.filter((_, i) => i % Math.ceil(pts.length / 12) === 0) });
        } else out.push({ surface: su.k, origin, at });
      } else out.push({ surface: 'other', at });
      return;
    }
    if (sh.type === 'Ed' || sh.type === 'Ve') return;
    for (const c of sh.kids) walk(c, world, o);
  };
  walk(P.root, IDENT, 1);
  return out;
}

/** One edge of an outline: a curve of the file (type and numbers as written there), where it lies, and its range. */
export interface OutlineEdge { type: number; v: number[]; place: number[]; t0: number; t1: number }
/** The edges around `face` (from 1), or of the whole shape; null when one has no curve in space. */
export function brepOutline(text: string, face?: number): OutlineEdge[] | null {
  const P = parseBrep(text);
  if (!P) return null;
  const { locs, shapes } = P, out: OutlineEdge[] = [], seen = new Set<string>(), faces = new Set<string>();
  const key = (idx: number, m: M) => idx + ':' + m.map((v) => v.toFixed(6)).join(',');
  let whole = true;
  const walk = (ref: Kid, parent: M, take: boolean) => {
    const sh = shapes[ref.idx]; if (!sh || sh.type === 'Ve') return;
    const world = mul(parent, locs[ref.loc] ?? IDENT), k = key(ref.idx, world);
    if (sh.type === 'Fa') { if (faces.has(k)) return; faces.add(k); take ||= faces.size === face; }
    if (sh.type === 'Ed') {
      if (!take || seen.has(k)) return;
      seen.add(k);
      const c = sh.curve && P.all[sh.curve.idx];
      if (!sh.curve || !c) whole = false; else out.push({ type: c.type, v: c.v, place: mul(world, locs[sh.curve.loc] ?? IDENT), t0: sh.curve.t0, t1: sh.curve.t1 });
      return;
    }
    for (const c of sh.kids) walk(c, world, take);
  };
  walk(P.root, IDENT, face === undefined);
  return whole && out.length ? out : null;
}

/** The edges of the elements `subs` (`Face<n>`, `Edge<n>`); one between two of the faces is inside what they make together and is left out. Null when one is not there. */
export function brepPicked(text: string, subs: string[]): OutlineEdge[] | null {
  const out = new Map<string, OutlineEdge>(), all = subs.some((s) => /^Edge/.test(s)) ? brepOutline(text) : null;
  for (const s of subs) {
    const n = Number(/^(?:Face|Edge)([1-9]\d*)$/.exec(s)?.[1]), one = all?.[n - 1], es = !n ? null : /^Edge/.test(s) ? one && [one] : brepOutline(text, n);
    if (!es) return null;
    for (const e of es) { const k = JSON.stringify(e); if (out.has(k) && !/^Edge/.test(s)) out.delete(k); else out.set(k, e); }
  }
  return out.size ? [...out.values()] : null;
}
/** The middle of a line, a circle or an ellipse; null for another curve. */
export function middleOf(e: OutlineEdge): V3 | null {
  const t = (e.t0 + e.t1) / 2, v = e.v, at = (i: number) => (e.type === 1 ? v[i] + v[3 + i] * t : v[i] + v[6 + i] * v[12] * Math.cos(t) + v[9 + i] * v[e.type === 2 ? 12 : 13] * Math.sin(t));
  return e.type >= 1 && e.type <= 3 ? apply(e.place, [at(0), at(1), at(2)]) : null;
}

export interface SolidFaces { faces: Array<{ surface: BrepFace['surface']; normal?: V3; /** the numbers of the surface as they are written, and where it lies */ v?: number[]; place?: number[]; edges: OutlineEdge[] }> }
/** The faces of each solid with the curves around them (an edge between two faces is the same object in both); null when a curve is missing. */
export function brepSolids(text: string): SolidFaces[] | null {
  const P = parseBrep(text);
  if (!P) return null;
  const { locs, shapes, surfaces } = P, out: SolidFaces[] = [], had = new Map<string, OutlineEdge>();
  let whole = true;
  const walk = (ref: Kid, parent: M, solid: SolidFaces | null, face: SolidFaces['faces'][number] | null) => {
    const sh = shapes[ref.idx]; if (!sh || sh.type === 'Ve') return;
    const world = mul(parent, locs[ref.loc] ?? IDENT);
    if (sh.type === 'So') { solid = { faces: [] }; out.push(solid); }
    if (sh.type === 'Fa') {
      if (!solid) { whole = false; return; } // a face that belongs to no solid
      const su = sh.surf && surfaces[sh.surf.idx], sm = su ? mul(world, locs[sh.surf!.loc] ?? IDENT) : undefined, n = su?.k === 'plane' ? applyDir(sm!, su.v.slice(3, 6) as V3) : undefined, l = n ? Math.hypot(...n) : 1;
      face = { surface: su?.k ?? 'other', ...(su ? { v: su.v, place: sm } : {}), ...(n ? { normal: [n[0] / l, n[1] / l, n[2] / l] as V3 } : {}), edges: [] };
      solid.faces.push(face);
    }
    if (sh.type === 'Ed') {
      if (!sh.curve) return; // a point (the pole of a sphere, the tip of a cone)
      const c = P.all[sh.curve.idx], k = ref.idx + ':' + world.map((v) => v.toFixed(6)).join(',');
      if (!c) { whole = false; return; }
      const e = had.get(k) ?? { type: c.type, v: c.v, place: mul(world, locs[sh.curve.loc] ?? IDENT), t0: sh.curve.t0, t1: sh.curve.t1 };
      had.set(k, e);
      if (face && !face.edges.includes(e)) face.edges.push(e);
      return;
    }
    for (const c of sh.kids) walk(c, world, solid, face);
  };
  walk(P.root, IDENT, null, null);
  return whole ? out : null;
}
