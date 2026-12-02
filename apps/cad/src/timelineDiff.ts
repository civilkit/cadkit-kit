// What an edit did to the features after it (the History panel's "Later features"): changed, moved reference, lost reference, or untouched.
// Live only: the summary exists for edits made in this session, it is not stored on the edit record.
import { signal } from '@preact/signals-core';
import type { EditOp } from '@ck/session';

export type LaterState = 'changed' | 'moved' | 'lost' | 'unchanged';
export interface LaterItem { id: string; state: LaterState; text?: string }
export interface RefWarn { code: string; feature?: string; reason?: string }
/** A signature per feature id: what the feature's faces look like on screen (see `featureSigs`). */
export type Sigs = Map<string, string>;

/** Summaries by edit-record id. */
export const editSummaries = signal<Record<string, LaterItem[]>>({});

/** The features that come after what the ops touched (ids as they stand after the edit), in document order.
 *  A set/replace/move/add counts from the feature's own place; a remove from where the removed one stood. */
export function laterIds(before: string[], after: string[], ops: EditOp[]): string[] {
  const touched = new Set<string>();
  let from = Infinity;
  for (const o of ops) {
    if (o.op === 'add') {
      const id = (o.feature as { id?: string }).id;
      if (id) { touched.add(id); const i = after.indexOf(id); if (i >= 0) from = Math.min(from, i); }
      continue;
    }
    touched.add(o.id);
    const i = after.indexOf(o.id);
    if (i >= 0) { from = Math.min(from, i); continue; }
    // removed: the first survivor that stood after it
    const b = before.indexOf(o.id);
    const next = after.findIndex((id) => before.indexOf(id) > b);
    if (b >= 0 && next >= 0) from = Math.min(from, next - 0.5);
  }
  if (from === Infinity) return [];
  return after.filter((id, i) => i > from && !touched.has(id));
}

const ownerOf = (face: string): string => face.split('.')[0] ?? '';

interface MeshLike { positions: ArrayLike<number>; triFace: ArrayLike<number>; faceIds: string[] }

/** What each feature's faces add up to in the drawn mesh: triangle count, area and the box, to 0.01 mm. Two builds of the same feature give the same text; a feature
 *  that moved, grew or lost a face gives another. (A per-feature signature from the kernel would replace this; see the plan.) */
export function featureSigs(m: MeshLike | null): Sigs {
  const out: Sigs = new Map();
  if (!m) return out;
  const acc = new Map<string, { n: number; area: number; lo: number[]; hi: number[] }>();
  const P = m.positions;
  for (let t = 0; t * 9 + 8 < P.length; t++) {
    const owner = ownerOf(m.faceIds[m.triFace[t]!] ?? '');
    if (!owner) continue;
    let a = acc.get(owner);
    if (!a) { a = { n: 0, area: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }; acc.set(owner, a); }
    const o = t * 9;
    const ux = P[o + 3]! - P[o]!, uy = P[o + 4]! - P[o + 1]!, uz = P[o + 5]! - P[o + 2]!;
    const vx = P[o + 6]! - P[o]!, vy = P[o + 7]! - P[o + 1]!, vz = P[o + 8]! - P[o + 2]!;
    a.n++;
    a.area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (let k = 0; k < 9; k++) { const c = k % 3; const v = P[o + k]!; if (v < a.lo[c]!) a.lo[c] = v; if (v > a.hi[c]!) a.hi[c] = v; }
  }
  const r = (x: number): string => (Math.round(x * 100) / 100).toString();
  for (const [id, a] of acc) out.set(id, `${a.n}|${r(a.area)}|${a.lo.map(r).join(',')}|${a.hi.map(r).join(',')}`);
  return out;
}

/** One state per later feature. A warning names the feature that holds the reference; a different face signature means it was rebuilt differently. */
export function summarize(later: string[], warnings: RefWarn[], before: Sigs, after: Sigs, kinds?: Map<string, string>): LaterItem[] {
  const out: LaterItem[] = [];
  for (const id of later) {
    const mine = warnings.filter((w) => w.feature === id);
    const lost = mine.find((w) => w.code === 'referenceLost');
    if (lost) { out.push({ id, state: 'lost', text: lost.reason }); continue; }
    const moved = mine.find((w) => w.code === 'referenceChanged');
    if (moved) { out.push({ id, state: 'moved', text: moved.reason }); continue; }
    if (before.get(id) !== after.get(id)) { out.push({ id, state: 'changed' }); continue; }
    // "no face changed" is only a claim we can make for a feature that has faces of its own in the drawn result: a sketch or plane has none, and a pattern or mirror
    // follows its source (its copies may have moved without its own faces changing), so for those the list says nothing
    if (!before.has(id) && !after.has(id)) continue;
    if (/pattern$|^mirror$/.test(kinds?.get(id) ?? '')) continue;
    out.push({ id, state: 'unchanged' });
  }
  return out;
}

/** Counts for the entry's chip line. */
export function counts(items: LaterItem[]): Record<LaterState, number> {
  const c: Record<LaterState, number> = { changed: 0, moved: 0, lost: 0, unchanged: 0 };
  for (const i of items) c[i.state]++;
  return c;
}
