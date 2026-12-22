// Pure rules of Thicken. The kernel thickens one surface per feature, so a panel that lists several surfaces keeps one Thicken per surface,
// all with the same options; the start thickness is about 1 mm (less on a small part) and smaller ones are tried when it does not build.
import type { EditOp } from '@ck/session';
import { isSurfaceFeature, type Feat } from './sketchKinds';
import { opsFromDraftFor } from './pressPullDraft';
import { featureMemory, recallFor, type FeatureMemory } from './featureMemory';
import { niceSize, type Box } from './edgeRefs';
import { suggestedThickness } from './editorFixes';

type Wire = Record<string, unknown>;

export function thickenStart(box: Box | null | undefined, mem: FeatureMemory = featureMemory): number {
  const last = recallFor('thicken', mem).thickness;
  return typeof last === 'number' && last > 0 ? last : Math.min(1, niceSize(box ?? null, 0.1));
}
/** The thicknesses tried in turn for a new Thicken when the kernel names no limit: the start, then halves of it. */
export const thickenLadder = (start: number): number[] => [1, 2, 4, 8].map((k) => +(start / k).toFixed(6));

/** The largest wall the kernel says fits (mm) and the face that limits it. */
export interface ThickenLimit { max: number; face: string | null }
/** `errors` as the session gives them: `[featureId, {code, params}]`. */
export interface ThickenTry { ok: boolean; errors?: unknown[] }
export function thickenLimitOf(errors: ThickenTry['errors']): ThickenLimit | null {
  for (const row of errors ?? []) {
    const e = (Array.isArray(row) ? row[1] : row) as Record<string, unknown> | undefined;
    const p = (e?.params ?? e ?? {}) as Record<string, unknown>;
    if (typeof p.maxThickness === 'number' && p.maxThickness > 0) return { max: p.maxThickness, face: typeof p.face === 'string' ? p.face : null };
  }
  return null;
}
/** A thickness for a new Thicken: `start`; refused with a limit, the limit rounded down; else halved until it builds. `value` is null when none builds. */
export async function findThickness(probe: (thickness: number) => Promise<ThickenTry>, start: number): Promise<{ value: number | null; limit: ThickenLimit | null }> {
  const first = await probe(start);
  if (first.ok) return { value: start, limit: null };
  const limit = thickenLimitOf(first.errors);
  const under = limit ? suggestedThickness(limit.max) : null;
  for (const v of [...(under !== null && under < start ? [under] : []), ...thickenLadder(start).slice(1)]) {
    if ((await probe(v)).ok) return { value: v, limit };
  }
  return { value: null, limit };
}

/** The surface a name picked in the view stands for: its own sheet, or, for a face of a wall already thickened, the sheet it was made from. */
export function thickenSurfaceOf(name: string, features: Wire[]): string | null {
  const id = name.split(/[.#]/)[0];
  const f = features.find((x) => x.id === id);
  if (!f) return null;
  if (f.type === 'thicken') return typeof f.surface === 'string' ? f.surface : null;
  return isSurfaceFeature(f as Feat) ? id : null;
}
export const toggleSurface = (list: string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** The surfaces the panel lists: the draft's, else those of the group's features. */
export function thickenSurfaces(features: Wire[], group: string[], draft: Wire): string[] {
  if (Array.isArray(draft.surfaces)) return draft.surfaces as string[];
  return group.map((id) => features.find((f) => f.id === id)?.surface).filter((s): s is string => typeof s === 'string');
}

/** The draft as edits: the first feature of the group is the one being edited, so it is the last to go. No surface listed: no edits. */
export function thickenGroupOps(features: Wire[], group: string[], draft: Wire): EditOp[] {
  const members = group.map((id) => features.find((f) => f.id === id)).filter((f): f is Wire => !!f);
  if (!members.length) return [];
  const list = thickenSurfaces(features, group, draft);
  if (!list.length) return [];
  const { surfaces: _surfaces, ...fields } = draft;
  const real = (f: Wire): Wire => (f.draftNew ? { suppressed: null, draftNew: null } : {});
  const ops: EditOp[] = [];
  members.forEach((f, i) => {
    if (i >= list.length) ops.push({ op: 'remove', id: String(f.id) } as EditOp);
    else ops.push(...opsFromDraftFor(f, String(f.id), { ...fields, surface: list[i], ...real(f) }));
  });
  const { id: _id, name: _name, suppressed: _s, draftNew: _d, ...template } = { ...members[0], ...fields } as Wire;
  for (const surface of list.slice(members.length)) {
    const feature: Wire = { ...template, surface };
    for (const k of Object.keys(feature)) if (feature[k] === null) delete feature[k];
    ops.push({ op: 'add', feature } as unknown as EditOp);
  }
  return ops;
}

/** The largest wall that builds, for "Max about N mm here": the kernel's when it names one, else found by halving the gap between a
 *  wall that builds (`good`) and one that does not. Null when a wall of `big` mm builds, so there is no limit worth saying. */
export async function findMax(probe: (thickness: number) => Promise<ThickenTry>, good: number, big: number): Promise<ThickenLimit | null> {
  const top = await probe(big);
  if (top.ok) return null;
  const named = thickenLimitOf(top.errors);
  if (named) return named;
  let lo = good, hi = big;
  for (let i = 0; i < 12 && hi - lo > Math.max(0.05 * lo, 0.05); i++) {
    const mid = (lo + hi) / 2;
    if ((await probe(mid)).ok) lo = mid; else hi = mid;
  }
  return { max: suggestedThickness(lo + 2e-9) ?? +lo.toPrecision(2), face: null };
}

/** The Thickens made together by one command (module state: the creator writes it, the panel reads it). */
export const thickenMade: { current: string[] } = { current: [] };
/** The Thicken features edited together: those made together, else the one being edited, which comes first. */
export function thickenGroup(made: string[], editing: string): string[] {
  return made.includes(editing) ? [editing, ...made.filter((x) => x !== editing)] : [editing];
}
/** The ops of a try at thickness `t` for the whole group, drafts made real. */
export const thickenTryOps = (features: Wire[], group: string[], draft: Wire, t: number): EditOp[] =>
  thickenGroupOps(features, group, { ...draft, thickness: t, thicknessAt: null });

/** One refused value refuses every Thicken of the group: it is one problem, not one per feature. */
export const onePerCode = <T extends { code: string }>(roots: T[]): T[] => roots.filter((r, i) => roots.findIndex((x) => x.code === r.code) === i);
