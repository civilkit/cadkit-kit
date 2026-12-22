// What a feature refers to, read the way the session does (kernel 51c7c333). The part embedded in an insertPart has its own F1, F2 ...:
// it is not read, and in a component face name only the insert's "@" suffix and those after it name features of this document.
type Feat = { id?: unknown; type?: unknown; part?: unknown; [k: string]: unknown };

export interface RefContext {
  /** ids of the insertPart features */
  inserts: ReadonlySet<string>;
  /** id of a connector inside an inserted part -> the insertPart ids whose part has it */
  connectors: ReadonlyMap<string, readonly string[]>;
}

export function refContext(features: ReadonlyArray<object>): RefContext {
  const inserts = new Set<string>();
  const connectors = new Map<string, string[]>();
  for (const f of features as readonly Feat[]) {
    if (f.type !== 'insertPart') continue;
    inserts.add(String(f.id));
    for (const c of (f.part as { features?: Feat[] } | undefined)?.features ?? []) {
      if (c?.type === 'connector' && c.suppressed !== true) connectors.set(String(c.id), [...(connectors.get(String(c.id)) ?? []), String(f.id)]);
    }
  }
  return { inserts, connectors };
}

/** The string leaves of a feature that can refer to another, without the keys in `skip` and without an inserted part's own contents.
 *  A connector reference gives the component it belongs to. */
export function refLeaves(f: object, skip: readonly string[], ctx: RefContext): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') { out.push(v); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!v || typeof v !== 'object') return;
    const o = v as { kind?: unknown; id?: unknown; component?: unknown };
    if (o.kind === 'connector' && typeof o.id === 'string') {
      const owners = typeof o.component === 'string' ? [o.component] : ctx.connectors.get(o.id);
      if (owners) { if (owners.length === 1) out.push(owners[0]!); return; }
    }
    Object.values(v).forEach(walk);
  };
  const insert = (f as Feat).type === 'insertPart';
  for (const [k, v] of Object.entries(f)) if (!skip.includes(k) && !(insert && (k === 'part' || k === 'sourcePart' || k === 'source'))) walk(v);
  return out;
}

/** The features a component face, edge or corner name belongs to (`F2.C1@F5.1` → F5, plus what patterned it afterwards), or null when
 *  the name carries no component suffix and reads as in a part. */
export function componentRefs(s: string, ctx: RefContext): string[] | null {
  if (!s.includes('@')) return null;
  let component = false;
  const ids = s.split('|').flatMap((name) => {
    const suffixes = name.split('@').slice(1).map((x) => x.split(/[.~#:]/)[0]!);
    let own = suffixes.length - 1;
    while (own >= 0 && !ctx.inserts.has(suffixes[own]!)) own--;
    if (own < 0) return [];
    component = true;
    return suffixes.slice(own);
  });
  return component ? ids : null;
}
