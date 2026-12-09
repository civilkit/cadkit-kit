// What the Display panel's Appearance section applies to: the selected bodies, or the whole part (the default).
// Pure: the host passes the body rows; the writes go through bodies.withLooks, the same data the Bodies tab edits.
import type { BodyLookSpec, BodyRow } from './bodies';

export type Mixed = 'mixed';
export interface AppearanceTarget {
  /** the keys of the bodies the panel writes to (empty: the whole part's default appearance) */
  keys: string[];
  count: number;
  /** the common value of each field across the bodies; 'mixed' when they differ, undefined when none sets it */
  color: string | Mixed | undefined;
  finish: string | Mixed | undefined;
  opacity: number | Mixed | undefined;
  roughness: number | Mixed | undefined;
}

const common = <T,>(vals: Array<T | undefined>): T | Mixed | undefined => {
  const first = vals[0];
  return vals.every((v) => v === first) ? first : 'mixed';
};

/** Distinct bodies of a selection (a body key, one of its faces or edges), in row order; hidden bodies count. */
export function selectedBodies(rows: readonly BodyRow[], selection: readonly string[]): BodyRow[] {
  const sel = new Set<string>();
  for (const name of selection) {
    const r = rows.find((x) => x.key === name || x.faces.includes(name) || x.edges.includes(name));
    if (r) sel.add(r.key);
  }
  return rows.filter((r) => sel.has(r.key));
}

export function appearanceTarget(rows: readonly BodyRow[], selection: readonly string[]): AppearanceTarget {
  const bodies = selectedBodies(rows, selection);
  const looks: BodyLookSpec[] = bodies.map((b) => b.look);
  return {
    keys: bodies.map((b) => b.key), count: bodies.length,
    color: bodies.length ? common(looks.map((l) => l.color)) : undefined,
    finish: bodies.length ? common(looks.map((l) => l.finish)) : undefined,
    opacity: bodies.length ? common(looks.map((l) => l.opacity)) : undefined,
    roughness: bodies.length ? common(looks.map((l) => l.roughness)) : undefined,
  };
}
