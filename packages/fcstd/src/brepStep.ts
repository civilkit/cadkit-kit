// A stored solid written as STEP, entity for entity: the same surfaces, curves and points, joined where the file joins them. The kernel reads the
// stored text well, but a part can hold a solid only as STEP, and some solids do not survive the kernel's own way to write them.
import { IDENT, type Kid, type Written, apply, applyDir, flatCurves, mul, parseBrep } from './brep';
import { type V3, cross, dot, unit } from './fcdoc';
import { type Spline, conic, open, pointOf } from './splines';

type M = number[];
/** How far a face goes in each coordinate of its surface. */
type Span = () => [[number, number], [number, number]];
/** An edge used by a wire: its number in the text, its ends, and whether it is run through from its first end to its last. */
interface Use { edge: string; from: string; to: string; ahead: boolean; /** where it starts and ends in the coordinates of the face; null when the file does not say */ on: () => [number[], number[]] | null }

/** The STEP text of the solids of a stored shape; null when something in it has no counterpart here. */
export function stepOfBrep(text: string, name: string): string | null { try { return write(text, name); } catch { return null; } }

function write(text: string, name: string): string | null {
  const P = parseBrep(text);
  if (!P) return null;
  const { locs, shapes } = P, lines: string[] = [], had = new Map<string, string>();
  const put = (what: string): string => { lines.push(what); return `#${lines.length}`; }, once = (key: string, make: () => string) => { const h = had.get(key) ?? make(); had.set(key, h); return h; };
  const num = (v: number): string => { if (!Number.isFinite(v)) throw new Error('a number is missing'); const t = String(v === 0 ? 0 : v).toUpperCase(); return /\./.test(t) ? t : /E/.test(t) ? t.replace('E', '.E') : `${t}.`; };
  const list = (v: number[]) => `(${v.map(num).join()})`, label = name.replace(/[^\x20-\x7e]|['\\]/g, '_');
  const spotOf = (p: V3) => { const t = `CARTESIAN_POINT('',${list(p)})`; return once(t, () => put(t)); }, dirOf = (d: V3) => { const t = `DIRECTION('',${list(d)})`; return once(t, () => put(t)); };
  const frame = (o: V3, z: V3, x: V3) => { const t = `AXIS2_PLACEMENT_3D('',${spotOf(o)},${dirOf(z)},${dirOf(x)})`; return once(t, () => put(t)); };
  /** the frame of a circle or a surface after `m`: its directions as units, how much `m` stretches, and whether the frame is a left-handed one */
  const axes = (v: number[], m: M) => { const x = applyDir(m, v.slice(6, 9) as V3), y = applyDir(m, v.slice(9, 12) as V3), z = applyDir(m, v.slice(3, 6) as V3), X = unit(x)!, Z = unit(z)!; return { o: apply(m, v.slice(0, 3) as V3), X, Z, n: unit(cross(x, y))!, size: Math.hypot(...x), left: dot(cross(x, y), z) < 0 }; };
  const knots = (flat: number[]): string => { const k: number[] = [], n: number[] = []; for (const t of flat) if (k.length && t === k[k.length - 1]) n[n.length - 1]++; else { k.push(t); n.push(1); } return `(${n.join()}),${list(k)}`; };
  const curve = (c: Written, m: M, range?: [number, number]): string => {
    const v = c.v;
    if (c.type === 1) { const d = applyDir(m, v.slice(3, 6) as V3); return put(`LINE('',${spotOf(apply(m, v.slice(0, 3) as V3))},${put(`VECTOR('',${dirOf(unit(d)!)},1.)`)})`); }
    if (bent(c) && range) return piece(c, m, range);
    if (c.type >= 2 && c.type <= 5) {
      const a = axes(v, m), at = frame(a.o, a.n, a.X), r = v.slice(12).map((x) => num(x * a.size));
      return put(c.type === 2 ? `CIRCLE('',${at},${r[0]})` : c.type === 3 ? `ELLIPSE('',${at},${r[0]},${r[1]})` : c.type === 4 ? `PARABOLA('',${at},${r[0]})` : `HYPERBOLA('',${at},${r[0]},${r[1]})`);
    }
    if (c.type !== 6 && c.type !== 7) throw new Error(`curve type ${c.type}`);
    const [weighted, , degree, n] = c.type === 6 ? [v[0], 0, v[1], v[1] + 1] : v, from = c.type === 6 ? 2 : 5, w = weighted ? 4 : 3, poles = Array.from({ length: n }, (_, i) => v.slice(from + i * w, from + (i + 1) * w));
    const s = open(poles, c.type === 6 ? [[0, degree + 1], [1, degree + 1]] : pairs(v.slice(from + n * w)), degree, !!(c.type === 7 && v[1]));
    const head = `${degree},(${s.poles.map((p) => spotOf(apply(m, p.slice(0, 3) as V3))).join()}),.UNSPECIFIED.,.F.,.F.`, tail = `${knots(s.flat)},.UNSPECIFIED.`;
    return put(weighted ? `(BOUNDED_CURVE()B_SPLINE_CURVE(${head})B_SPLINE_CURVE_WITH_KNOTS(${tail})CURVE()GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_CURVE(${list(s.poles.map((p) => p[3]))})REPRESENTATION_ITEM(''))` : `B_SPLINE_CURVE_WITH_KNOTS('',${head},${tail})`);
  };
  const plainOnly = (c: Written, m: M, span: Span) => { if (!(c.v[c.type === 5 ? 13 : 12] > 0)) throw new Error('an offset beyond the middle'); return surface(c, m, span); };
  /** the piece of a conic between two of its parameters, as a spline */
  const piece = (c: Written, m: M, [from, to]: [number, number]): string => {
    const v = c.v, k = conic(c.type, v[12], c.type === 2 ? v[12] : v[13], from, to), spot = (x: number, y: number): V3 => apply(m, [0, 1, 2].map((i) => v[i] + x * v[6 + i] + y * v[9 + i]) as V3);
    return put(`(BOUNDED_CURVE()B_SPLINE_CURVE(2,(${k.poles.map((p) => spotOf(spot(p[0], p[1]))).join()}),.UNSPECIFIED.,.F.,.F.)B_SPLINE_CURVE_WITH_KNOTS(${knots(k.flat)},.UNSPECIFIED.)CURVE()GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_CURVE(${list(k.poles.map((p) => p[2]))})REPRESENTATION_ITEM(''))`);
  };
  /** a surface, and whether its normal is the other way round than that of the stored one */
  const surface = (c: Written, m: M, span: Span): { id: string; back: boolean } => {
    const v = c.v;
    if (c.type >= 1 && c.type <= 5) {
      const a = axes(v, m), r = v.slice(12).map((x) => x * a.size);
      if (c.type === 1) return { id: put(`PLANE('',${frame(a.o, a.n, a.X)})`), back: false };
      if (c.type === 5 && v[12] < v[13]) { // a ring that goes through itself: the piece of it that is meant, as a curve that is turned
        const side = a.left ? -1 : 1, o = v.slice(0, 3), x = v.slice(6, 9), ring = { type: 2, v: [...o.map((q, i) => q + v[12] * x[i]), ...v.slice(9, 12), ...x, ...v.slice(3, 6), v[13]] };
        return { id: put(`SURFACE_OF_REVOLUTION('',${piece(ring, m, span()[1])},${put(`AXIS1_PLACEMENT('',${spotOf(a.o)},${dirOf(a.Z.map((q) => q * side) as V3)})`)})`), back: false };
      }
      const at = c.type === 3 && v[13] < 0 ? frame(a.o, a.Z.map((x) => -x) as V3, a.X) : frame(a.o, a.Z, a.X);
      return { id: put(c.type === 2 ? `CYLINDRICAL_SURFACE('',${at},${num(r[0])})` : c.type === 3 ? `CONICAL_SURFACE('',${at},${num(r[0])},${num(Math.abs(v[13]))})` : c.type === 4 ? `SPHERICAL_SURFACE('',${at},${num(r[0])})` : `TOROIDAL_SURFACE('',${at},${num(r[0])},${num(r[1])})`), back: a.left };
    }
    if (c.type === 6) return { id: put(`SURFACE_OF_LINEAR_EXTRUSION('',${bent(c.base!) ? piece(c.base!, m, span()[0]) : curve(c.base!, m)},${put(`VECTOR('',${dirOf(unit(applyDir(m, v as V3))!)},1.)`)})`), back: false };
    if (c.type === 7) return { id: put(`SURFACE_OF_REVOLUTION('',${bent(c.base!) || crosses(c) ? piece(c.base!, m, span()[1]) : curve(c.base!, m)},${put(`AXIS1_PLACEMENT('',${spotOf(apply(m, v.slice(0, 3) as V3))},${dirOf(unit(applyDir(m, v.slice(3, 6) as V3))!)})`)})`), back: false };
    if (c.type === 11) {
      const b = c.base!, w = b.v, left = dot(cross(w.slice(6, 9) as V3, w.slice(9, 12) as V3), w.slice(3, 6) as V3) < 0, d = v[0] * (left ? -1 : 1);
      // a plain surface further out is one of its kind
      if (b.type === 1) { const n = unit(cross(w.slice(6, 9) as V3, w.slice(9, 12) as V3))!; return surface({ type: 1, v: w.map((x, i) => (i < 3 ? x + v[0] * n[i] : x)) }, m, span); }
      if (b.type === 2 || b.type === 4) return plainOnly({ type: b.type, v: [...w.slice(0, 12), w[12] + d] }, m, span);
      if (b.type === 3) return plainOnly({ type: 3, v: [...w.slice(0, 12), w[12] + d / Math.cos(w[13]), w[13]] }, m, span);
      if (b.type === 5) return plainOnly({ type: 5, v: [...w.slice(0, 13), w[13] + d] }, m, span);
      const on = surface(b, m, span);
      return { id: put(`OFFSET_SURFACE('',${on.id},${num(v[0] * Math.hypot(...applyDir(m, [1, 0, 0])) * (on.back ? -1 : 1))},.F.)`), back: on.back };
    }
    if (c.type !== 8 && c.type !== 9) throw new Error(`surface type ${c.type}`);
    const [ru, rv, pu, pv, du, dv, nu, nv, ku] = c.type === 8 ? [v[0], v[1], 0, 0, v[2], v[3], v[2] + 1, v[3] + 1, 2] : v, weighted = !!(ru || rv), w = weighted ? 4 : 3, from = c.type === 8 ? 4 : 10, end = from + nu * nv * w, ends = (d: number): Array<[number, number]> => [[0, d + 1], [1, d + 1]];
    let net = Array.from({ length: nu }, (_, i) => Array.from({ length: nv }, (_2, j) => v.slice(from + (i * nv + j) * w, from + (i * nv + j + 1) * w)));
    const kU = c.type === 8 ? ends(du) : pairs(v.slice(end, end + 2 * ku)), kV = c.type === 8 ? ends(dv) : pairs(v.slice(end + 2 * ku)), turned = <T>(a: T[][]): T[][] => a[0].map((_, j) => a.map((q) => q[j]));
    const across = net.map((q) => open(q, kV, dv, !!pv)), along: Spline[] = turned(across.map((s) => s.poles)).map((q) => open(q, kU, du, !!pu)); net = turned(along.map((s) => s.poles));
    const head = `${du},${dv},(${net.map((q) => `(${q.map((p) => spotOf(apply(m, p.slice(0, 3) as V3))).join()})`).join()}),.UNSPECIFIED.,.F.,.F.,.F.`, [mu, au] = split(knots(along[0].flat)), [mv, av] = split(knots(across[0].flat)), tail = `${mu},${mv},${au},${av},.UNSPECIFIED.`;
    return { id: put(weighted ? `(BOUNDED_SURFACE()B_SPLINE_SURFACE(${head})B_SPLINE_SURFACE_WITH_KNOTS(${tail})GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_SURFACE((${net.map((q) => list(q.map((p) => p[3]))).join()}))REPRESENTATION_ITEM('')SURFACE())` : `B_SPLINE_SURFACE_WITH_KNOTS('',${head},${tail})`), back: false };
  };

  let flats: Array<Written | null> | undefined;
  const key = (idx: number, at: number[]) => `${idx}:${at.map((v) => Math.round(v * 1e6) + 0).join()}`;
  const vertex = (k: Kid, m: M): { id: string; at: V3 } => { const w = mul(m, locs[k.loc] ?? IDENT), at = apply(w, shapes[k.idx].xyz!); return { id: once(key(k.idx, at), () => put(`VERTEX_POINT('',${spotOf(at)})`)), at }; };
  /** points of an edge in the coordinates of a face, from its first end to its last */
  const alongFace = (k: Kid, m: M, face: { surf: number; at: M; sign: number }, parts: number): number[][] | null => {
    const sh = shapes[k.idx], w = mul(m, locs[k.loc] ?? IDENT), near = (loc: number) => key(0, mul(w, locs[loc] ?? IDENT)) === key(0, face.at), all = (sh.flat ?? []).filter((q) => q.surf === face.surf), f = all.length > 1 ? all.find((q) => near(q.loc)) : all[0], c2 = f && (flats ??= flatCurves(text))[f.back && k.sign * face.sign < 0 ? f.back : f.idx];
    const q = c2 && Array.from({ length: parts + 1 }, (_, i) => flatAt(c2, f.t0 + ((f.t1 - f.t0) * i) / parts));
    return q && q.every((p): p is number[] => !!p) ? q : null;
  };
  /** an edge as it is used in a wire; 'point' for one without length (the pole of a ball); null when it has no curve in space */
  const use = (k: Kid, m: M, face: { surf: number; at: M; sign: number }): Use | 'point' | null => {
    const sh = shapes[k.idx], w = mul(m, locs[k.loc] ?? IDENT), c = sh.curve && P.all[sh.curve.idx], ends = sh.kids.filter((q) => !q.within && shapes[q.idx]?.type === 'Ve'), a = ends.find((q) => q.sign > 0), b = ends.find((q) => q.sign < 0);
    if (!sh.curve) return sh.point ? 'point' : null;
    if (!c || !a || !b) return null;
    const A = vertex(a, w).id, B = vertex(b, w).id, edge = once(key(k.idx, w), () => put(`EDGE_CURVE('',${A},${B},${curve(c, mul(w, locs[sh.curve!.loc] ?? IDENT), [sh.curve!.t0, sh.curve!.t1])},.T.)`));
    const on = (): [number[], number[]] | null => { const q = alongFace(k, m, face, 1); return q && (k.sign > 0 ? [q[0], q[1]] : [q[1], q[0]]); };
    return k.sign > 0 ? { edge, from: A, to: B, ahead: true, on } : { edge, from: B, to: A, ahead: false, on };
  };
  /** how far the edges of a face go in each of its coordinates */
  const reach = (of: Array<() => number[][] | null>): [[number, number], [number, number]] => {
    const q = of.flatMap((f) => f() ?? [[NaN, NaN]]), r = [0, 1].map((i): [number, number] => [Math.min(...q.map((x) => x[i])), Math.max(...q.map((x) => x[i]))]);
    if (!q.length || !r.flat().every(Number.isFinite)) throw new Error('nothing says which piece of a curve is meant');
    return [r[0], r[1]];
  };
  const face = (k: Kid, m: M, sign: number): string => {
    const sh = shapes[k.idx], w = mul(m, locs[k.loc] ?? IDENT), skin = sh.surf && P.skins[sh.surf.idx], bounds: string[] = [], flat: Array<() => number[][] | null> = [], s = sign * k.sign, at = skin ? mul(w, locs[sh.surf!.loc] ?? IDENT) : IDENT;
    if (!skin) throw new Error('a surface is missing');
    for (const wire of sh.kids) {
      if (shapes[wire.idx]?.type !== 'Wi') continue;
      const ww = mul(w, locs[wire.loc] ?? IDENT), uses = shapes[wire.idx].kids.filter((e) => !e.within).map((e) => use(e, ww, { surf: sh.surf!.idx, at, sign: wire.sign }));
      if (uses.includes(null)) throw new Error('an edge has no curve');
      const real = uses.filter((u): u is Use => !!u && u !== 'point');
      for (const e of shapes[wire.idx].kids) if (!e.within) flat.push(() => alongFace(e, ww, { surf: sh.surf!.idx, at, sign: wire.sign }, 8));
      if (!uses.length) continue; // (points and curves inside the face)
      if (!real.length) { const e = shapes[wire.idx].kids.find((q) => !q.within)!, p = vertex(shapes[e.idx].kids[0], mul(ww, locs[e.loc] ?? IDENT)); bounds.push(put(`FACE_BOUND('',${put(`VERTEX_LOOP('',${p.id})`)},.T.)`)); continue; }
      const loop = inOrder(real);
      if (!loop) throw new Error('a wire is not closed');
      const run = s * wire.sign > 0 ? loop : loop.map((u) => ({ ...u, ahead: !u.ahead })).reverse();
      bounds.push(put(`FACE_BOUND('',${put(`EDGE_LOOP('',(${run.map((u) => put(`ORIENTED_EDGE('',*,*,${u.edge},.${u.ahead ? 'T' : 'F'}.)`)).join()}))`)},.T.)`));
    }
    if (!bounds.length) throw new Error('a face has no bound');
    const on = surface(skin, at, () => reach(flat));
    return put(`ADVANCED_FACE('',(${bounds.join()}),${on.id},.${s > 0 !== on.back ? 'T' : 'F'}.)`);
  };
  const solids: string[] = [];
  const walk = (k: Kid, m: M, sign: number): void => {
    const sh = shapes[k.idx], w = mul(m, locs[k.loc] ?? IDENT), s = sign * k.sign;
    if (dot(cross(applyDir(w, [1, 0, 0]), applyDir(w, [0, 1, 0])), applyDir(w, [0, 0, 1])) <= 0) throw new Error('a mirrored placement');
    if (sh.type === 'Co' || sh.type === 'CS') { for (const q of sh.kids) walk(q, w, s); return; }
    if (sh.type !== 'So') throw new Error('a piece is no solid');
    const shells = sh.kids.filter((q) => shapes[q.idx]?.type === 'Sh').map((q) => ({ q, wide: width(q, w) })).sort((a, b) => b.wide - a.wide).map(({ q }) => { const at = mul(w, locs[q.loc] ?? IDENT); return put(`CLOSED_SHELL('',(${shapes[q.idx].kids.map((f) => face(f, at, s * q.sign)).join()}))`); });
    if (!shells.length) throw new Error('a solid has no shell');
    solids.push(put(shells.length > 1 ? `BREP_WITH_VOIDS('${label}',${shells[0]},(${shells.slice(1).map((x) => put(`ORIENTED_CLOSED_SHELL('',*,${x},.T.)`)).join()}))` : `MANIFOLD_SOLID_BREP('${label}',${shells[0]})`));
  };
  /** the diagonal of the box around the corners of a shell: the outer one is the widest */
  const width = (k: Kid, m: M): number => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], go = (q: Kid, at: M): void => { const sh = shapes[q.idx], w = mul(at, locs[q.loc] ?? IDENT); if (sh.type === 'Ve') apply(w, sh.xyz!).forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); }); else for (const x of sh.kids) go(x, w); };
    go(k, m);
    return Math.hypot(...lo.map((v, i) => hi[i] - v));
  };

  // what every STEP file starts with: the product, millimetres and radians
  const app = put(`APPLICATION_CONTEXT('core data for automotive mechanical design processes')`); put(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const product = put(`PRODUCT('${label}','${label}','',(${put(`PRODUCT_CONTEXT('',${app},'mechanical')`)}))`); put(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${product}))`);
  const shape = put(`PRODUCT_DEFINITION_SHAPE('','',${put(`PRODUCT_DEFINITION('design','',${put(`PRODUCT_DEFINITION_FORMATION('','',${product})`)},${put(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`)})`)})`);
  const mm = put('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))'), rad = put('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))'), sr = put('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const space = put(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${put(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),${mm},'distance_accuracy_value','')`)}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('',''))`);
  walk(P.root, IDENT, 1);
  if (!solids.length) return null;
  put(`SHAPE_DEFINITION_REPRESENTATION(${shape},${put(`ADVANCED_BREP_SHAPE_REPRESENTATION('${label}',(${solids.join()},${frame([0, 0, 0], [0, 0, 1], [1, 0, 0])}),${space})`)})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('${label}','',(''),(''),'CadKit','CadKit','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${lines.map((l, i) => `#${i + 1}=${l};`).join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

const pairs = (v: number[]): Array<[number, number]> => Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i], v[2 * i + 1]]);
/** A parabola or hyperbola: the kernel takes them as edges and profiles only when they are written as splines. */
const bent = (c: Written) => c.type === 4 || c.type === 5;
/** A circle turned about an axis in its plane that it crosses. */
function crosses({ v, base }: Written): boolean {
  if (base?.type !== 2) return false;
  const a = unit(v.slice(3, 6) as V3)!, d = [0, 1, 2].map((i) => base.v[i] - v[i]) as V3, far = Math.hypot(...cross(d, a)), r = base.v[12];
  return far < r && Math.abs(dot(unit(base.v.slice(3, 6) as V3)!, a)) < 1e-6;
}
/** "(2,2),(0.,1.)" in its two lists. */
const split = (t: string): [string, string] => { const i = t.indexOf('),(') + 1; return [t.slice(0, i), t.slice(i + 1)]; };

/** The edges of a wire end to end: as they are written when that is their order, else put in order. null when they do not close. */
function inOrder(uses: Use[]): Use[] | null {
  if (uses.every((u, i) => u.to === uses[(i + 1) % uses.length].from)) return uses;
  const left = uses.slice(1), out = [uses[0]];
  for (let i = 0; left.length;) { // (i: the edge after which the next one goes)
    const at = out[i], next = left.filter((u) => u.from === at.to);
    // where several go on: the one that goes on in the coordinates of the face too; else one that is new (before all one that comes back to this
    // point), then a seam on its way back, last the way just come
    const rank = (q: Use) => (q.edge === at.edge ? 4 : out.some((o) => o.edge === q.edge) ? 2 : 0) + (q.to === q.from ? 0 : 1), here = next.length > 1 ? at.on()?.[1] : undefined;
    const off = new Map(here ? next.map((q) => { const p = q.on()?.[0]; return [q, p ? Math.hypot(p[0] - here[0], p[1] - here[1]) : NaN]; }) : []), known = off.size > 0 && ![...off.values()].some(Number.isNaN);
    const u = next.sort((x, y) => (known && Math.abs(off.get(x)! - off.get(y)!) > 1e-4 ? off.get(x)! - off.get(y)! : rank(x) - rank(y)))[0];
    if (u) { out.splice(++i, 0, u); left.splice(left.indexOf(u), 1); continue; }
    // round, and some are left (a seam there and back): they go in where they touch
    if (at.to !== out[(i + 1) % out.length].from) return null;
    i = out.findIndex((q) => left.some((w) => w.from === q.to));
    if (i < 0) return null;
  }
  return out.every((u, i) => u.to === out[(i + 1) % out.length].from) ? out : null;
}

/** A point of a curve in surface coordinates; null for the kinds that are not needed here. */
function flatAt(c: Written, t: number): number[] | null {
  const v = c.v;
  if (c.type === 1) return [v[0] + v[2] * t, v[1] + v[3] * t];
  if (c.type === 2 || c.type === 3) { const a = v[6] * Math.cos(t), b = (c.type === 2 ? v[6] : v[7]) * Math.sin(t); return [v[0] + v[2] * a + v[4] * b, v[1] + v[3] * a + v[5] * b]; }
  if (c.type !== 7) return null;
  const [weighted, round, degree, n] = v, w = weighted ? 3 : 2, poles = Array.from({ length: n }, (_, i) => { const p = v.slice(5 + i * w, 5 + (i + 1) * w); return weighted ? [p[0] * p[2], p[1] * p[2], p[2]] : p; });
  if (round) return null;
  const p = pointOf({ poles, flat: pairs(v.slice(5 + n * w)).flatMap(([x, k]) => new Array<number>(k).fill(x)) }, degree, t);
  return weighted ? [p[0] / p[2], p[1] / p[2]] : p;
}
