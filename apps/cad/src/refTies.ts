// A redrawn sketch leaves a later feature's face or edge with several possible successors (or one the kernel will not
// follow by itself): the reference check lists them in `tied`, and the user chooses.

export interface Tie { feature: string; ref: unknown; options: TieOption[] }
export interface TieOption { id?: string; faces?: string[]; text?: string }

export function tiesOf(warnings: ReadonlyArray<{ code: string; feature?: string; ref?: unknown; tied?: unknown }>): Tie[] {
  return warnings.flatMap((w) => (w.code === 'referenceLost' && w.feature && Array.isArray(w.tied) && w.tied.length
    ? [{ feature: w.feature, ref: w.ref, options: w.tied as TieOption[] }] : []));
}

const sameFaces = (a: unknown, b: string[]): boolean => Array.isArray(a) && a.length === b.length && b.every((x) => a.includes(x));

/** `value` with every use of `ref` (a face or curve id, or an edge pick `{faces, at}`) replaced by `to`. */
function swap(value: unknown, ref: unknown, to: TieOption): unknown {
  if (typeof value === 'string') return value === ref && to.id ? to.id : value;
  if (Array.isArray(value)) return value.map((x) => swap(x, ref, to));
  if (!value || typeof value !== 'object') return value;
  const o = value as Record<string, unknown>;
  const edge = ref as { faces?: string[]; at?: number[] } | null;
  if (to.faces && edge?.faces && sameFaces(o.faces, edge.faces) && JSON.stringify(o.at) === JSON.stringify(edge.at)) return { ...o, faces: to.faces };
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'id' || k === 'type' ? v : swap(v, ref, to)]));
}

/** The `replace` ops that apply the chosen option of each tie (`picks[i]` indexes `ties[i].options`; null keeps the old reference). */
export function tieOps(doc: { features: ReadonlyArray<{ id?: string }> }, ties: Tie[], picks: ReadonlyArray<number | null>) {
  const changed = new Map<string, unknown>();
  ties.forEach((tie, i) => {
    const pick = picks[i];
    const was = changed.get(tie.feature) ?? doc.features.find((f) => f.id === tie.feature);
    if (pick === null || pick === undefined || !was || !tie.options[pick]) return;
    changed.set(tie.feature, swap(was, tie.ref, tie.options[pick]));
  });
  return [...changed].map(([id, feature]) => ({ op: 'replace' as const, id, feature: feature as Record<string, unknown> }));
}
