// Which body each feature belongs to, and the names the bodies get. While a document is read every feature is written as if its body were
// the only one; `sealBodies` then writes the bodies into the features (`newBody`, `target`) when the part holds more than one.
import type { Feat } from './ctx';

export interface BodyPlan {
  /** feature id -> label of the body it builds (`<id>.tool`: the label a combine takes as its tool, `<id>.of`: the one a moveBody copies) */
  bodyOf: Map<string, string>;
  /** label -> the other bodies of the same object: solids that touch but are not one */
  beside: Map<string, string[]>;
  /** feature id -> the solids a `deleteBody` takes away besides the body it names, or all those a `combine` or a cut takes, each by a face (`<id>.to`: the one it puts them to) */
  more: Map<string, Array<{ face: string }>>;
  /** object the document shows -> label of its body */
  shown?: Map<string, string>;
  /** label -> the name the body has in the part */
  names: Map<string, string>;
  /** `<feature id> <label>` -> a face of that body as it is before the feature, for a body that has no name */
  face: Map<string, string>;
  /** feature id -> other ways to write that feature, tried in order when its step does not come out as stored */
  other: Map<string, Feat[]>;
}
const SOLID = new Set(['extrude', 'revolve', 'loft', 'sweep', 'hole', 'sphere']);

/** The bodies the features make, in the order they are first made. */
export function labelsOf(plan: BodyPlan, features: Feat[]): string[] {
  const out = new Set<string>();
  for (const f of features) if (SOLID.has(f.type as string) || f.type === 'importStep' || f.type === 'moveBody') out.add(plan.bodyOf.get(f.id as string) ?? '');
  return [...out];
}

/**
 * Write the bodies into the features. The kernel keeps the name of a body only while there is another body next to it: a body that is worked
 * on alone is written without a name and a target, and a later feature that has to say which body it means names a face of it
 * (`plan.face`). Returned: the features that need such a face and have none yet.
 */
export function sealBodies(plan: BodyPlan, features: Feat[], named = labelsOf(plan, features).length > 1): Array<{ feature: string; label: string }> {
  // (a body read from the file loses its name to a round, a wall ... made on it alone when that feature has a lower number)
  const read = new Set<string>(), alive = new Set<string>(), lost = new Set<string>(), need: Array<{ feature: string; label: string }> = [];
  const labelOf = (f: Feat) => plan.bodyOf.get(f.id as string) ?? '', nameOf = (label: string) => plan.names.get(label) ?? label;
  const works = (f: Feat | undefined) => !!f && (SOLID.has(f.type as string) || /^(lpattern|cpattern|mirror)$/.test(f.type as string));
  const pick = (f: Feat, label: string): Feat => {
    if (!lost.has(label)) return { body: nameOf(label) };
    const face = plan.face.get(`${f.id as string} ${label}`);
    if (!face) need.push({ feature: f.id as string, label });
    return face ? { face } : { body: nameOf(label) };
  };
  const solid = features.filter((f) => f.type !== 'sketch' && f.type !== 'plane');
  // the copies a pattern makes of a whole body are bodies without a name: each is named by a face of it
  const starts = new Set<string>();
  const copies = (label: string, before: number) => solid.slice(0, before).filter((p) => /^[lc]pattern$/.test(p.type as string) && labelOf(p) === label).flatMap((p) => {
    const seed = solid.find((x) => x.type === 'extrude' && starts.has(x.id as string) && ((p.seeds as string[] | undefined) ?? []).includes(x.id as string)), n = Number(p.count) * Number(p.count2 ?? 1);
    return seed && n < 200 ? Array.from({ length: n - 1 }, (_, k) => ({ face: `${seed.id as string}.C0@${p.id as string}.${k + 1}` })) : [];
  });
  solid.forEach((f, i) => {
    const t = f.type as string, label = labelOf(f), alone = !alive.size || (alive.size === 1 && alive.has(label));
    if (t === 'importStep') {
      const next = solid[i + 1], bare = !named || (alone && works(next) && labelOf(next) === label);
      if (bare) delete f.body; else f.body = nameOf(label);
      if (bare && named) lost.add(label); else lost.delete(label);
      alive.add(label); read.add(label);
      return;
    }
    if (t === 'deleteBody') { f.bodies = [...(f.probe ? [] : [pick(f, label)]), ...(plan.more?.get(f.id as string) ?? [])]; alive.delete(label); lost.delete(label); read.delete(label); return; }
    if (t === 'moveBody') { f.bodies = [pick(f, plan.bodyOf.get(`${f.id as string}.of`) ?? '')]; f.body = nameOf(label); alive.add(label); lost.delete(label); return; }
    if (t === 'combine') {
      const T = plan.bodyOf.get(`${f.id as string}.tool`) ?? '';
      f.target = plan.more?.get(`${f.id as string}.to`)?.[0] ?? pick(f, label); f.tools = plan.more?.get(f.id as string) ?? [pick(f, T), ...copies(T, i), ...(plan.beside.get(T) ?? []).filter((l) => alive.has(l)).map((l) => pick(f, l))]; f.body = nameOf(label);
      for (const l of [T, ...(plan.beside.get(T) ?? [])]) alive.delete(l); lost.delete(label);
      return;
    }
    if (!SOLID.has(t)) { if (alone && named && (works(f) || read.has(label))) lost.add(label); return; }
    const start = !alive.has(label) && f.op !== 'cut' && f.op !== 'intersect' && t !== 'hole';
    delete f.body; delete f.target;
    if (f.op === 'newBody') f.op = 'add';
    if (!named) return;
    if (start) {
      starts.add(f.id as string);
      const next = solid[i + 1], bare = !alive.size && works(next) && labelOf(next) === label;
      if (bare) lost.add(label); else { f.op = 'newBody'; f.body = nameOf(label); lost.delete(label); }
      alive.add(label);
    } else if (plan.more?.get(f.id as string)?.length) { f.target = plan.more.get(f.id as string); if (alone) lost.add(label); }
    else if (alone) lost.add(label);
    else f.target = pick(f, label);
  });
  return need;
}

/** The features `ids` stand on: every feature they name, and what those name in turn, in the order of the part. */
export function closure(features: Feat[], ids: Iterable<string>): Feat[] {
  const byId = new Map(features.map((f) => [f.id as string, f])), want = new Set<string>(), todo = [...ids];
  while (todo.length) {
    const id = todo.pop()!, f = byId.get(id);
    if (!f || want.has(id)) continue;
    want.add(id);
    for (const m of JSON.stringify(f).matchAll(/\bF\d+\b/g)) if (byId.has(m[0])) todo.push(m[0]);
  }
  return features.filter((f) => want.has(f.id as string));
}

/** The steps with the bodies in an order where a sketch comes after the body whose face it stands on; bodies that are put together stay together. */
export function ordered<S extends { fc: string; body?: string; features: string[] }>(plan: BodyPlan, features: Feat[], steps: S[], stands: Array<{ sketch: string; obj: string }>): S[] {
  const into = new Map(features.filter((f) => f.type === 'combine').map((f) => [plan.bodyOf.get(`${f.id as string}.tool`)!, plan.bodyOf.get(f.id as string)!]));
  const root = (s: S) => { let l = s.body ?? ''; for (let i = 0; i < 200 && into.has(l); i++) l = into.get(l)!; return l; };
  const groups = new Map<string, S[]>(), groupOf = new Map<string, string>(), byId = new Map(features.map((f) => [f.id as string, f]));
  for (const s of steps) { const g = root(s); groups.set(g, [...(groups.get(g) ?? []), s]); for (const id of s.features) groupOf.set(id, g); }
  if (groups.size < 2) return steps;
  const place = new Map(steps.map((s, i) => [s, i])), needs = new Map<string, Set<string>>(), wants = new Map<string, Set<string>>();
  for (const [g, list] of groups) {
    const names = list.flatMap((s) => s.features).flatMap((id) => [...JSON.stringify(byId.get(id) ?? '').matchAll(/\bF\d+\b/g)].map((m) => groupOf.get(m[0])));
    needs.set(g, new Set(names.filter((q): q is string => q !== undefined && q !== g)));
    const own = new Set(list.flatMap((s) => s.features)), on = stands.filter((q) => own.has(q.sketch)).map((q) => steps.filter((s) => s.fc === q.obj)).filter((l) => l.length && !l.some((s) => root(s) === g));
    wants.set(g, new Set(on.map((l) => root(l[0]))));
  }
  const out: string[] = [], seen = new Set<string>();
  const visit = (g: string) => { if (seen.has(g)) return; seen.add(g); for (const q of [...needs.get(g)!, ...wants.get(g)!]) visit(q); out.push(g); };
  for (const g of groups.keys()) visit(g);
  if (out.some((g, i) => [...needs.get(g)!].some((q) => out.indexOf(q) > i))) return steps; // each stands on the other
  if (out.every((g, i) => g === [...groups.keys()][i])) return steps;
  return out.flatMap((g) => groups.get(g)!.sort((p, q) => place.get(p)! - place.get(q)!));
}
