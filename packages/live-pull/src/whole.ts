// Surface bodies. The kernel's samples hold solid bodies only (it says so: `sheets`), so a part with surfaces is shown in one of two ways:
// the surfaces stay where they are and only the solid is worked out in between, or, when the pull moves a surface too, every picture is a
// plain rebuild, on parts where that is quick enough.
import { factsOf, type Facts } from './facts';
import type { Front, LiveFrame } from './live';
import type { Plan } from './types';

export const SHEETS = 'sheets';
/** What the kernel says of a picture when nothing is wrong with it but the missing surfaces. */
export const ONLY_SHEETS = 'surface bodies are not blended';
/** The faces of the surface bodies in a reply of `regen`. */
export const sheetFaces = (reply: any): string[] => (reply?.surfaces ?? []).flatMap((s: any) => (s[1]?.faces ?? []).map((f: any) => f.id));
/** Does the pull leave every surface where it is? */
export const still = (p: Plan, sheets: string[]): boolean => !sheets.includes(p.face) && !p.others.some((x) => sheets.includes(x));

/** The part built anew at `d` on the kernel that shows, as a picture. Null when it does not build there without new errors. */
export function rebuilt(front: Front, p: Plan, d: number, known: string[]): (LiveFrame & { facts: Facts }) | null {
  const part = p.docAt(d), a = front.call({ type: 'regen', tag: 'whole', part });
  if (a instanceof Promise || !a.ok) return null;
  const facts = factsOf(a.result), f = facts.byId.get(p.face);
  if (!f?.n || f.off === undefined || facts.errors.some((e) => !known.includes(e))) return null;
  const o = f.n.map((x) => x * f.off!), mass = (k: 'volume' | 'area'): number | undefined => {
    const m = front.call({ type: 'massProps', tag: 'whole', part });
    if (m instanceof Promise || !m.ok) return undefined;
    Object.defineProperties(reply, { volume: { value: m.result.volume }, area: { value: m.result.area } });
    return m.result[k];
  };
  const reply: any = { kind: 'exact', proven: true, why: null, faces: facts.faces.map((x) => ({ id: x.id })), changedFaces: facts.faces.map((_x, i) => i), plane: { o, n: f.n }, mesh: a.result.body?.mesh, surfaces: a.result.surfaces };
  Object.defineProperties(reply, { volume: { configurable: true, get: () => mass('volume') }, area: { configurable: true, get: () => mass('area') } });
  return { d, kind: 'exact', proven: true, reply, bytes: a.bytes, facts };
}
