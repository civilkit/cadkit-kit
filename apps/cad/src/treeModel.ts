// What the feature tree lists, as plain data (no DOM): the feature rows and the fixed reference rows above them. main.tsx renders these with FeatureTree,
// and tests read them to say what the user sees, without a browser.
import { planeName, planeTag, viewPlaneIds } from './planeNames';
import type { FeatureRow, RefRow } from '@kit/ui';
import { t } from './i18n';
import { isPointSketch, featureLabel } from './featureCreators';
import { readCosmeticKnurls } from './knurl';
import { patternedBy, threadParents } from './patternThreads';

/** The ids a feature refers to by name in its fields (sketches, paths, sections ...): the tree tucks the sketches among them under it. */
export const usedSketches = (f: unknown): string[] => {
  const out: string[] = [];
  for (const v of Object.values(f as Record<string, unknown>)) {
    for (const x of Array.isArray(v) ? v : [v]) {
      const id = typeof x === 'string' ? x : x && typeof x === 'object' ? (x as { id?: unknown }).id : undefined;   // a path is {kind:'sketch', id}
      if (typeof id === 'string' && /^[A-Za-z]+\d*$/.test(id)) out.push(id);
    }
  }
  return out;
};

/** The families an importer makes: a feature is a hidden plane, the sketch on it, an extrude of that sketch and (for a part added to a body) the combine that merges the helper body.
 *  Read from the structure alone (no key in the file): a hidden plane that only one sketch stands on goes under that sketch, the sketch is already tucked under the feature
 *  that uses it, and a helper extrude (its body is named `__tool...`) goes under the combine that merges it. `roots` are the rows that start folded. */
export function familyNesting(wire: Array<Record<string, unknown>>): { under: Record<string, string>; roots: Set<string> } {
  const under: Record<string, string> = {}, roots = new Set<string>();
  const byId = new Map(wire.map((f) => [String(f.id), f]));
  const planeUses = new Map<string, string[]>();   // plane id -> the features that name it
  const ownerOfSketch = new Map<string, string>();   // sketch id -> first later feature using it (as the tree does)
  for (const f of wire) {
    const id = String(f.id);
    for (const u of usedSketches(f)) {
      if (u === id) continue;   // a feature's own id is among its string fields
      const t0 = byId.get(u)?.type;
      if (t0 === 'plane') planeUses.set(u, [...(planeUses.get(u) ?? []), id]);
      else if ((t0 === 'sketch' || t0 === 'sketch3d') && !ownerOfSketch.has(u)) ownerOfSketch.set(u, id);
    }
  }
  const rootOf = (id: string): string => { let o = id; for (let g = 0; g < 8; g++) { const n = under[o] ?? ownerOfSketch.get(o); if (!n) break; o = n; } return o; };
  const toolOwner = new Map<string, string>();   // helper body -> the combine that merges it
  for (const f of wire) if (f.type === 'combine' && Array.isArray(f.tools)) for (const x of f.tools as Array<{ body?: unknown }>) if (typeof x?.body === 'string' && x.body.startsWith('__tool') && !toolOwner.has(x.body)) toolOwner.set(x.body, String(f.id));
  for (const f of wire) {
    const id = String(f.id);
    if (f.type === 'extrude' && typeof f.body === 'string' && toolOwner.has(f.body)) { under[id] = toolOwner.get(f.body)!; }
    if (f.type === 'plane' && f.visible === false) {
      const users = planeUses.get(id) ?? [];
      if (users.length === 1 && byId.get(users[0]!)?.type === 'sketch' && ownerOfSketch.has(users[0]!)) under[id] = users[0]!;
    }
  }
  for (const id of Object.keys(under)) roots.add(rootOf(id));
  return { under, roots };
}

type Doc = { name?: string; material?: string; features: Array<{ id: string; type: string; name?: string }> };

/** One row per feature of the document, in order. `notes` (feature id -> text) adds a note to a row that has none (a SubD feature's conversion report). */
export function featureRows(doc: Doc, notes?: Record<string, string>): FeatureRow[] {
  const wire = doc.features as unknown as Array<Record<string, unknown>>;
  const threadUnder = threadParents(wire);
  const patterned = patternedBy(wire);
  const fam = familyNesting(wire);
  return doc.features.map((f) => ({
    id: f.id, type: f.type,
    name: f.type === 'plane' || f.type === 'sketch' ? featureLabel(doc as never, f as never) : f.name,
    op: f.type === 'sketch' && isPointSketch(f as never) ? 'point' : (f as { op?: string }).op,
    suppressed: (f as { suppressed?: boolean }).suppressed,
    uses: usedSketches(f), under: threadUnder[f.id] ?? fam.under[f.id], ...(fam.roots.has(f.id) ? { foldedAtStart: true } : {}), group: (f as { group?: string }).group,
    note: patterned[f.id] ? t('tree.patternedBy', { id: patterned[f.id].join(', ') }) : notes?.[f.id],
  }));
}

/** The fixed rows above the features: material, the three planes, the origin. `swatch` is the part's colour. */
export function refRows(doc: Doc, swatch?: string): RefRow[] {
  return [
    { id: 'material', label: t('app.ref.material', { name: doc.material ?? t('app.ref.noMaterial') }), icon: 'ref-material', swatch, editable: true, editLabel: t('material.edit') },
    ...viewPlaneIds().map((id) => ({ id, label: planeName(id), icon: 'feature-plane', tag: planeTag(id), choosable: true })),
    { id: 'origin', label: t('app.ref.origin'), icon: 'ref-origin', choosable: true },
  ];
}

/** A cosmetic knurl is a record in the document, not a feature, so the history cannot list it: it gets a row of its own below the reference rows.
 *  The row is editable (click, Enter or the pencil) and opens the Knurl wizard on that record; its id is `knurl:<index into cosmeticKnurls>`. */
export function treeKnurlRows(doc: unknown): RefRow[] {
  return readCosmeticKnurls((doc as Record<string, unknown> | null)?.cosmeticKnurls)
    .map((k, i) => ({ id: 'knurl:' + i, label: t('knurl.cosmeticRow', { n: i + 1, count: k.count }), icon: 'add-knurl', editable: true, editLabel: t('knurl.rowEdit') }));
}
