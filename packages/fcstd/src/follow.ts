// Sketches that follow the face they stand on, for the check of the steps: which face of our body it is, looked up in the body as it is before
// the sketch, or, when it is gone or belongs to another body, just after the step that made it; then the sketch is written on that face. One that is
// turned or leans to the face gets a plane through a line of its own on the face.
import { type Stand, NEAR, axesOf, rewrite, turnUsers } from './attach';
import type { Feat } from './ctx';
import { type V3, add3, cross, dot, unit } from './fcdoc';
import type { FaceFrame, FcImport } from './import';
import { type FcKernel } from './stored';

type Part = FcImport['part'];
interface Fr { o: V3; x: V3; y: V3; z: V3 }
export interface Attached {
  sketch: string;
  /** the features added for it, and the plane it had, as it was (`gone`: taken out of the part) */
  made: string[]; plane?: { old: Feat; gone: boolean };
  /** the frame it was drawn in, that of its plane then, and that of its plane now */
  fr: Stand['fr']; before: unknown; to: Fr; turned: boolean;
}
export interface FollowTools {
  kernel: FcKernel;
  /** the part with only these features, each saying which body it works on */
  part(feats: Feat[], label?: string): Promise<Part>;
  nextId(): string;
}
const tidy = (v: number) => { const r = Math.round(v * 1e8) / 1e8; return Math.abs(v - r) < 1e-11 ? r + 0 : v; };
const LEVEL = /^(horizontal|vertical|hdist|vdist)$/;

export function followTools(t: FollowTools) {
  /** The frame the kernel gives a sketch on this plane. */
  async function frameOf(part: Part, plane: Feat): Promise<Fr | null> {
    const probe = { type: 'sketch', id: 'Fprobe', plane, points: [{ id: 'O', x: 0, y: 0, fixed: true }], entities: [], constraints: [] };
    const r = await t.kernel.request({ type: 'regen', tag: 'fc-follow', part: { ...part, features: [...part.features, probe] } } as never);
    const res = r.result as { errors?: Array<[string, unknown]>; sketches?: Array<[string, { frame: FaceFrame }]> } | null;
    if (!res || res.errors?.some((e) => e[0] === 'Fprobe')) return null;
    return (res.sketches?.find((s) => s[0] === 'Fprobe')?.[1].frame as Fr | undefined) ?? null;
  }
  /** The face of the part that has this place in space, and the frame of a sketch on it. */
  async function faceAt(part: Part, s: Stand): Promise<{ id: string; frame: Fr } | null> {
    if (!part.features.length) return null;
    type Hit = { nearest?: { distance?: number; entity?: { kind?: string; id?: string } } };
    await t.kernel.request({ type: 'regen', tag: 'fc-follow', part } as never);
    const r = await t.kernel.request({ type: 'closestPoint', tag: 'fc-follow', points: [s.at, ...s.rim] } as never), hits = (r.result as { results?: Array<Hit | null> } | null)?.results;
    if (!hits || hits.length !== s.rim.length + 1) return null;
    const on = (h: Hit | null): string[] | null => {
      const e = h?.nearest?.entity;
      if (!e?.id || !(Math.abs(h!.nearest!.distance ?? 1) < 1e-4)) return [];
      return e.kind === 'face' ? [e.id] : e.kind === 'edge' ? e.id.replace(/#\d+$/, '').split('|') : null; // (a corner says nothing)
    };
    const inside = on(hits[0]), rim = hits.slice(1).map(on).filter((q): q is string[] => !!q);
    const count = new Map<string, number>();
    for (const q of rim) for (const f of new Set(q)) count.set(f, (count.get(f) ?? 0) + 1);
    // its middle lies on it, or most of its rim does (a corner of it may be cut away here)
    const list = [...(inside?.length === 1 ? inside : []), ...[...count].filter(([, n]) => n > 1 && n > rim.length / 2).sort((p, q) => q[1] - p[1]).map(([f]) => f)];
    for (const f of new Set(list)) {
      const whole = f.replace(/~\d+$/, ''); // a face that was cut in pieces: its own name holds when the pieces change
      for (const id of new Set([whole, f])) {
        const frame = await frameOf(part, { kind: 'face', id });
        if (frame && Math.abs(dot(frame.z, s.normal)) > 1 - 1e-6 && Math.abs(dot(add3(frame.o, s.at, -1), frame.z)) < NEAR) return { id, frame };
      }
    }
    return null;
  }

  /**
   * Put the sketch on its face. `feats` holds the sketch; `late` are later features that may use it. `stages`: where the face is looked for, the
   * features up to there and the body, the nearest first. The features are changed in place; the reason when it cannot be done.
   */
  async function attach(feats: Feat[], late: Feat[], s: Stand, stages: Array<{ upTo: number; label?: string }>, name: string): Promise<Attached | string> {
    const at = feats.findIndex((f) => f.id === s.sketch), sk = feats[at] as unknown as Parameters<typeof rewrite>[0] | undefined;
    if (!sk) return 'it is not in the part';
    let hit: { id: string; frame: Fr } | null = null, upTo = at;
    for (const q of stages) { hit = await faceAt(await t.part(feats.slice(0, q.upTo), q.label), s); if (hit) { upTo = q.upTo; break; } }
    if (!hit) return stages.length ? `${s.sub} of ${name} is not a face of the body here` : `${name} is not made before it`;
    const { fr } = s, f = hit.frame, base = { kind: 'face', id: hit.id }, early = upTo < at;
    const parallel = Math.abs(dot(f.z, fr.z)) > 1 - 1e-9, level = sk.constraints.some((c) => LEVEL.test(c.type as string));
    const own = feats.find((x) => x.id === s.plane && ![...feats, ...late].some((q) => q !== x && q.id !== s.sketch && JSON.stringify(q).includes(`"${s.plane}"`)));
    const old = own && structuredClone(own), planeWas = sk.plane, added: Feat[] = [];
    let to: Fr, plane: Feat, keep = false;
    if (parallel && (axesOf(fr, f) || !level)) {
      const L = dot(add3(fr.o, f.o, -1), f.z);
      to = { ...f, o: add3(f.o, f.z, L) };
      if (Math.abs(L) > NEAR || early) {
        const e = fr.offset && typeof own?.offset === 'string' && Math.abs(Math.abs(fr.offset.stored) - Math.abs(L)) < 1e-9 ? fr.offset : null;
        const p: Feat = { type: 'plane', mode: 'offset', base, offset: e ? (e.stored * L > 0 ? `=${e.expr}` : `=-(${e.expr})`) : Math.abs(L) > NEAR ? tidy(L) : 0 };
        if (own && !early) { keep = true; for (const k of Object.keys(own)) if (!/^(type|id|name)$/.test(k)) delete own[k]; Object.assign(own, p); plane = { kind: 'feature', id: own.id }; }
        else { p.id = t.nextId(); added.push(p); plane = { kind: 'feature', id: p.id }; }
      } else plane = base;
    } else {
      // a line on the face: the level of the sketch, or where the two planes meet
      const d = parallel ? fr.u : unit(cross(f.z, fr.z))!, down = dot(add3(fr.o, f.o, -1), f.z);
      const p0 = parallel ? add3(fr.o, f.z, -down) : (() => { const w = unit(cross(d, fr.z))!; return add3(fr.o, w, -down / dot(w, f.z)); })();
      if (!parallel && level && !axesOf(fr, { x: d })) return `it leans to ${s.sub} of ${name}, askew`;
      const in2 = (p: V3) => { const q = add3(p, f.o, -1); return { x: tidy(dot(q, f.x)), y: tidy(dot(q, f.y)) }; };
      const line: Feat = { type: 'sketch', id: t.nextId(), plane: base, points: [{ id: 'a', ...in2(p0), fixed: true }, { id: 'b', ...in2(add3(p0, d, 10)), fixed: true }], entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b', construction: true }], constraints: [] };
      const turned: Feat = { type: 'plane', id: t.nextId(), mode: 'angle', base, axis: { kind: 'sketchLine', sketch: line.id, entity: 'e1' }, angle: tidy(parallel ? 0 : (Math.atan2(dot(cross(f.z, fr.z), d), dot(f.z, fr.z)) * 180) / Math.PI) };
      plane = { kind: 'feature', id: turned.id };
      const probe = async () => frameOf(await t.part([...feats.slice(0, upTo), line, turned], stages.find((q) => q.upTo === upTo)?.label), plane);
      let g = await probe();
      const L = g ? dot(add3(fr.o, g.o, -1), g.z) : 0;
      if (g && Math.abs(L) > NEAR) { turned.offset = tidy(L); g = await probe(); }
      if (!g || Math.abs(dot(g.z, fr.z)) < 1 - 1e-9 || Math.abs(dot(add3(fr.o, g.o, -1), g.z)) > NEAR || (level && !axesOf(fr, g))) return `it leans to ${s.sub} of ${name} in a way that is not mapped`;
      to = g;
      added.push(line, turned);
    }
    if (!rewrite(sk, fr, to)) return `it is turned on ${s.sub} of ${name}`;
    sk.plane = plane;
    const turned = (dot(fr.n, to.z) > 0) !== fr.flipSame;
    if (turned) turnUsers([...feats, ...late], s.sketch);
    if (own && !keep) feats.splice(feats.indexOf(own), 1);
    const place = early ? upTo : feats.indexOf(sk as unknown as Feat);
    feats.splice(place, 0, ...added);
    return { sketch: s.sketch, made: added.map((x) => x.id as string), ...(old ? { plane: { old, gone: !keep } } : {}), fr, before: planeWas, to, turned };
  }

  /** Take it off its face again. */
  function detach(feats: Feat[], late: Feat[], a: Attached): void {
    for (const id of a.made) { const i = feats.findIndex((f) => f.id === id); if (i >= 0) feats.splice(i, 1); }
    const at = feats.findIndex((f) => f.id === a.sketch), sk = feats[at] as unknown as Parameters<typeof rewrite>[0] | undefined;
    if (!sk) return;
    rewrite(sk, { o: a.to.o, u: a.to.x, v: a.to.y, z: a.to.z }, { o: a.fr.o, x: a.fr.u, y: a.fr.v, z: a.fr.z });
    sk.plane = a.before;
    if (a.turned) turnUsers([...feats, ...late], a.sketch);
    if (a.plane?.gone) feats.splice(at, 0, structuredClone(a.plane.old));
    else if (a.plane) { const p = feats.find((f) => f.id === a.plane!.old.id)!; for (const k of Object.keys(p)) delete p[k]; Object.assign(p, structuredClone(a.plane.old)); }
  }
  return { attach, detach };
}
