// Solved poses kept with the document (`doc.motion.solved[studyId]`): a study that was run is played and scrubbed from this, with no kernel call. The cache
// records what it was solved against (a key over the assembly, the mates and the study's resolved keys, plus the kernel build); a change to any of them
// makes it stale and it is never played: the panel says so and offers a re-solve.
import type { Rigid } from './model';
import type { Solved } from './studies';

/** What one frame keeps: the rigid motion of every component that moved, the first touch and a solver failure. Rotations and translations are rounded to 9 significant digits. */
export interface CachedFrame { d: Record<string, number[]>; c?: [string, string, string, number]; f?: string }
export interface CachedSolved { v: 1; key: string; kernel: string; at: number; n: number; frames: CachedFrame[]; /** how long the solve took (ms), and whether it checked collisions */ ms?: number; collide?: boolean }

/** FNV-1a (64 bit, as two 32 bit halves) of a string, in hex: short, deterministic, good enough to tell two assemblies apart. */
export function hashKey(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x84222325;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193 ^ 0x2f) >>> 0;
    h2 = (h2 ^ (h1 >>> 7)) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + '.' + s.length.toString(16);
}

/** The key a cache is valid for: the assembly (`docKey`, see motion/docKey.ts: mates, parts, placements), the study as solved (`studyKey`, its resolved keys) and the kernel build. The viewer's snapshot, the thumbnail and the cache itself are not in it. */
export const cacheKey = (docKey: string, studyKey: string, kernel: string): string => hashKey([docKey, studyKey, kernel].join('\u0001'));

const r9 = (x: number): number => +x.toPrecision(9);

export function encodeSolved(s: Solved, key: string, kernel: string, at = Date.now()): CachedSolved {
  const frames: CachedFrame[] = s.deltas.map((m, i) => {
    const d: Record<string, number[]> = {};
    for (const [id, g] of m) d[id] = [...g.r.map(r9), ...g.t.map(r9), ...(g.n ? g.n.map(r9) : [])];   // 12 numbers; 21 for a stretched part (with its normal matrix)
    const f: CachedFrame = { d };
    const c = s.contacts[i];
    if (c) f.c = [c.a, c.b, c.kind, r9(c.distance)];
    const bad = s.failed[i];
    if (bad) f.f = bad.error;
    return f;
  });
  return { v: 1, key, kernel, at, n: frames.length, frames };
}

const isNums = (a: unknown, n: number): a is number[] => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && Number.isFinite(x));

/** The solved frames back from a cache entry; null when it is not well formed (an entry that is damaged is never played). */
export function decodeSolved(c: unknown): Solved | null {
  const o = c as CachedSolved | null;
  if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.frames) || o.frames.length !== o.n || o.n < 1) return null;
  const deltas: Solved['deltas'] = [], contacts: Solved['contacts'] = [], failed: Solved['failed'] = [];
  for (let i = 0; i < o.frames.length; i++) {
    const f = o.frames[i];
    if (!f || typeof f !== 'object' || !f.d || typeof f.d !== 'object') return null;
    const m = new Map<string, Rigid>();
    for (const [id, v] of Object.entries(f.d)) {
      if (!isNums(v, 12) && !isNums(v, 21)) return null;
      m.set(id, v.length === 21 ? { r: v.slice(0, 9), t: v.slice(9, 12), n: v.slice(12) } : { r: v.slice(0, 9), t: v.slice(9) });
    }
    deltas.push(m);
    contacts.push(f.c && f.c.length === 4 ? { a: f.c[0], b: f.c[1], kind: f.c[2], distance: f.c[3] } : null);
    failed.push(typeof f.f === 'string' ? { frame: i, error: f.f } : null);
  }
  return { deltas, contacts, failed };
}

export type CacheState = 'none' | 'fresh' | 'stale';

/** The cache entry of a study in `doc.motion`, as stored (not checked). */
export function cachedOf(motion: Record<string, unknown> | null | undefined, studyId: string): CachedSolved | null {
  const all = motion?.solved as Record<string, unknown> | undefined;
  const c = all && typeof all === 'object' ? all[studyId] : undefined;
  return c && typeof c === 'object' ? (c as CachedSolved) : null;
}

/** Fresh when the stored key is the one asked for and the entry decodes; stale when there is an entry that is not; none without one. */
export function cacheState(motion: Record<string, unknown> | null | undefined, studyId: string, key: string): CacheState {
  const c = cachedOf(motion, studyId);
  if (!c) return 'none';
  return c.key === key && decodeSolved(c) ? 'fresh' : 'stale';
}

/** `doc.motion.solved` with the entry of `studyId` replaced (or removed with null); the other studies' entries are kept. */
export function withCached(motion: Record<string, unknown>, studyId: string, c: CachedSolved | null): Record<string, unknown> | undefined {
  const all = { ...((motion.solved as Record<string, unknown> | undefined) ?? {}) };
  if (c) all[studyId] = c; else delete all[studyId];
  return Object.keys(all).length ? all : undefined;
}
