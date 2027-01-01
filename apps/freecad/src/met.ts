// Did a sketch take its numbers? The kernel keeps the last shape of a sketch that cannot be solved and says nothing, so the points of the
// solved sketch are measured against its dimensions.
interface Sketch { id?: string; points?: Array<{ id: string; x: number; y: number }>; entities?: Array<{ id: string; type: string; c?: string; r?: number; p1?: string; p2?: string }>; constraints?: Array<{ id: string; type: string; refs?: string[]; value?: unknown }> }

/** `sketch/constraint` of every length that is not what it should be. */
export function unmet(reply: unknown): string[] {
  const out: string[] = [];
  for (const row of Array.isArray(reply) ? reply : []) {
    const s = (Array.isArray(row) ? (row[1] as { sketch?: Sketch })?.sketch : undefined);
    if (!s) continue;
    const at = new Map((s.points ?? []).map((p) => [p.id, p])), ent = new Map((s.entities ?? []).map((e) => [e.id, e]));
    for (const c of s.constraints ?? []) {
      if (typeof c.value !== 'number') continue;
      const [a, b] = c.refs ?? [], p = at.get(a), q = at.get(b), e = ent.get(a);
      const is = c.type === 'hdist' && p && q ? Math.abs(p.x - q.x) : c.type === 'vdist' && p && q ? Math.abs(p.y - q.y) : c.type === 'distance' && p && q ? Math.hypot(p.x - q.x, p.y - q.y)
        : (c.type === 'radius' || c.type === 'diameter') && e?.type === 'circle' && typeof e.r === 'number' ? e.r * (c.type === 'diameter' ? 2 : 1) : null;
      if (is !== null && Math.abs(is - Math.abs(c.value)) > 1e-5 * Math.max(1, Math.abs(c.value))) out.push(`${s.id}/${c.id}`);
    }
  }
  return out;
}
/** A length or a count above zero cannot go to zero or below. */
export const tooSmall = (before: number, now: number, unit: string): boolean => unit !== '°' && before > 0 && !(now > 0);
