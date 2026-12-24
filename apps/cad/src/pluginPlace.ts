// Where a plugin's new parts go, and whether a preview lands on what is already there. Pure functions: no kernel calls.
// A generator with a `place` choice (the Woodwork cabinets: origin / right / left / above a selected cabinet) starts next to the existing
// row when the document already has cabinets, so a preview never lands on them by default; 'origin' stays an explicit choice, and the
// user's last choice is kept for the session. The plugin's own 'auto' (beside what is selected, else the origin) is left to it when
// something of a cabinet is selected.
import type { ParamDef, Values } from '@kit/plugin';
import { pluginDocContext, type PluginDoc } from './pluginDoc';
import type { BodyRow } from './bodies';

type Mesh = Parameters<typeof pluginDocContext>[1];

export interface Box { min: number[]; max: number[] }

/** Whether two boxes overlap in all three axes by more than `tol` (boxes that only touch, like two cabinets side by side, do not). */
export function boxesOverlap(a: Box, b: Box, tol = 0.01): boolean {
  for (let k = 0; k < 3; k++) if (!(a.min[k] < b.max[k] - tol && b.min[k] < a.max[k] - tol)) return false;
  return true;
}
const sameBox = (a: Box, b: Box, tol: number): boolean => [0, 1, 2].every((k) => Math.abs(a.min[k] - b.min[k]) <= tol && Math.abs(a.max[k] - b.max[k]) <= tol);

/**
 * The bodies a preview adds that overlap a body the document already has: the keys of those preview bodies (empty when none).
 * The preview shows the whole scene, so each document body is first matched to one preview body with the same box (one to one: a copy
 * at the very same place is still new); what is left is new. A preview with no more bodies than the document adds nothing and reports nothing.
 */
export function previewOverlaps(doc: ReadonlyArray<{ bbox: Box | null }>, preview: ReadonlyArray<{ key: string; bbox: Box | null }>, tol = 0.01): string[] {
  const old = doc.map((b) => b.bbox).filter((b): b is Box => !!b);
  const shown = preview.filter((b): b is { key: string; bbox: Box } => !!b.bbox);
  if (shown.length <= old.length) return [];
  const left = [...shown];
  for (const o of old) { const i = left.findIndex((p) => sameBox(p.bbox, o, tol)); if (i >= 0) left.splice(i, 1); }
  return left.filter((p) => old.some((o) => boxesOverlap(p.bbox, o, tol))).map((p) => p.key);
}

/** The preview's bodies (by body key) that overlap the document's: `base` is the document as the form opened it, `rows` and `mesh` the preview. */
export function previewOverlapKeys(base: { rows: BodyRow[]; mesh: Mesh } | null, rows: BodyRow[], mesh: Mesh | undefined): string[] {
  if (!base || !mesh) return [];
  const shown = pluginDocContext(rows, mesh, []).bodies.map((b, i) => ({ key: rows[i]!.key, bbox: b.bbox }));
  return previewOverlaps(pluginDocContext(base.rows, base.mesh, []).bodies, shown);
}

// ---- the Place choice ----
const SIDE = ' Side L';
/** The `place` choice of a generator, when it has one that can put the part at the origin or right of a cabinet. */
export function placeParam(params: readonly ParamDef[]): ParamDef | null {
  const d = params.find((x) => x.name === 'place' && x.type === 'enum');
  const vals = (d?.options ?? []).map((o) => o.value);
  return d && vals.includes('origin') && vals.includes('right') ? d : null;
}
/** The cabinets of the document (bodies sharing a prefix before " Side L"), with the box of all their bodies. */
export function cabinets(bodies: PluginDoc['bodies']): Array<{ name: string; side: string; box: Box | null }> {
  const out = bodies.filter((b) => b.name.endsWith(SIDE)).map((b) => ({ name: b.name.slice(0, -SIDE.length), side: b.name, box: null as Box | null }));
  for (const p of bodies) {
    if (!p.bbox) continue;
    const c = cabinetOf(p.name, out);   // "Cabinet 2 Back" is Cabinet 2's, not Cabinet's
    if (!c) continue;
    c.box = c.box ? { min: c.box.min.map((v, k) => Math.min(v, p.bbox!.min[k])), max: c.box.max.map((v, k) => Math.max(v, p.bbox!.max[k])) } : { min: [...p.bbox.min], max: [...p.bbox.max] };
  }
  return out;
}
/** The cabinet a body name belongs to: the longest cabinet name it starts with. */
function cabinetOf<C extends { name: string }>(n: string, cabs: readonly C[]): C | null {
  let best: C | null = null;
  for (const c of cabs) if ((n === c.name || n.startsWith(c.name + ' ')) && (!best || c.name.length > best.name.length)) best = c;
  return best;
}

/** The user's last Place choice per generator, for this session. */
const lastPlace = new Map<string, string | number>();
export const rememberPlace = (generator: string, v: string | number): void => { lastPlace.set(generator, v); };
export const forgetPlaces = (): void => { lastPlace.clear(); };

/** The Place a generator's form starts with: the user's last choice this session, else next to the row (right) when the document has
 *  cabinets. Null: leave the plugin's own default (no Place choice, no cabinets, or a cabinet is selected and the plugin's 'auto' goes by it). */
export function defaultPlace(generator: string, params: readonly ParamDef[], doc: PluginDoc): string | number | null {
  const d = placeParam(params);
  if (!d) return null;
  const cabs = cabinets(doc.bodies);
  const has = (v: string | number) => d.options!.some((o) => o.value === v);
  const last = lastPlace.get(generator);
  if (last !== undefined && has(last)) return last === 'origin' || last === 'auto' || cabs.length ? last : null;
  if (!cabs.length || (has('auto') && doc.selection.some((s) => onCabinet(s, cabs)))) return null;
  return 'right';
}

/** Whether a selection item belongs to a cabinet of the document. */
const onCabinet = (s: PluginDoc['selection'][number], cabs: ReadonlyArray<{ name: string }>): boolean => {
  const n = s.type === 'body' ? s.name : s.body;
  return !!n && !!cabinetOf(n, cabs);
};

/**
 * The document a run sees: unchanged when Place is the origin or 'auto', or something of a cabinet is picked; otherwise the cabinet the part goes
 * next to is picked for the plugin (it places relative to the selection): the last of the row (largest x) for right and above, the first for left.
 */
export function withPlaceAnchor(params: readonly ParamDef[], values: Values, doc: PluginDoc): PluginDoc {
  const place = values.place;
  if (!placeParam(params) || place === undefined || place === 'origin' || place === 'auto') return doc;
  const cabs = cabinets(doc.bodies);
  if (!cabs.length || doc.selection.some((s) => onCabinet(s, cabs))) return doc;
  const x = (c: { box: Box | null }, end: 'min' | 'max') => c.box?.[end][0] ?? 0;
  const pick = place === 'left' ? cabs.reduce((a, c) => (x(c, 'min') < x(a, 'min') ? c : a)) : cabs.reduce((a, c) => (x(c, 'max') >= x(a, 'max') ? c : a));
  return { ...doc, selection: [{ type: 'body', name: pick.side }] };
}
