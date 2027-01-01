// The path of a sweep: the edges a file picks of a sketch or of another outline, as a sketch in which only they are left as curves.
import { type Obj, type V3, add3, dot, labelOf, ptBy, readSketch, shapeFile, unit } from './fcdoc';
import { brepEdges, brepPicked, middleOf } from './brep';
import type { Ctx } from './ctx';
import type { SketchOut, SketchTools } from './fcsketch';
import { isGeometry } from './results';
import { slanted } from './slanted';

interface P { id: string; x: number; y: number }
interface E { id: string; type: string; p1?: string; p2?: string; c?: string; r?: number; construction?: boolean }
const NEAR = 1e-4;

/** The curves of `s` that hold these points of the part; null when one is on none. */
function curvesAt(s: { points: P[]; entities: E[] }, out: SketchOut, at: V3[]): Set<string> | null {
  const { o, u, v, z } = out.frame, pt = new Map(s.points.map((p) => [p.id, p])), ids = new Set<string>();
  for (const q of at) {
    const d = add3(q, o, -1), x = dot(d, u), y = dot(d, v);
    const hit = Math.abs(dot(d, z)) < NEAR && s.entities.find((e) => {
      if (e.construction) return false;
      const a = pt.get(e.p1 ?? ''), b = pt.get(e.p2 ?? ''), c = pt.get(e.c ?? '');
      if (e.type === 'line' && a && b) { const l = Math.hypot(b.x - a.x, b.y - a.y), t = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l; return t > 0 && t < l && Math.abs((x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x)) / l < NEAR; }
      if (e.type === 'circle' && c) return Math.abs(Math.hypot(x - c.x, y - c.y) - (e.r ?? 0)) < NEAR;
      if (e.type !== 'arc' || !a || !b || !c) return false;
      const ang = (p: { x: number; y: number }) => Math.atan2(p.y - c.y, p.x - c.x), turn = (w: number) => ((w % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      return Math.abs(Math.hypot(x - c.x, y - c.y) - Math.hypot(a.x - c.x, a.y - c.y)) < NEAR && turn(ang({ x, y }) - ang(a)) < turn(ang(b) - ang(a));
    });
    if (!hit) return null;
    ids.add(hit.id);
  }
  return ids;
}

/** `make` draws the whole outline as a sketch of its own. The sketch of the path, or why there is none. */
function spineOf(ctx: Ctx, sp: Obj, subs: string[], make: () => SketchOut | null): SketchOut | { why: string } {
  const file = shapeFile(sp), text = file ? ctx.brp(file) : undefined, picked = subs.filter(Boolean);
  if (picked.some((n) => !/^Edge\d+$/.test(n))) return { why: 'a sweep along something that is not an edge is not mapped' };
  const edges = picked.length ? brepEdges(text ?? '') : [], at = picked.map((n) => edges[Number(n.slice(4)) - 1]?.at);
  if (at.some((p) => !p)) return { why: 'the edges it runs along are not in the stored shape of its path' };
  const out = make();
  if (!out) return { why: 'its path cannot be drawn as a sketch' };
  if (!picked.length) return out;
  const s = sketchOf(ctx, out), keep = curvesAt(s, out, at.map((p) => ptBy(ctx.M, p!)));
  if (!keep) return { why: 'the edges it runs along are not found in its path' };
  for (const e of s.entities) if (e.type !== 'point' && !keep.has(e.id)) e.construction = true;
  return out;
}
/** The sketch `sk` with only the curves of the elements `sub` left as curves: some edges, or some of the faces its curves make (`InternalFace<n>`). */
export function pickedSketch(ctx: Ctx, sketches: SketchTools, who: string, sk: Obj, sub: string): SketchOut | null {
  const subs = sub.split(' ').filter((s) => /^(Edge|InternalFace)\d+$/.test(s)), text = (k?: string) => ctx.brp(shapeFile(sk, k) ?? '') ?? '', edges = brepEdges(text());
  if (!subs.length) return sketches.emitSketch(sk);
  const at = subs.flatMap((n) => (n[0] === 'E' ? [edges[Number(n.slice(4)) - 1]?.at] : (brepPicked(text('InternalShape'), [n.slice(8)]) ?? [null]).map((e) => e && middleOf(e))));
  const own = sketches.emitSketch(sk, true);
  if (!own) return null;
  const s = sketchOf(ctx, own), keep = at.every(Boolean) ? curvesAt(s, own, at.map((p) => ptBy(ctx.M, p!))) : null;
  if (!keep) ctx.warn(who, 'pickedEdges', `the part of the sketch ${labelOf(sk)} it uses (${subs.join(', ')}) is not found; all of the sketch is taken`);
  else for (const e of s.entities) if (e.type !== 'point' && !keep.has(e.id)) e.construction = true;
  return own;
}
const sketchOf = (ctx: Ctx, s: SketchOut) => ctx.features.find((f) => f.id === s.sketchId) as unknown as { points: P[]; entities: E[] };

/** Whether two sections are the same outline, drawn the same way. */
function alike(a: Obj, b: Obj): boolean {
  if (a.type !== 'Sketcher::SketchObject' || b.type !== a.type) return false;
  const [p, q] = [a, b].map((o) => readSketch(o).geo.filter((g) => !g.construction));
  return p.length === q.length && p.every((g, i) => g.type === q[i].type && !g.nurbs && Object.entries(g.a).every(([k, v]) => Math.abs(v - (q[i].a[k] ?? NaN)) < 1e-6));
}

/** The solid of sections `secs` moved along the edges `subs` of `sp`: a sweep, a loft along the path, or a slanted extrusion. The reason when there is none. */
export function sweepAlong(ctx: Ctx, sketches: SketchTools, who: string, o: { name?: string; op: string }, sp: Obj, subs: string[], secs: Obj[], profile: (who: string, o: Obj | undefined, sub: string) => SketchOut | null, sub = '', round = false): string {
  if (isGeometry(sp)) return 'a sweep along the edges of a solid is not mapped';
  const mark = ctx.features.length, make = () => spineOf(ctx, sp, subs, () => (sp.type === 'Sketcher::SketchObject' ? sketches.emitSketch(sp, true) : profile(who, sp, '')));
  const path = make();
  if ('why' in path) return path.why;
  const head = { ...(o.name ? { name: o.name } : {}), op: o.op }, same = secs.every((s) => alike(s, secs[0]));
  const s = sketchOf(ctx, path), curves = s.entities.filter((e) => e.type !== 'point' && !e.construction), pt = new Map(s.points.map((p) => [p.id, p]));
  if (secs.length > 1 && !same) {
    const all = secs.map((q) => profile(who, q, ''));
    if (all.some((q) => !q)) return 'one of its sections cannot be drawn';
    ctx.features.push({ type: 'loft', id: ctx.nextId(), ...head, sketches: all.map((q) => q!.sketchId), centreLine: { sketch: path.sketchId } });
    return '';
  }
  const first = profile(who, secs[0], sub);
  if (!first) return 'its section cannot be drawn';
  if (secs.length > 1) ctx.warn(who, 'sameSections', `its ${secs.length} sections are the same outline: the first one is swept, the others are not in the history`);
  const only = curves.length === 1 && curves[0].type === 'line' ? curves[0] : null;
  if (only) { // a straight path that is not square to the section: the section at both ends
    const { o: at, u, v } = path.frame, [a, b] = [only.p1!, only.p2!].map((id) => add3(add3(at, u, pt.get(id)!.x), v, pt.get(id)!.y)), d = add3(b, a, -1), way = unit(d)!, z = first.frame.z;
    if (Math.abs(dot(way, z)) < 1 - 1e-9) {
      const far = (p: V3) => Math.abs(dot(add3(p, first.frame.o, -1), z)), back = far(b) < far(a) ? -1 : 1;
      ctx.features.length = mark; // (the path and the section on their own are not needed)
      return slanted(ctx, () => profile(who, secs[0], sub), [way[0] * back, way[1] * back, way[2] * back], 0, Math.hypot(...d), o.op, o.name) ? '' : 'it runs along its own section';
    }
  }
  if (round && roundCorners(ctx, path, first, head, () => { const p = make(); return 'why' in p ? null : p; })) return '';
  if (curves.some((e) => e.type === 'cvspline')) { // (the path of a sweep is lines and arcs, or one curve)
    const id = ctx.nextId();
    ctx.features.push({ type: 'compositeCurve', id, sketch: path.sketchId });
    ctx.features.push({ type: 'sweep', id: ctx.nextId(), ...head, sketch: first.sketchId, path: { kind: 'curve', id } });
  } else ctx.features.push({ type: 'sweep', id: ctx.nextId(), ...head, sketch: first.sketchId, path: { kind: 'sketch', id: path.sketchId } });
  return '';
}

/** Where a path begins, and a point ahead of it along the path there; null for a closed one. */
export function startOf(ctx: Ctx, path: SketchOut): { from: V3; to: V3 } | null {
  const s = sketchOf(ctx, path), pt = new Map(s.points.map((p) => [p.id, p])), es = s.entities.filter((e) => e.type !== 'point' && !e.construction), { o, u, v } = path.frame;
  const near = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6, ends = es.flatMap((e) => (/^(line|arc)$/.test(e.type) ? [[e, e.p1!], [e, e.p2!]] as const : []));
  const [e, id] = ends.find(([q, a]) => !ends.some(([r, b]) => r !== q && near(pt.get(a)!, pt.get(b)!))) ?? [];
  if (!e || !id) return null;
  const a = pt.get(id)!, b = pt.get(id === e.p1 ? e.p2! : e.p1!)!, c = pt.get(e.c ?? ''), way = id === e.p1 ? 1 : -1; // (arcs run counter-clockwise)
  const to = e.type === 'line' ? b : { x: a.x - (a.y - c!.y) * way, y: a.y + (a.x - c!.x) * way }, at = (q: { x: number; y: number }) => add3(add3(o, u, q.x), v, q.y);
  return { from: at(a), to: at(to) };
}

/** The curves of an open path in order from its start, cut into runs at its sharp corners; each with the corner it begins at. */
function runsOf(ctx: Ctx, path: SketchOut): Array<{ ids: string[]; from: P }> | null {
  const s = sketchOf(ctx, path), pt = new Map(s.points.map((p) => [p.id, p])), left = s.entities.filter((e) => e.type !== 'point' && !e.construction), near = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
  if (!left.length || left.some((e) => !/^(line|arc)$/.test(e.type))) return null;
  const begin = left.flatMap((e) => [e.p1!, e.p2!].map((id) => ({ e, p: pt.get(id)! }))).find(({ e, p }) => !left.some((q) => q !== e && [q.p1!, q.p2!].some((id) => near(pt.get(id)!, p))));
  if (!begin) return null;
  const runs: Array<{ ids: string[]; from: P }> = [];
  let at = begin.p, was: [number, number] | null = null;
  while (left.length) {
    const i = left.findIndex((e) => near(pt.get(e.p1!)!, at) || near(pt.get(e.p2!)!, at));
    if (i < 0) return null;
    const [e] = left.splice(i, 1), way = near(pt.get(e.p1!)!, at) ? 1 : -1, b = pt.get(way > 0 ? e.p2! : e.p1!)!, c = pt.get(e.c ?? '');
    const dir = (q: P): [number, number] => { const v = e.type === 'line' ? [b.x - at.x, b.y - at.y] : [-(q.y - c!.y) * way, (q.x - c!.x) * way], l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
    const d = dir(at);
    if (!was || Math.abs(was[0] * d[1] - was[1] * d[0]) > 1e-6 || was[0] * d[0] + was[1] * d[1] < 0) runs.push({ ids: [], from: at });
    runs.at(-1)!.ids.push(e.id);
    was = dir(b); at = b;
  }
  return runs;
}

/** A round bar along a path with sharp corners that FreeCAD rounds with a ball: a sweep for each run, and a ball at each corner. */
export function roundCorners(ctx: Ctx, path: SketchOut, section: SketchOut, head: { name?: string; op: string }, make: () => SketchOut | null): boolean {
  const c = sketchOf(ctx, section) as unknown as { points: P[]; entities: E[]; constraints: Array<Record<string, unknown>> }, ring = c.entities.filter((e) => e.type !== 'point' && !e.construction), runs = runsOf(ctx, path), start = startOf(ctx, path);
  if (ring.length !== 1 || ring[0].type !== 'circle' || !runs || runs.length < 2 || !start) return false;
  const m = c.points.find((p) => p.id === ring[0].c)!, f = section.frame, mid = add3(add3(f.o, f.u, m.x), f.v, m.y), r = ring[0].r!, size = c.constraints.find((k) => /^(radius|diameter)$/.test(k.type as string));
  if (Math.hypot(...add3(mid, start.from, -1)) > NEAR) return false;
  const only = (p: SketchOut, ids: string[]) => { for (const e of sketchOf(ctx, p).entities) if (e.type !== 'point' && !ids.includes(e.id)) e.construction = true; };
  const more = head.op === 'cut' ? 'cut' : 'add', name = (t: string) => (head.name ? { name: `${head.name} ${t}` } : {});
  const paths = runs.map((_, i) => (i ? make() : path));
  if (paths.some((p) => !p)) return false;
  runs.forEach((run, i) => only(paths[i]!, run.ids));
  ctx.features.push({ type: 'sweep', id: ctx.nextId(), ...head, sketch: section.sketchId, path: { kind: 'sketch', id: path.sketchId } });
  runs.slice(1).forEach((run, i) => {
    const p = paths[i + 1]!, s = sketchOf(ctx, p), pt = new Map(s.points.map((q) => [q.id, q])), es = s.entities.filter((e) => run.ids.includes(e.id));
    // the kernel begins a path at the free end of its first curve that has one
    const free = es.flatMap((e) => [e.p1!, e.p2!].map((id) => ({ e, q: pt.get(id)! }))).find(({ e, q }) => !es.some((x) => x !== e && [x.p1!, x.p2!].some((id) => Math.hypot(pt.get(id)!.x - q.x, pt.get(id)!.y - q.y) < 1e-6)));
    const plane = ctx.nextId(), ball = ctx.nextId(), turn = ctx.nextId(), bar = ctx.nextId(), on = { kind: 'feature', id: plane }, O = { id: 'O', x: 0, y: 0, fixed: true };
    const atEnd = Math.hypot(free!.q.x - run.from.x, free!.q.y - run.from.y) > 1e-6;
    const dim = (kind: 'radius' | 'diameter', refs: string[]) => ({ id: 'k1', type: kind, refs, value: kind === 'radius' ? r : 2 * r, ...(size?.expr !== undefined && size.type === kind ? { expr: size.expr } : {}) });
    ctx.features.push({ type: 'plane', id: plane, mode: 'normal', path: p.sketchId, ...(atEnd ? { atEnd: true } : {}) });
    ctx.features.push({ type: 'sketch', id: ball, ...name(`corner ${i + 1}`), plane: on, points: [O, { id: 'a', x: 0, y: -r }, { id: 'b', x: 0, y: r }], entities: [{ type: 'arc', id: 'e1', c: 'O', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'a', p2: 'b' }], constraints: [{ id: 'k2', type: 'vertical', refs: ['e2'] }, dim((size?.type as 'radius') ?? 'radius', ['e1'])] });
    ctx.features.push({ type: 'revolve', id: turn, ...name(`corner ${i + 1}`), op: more, sketch: ball, axis: 'e2', angle: 360 });
    const ringId = ctx.nextId();
    ctx.features.push({ type: 'sketch', id: ringId, ...name(`section ${i + 2}`), plane: on, points: [{ ...O }], entities: [{ type: 'circle', id: 'e1', c: 'O', r }], constraints: [dim((size?.type as 'radius') ?? 'radius', ['e1'])] });
    ctx.features.push({ type: 'sweep', id: bar, ...name(`${i + 2}`), op: more, sketch: ringId, path: { kind: 'sketch', id: p.sketchId } });
  });
  return true;
}
