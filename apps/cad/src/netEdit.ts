// The control net of a face, as the "Control net" command shows it: the net the kernel answers (`surfaceNet`), drawn as the cage layer's points and
// quads, a point dragged in the view, and the kernel's exact curvature of the moved net (`netCurvature`) drawn on the surface while the pointer moves.
// Pure (no kernel, no DOM): the controller asks the kernel, `useNetEdit` wires the viewport.
import type { CageShape, CageHit } from '@kit/viewport';
import { t } from './i18n';

export type V3 = [number, number, number];
/** The net as the kernel answers `surfaceNet` and takes `netCurvature` (points row by row: point [i, j] is points[i * size[1] + j]). */
export interface NetData {
  face: string;
  kind: string;
  degree: [number, number];
  knots: [number[], number[]];
  size: [number, number];
  points: V3[];
  weights: number[] | null;
  /** control points that are one point (a seam pair, a pole line), as [i, j] groups: they move together */
  ties: Array<Array<[number, number]>>;
  /** false: the net is a fit of the face (it differs from the face by `maxDeviation`) */
  exact: boolean;
  maxDeviation?: number;
}
/** A refused question: the kernel's code and its plain sentences. */
export interface NetRefusal { error: string; detail?: string; hint?: string; cause?: string; action?: string; kind?: string }

/** Samples per side of the picture: coarse while the pointer moves (about 17 x 17), finer once it is let go. */
export const DRAG_GRID: [number, number] = [17, 17];
export const REST_GRID: [number, number] = [33, 33];

export const isRefusal = (r: unknown): r is NetRefusal => !!r && typeof r === 'object' && typeof (r as NetRefusal).error === 'string';

/** The net from a `surfaceNet` answer (null when the answer is not a net). */
export function readNet(r: unknown): NetData | null {
  const o = r as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || isRefusal(o)) return null;
  const size = o.size as [number, number] | undefined, pts = o.points as V3[] | undefined, deg = o.degree as [number, number] | undefined, kn = o.knots as [number[], number[]] | undefined;
  if (!Array.isArray(size) || size.length !== 2 || !Array.isArray(pts) || pts.length !== size[0] * size[1] || !Array.isArray(deg) || !Array.isArray(kn)) return null;
  return {
    face: String(o.face ?? ''), kind: String(o.kind ?? ''), degree: [deg[0], deg[1]], knots: [kn[0].slice(), kn[1].slice()], size: [size[0], size[1]],
    points: pts.map((p) => [p[0], p[1], p[2]] as V3), weights: Array.isArray(o.weights) ? (o.weights as number[]).slice() : null,
    ties: Array.isArray(o.ties) ? (o.ties as Array<Array<[number, number]>>).filter((g) => Array.isArray(g)) : [],
    exact: o.exact !== false, ...(typeof o.maxDeviation === 'number' ? { maxDeviation: o.maxDeviation } : {}),
  };
}

/** The net as the cage layer draws it: its points and one quad per cell, `selected` highlighted. */
export function cageOfNet(net: NetData, selected: number[] = []): CageShape {
  const [nu, nv] = net.size;
  const faces: number[][] = [];
  for (let i = 0; i + 1 < nu; i++) for (let j = 0; j + 1 < nv; j++) faces.push([i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j + 1, i * nv + j + 1]);
  return { points: net.points.map((p) => [p[0], p[1], p[2]] as V3), faces, selected: { points: selected } };
}

/** The net with the points `ids` moved by `delta` (a new net; the first is left as it is). Points that are one point of a ring or a pole move together. */
export function movedNet(net: NetData, ids: number[], delta: V3): NetData {
  const nv = net.size[1];
  const move = new Set(ids);
  for (const group of net.ties) {
    const idx = group.map(([i, j]) => i * nv + j);
    if (idx.some((k) => move.has(k))) for (const k of idx) move.add(k);
  }
  const points = net.points.map((p, k) => (move.has(k) ? [p[0] + delta[0], p[1] + delta[1], p[2] + delta[2]] as V3 : p));
  return { ...net, points };
}

/** The point numbers of the net a pick selects: a point is itself (the cage has no edge or face picks here). */
export const pointsOfHit = (h: CageHit): number[] => (h.kind === 'point' ? [h.index] : []);

/** The words for a refusal of either question: the registry's plain sentence when it has one, else the kernel's own text. */
export function refusalText(r: NetRefusal): string {
  const own = t('net.refused.' + r.error, undefined, '');
  return own || r.cause || r.detail || t('net.refused.other', { code: r.error });
}
