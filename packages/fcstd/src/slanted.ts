import type { Ctx } from './ctx';
import { type V3, add3 } from './fcdoc';
import type { SketchOut } from './fcsketch';

/** An extrusion that is not square to its profile: a loft between the profile at `from` and at `to` along `u`. */
export function slanted(ctx: Ctx, profile: () => SketchOut | null, u: V3, from: number, to: number, op: string, name?: string): boolean {
  const M = ctx.M, ends: SketchOut[] = [];
  for (const l of [from, to]) { ctx.M = { ...M, p: add3(M.p, u, l) }; ctx.away = add3([0, 0, 0], u, l); const s = profile(); ctx.M = M; ctx.away = undefined; if (!s) return false; ends.push(s); }
  if (Math.abs(to - from) < 1e-9) return false;
  ctx.features.push({ type: 'loft', id: ctx.nextId(), ...(name ? { name } : {}), op, sketches: ends.map((e) => e.sketchId) });
  return true;
}
