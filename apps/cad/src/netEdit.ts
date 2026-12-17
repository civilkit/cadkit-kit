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
  /** 'freeform': the net the Freeform feature would rebuild the face as (`freeformNet`), so a moved point can become a Freeform edit; absent: the face's own net (`surfaceNet`) */
  freeform?: FreeformSettings;
  /** the face's own net is shown because the kernel refused the Freeform net: why (for the card) */
  freeformRefusal?: NetRefusal;
}
/** The four numbers that make a Freeform net: degree and spans each way (the feature's own defaults are 3, 3, 2, 2). */
export interface FreeformSettings { degreeU: number; degreeV: number; spansU: number; spansV: number }
export const FREEFORM_DEFAULTS: FreeformSettings = { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 };
/** The most the kernel takes: spans up to 50, degree up to 25 (`rebuildTooFine` above that, before any work). */
export const FREEFORM_LIMITS = { degree: 25, spans: 50 };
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

/** The net from a `freeformNet` answer: the same shape as `surfaceNet`'s, marked with the settings it was asked with; no ties, exact (the kernel proved it to 1e-6 mm). */
export function readFreeformNet(r: unknown, settings: FreeformSettings): NetData | null {
  const net = readNet(r);
  return net ? { ...net, ties: [], exact: true, freeform: { ...settings } } : null;
}

/** A point of the outer ring of the net: the Freeform feature never moves these (the face keeps its edge), so a drag leaves them out. */
export const isRingPoint = (net: NetData, k: number): boolean => {
  const nv = net.size[1], i = Math.floor(k / nv), j = k % nv;
  return i === 0 || j === 0 || i === net.size[0] - 1 || j === nv - 1;
};

/** The Freeform edits that turn the net `from` (as asked) into `to` (as dragged): one entry per distinct offset, the points as [i, j] (0 up), the offsets in the world frame.
 *  Ring points and moves below 1e-9 mm are left out. */
export function freeformEdits(from: NetData, to: NetData): Array<{ points: Array<[number, number]>; dx: number; dy: number; dz: number }> {
  const nv = from.size[1];
  const by = new Map<string, { points: Array<[number, number]>; dx: number; dy: number; dz: number }>();
  from.points.forEach((p, k) => {
    const q = to.points[k];
    if (!q || isRingPoint(from, k)) return;
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]].map((x) => Math.round(x * 1e6) / 1e6);
    if (Math.hypot(d[0], d[1], d[2]) < 1e-9) return;
    const key = d.join('|');
    const e = by.get(key) ?? { points: [], dx: d[0], dy: d[1], dz: d[2] };
    e.points.push([Math.floor(k / nv), k % nv]);
    by.set(key, e);
  });
  return [...by.values()];
}
/** The op that adds the Freeform feature a dragged net stands for (null when no point moved or the net is not a Freeform net). */
export function keepAsFreeformOps(from: NetData, to: NetData): Array<{ op: 'add'; feature: Record<string, unknown> }> | null {
  if (!from.freeform) return null;
  const edits = freeformEdits(from, to);
  if (!edits.length) return null;
  return [{ op: 'add', feature: { type: 'freeform', faces: [from.face], ...from.freeform, edits } }];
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
  const move = new Set(net.freeform ? ids.filter((k) => !isRingPoint(net, k)) : ids);
  for (const group of net.ties) {
    const idx = group.map(([i, j]) => i * nv + j);
    if (idx.some((k) => move.has(k))) for (const k of idx) move.add(k);
  }
  const points = net.points.map((p, k) => (move.has(k) ? [p[0] + delta[0], p[1] + delta[1], p[2] + delta[2]] as V3 : p));
  return { ...net, points };
}

/** The point numbers of the net a pick selects: a point is itself (the cage has no edge or face picks here). */
export const pointsOfHit = (h: CageHit): number[] => (h.kind === 'point' ? [h.index] : []);

/** Why the Freeform net is not shown (a clause that ends a sentence), from the refusal's code, else the kernel's own cause. */
export const whyText = (r: NetRefusal): string => t('net.why.' + r.error, undefined, '') || r.cause || r.detail || r.error;

/** The words for a refusal of either question: the registry's plain sentence when it has one, else the kernel's own text. */
export function refusalText(r: NetRefusal): string {
  const own = t('net.refused.' + r.error, undefined, '');
  return own || r.cause || r.detail || t('net.refused.other', { code: r.error });
}
