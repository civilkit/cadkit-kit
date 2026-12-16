/**
 * What a reference listed on a feature card lights in the 3D view while the pointer, the keyboard focus or a tap is on it.
 * A reference is a face / edge / vertex / body name (the viewport's own hover takes those), the id of a feature (a sketch, a path, a seed:
 * the feature's whole result is tinted), or an edge reference `{faces, at}` (the edge between those two faces).
 * A reference that names something that is not there is `broken`: its chip says so and nothing is lit.
 */
import { vertexName } from '@kit/store';
import { refEdgeKey } from './roundChain';

export type RefLight = { kind: 'name'; name: string } | { kind: 'feature'; id: string } | { kind: 'none'; broken: boolean };

export interface RefWorld {
  /** Whether a face / edge / vertex / body name is on screen (`Viewport.canHighlight`). */
  canHighlight(name: string): boolean;
  /** The ids of the features of the document. */
  featureIds: ReadonlySet<string>;
  /** The edges of the body on screen (`Controller.shownEdges`). */
  edges: Array<{ key?: string; faces?: string[]; mid?: number[] }>;
}

const FEATURE_ID = /^[A-Za-z]+\d+$/;
/** Looks like a name of something of the model (a face or edge `F3.top`, a vertex, a body `@body:..`): one that is not on screen is broken. */
const NAME_LIKE = /^(@body:|v:)|\./;

export function refLight(item: unknown, w: RefWorld): RefLight {
  if (typeof item === 'string') {
    if (!item) return { kind: 'none', broken: false };
    if (w.canHighlight(item)) return { kind: 'name', name: item };
    if (w.featureIds.has(item)) return { kind: 'feature', id: item };
    return { kind: 'none', broken: NAME_LIKE.test(item) || FEATURE_ID.test(item) };
  }
  // a corner picked by position: the vertex there
  if (Array.isArray(item) && item.length === 3 && item.every((x) => typeof x === 'number')) {
    const name = vertexName(item as number[]);
    return w.canHighlight(name) ? { kind: 'name', name } : { kind: 'none', broken: true };
  }
  if (item && typeof item === 'object') {
    // a body reference of Combine, Move, Scale: a named body, the face that tells which body, a feature, a surface (a lump has nothing of its own to light)
    const r = item as Record<string, unknown>;
    for (const k of ['body', 'face', 'feature', 'surface'] as const) {
      if (typeof r[k] === 'string') return refLight(r[k], w);
    }
    if (typeof r.lump === 'number') return { kind: 'none', broken: false };
    const key = refEdgeKey(item, w.edges as never);
    return key ? { kind: 'name', name: key } : { kind: 'none', broken: true };
  }
  return { kind: 'none', broken: false };
}

/** The world polylines of the edges these references stand for, read on the edges of `w` (the body before the feature); null when any of them has none. */
export function edgePolylines(items: unknown[], w: RefWorld): number[][][] | null {
  const out: number[][][] = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') return null;
    const key = refEdgeKey(it, w.edges as never);
    const e = key ? (w.edges as Array<{ key?: string; pts?: number[][] }>).find((x) => x.key === key) : undefined;
    if (!e?.pts || e.pts.length < 2) return null;
    out.push(e.pts);
  }
  return out.length ? out : null;
}
