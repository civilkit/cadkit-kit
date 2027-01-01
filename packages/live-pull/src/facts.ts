// What a regen reply says about the faces: where each one lies, and which moved between two replies.
import type { Doc, Frame, KernelAnswer, Request, V2, V3 } from './types';

export const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export interface Face {
  id: string;
  /** The name without piece numbers. */
  stem: string;
  planar: boolean;
  kind: string;
  /** Outward normal and its plane's offset (planar faces with at least one edge). */
  n?: V3;
  off?: number;
  /** What a curved face lies on, as far as its edges tell: circles by axis line and radius. */
  marks: string[];
  /** How far its corners lie apart, about: big faces are pulled more often. */
  span: number;
  /** The faces it shares an edge with. */
  near: Set<string>;
}

export interface Facts {
  faces: Face[];
  byId: Map<string, Face>;
  byStem: Map<string, Face[]>;
  frames: Map<string, Frame>;
  /** Errors as `feature:code`. */
  errors: string[];
  size: number;
  box: { min: V3; max: V3 } | null;
}

export const stemOf = (name: string): string => name.replace(/~\d+/g, '');

const r = (x: number): number => Math.round(x * 1e5) / 1e5 + 0;
function circleMark(c: { c: V3; n: V3; r: number }): string {
  let n = c.n;
  const lead = n.find((v) => Math.abs(v) > 1e-9) ?? 1;
  if (lead < 0) n = [-n[0], -n[1], -n[2]];
  const foot = add(c.c, n, -dot(c.c, n));
  return [...foot, ...n, c.r].map(r).join(',');
}

export function factsOf(result: any): Facts {
  const bodies: any[] = [result?.body, ...(result?.surfaces ?? []).map((s: any) => s[1])].filter(Boolean);
  const faces: Face[] = [];
  const byId = new Map<string, Face>();
  const byStem = new Map<string, Face[]>();
  for (const b of bodies) {
    for (const f of b.faces ?? []) {
      const face: Face = { id: f.id, stem: stemOf(f.id), planar: !!f.planar, kind: f.kind, n: f.normal, marks: [], span: 0, near: new Set() };
      faces.push(face);
      byId.set(f.id, face);
      const l = byStem.get(face.stem);
      if (l) l.push(face); else byStem.set(face.stem, [face]);
    }
    const sum = new Map<Face, [number, number]>(), box = new Map<Face, [V3, V3]>();
    for (const e of b.edges ?? []) {
      for (const id of e.faces ?? []) {
        const f = byId.get(id);
        if (!f) continue;
        for (const o of e.faces) if (o !== id) f.near.add(o);
        const c = box.get(f) ?? [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] as [V3, V3], n = e.pts.length;
        for (const p of [e.pts[0], e.pts[n >> 1], e.pts[n - 1]]) if (p) for (let i = 0; i < 3; i++) { c[0][i] = Math.min(c[0][i], p[i]); c[1][i] = Math.max(c[1][i], p[i]); }
        box.set(f, c);
        if (f.planar && f.n) {
          const s = sum.get(f) ?? [0, 0];
          for (const p of e.line || e.pts.length < 9 ? e.pts : [e.pts[0], e.pts[e.pts.length - 1]]) { s[0] += dot(p, f.n); s[1]++; }
          sum.set(f, s);
        } else if (e.circle) f.marks.push(circleMark(e.circle));
        else if (e.mid) f.marks.push('m' + e.mid.map(r).join(','));
      }
    }
    for (const [f, [s, n]] of sum) if (n) f.off = s / n;
    for (const [f, [a, z]] of box) f.span = Math.hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]);
  }
  const frames = new Map<string, Frame>();
  for (const [id, fr] of result?.planes ?? []) frames.set(id, fr);
  for (const [id, s] of result?.sketches ?? []) if (s?.frame) frames.set(id, s.frame);
  const box = result?.body?.box ?? null;
  const size = box ? Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) : 1;
  return { faces, byId, byStem, frames, box, size, errors: (result?.errors ?? []).map((e: any) => `${e[0]}:${e[1]?.code ?? e[1]}`) };
}

export async function build(request: Request, doc: Doc, tag = 'pull'): Promise<Facts | null> {
  const a: KernelAnswer = await request({ type: 'regen', tag, part: doc });
  return a?.ok ? a.facts ?? (a.result ? factsOf(a.result) : null) : null;
}

const parallel = (a: V3, b: V3): number => dot(a, b);
const PAR = 1 - 1e-12;

/** How far the face went along its own normal, or null when it is gone, or turned. `want` picks among the pieces of a face that was renumbered. */
export function travel(before: Face, after: Facts, want: number): number | null {
  if (!before.n || before.off === undefined) return null;
  let best: number | null = null;
  const same = after.byId.get(before.id);
  const list = [...(after.byStem.get(before.stem) ?? [])];
  for (const f of list) {
    if (!f.planar || !f.n || f.off === undefined || parallel(before.n, f.n) < PAR) continue;
    const t = f.off - before.off;
    // the same name wins unless another piece is where the face should be
    const cost = Math.abs(t - want) - (f === same ? 1e-6 : 0);
    if (best === null || cost < Math.abs(best - want)) best = t;
  }
  return best;
}

const onSame = (a: Face, b: Face): boolean => {
  if (a.planar && a.n && a.off !== undefined) return !!b.n && b.off !== undefined && parallel(a.n, b.n) > 1 - 1e-10 && Math.abs(a.off - b.off) < 2e-5;
  if (a.planar) return true;
  if (!a.marks.length || !b.marks.length) return true;
  return a.marks.some((m) => b.marks.includes(m));
};

/** Faces of `before` that no longer lie where they did (moved, turned, or gone), the pulled face and its own pieces left out. */
export function movedFaces(before: Facts, after: Facts, pulled: string): { moved: string[]; turned: string[]; gone: string[] } {
  const out = { moved: [] as string[], turned: [] as string[], gone: [] as string[] };
  const me = before.byId.get(pulled);
  for (const f of before.faces) {
    if (f === me || (me && f.stem === me.stem && onSame(f, me))) continue;
    const l = after.byStem.get(f.stem);
    if (!l) { out.gone.push(f.id); continue; }
    if (l.some((g) => onSame(f, g))) continue;
    if (f.planar && f.n && !l.some((g) => g.n && parallel(g.n, f.n!) > 1 - 1e-10)) out.turned.push(f.id);
    else out.moved.push(f.id);
  }
  return out;
}

export const to2d = (fr: Frame, n: ArrayLike<number>): V2 => [dot(n, fr.x), dot(n, fr.y)];
