// What a change of numbers does to the part, told from the history alone, without building it: which faces will not stay where they are.
// Only used to rank guesses, so that the same one leads on every machine; the trial builds say what really happens.
import { resolved } from './drives';
import type { Facts } from './facts';
import { featOf, isExpr } from './fields';
import { identifiers } from '../../ui/src/expr';
import type { Doc, Feat } from './types';

const bare = (face: string): string => face.split('@')[0].replace(/~\d+/g, '');
const words = (v: unknown, out: Set<string> = new Set()): Set<string> => {
  if (typeof v === 'string') { if (isExpr(v)) for (const k of identifiers(v)) out.add(k); } else if (v && typeof v === 'object') for (const x of Object.values(v)) words(x, out);
  return out;
};

/** The variables that have another value in `b`, and all that are worked out from them. */
function changedNames(a: Doc, b: Doc): Set<string> {
  const la = Array.isArray(a.variables) ? a.variables : [], lb = Array.isArray(b.variables) ? b.variables : [], out = new Set<string>();
  if (la === lb) return out;
  for (const v of lb) if (String(la.find((x) => x.name === v.name)?.expr) !== String(v.expr)) out.add(v.name);
  for (let more = out.size > 0; more;) { more = false; for (const v of lb) if (!out.has(v.name) && identifiers(String(v.expr)).some((k) => out.has(k))) { out.add(v.name); more = true; } }
  return out;
}

/** The lines and curves of a sketch that leave their place: lines by their own direction, so one that only gets longer stays. */
function stirredLines(a: Feat, b: Feat): Set<string> {
  const at = (s: Feat): Map<string, any> => new Map((s.points ?? []).map((p: any) => [p.id, p])), pa = at(a), pb = at(b), eb = new Map((b.entities ?? []).map((e: any) => [e.id, e])), out = new Set<string>();
  const far = (p: any, q: any): boolean => !p || !q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-7;
  for (const e of a.entities ?? []) {
    const g: any = eb.get(e.id);
    if (!g) { out.add(e.id); continue; }
    if (e.type === 'line') {
      const p = pa.get(e.p1), q = pa.get(e.p2), l = p && q ? Math.hypot(q.x - p.x, q.y - p.y) : 0;
      const off = (r: any): number => (r && l ? Math.abs((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / l : Infinity);
      if (Math.max(off(pb.get(g.p1)), off(pb.get(g.p2))) > 1e-7) out.add(e.id);
    } else if (JSON.stringify({ ...e, construction: 0 }) !== JSON.stringify({ ...g, construction: 0 }) || Object.entries(e).some(([, v]) => (typeof v === 'string' && pa.has(v) && far(pa.get(v), pb.get(v))) || (Array.isArray(v) && v.some((x) => typeof x === 'string' && pa.has(x) && far(pa.get(x), pb.get(x)))))) out.add(e.id);
  }
  return out;
}

/** How many other faces will move, turn or go when the part `a` becomes `b`. */
export function stirred(a: Doc, b: Doc, facts: { faces: Array<{ id: string }> }, face: string): number {
  const names = changedNames(a, b), after = new Map(b.features.map((f) => [f.id, f]));
  const hit = new Set<string>(), whole = new Set<string>(), copies = new Set<string>(), planes = new Set<string>(), lines = new Map<string, Set<string>>();
  const goes = (ref: any): boolean => {
    const id = typeof ref === 'string' ? ref : ref?.id;
    return !!id && (planes.has(id) || hit.has(bare(id)) || whole.has(bare(id).split('.')[0]));
  };
  let inner = 0, walls = false, sheet = false;
  for (const f of a.features) {
    const g = after.get(f.id), other = !g || g !== f, by = other || (names.size > 0 && [...words(f)].some((k) => names.has(k)));
    if (f.type === 'sheetRules') { sheet ||= by;                       // thickness, bends and gaps of all sheet metal
    } else if (f.type === 'sketch') {
      const sa = by ? resolved(a, f.id) : null, sb = by ? resolved(b, f.id) : null;
      if (by) lines.set(f.id, sa && sb ? stirredLines(sa, sb) : new Set((f.entities ?? []).map((e: any) => e.id)));
      if (goes(f.plane) || (g && JSON.stringify(g.plane) !== JSON.stringify(f.plane))) planes.add(f.id);
    } else if (f.type === 'plane') {
      if (by || goes(f.base) || goes(f.a) || goes(f.b)) planes.add(f.id);
    } else if (f.type === 'shell') { walls ||= by;
    } else if (f.type === 'insertPart' && g?.part && g.part !== f.part) {
      const own = facts.faces.filter((x) => x.id.slice(x.id.lastIndexOf('@') + 1).startsWith(f.id + '.')).map((x) => ({ id: x.id.slice(0, x.id.lastIndexOf('@')) }));
      inner += stirred(f.part, g.part, { faces: own }, face.slice(0, face.lastIndexOf('@')));
    } else {
      const used = [f.sketch, typeof f.path === 'string' ? f.path : f.path?.id, ...(Array.isArray(f.sketches) ? f.sketches : [])].filter((x): x is string => typeof x === 'string');
      if (f.type === 'extrude' || f.type === 'surfaceExtrude') {
        for (const e of lines.get(f.sketch) ?? []) hit.add(`${f.id}.S.${e}`);
        const up = (f.op === 'cut' || f.op === 'intersect' ? -1 : 1) * (f.flip ? -1 : 1) > 0, far = up ? 'C1' : 'C0', near = up ? 'C0' : 'C1', all = planes.has(f.sketch), own = by && !lines.has(f.sketch);
        const sum = (d: Doc): string => JSON.stringify([featOf(d, f.id)?.depth, featOf(d, f.id)?.offset]);
        if (f.end === 'mid') { if (own || all) { hit.add(`${f.id}.C0`); hit.add(`${f.id}.C1`); } }
        else {
          if (all) hit.add(`${f.id}.${near}`);
          // a depth that takes up what the start gives leaves the far end where it is
          const fixed = f.end && f.end !== 'blind', same = sum(a) === sum(b) && ![...words([f.depth, f.offset])].some((k) => names.has(k));
          if (fixed ? goes(f.endRef) || !same : all === same) hit.add(`${f.id}.${far}`);
        }
        if (by && f.thin && JSON.stringify(f.thin) !== JSON.stringify(g?.thin)) whole.add(f.id);
      } else if (/pattern|mirror|moveBody|insertPart/i.test(f.type)) {
        if (by || goes(f.plane)) copies.add(f.id);
      } else if (by || used.some((s) => lines.get(s)?.size || planes.has(s))) {
        const l = f.type === 'revolve' && !by && !planes.has(f.sketch) ? lines.get(f.sketch) : undefined;
        if (l) for (const e of l) hit.add(`${f.id}.S.${e}`); else whole.add(f.id);
      }
    }
  }
  return inner + facts.faces.filter((x) => {
    if (x.id === face) return false;
    if (sheet) return true;
    if (walls && /~[2-9]/.test(x.id.split('@')[0])) return true;           // the inside of a shell carries the names of the outside
    const n = bare(x.id), m = /^(.*?\.S\..+?)\.(?:W\d\w?|E\d)$/.exec(n)?.[1] ?? n;
    return hit.has(m) || [...whole].some((w) => n.startsWith(w + '.')) || [...copies].some((k) => x.id.includes('@' + k + '.'));
  }).length;
}
