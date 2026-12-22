// The selection of the Edit SubD mode as plain data and pure updates: what a click on the cage does (replace, or add with Shift), and the
// clean-up after an edit changed the cage (the numbers of points and faces can change, so a stale selection is dropped).
import type { CageEdge, CageHit, CageMode } from '@kit/viewport';
import type { CageSelection } from './edit';

export const EMPTY: CageSelection = { points: [], edges: [], faces: [] };
const sameEdge = (a: CageEdge, b: CageEdge): boolean => (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);
const toggle = <T,>(list: readonly T[], x: T, same: (a: T, b: T) => boolean, additive: boolean): T[] => {
  const has = list.some((y) => same(y, x));
  if (!additive) return has && list.length === 1 ? [] : [x];
  return has ? list.filter((y) => !same(y, x)) : [...list, x];
};
const eq = (a: number, b: number): boolean => a === b;

/** A click on the cage: a plain click picks only that one (a second click on a lone pick clears it), Shift adds or removes it. */
export function pick(sel: CageSelection, hit: CageHit | null, additive: boolean): CageSelection {
  if (!hit) return additive ? sel : EMPTY;
  if (hit.kind === 'point') return { points: toggle(sel.points ?? [], hit.index, eq, additive), edges: additive ? sel.edges ?? [] : [], faces: additive ? sel.faces ?? [] : [] };
  if (hit.kind === 'edge') return { points: additive ? sel.points ?? [] : [], edges: toggle(sel.edges ?? [], hit.edge, sameEdge, additive), faces: additive ? sel.faces ?? [] : [] };
  return { points: additive ? sel.points ?? [] : [], edges: additive ? sel.edges ?? [] : [], faces: toggle(sel.faces ?? [], hit.index, eq, additive) };
}

/** Keep only what still exists in a cage of `points` points and `faces` faces. */
export function prune(sel: CageSelection, points: number, faces: number): CageSelection {
  return {
    points: (sel.points ?? []).filter((i) => i < points),
    edges: (sel.edges ?? []).filter((e) => e[0] < points && e[1] < points),
    faces: (sel.faces ?? []).filter((i) => i < faces),
  };
}

export const count = (sel: CageSelection): number => (sel.points?.length ?? 0) + (sel.edges?.length ?? 0) + (sel.faces?.length ?? 0);
/** The picks of other kinds are dropped when the pick mode changes. */
export const forMode = (sel: CageSelection, mode: CageMode): CageSelection =>
  mode === 'point' ? { ...EMPTY, points: sel.points ?? [] } : mode === 'edge' ? { ...EMPTY, edges: sel.edges ?? [] } : { ...EMPTY, faces: sel.faces ?? [] };

/** The edge loop through `edge` on a cage of point-index `faces`: from each end it carries on across a point where four edges
 *  meet (a regular point) along the edge that shares no face with the one it came by, and stops at any other point or at an
 *  open edge. A loop that closes stops where it started. The picked edge comes first. */
export function edgeLoop(faces: readonly (readonly number[])[], edge: CageEdge): CageEdge[] {
  const key = (a: number, b: number): string => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const edgeFaces = new Map<string, number[]>();
  const nbrs = new Map<number, Set<number>>();
  faces.forEach((f, fi) => f.forEach((a, i) => {
    const b = f[(i + 1) % f.length]!;
    const k = key(a, b);
    edgeFaces.set(k, [...(edgeFaces.get(k) ?? []), fi]);
    for (const [p, q] of [[a, b], [b, a]] as const) { if (!nbrs.has(p)) nbrs.set(p, new Set()); nbrs.get(p)!.add(q); }
  }));
  if (!edgeFaces.has(key(edge[0], edge[1]))) return [];
  const seen = new Set([key(edge[0], edge[1])]);
  const walk = (from: number, at: number): CageEdge[] => {
    const out: CageEdge[] = [];
    for (;;) {
      const around = nbrs.get(at);
      const came = edgeFaces.get(key(from, at)) ?? [];
      if (!around || around.size !== 4 || came.length !== 2) return out;
      const next = [...around].filter((n) => n !== from && !(edgeFaces.get(key(at, n)) ?? []).some((fi) => came.includes(fi)));
      if (next.length !== 1) return out;
      const k = key(at, next[0]!);
      if (seen.has(k)) return out;
      seen.add(k); out.push([at, next[0]!]);
      from = at; at = next[0]!;
    }
  };
  const ahead = walk(edge[0], edge[1]);
  const back = walk(edge[1], edge[0]);
  return [edge, ...ahead, ...back];
}

/** Add the loop through `edge` to the picked edges (a double-click on an edge). */
export function pickLoop(sel: CageSelection, faces: readonly (readonly number[])[], edge: CageEdge): CageSelection {
  const loop = edgeLoop(faces, edge);
  const kept = (sel.edges ?? []).filter((e) => !loop.some((l) => sameEdge(l, e)));
  return { points: [], faces: [], edges: [...kept, ...loop] };
}

/** The edge ring through `edge`: the edge, then in each quad that holds it the edge opposite, and so on both ways: the row of
 *  parallel edges across a band of faces. It stops at a face with more or fewer than four corners or at an open edge, and a ring
 *  that closes stops where it started. The picked edge comes first. */
export function edgeRing(faces: readonly (readonly number[])[], edge: CageEdge): CageEdge[] {
  const key = (a: number, b: number): string => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const edgeFaces = new Map<string, number[]>();
  faces.forEach((f, fi) => f.forEach((a, i) => { const k = key(a, f[(i + 1) % f.length]!); edgeFaces.set(k, [...(edgeFaces.get(k) ?? []), fi]); }));
  if (!edgeFaces.has(key(edge[0], edge[1]))) return [];
  const seen = new Set([key(edge[0], edge[1])]);
  const walk = (start: CageEdge, first: number): CageEdge[] => {
    const out: CageEdge[] = [];
    let cur = start, fi: number | undefined = first;
    while (fi !== undefined) {
      const f = faces[fi]!;
      if (f.length !== 4) break;
      const i = f.findIndex((v, k) => key(v, f[(k + 1) % 4]!) === key(cur[0], cur[1]));
      const opp: CageEdge = [f[(i + 2) % 4]!, f[(i + 3) % 4]!];
      const k = key(opp[0], opp[1]);
      if (seen.has(k)) break;
      seen.add(k); out.push(opp);
      cur = opp;
      fi = (edgeFaces.get(k) ?? []).find((g) => g !== fi);
    }
    return out;
  };
  const adj = edgeFaces.get(key(edge[0], edge[1]))!;
  const ahead = walk(edge, adj[0]!);
  const back = adj.length > 1 ? walk(edge, adj[1]!) : [];
  return [edge, ...ahead, ...back];
}

/** Grow the picked edges: each becomes its loop or its ring (the union, the picked ones first). */
export function growEdges(sel: CageSelection, faces: readonly (readonly number[])[], kind: 'loop' | 'ring'): CageSelection {
  const seen = new Set<string>(), out: CageEdge[] = [];
  for (const e of sel.edges ?? []) for (const g of kind === 'loop' ? edgeLoop(faces, e) : edgeRing(faces, e)) {
    const k = g[0] < g[1] ? `${g[0]}_${g[1]}` : `${g[1]}_${g[0]}`;
    if (!seen.has(k)) { seen.add(k); out.push(g); }
  }
  return { points: [], faces: [], edges: out };
}

/** A box over the cage: what it picked replaces the selection, or with `additive` (Shift) is added to it; one kind only (the pick mode's). */
export function boxPicked(sel: CageSelection, picked: { points: number[]; edges: CageEdge[]; faces: number[] }, additive: boolean): CageSelection {
  if (!additive) return { points: picked.points, edges: picked.edges, faces: picked.faces };
  const edges = [...(sel.edges ?? [])];
  for (const e of picked.edges) if (!edges.some((o) => sameEdge(o, e))) edges.push(e);
  return { points: [...new Set([...(sel.points ?? []), ...picked.points])], edges, faces: [...new Set([...(sel.faces ?? []), ...picked.faces])] };
}
