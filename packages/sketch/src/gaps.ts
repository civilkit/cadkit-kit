/**
 * Open-profile diagnosis for a sketch draft. No DOM, no kernel.
 *
 * A profile is closed when every end point of a line or arc is shared with exactly one other entity's end (through the
 * same point or a coincident constraint). `findGaps` lists the loose ends, the near pairs among them (a gap of 0.4 mm
 * between two ends is invisible on screen but still leaves the profile open) and duplicate entities drawn on top of each
 * other; `closeGaps` adds a coincident constraint for each near pair and `removeDuplicates` drops the extra copies.
 */
import { addConstraintOf } from './tools/builders';
import type { DraftEntity, SketchDraft } from './types';

export interface LooseEnd { pointId: string; x: number; y: number }
export interface GapPair { a: LooseEnd; b: LooseEnd; distance: number }
export interface GapReport {
  /** Ends that no other entity end shares. */
  loose: LooseEnd[];
  /** Pairs of loose ends within `tolerance`, nearest first; each loose end is in at most one pair. */
  pairs: GapPair[];
  /** Entities that repeat an earlier one (same kind, same end groups), by id. */
  duplicates: string[];
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const ends = (e: DraftEntity): string[] => (e.type === 'line' || e.type === 'arc' ? [str(e.p1), str(e.p2)].filter(Boolean) : []);

class Groups {
  private up = new Map<string, string>();
  find(x: string): string { let r = this.up.get(x) ?? x; while ((this.up.get(r) ?? r) !== r) r = this.up.get(r)!; this.up.set(x, r); return r; }
  join(a: string, b: string) { this.up.set(this.find(a), this.find(b)); }
}

/** Points that are the same place by constraint: coincident pairs (and a circle or arc's centre pair under `concentric` is NOT one). */
function pointGroups(d: SketchDraft): Groups {
  const g = new Groups();
  for (const c of d.constraints) if (c.type === 'coincident' && c.refs && c.refs.length >= 2) g.join(c.refs[0], c.refs[1]);
  return g;
}

export function findGaps(d: SketchDraft, tolerance = 1): GapReport {
  const g = pointGroups(d);
  const at = new Map(d.points.map((p) => [p.id, p]));
  // duplicates first: a copy must not count as a second owner of its ends, or it hides a loose end
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const e of d.entities) {
    const es = ends(e);
    if (es.length !== 2) continue;
    const key = `${e.type}|${[g.find(es[0]), g.find(es[1])].sort().join('|')}${e.type === 'arc' ? `|${g.find(str(e.c))}` : ''}`;
    if (seen.has(key)) duplicates.push(e.id); else seen.add(key);
  }
  const dup = new Set(duplicates);
  const count = new Map<string, number>();
  const rep = new Map<string, string>();
  for (const e of d.entities) {
    if (e.construction || dup.has(e.id)) continue;
    for (const p of ends(e)) { const k = g.find(p); count.set(k, (count.get(k) ?? 0) + 1); if (!rep.has(k)) rep.set(k, p); }
  }
  const loose: LooseEnd[] = [];
  for (const [k, n] of count) {
    if (n !== 1) continue;
    const p = at.get(rep.get(k)!);
    if (p) loose.push({ pointId: p.id, x: p.x, y: p.y });
  }
  const cand: GapPair[] = [];
  for (let i = 0; i < loose.length; i++) for (let j = i + 1; j < loose.length; j++) {
    const dist = Math.hypot(loose[i].x - loose[j].x, loose[i].y - loose[j].y);
    if (dist <= tolerance) cand.push({ a: loose[i], b: loose[j], distance: dist });
  }
  cand.sort((p, q) => p.distance - q.distance);
  const used = new Set<string>();
  const pairs: GapPair[] = [];
  for (const c of cand) {
    if (used.has(c.a.pointId) || used.has(c.b.pointId)) continue;
    used.add(c.a.pointId); used.add(c.b.pointId); pairs.push(c);
  }
  return { loose, pairs, duplicates };
}

/**
 * A coincident constraint for every near pair of loose ends, and the second end moved onto the first (the first onto the
 * second when only the first is free) so the stored coordinates match: the kernel regenerates from stored coordinates, not
 * from a solve, so a constraint alone would leave the profile open. Returns the new draft and how many it closed.
 */
export function closeGaps(d: SketchDraft, tolerance = 1): { draft: SketchDraft; closed: number } {
  const { pairs } = findGaps(d, tolerance);
  let out = d;
  const fixed = (id: string) => !!out.points.find((q) => q.id === id)?.fixed;
  for (const p of pairs) {
    const [keep, move] = fixed(p.b.pointId) && !fixed(p.a.pointId) ? [p.b, p.a] : [p.a, p.b];
    out = { ...out, points: out.points.map((q) => (q.id === move.pointId ? { ...q, x: keep.x, y: keep.y } : q)) };
    out = addConstraintOf(out, 'coincident', [p.a.pointId, p.b.pointId]);
  }
  return { draft: out, closed: pairs.length };
}

/** Drop entities that repeat an earlier one, with the constraints that name them. */
export function removeDuplicates(d: SketchDraft): { draft: SketchDraft; removed: number } {
  const { duplicates } = findGaps(d, 0);
  if (!duplicates.length) return { draft: d, removed: 0 };
  const gone = new Set(duplicates);
  return {
    draft: { ...d, entities: d.entities.filter((e) => !gone.has(e.id)), constraints: d.constraints.filter((c) => !(c.refs ?? []).some((r) => gone.has(r))) },
    removed: duplicates.length,
  };
}
