// Boundary surface's four slots. The panel lists two "U curves" (required) and two "V curves" (optional: blank = the sides are made
// for you). On the wire they are listed U1, V1, U2, V2 (the kernel takes four in any order and reports by that list); with no V curves the kernel is sent U1 and U2 alone.
// The panel's draft always holds four entries per list (null = empty slot); `toWire` turns that into what the kernel takes.
import type { EditOp } from '@ck/session';
import { opsFromDraftFor } from './pressPullDraft';
import { t } from './i18n';
type Wire = Record<string, unknown>;

export interface Slots { boundaries: Array<Wire | null>; continuity: Array<'G0' | 'G1'>; neighbours: Array<string | null>; magnitude: Array<number | string> }

export const SLOT_NAMES = ['U1', 'V1', 'U2', 'V2'] as const;
export const slotName = (k: number): string => SLOT_NAMES[k] ?? String(k + 1);
/** The order slots are offered for picking: the two U curves first. */
const PICK_ORDER = [0, 2, 1, 3];
export const nextSlot = (refs: Array<Wire | null>): number | null => PICK_ORDER.find((k) => !refs[k]) ?? null;

const asRef = (b: unknown): Wire | null => (typeof b === 'string' ? { kind: 'curve', id: b } : b && typeof b === 'object' && !Array.isArray(b) ? (b as Wire) : null);

/** A feature's (or draft's) lists as four slots. A list of two is the two U curves. */
export function toSlots(eff: Wire): Slots {
  const raw = Array.isArray(eff.boundaries) ? (eff.boundaries as unknown[]) : [];
  const from = raw.length === 2 ? [0, -1, 1, -1] : [0, 1, 2, 3];   // slot -> index in the feature's lists
  const at = (v: unknown, k: number): unknown => (from[k] < 0 ? undefined : Array.isArray(v) ? v[from[k]] : v);
  return {
    boundaries: [0, 1, 2, 3].map((k) => (from[k] < 0 ? null : asRef(raw[from[k]]))),
    continuity: [0, 1, 2, 3].map((k) => (at(eff.continuity, k) === 'G1' ? 'G1' : 'G0')),
    neighbours: [0, 1, 2, 3].map((k) => { const v = Array.isArray(eff.neighbours) ? at(eff.neighbours, k) : null; return typeof v === 'string' && v ? v : null; }),
    magnitude: [0, 1, 2, 3].map((k) => { const v = at(eff.magnitude, k); return typeof v === 'number' || typeof v === 'string' ? v : 1; }),
  };
}

/** The edge of one face, as the border of a sheet is. */
export const isSheetEdge = (r: Wire | null): boolean => !!r && r.kind === 'edge' && Array.isArray(r.faces) && (r.faces as unknown[]).length === 1;

/** Slot `k` holds `ref` (null: cleared). A sheet edge starts tangent to its sheet; the settings of the curve that was there go with it. */
export function setSlot(s: Slots, k: number, ref: Wire | null): Slots {
  const put = <T,>(list: T[], v: T): T[] => list.map((x, i) => (i === k ? v : x));
  return { boundaries: put(s.boundaries, ref), continuity: put(s.continuity, isSheetEdge(ref) ? 'G1' : 'G0'), neighbours: put(s.neighbours, null), magnitude: put(s.magnitude, 1) };
}

type SideEdge = { faces?: string[]; mid?: number[]; pts?: number[][] };
const near = (p: number[], q: number[], tol: number): boolean => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < tol;

/** The rows after moving curves so that U1 and U2 face each other (share no corner), as the labels say: the kernel takes four in any
 *  order, so a pick order can leave a U and a V facing. At most one pair of rows changes places (`swap`); nothing when unknown. */
export function faceEachOther(s: Slots, edges: SideEdge[]): { slots: Slots; swap: [number, number] | null } {
  const ends = s.boundaries.map((r) => {
    const e = r && r.kind === 'edge' ? edges.find((x) => String(x.faces) === String(r.faces) && x.mid && near(x.mid, r.at as number[], 1e-3)) : undefined;
    return e?.pts?.length ? [e.pts[0], e.pts[e.pts.length - 1]] : null;
  });
  const touch = (i: number, j: number): boolean => ends[i]!.some((p) => ends[j]!.some((q) => near(p, q, 0.01)));
  const same = { slots: s, swap: null };
  if (!ends[0] || !ends[2] || !touch(0, 2)) return same;
  // only two picked and they are neighbours: the second is a V curve, not a U curve to be refused for touching
  if (!s.boundaries[1] && !s.boundaries[3]) {
    const moved = <T,>(list: T[]): T[] => list.map((x, k) => (k === 1 ? list[2] : k === 2 ? list[1] : x));
    return { slots: { boundaries: moved(s.boundaries), continuity: moved(s.continuity), neighbours: moved(s.neighbours), magnitude: moved(s.magnitude) }, swap: [1, 2] };
  }
  for (const [v, u] of [[1, 2], [3, 2], [1, 0], [3, 0]]) {
    if (!ends[v] || touch(v, 2 - u)) continue;
    const swapped = <T,>(list: T[]): T[] => list.map((x, k) => (k === v ? list[u] : k === u ? list[v] : x));
    return { slots: { boundaries: swapped(s.boundaries), continuity: swapped(s.continuity), neighbours: swapped(s.neighbours), magnitude: swapped(s.magnitude) }, swap: [v, u] };
  }
  return same;
}

/** A side picked into slot `k`, with the rows put right for it: what is remembered about the two rows that changed places goes with them. */
export function placeSide(id: string, cur: Slots, k: number, ref: Wire | null, edges: SideEdge[]): Slots {
  notePick(id, k, ref);
  const { slots, swap } = faceEachOther(setSlot(cur, k, ref), edges);
  if (swap) {
    const st = boundaryStateFor(id), [a, b] = swap;
    const move = (set: Set<number>) => new Set([...set].map((x) => (x === a ? b : x === b ? a : x)));
    st.auto = move(st.auto); st.fell = move(st.fell);
  }
  return slots;
}

/** The slots the kernel is sent, in order: all four, or the two U curves. */
const sent = (s: Slots): number[] => (s.boundaries[1] && s.boundaries[3] ? [0, 1, 2, 3] : [0, 2]);

/** The feature fields for the slots, a field at its default as null (it is removed). Null while nothing can be built: a U curve missing, or one V curve alone. */
export function toWire(s: Slots): Wire | null {
  if (!s.boundaries[0] || !s.boundaries[2] || !s.boundaries[1] !== !s.boundaries[3]) return null;
  const idx = sent(s);
  const list = <T,>(v: T[], dflt: T): T[] | null => { const out = idx.map((k) => v[k]); return out.every((x) => x === dflt) ? null : out; };
  return { boundaries: idx.map((k) => s.boundaries[k]), continuity: list(s.continuity, 'G0'), neighbours: list(s.neighbours, null), magnitude: list(s.magnitude, 1) };
}

/** The rows of a list the kernel gives per curve sent (the measured angles). */
export const slotRows = (s: Slots, wire: number[]): number[] => { const idx = sent(s); return wire.map((i) => idx[i] ?? i); };

/** Tangent sides the panel set itself (a sheet edge), which fall back to touching when the kernel cannot make them; `fell` rows say so. */
export const boundaryState: { id: string; auto: Set<number>; fell: Set<number>; fault: Fault | null } = { id: '', auto: new Set(), fell: new Set(), fault: null };
export function boundaryStateFor(id: string): typeof boundaryState {
  if (boundaryState.id !== id) Object.assign(boundaryState, { id, auto: new Set<number>(), fell: new Set<number>(), fault: null });
  return boundaryState;
}
/** A side picked into (or cleared from) slot `k`: what is remembered about that row starts again. */
export function notePick(id: string, k: number, ref: Wire | null): void {
  const st = boundaryStateFor(id);
  st.fell.delete(k);
  if (isSheetEdge(ref)) st.auto.add(k); else st.auto.delete(k);
}

export interface Fault { rows: number[]; at: number[] | null; touch?: boolean }
/** The rows a refusal is about, and where (a corner). The kernel numbers the four sides of the loop, which are the slots, also when
 *  it made the V sides itself: trouble on a made side means the two U curves touch. */
export function faultOf(s: Slots, params: Record<string, unknown> | null | undefined): Fault | null {
  let rows = (Array.isArray(params?.boundaries) ? (params!.boundaries as unknown[]) : typeof params?.boundary === 'number' ? [params.boundary] : []).filter((n): n is number => typeof n === 'number');
  const at = Array.isArray(params?.at) && (params!.at as unknown[]).length === 3 ? (params!.at as number[]) : null;
  const touch = !s.boundaries[1] && !s.boundaries[3] && rows.length === 1 && rows[0] % 2 === 1;
  if (touch) rows = [0, 2];
  return rows.length || at ? { rows, at, ...(touch ? { touch } : {}) } : null;
}

/** A refusal that fewer tangent sides may cure. */
export const tangencyRefused = (code: string): boolean => /^boundarySurface(Continuity|Deviation|Folds|Failed)$/.test(code);

/** The auto-tangent rows to make touching, keeping every one that can stay tangent: U1 and U2 first, then the V sides.
 *  `builds(flat)`: would it build with those rows touching? Null when not even all of them touching does. */
export async function keepTangent(builds: (flat: number[]) => Promise<boolean>, auto: number[]): Promise<number[] | null> {
  if (!(await builds(auto))) return null;
  const on: number[] = [], add = async (...rows: number[]) => { if (await builds(auto.filter((k) => !on.includes(k) && !rows.includes(k)))) on.push(...rows); };
  const u = auto.filter((k) => k % 2 === 0), v = auto.filter((k) => k % 2 === 1);
  if (u.length === 2) await add(...u);
  if (!on.length) for (const k of u) await add(k);
  const before = on.length;
  for (const k of v) await add(k);
  if (on.length === before && v.length === 2) await add(...v);
  return auto.filter((k) => !on.includes(k));
}

/** The edge a pick in the view stands for. The preview's own border lies on the curves picked, so a click there means the edge under it. */
export function pickedSide<E extends { key?: string; faces?: string[]; mid?: number[] }>(key: string | undefined, edges: E[], selfId: string): Wire | null {
  const own = (e: E) => !!e.faces?.[0]?.startsWith(selfId + '.');
  let e = edges.find((x) => x.key === key);
  if (e && own(e)) { const m = e.mid; e = edges.find((x) => !own(x) && m && x.mid && Math.hypot(x.mid[0] - m[0], x.mid[1] - m[1], x.mid[2] - m[2]) < 1e-3); }
  return e?.faces && e.mid ? { kind: 'edge', faces: [...e.faces], at: [...e.mid] } : null;
}

/** The panel's draft as edits: nothing until it can be built; a draft made with empty slots becomes real then. */
export function boundaryOps(f: Wire, id: string, next: Wire): EditOp[] {
  if (!Object.keys(next).length && !f.draftNew) return [];
  const wire = toWire(toSlots({ ...f, ...next }));
  if (!wire) return [];
  const all: Wire = { ...next, ...wire, ...(f.draftNew ? { suppressed: null, draftNew: null } : {}) };
  for (const k of Object.keys(all)) if (all[k] === null && f[k] === undefined) delete all[k];
  for (const k of Object.keys(all)) if (JSON.stringify(all[k]) === JSON.stringify(f[k])) delete all[k];
  return opsFromDraftFor(f, id, all);
}

/** A boundary surface's refusal names the rows it is about: "U1 and V2: two boundaries do not quite meet". */
export function faultNames(type: unknown, cause: string): string {
  const rows = type === 'boundarySurface' ? boundaryState.fault?.rows ?? [] : [];
  if (rows.length && boundaryState.fault?.touch) return t('opt.boundary.touch');
  return rows.length ? `${rows.map(slotName).join(t('opt.boundary.and'))}: ${cause}` : cause;
}

/** Before the command's feature is made: the tangent sides it chose are remembered, and if it cannot be built with them it is made
 *  touching, its rows saying so. `draft`: its slots are not all filled yet. */
export async function prepareBoundary(tryOps: (ops: EditOp[]) => Promise<{ ok: boolean }>, add: EditOp): Promise<{ op: EditOp; draft: boolean }> {
  const f = (add as unknown as { feature: Wire }).feature, slots = toSlots(f), st = boundaryStateFor('');
  st.auto = new Set(slots.boundaries.map((r, k) => (isSheetEdge(r) ? k : -1)).filter((k) => k >= 0)); st.fell = new Set(); st.fault = null;
  if (f.draftNew) return { op: add, draft: true };
  if (!Array.isArray(f.continuity) || (await tryOps([add])).ok) return { op: add, draft: false };
  const touching = (flat: number[]): EditOp => {
    const list = slots.continuity.map((c, k) => (flat.includes(k) ? 'G0' : c)), sentList = toWire({ ...slots, continuity: list })!.continuity;
    return { op: 'add', feature: { ...f, continuity: sentList ?? 'G0' } } as unknown as EditOp;
  };
  const flat = await keepTangent(async (rows) => (await tryOps([touching(rows)])).ok, [...st.auto]);
  if (!flat?.length) return { op: add, draft: false };
  st.fell = new Set(flat); flat.forEach((k) => st.auto.delete(k));
  return { op: touching(flat), draft: false };
}
