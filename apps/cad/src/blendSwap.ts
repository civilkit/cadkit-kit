// Turn a fillet into a chamfer in the history, or back: the same edges, the radius as an equal distance, the same id, so
// later features still find the new faces (both name them B0, B1, ... in pick order).

export interface BlendSwap { feature: Record<string, unknown>; /** settings of the old feature the new one has no place for */ dropped: string[] }

/** The dropped settings that have words of their own (`app.tree.swap.<key>`); any other shows its field name. */
export const SWAP_WORDS: ReadonlySet<string> = new Set(['variableRadius', 'radii', 'points', 'radiusLaw', 'setback', 'chamferShape', 'distance2', 'angle', 'flip', 'perEdge', 'profile', 'rho', 'shape', 'cornerStyle']);

const KEPT = ['type', 'id', 'name', 'edges', 'startOffset', 'endOffset', 'propagate', 'suppressed'];
/** Not settings: what the type is, or the size that carries over. */
const SILENT = ['filletType', 'chamferType', 'radius', 'distance'];

/** Null when the feature has no counterpart: not a blend, a vertex chamfer (it cuts a corner, not edges), a full round (faces, not edges), or no size. */
export function swapBlend(f: Record<string, unknown> | undefined): BlendSwap | null {
  if (!f || (f.type !== 'fillet' && f.type !== 'chamfer') || f.chamferType === 'vertex' || f.filletType === 'fullRound') return null;
  const toChamfer = f.type === 'fillet';
  const picks = (Array.isArray(f.edges) ? f.edges : []) as Array<Record<string, unknown>>;
  const size = (toChamfer ? f.radius ?? (f.radii as unknown[] | undefined)?.[0] ?? picks[0]?.radius : f.distance) as unknown;
  if (size === undefined || !picks.length) return null;
  const dropped = Object.keys(f).filter((k) => !KEPT.includes(k) && !SILENT.includes(k) && f[k] !== undefined && f[k] !== false);
  if (f.filletType === 'variable') dropped.unshift('variableRadius');
  if (f.chamferType === 'angleDistance' || f.chamferType === 'distanceDistance') dropped.unshift('chamferShape');
  if (picks.some((p) => Object.keys(p).some((k) => k !== 'faces' && k !== 'at'))) dropped.push('perEdge');
  const feature: Record<string, unknown> = { type: toChamfer ? 'chamfer' : 'fillet' };
  for (const k of KEPT.slice(1)) if (f[k] !== undefined) feature[k] = f[k];
  feature.edges = picks.map((p) => ({ faces: p.faces, at: p.at }));
  if (toChamfer) Object.assign(feature, { chamferType: 'equal', distance: size });
  else feature.radius = size;
  return { feature, dropped };
}
