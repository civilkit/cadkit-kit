// From the name of a face to the numbers of the history that place it (kernel book, "Persistent names": the name says which feature made
// the face and from which sketch line). Every drive is a guess in the right order; plan.ts builds each one and keeps those that work.
import { both, featOf, fieldDrives, getPath, isExpr, root, scopeOf, setPath, valueOf, withFeat, withVariable, rootVariables, clean } from './fields';
import { dot, to2d, type Facts } from './facts';
import { eliminate } from './system';
import { firm, reactions } from './solve2d';
import { acrossOf, endsOfLine, isDim, looseEnds, moveEnd, moveSide, moveSides, normalOf, oppositeOf, setDim, setDims, sideAt, sideTravel, type SideMode } from './sides';
import type { Con, Ent } from './solve2d';
import { alikeLoops, alikeTeeth, equalFeatures, type Alike } from './alike';
import { piece } from './pieces';
import { collides, type SideRef } from './outline';
import type { Doc, Drive, Feat, Frame, V2, V3 } from './types';
import { nounOf, titleOf, wordOf } from './words';

export interface Name { feature: string; role: string; entity?: string; tail?: string; copies: Array<{ feature: string; k: number }> }

export function parseName(doc: Doc, name: string): Name | null {
  const [head, ...inst] = name.split('@');
  const f = doc.features.filter((x) => head.startsWith(x.id + '.')).sort((a, b) => b.id.length - a.id.length)[0];
  const copies = inst.map((s) => { const i = s.lastIndexOf('.'); return { feature: s.slice(0, i), k: parseInt(s.slice(i + 1), 10) || 1 }; });
  if (!f) return { feature: '', role: head, copies };
  const role = head.slice(f.id.length + 1).replace(/~\d+/g, '');
  const m = /^(?:p\d+\.)?S\.(.+?)(?:\.(W\d\w?|E\d))?$/.exec(role);
  return { feature: f.id, role, entity: m?.[1], tail: m?.[2], copies };
}

const Z: V3 = [0, 0, 1];
const STDF: Record<string, Frame> = {
  front: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: Z }, top: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] }, right: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] },
};
interface Ctx { doc: Doc; facts: Facts; /** Outward normal of the face, in the frame where the feature was made. */ n: V3; copied: boolean; depth: number }

/** All guesses for a face, best first within each kind. `n` is its outward normal. */
export function drivesOf(doc: Doc, facts: Facts, face: string, n: V3, depth = 0): Drive[] {
  const nm = parseName(doc, face);
  if (!nm?.feature) return [];
  const f = featOf(doc, nm.feature)!;
  const out: Drive[] = [];
  // a later "move face" on this very face is the nearest number there is
  for (const m of doc.features) if ((m.type === 'moveFace' || m.type === 'pressPull') && !m.suppressed && (m.faces ?? []).some((x: string) => face === x || face.startsWith(x + '~'))) out.push(...fieldDrives(doc, m.id, 'distance', 1, { kind: 'size', name: `Moved by`, far: 0 }));
  const seed = nm.copies.length ? facts.byStem.get(face.split('@')[0].replace(/~\d+/g, ''))?.find((x) => x.n) : undefined;
  const c: Ctx = { doc, facts, n: seed?.n ?? n, copied: nm.copies.length > 0 && !seed?.n, depth };
  out.push(...own(c, f, nm, face));
  nm.copies.forEach((k) => out.push(...copyDrives(doc, k, n)));
  if (face.includes('~') || f.type === 'shell') for (const s of doc.features) if (s.type === 'shell' && !s.suppressed) out.unshift(...fieldDrives(doc, s.id, 'thickness', 1, { kind: 'thickness', name: 'Wall thickness', min: 0 }));
  for (const m of doc.features) if (m.type === 'moveBody' && !m.copy && !m.suppressed && m.translate) out.push(...translateDrives(doc, m.id, 'translate', n, 'Move the body', 3));
  const seen = new Set<string>();
  return out.filter((d) => !seen.has(d.key) && seen.add(d.key));
}

function translateDrives(doc: Doc, id: string, path: string, n: V3, label: string, far: number): Drive[] {
  let d: Drive | null = null;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(n[i]) < 1e-9) continue;
    const one = fieldDrives(doc, id, `${path}.${i}`, n[i], { kind: 'place', name: 'XYZ'[i], far })[0];
    if (!one) return [];
    d = d ? both(d, one, {}) : one;
  }
  return d ? [{ ...d, kind: 'place', label }] : [];
}

function copyDrives(doc: Doc, k: { feature: string; k: number }, n: V3): Drive[] {
  const f = featOf(doc, k.feature);
  if (!f) return [];
  if (f.type === 'moveBody') return translateDrives(doc, f.id, 'translate', n, 'Move the copy', 1);
  if (f.type !== 'lpattern') return [];
  const out: Drive[] = [];
  const ax = f.dir?.dir ?? ({ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as any)[f.dir?.axis];
  const s = ax ? dot(ax, n) / Math.hypot(ax[0], ax[1], ax[2]) * (f.reverse ? -1 : 1) : 0;
  const count = valueOf(doc, f.count) ?? 1;
  if (Math.abs(s) > 1e-6) {
    const step = f.distanceType === 'extent' ? k.k / Math.max(1, count - 1) : k.k;
    out.push(...fieldDrives(doc, f.id, f.distanceType === 'extent' ? 'extent' : 'spacing', 1 / (s * step), { kind: 'spacing', name: 'Spacing', far: 0 }));
  }
  if (f.dir2) out.push(...fieldDrives(doc, f.id, 'spacing2', 1, { kind: 'spacing', name: 'Second spacing', far: 0 }));
  return out;
}

function own(c: Ctx, f: Feat, nm: Name, face: string): Drive[] {
  switch (f.type) {
    case 'extrude': case 'surfaceExtrude': return extrude(c, f, nm);
    case 'revolve': case 'surfaceRevolve': return [...thin(c, f, nm), ...(nm.entity ? [...alike(c, f, nm.entity), ...sides(c, f.sketch, nm.entity)] : []), ...shift(c, f)];
    case 'hole': return hole(c, f, nm);
    case 'chamfer': return chamfer(c, f, face);
    case 'loft': return loft(c, f, nm);
    case 'sweep': return sweep(c, f, nm);
    case 'baseFlange': case 'surfacePlanar': case 'rib': return nm.entity ? sides(c, f.sketch, nm.entity) : [];
    case 'box': case 'boundingSolid': return [];
    default: return [];
  }
}

/** The size of the chamfer, or one of the two sides it lies between (it then travels with that side and keeps its size). */
function chamfer(c: Ctx, f: Feat, face: string): Drive[] {
  const touches = c.facts.faces.filter((x) => x.id.startsWith(f.id + '.B')).length - 1;
  const out: Drive[] = ['distance', 'distance2'].flatMap((p) => fieldDrives(c.doc, f.id, p, -Math.SQRT2, { kind: 'size', name: p === 'distance' ? 'Chamfer' : 'Second leg', min: 0 }).map((d) => ({ ...d, touches })));
  if (c.depth > 1) return out;
  for (const id of c.facts.byId.get(face)?.near ?? []) {
    const g = c.facts.byId.get(id), k = g?.n ? dot(g.n, c.n) : 0;
    if (!g?.n || k < 0.2 || g.id.startsWith(f.id + '.')) continue;
    out.push(...drivesOf(c.doc, c.facts, id, g.n, c.depth + 1).filter((d) => d.kind !== 'move' && d.kind !== 'base').map((d) => scaled(d, 1 / k, { kind: 'base', far: d.far, key: `${d.key}/${k.toFixed(3)}` })));
  }
  return out;
}

const frameOf = (c: Ctx, ref: any): Frame | null => (ref?.kind === 'std' ? STDF[({ xy: 'front', xz: 'top', yz: 'right' } as any)[ref.id] ?? ref.id] ?? null : c.facts.frames.get(ref?.id) ?? null);
const sketchFrame = (c: Ctx, id: string): Frame | null => c.facts.frames.get(id) ?? frameOf(c, featOf(c.doc, id)?.plane);

/** Ways to move a plane by 1 mm per mm along `z`, its own normal. */
export function planeDrives(c: Ctx, ref: any, z: V3, far: number): Drive[] {
  if (far > 5 || !ref) return [];
  if (ref.kind === 'feature') {
    const p = featOf(c.doc, ref.id);
    if (p?.type !== 'plane') return [];
    const mode = p.mode ?? 'offset';
    const out: Drive[] = [];
    if (['offset', 'angle', 'curve'].includes(mode)) out.push(...fieldDrives(c.doc, p.id, 'offset', 1, { kind: 'move', name: 'Offset', far }));
    if (mode === 'frame' && Array.isArray(p.origin)) out.push(...translateDrives(c.doc, p.id, 'origin', z, 'Plane position', far));
    if (['offset', 'parallel', 'mid'].includes(mode)) { const b = frameOf(c, p.base); out.push(...planeDrives(c, p.base, b && dot(b.z, z) < 0 ? [-z[0], -z[1], -z[2]] : z, far + 1).map((d) => (b && dot(b.z, z) < 0 ? flipped(d) : d))); }
    return out;
  }
  if (ref.kind === 'face' && c.depth < 3) {
    const face = c.facts.byId.get(ref.id);
    const n = face?.n ?? z;
    return drivesOf(c.doc, c.facts, ref.id, n, c.depth + 1).map((d) => ({ ...(dot(n, z) < 0 ? flipped(d) : d), kind: 'base' as const, far: far + d.far, label: baseLabel(c.doc, ref.id, d) }));
  }
  return [];
}
const flipped = (d: Drive): Drive => ({ ...d, apply: (x, a) => d.apply(x, -a) });
const baseLabel = (doc: Doc, face: string, d: Drive): string => `${d.label} of ${titleOf(doc, face.slice(0, face.indexOf('.')))}`;

/** The whole feature moves with its sketch plane. */
function shift(c: Ctx, f: Feat): Drive[] {
  const sk = featOf(c.doc, f.sketch), fr = sketchFrame(c, f.sketch);
  if (!sk || !fr) return [];
  const k = dot(fr.z, c.n);
  if (Math.abs(k) < 1e-6) return [];
  return planeDrives(c, sk.plane, fr.z, 1).map((d) => scaled(d, 1 / k, d.kind === 'move' ? { label: `Move the whole ${nounOf(f)}` } : {}));
}
const scaled = (d: Drive, k: number, o: Partial<Drive> = {}): Drive => ({ ...d, ...o, apply: (x, a) => d.apply(x, a * k) });

function thin(c: Ctx, f: Feat, nm: Name): Drive[] {
  if (!f.thin || !nm.tail?.startsWith('W')) return [];
  const mid = f.thin.side === 'mid';
  return ['thin.thickness', 'thin.thickness2'].flatMap((p) => fieldDrives(c.doc, f.id, p, mid ? 2 : 1, { kind: 'thickness', name: 'Wall thickness', min: 0, symmetric: mid }));
}

function extrude(c: Ctx, f: Feat, nm: Name): Drive[] {
  const fr = sketchFrame(c, f.sketch), sk = featOf(c.doc, f.sketch);
  if (!fr || !sk) return [];
  if (nm.role[0] !== 'C') {
    const out = [...thin(c, f, nm)];
    if (nm.tail?.startsWith('E')) for (const e of looseEnds(sk)) if (Math.abs(dot2(e.dir, to2d(fr, c.n))) > 0.999) out.push(...endDrives(c, f.sketch, e.corner, e.dir, 'End of the wall'));
    if (nm.entity) out.push(...alike(c, f, nm.entity), ...sides(c, f.sketch, nm.entity));
    // a sloped wall also moves when the feature slides along its axis
    return Math.abs(dot(fr.z, c.n)) > 1e-3 ? [...out, ...shift(c, f)] : out;
  }
  const inward = f.op === 'cut' || f.op === 'intersect';
  const dir = (inward ? -1 : 1) * (f.flip ? -1 : 1);
  const up = nm.role === 'C1' ? 1 : -1;                       // the cap at the + end of the sketch normal, or at the - end
  const k = c.copied ? up * (inward ? -1 : 1) : dot(fr.z, c.n);  // the face normal along the sketch normal
  if (Math.abs(k) < 1e-6) return [];
  const end = f.end ?? 'blind';
  const planes = planeDrives(c, sk.plane, fr.z, 0);
  const whole = shift(c, f);
  if (end === 'mid') {
    const grow = fieldDrives(c.doc, f.id, 'depth', (2 * up) / k, { kind: 'size', name: 'Depth', symmetric: true, min: 0 });
    const half = fieldDrives(c.doc, f.id, 'depth', up / k, { kind: 'size', name: 'Depth', min: 0 })[0];
    const one = half && planes[0] ? [both(half, scaled(planes[0], 0.5 / k), { kind: 'start', label: 'Depth, this side only', symmetric: false })] : [];
    return [...grow, ...one, ...whole];
  }
  const far = up === dir;
  if (far) {
    if (end === 'blind') return [...fieldDrives(c.doc, f.id, 'depth', dir / k, { kind: 'size', name: 'Depth', min: 0 }), ...whole];
    if (end === 'offsetFromFace') { const b = endFace(c, f); return [...fieldDrives(c.doc, f.id, 'offset', 1, { kind: 'size', name: 'Offset from the face' }), ...b]; }
    if (end === 'upToFace' || end === 'upToNext') return endFace(c, f);
    return [];
  }
  // the end it starts at: move the plane and keep the far end where it is
  const comp = end === 'blind' ? fieldDrives(c.doc, f.id, 'depth', -dir / k, { kind: 'size', name: 'Depth', min: 0 })[0] : undefined;
  const starts = planes.map((p) => { const q = scaled(p, 1 / k); return comp ? both(q, comp, { kind: p.kind === 'move' ? 'start' : p.kind, label: p.kind === 'move' ? 'Start of the ' + nounOf(f) : p.label, far: p.far }) : q; });
  return [...starts, ...whole];
}
const endFace = (c: Ctx, f: Feat): Drive[] => {
  const id = typeof f.endRef === 'string' ? f.endRef : f.endRef?.id, face = c.facts.byId.get(id);
  return face?.n && c.depth < 3 ? drivesOf(c.doc, c.facts, id, face.n, c.depth + 1).map((d) => ({ ...(dot(face.n!, c.n) < 0 ? flipped(d) : d), far: d.far + 1, kind: 'base' as const, label: baseLabel(c.doc, id, d) })) : [];
};
const dot2 = (a: V2, b: V2): number => a[0] * b[0] + a[1] * b[1];

function hole(c: Ctx, f: Feat, nm: Name): Drive[] {
  const step = f.kind === 'cbore' && nm.entity === 'h2';
  const out = step ? fieldDrives(c.doc, f.id, 'cboreDepth', -1, { kind: 'size', name: 'Counterbore depth', min: 0 }) : [];
  if (f.end === 'blind' || f.end === undefined) out.push(...fieldDrives(c.doc, f.id, 'depth', -1, { kind: 'size', name: 'Hole depth', min: 0 }));
  return [...out, ...shift(c, f)];
}

/** Moving the loose end of a chain: the dimensions that place it, or the end itself. */
function endDrives(c: Ctx, sketch: string, corner: string, dir: V2, label: string): Drive[] {
  const sk = featOf(c.doc, sketch)!, at = (s: Feat): V2 => { const p = s.points.find((x: { id: string }) => x.id === corner); return [p.x, p.y]; }, p0 = at(sk);
  const gone = (s: Feat): number | null => { const p = at(s), d: V2 = [p[0] - p0[0], p[1] - p0[1]], t = dot2(d, dir); return Math.abs(d[0] - dir[0] * t) + Math.abs(d[1] - dir[1] * t) < 1e-7 ? t : null; };
  const free: Drive = { key: `${sketch}.end.${corner}`, kind: 'side', label, far: 0, numbers: [{ feature: sketch, path: `points.${corner}`, name: label, from: 0 }], apply: (d, a) => withFeat(d, sketch, (s) => moveEnd(s, corner, a)) };
  return [...dimDrives(c, sketch, gone, 1, [corner], () => 'Length'), free];
}

function sweep(c: Ctx, f: Feat, nm: Name): Drive[] {
  const path = typeof f.path === 'string' ? f.path : f.path?.id, sk = featOf(c.doc, path);
  const out: Drive[] = [];
  if (nm.role[0] === 'C') {
    const fr = sketchFrame(c, path);
    if (sk?.type === 'sketch' && fr) for (const e of looseEnds(sk)) { const k = dot2(e.dir, to2d(fr, c.n)); if (c.copied || k > 0.999) out.push(...endDrives(c, path, e.corner, e.dir, `Length of the ${nounOf(f)}`)); }
    out.push(...shift(c, f));
  } else if (nm.entity) out.push(...sides(c, f.sketch, nm.entity));
  return out;
}

function loft(c: Ctx, f: Feat, nm: Name): Drive[] {
  const ids: string[] = (f.sketches ?? []).filter((x: unknown) => typeof x === 'string');
  if (nm.role[0] === 'C') return shift(c, { ...f, sketch: ids[nm.role === 'C1' ? ids.length - 1 : 0] }).map((d) => (d.kind === 'move' ? { ...d, label: `Length of the loft` } : d));
  const first = featOf(c.doc, ids[0]), i = (first?.entities as Ent[] | undefined)?.findIndex((e) => e.id === nm.entity) ?? -1;
  if (i < 0 || !nm.entity) return [];
  // the same side of every section, so the wall stays flat and parallel to itself
  let all: Drive | null = null;
  for (const id of ids) {
    const sk = featOf(c.doc, id), e = (sk?.entities as Ent[] | undefined)?.find((x) => x.id === nm.entity) ?? sk?.entities?.[i];
    const s = e ? sides(c, id, e.id).find((d) => d.key.endsWith('.slide')) : undefined;
    if (!s) return [];
    all = all ? both(all, s, {}) : s;
  }
  return all ? [all] : [];
}

/** The same side of every shape that is drawn like this one. */
function alike(c: Ctx, f: Feat, entity: string): Drive[] {
  const sk = featOf(c.doc, f.sketch), fr = sketchFrame(c, f.sketch);
  if (sk?.type !== 'sketch' || !fr || c.depth) return [];
  const id = lineId(sk, entity), n0 = id ? normalOf(sk, id) : null;
  if (!id || !n0) return [];
  const k = dot2(to2d(fr, c.n), n0), n: V2 = k < 0 && !c.copied ? [-n0[0], -n0[1]] : n0, rate = c.copied || Math.abs(k) < 1e-6 ? 1 : 1 / Math.abs(k);
  const same = equalFeatures(c.doc, f), group = same.map((g) => featOf(c.doc, g.sketch)!), stem = (g: Feat, e: string): string => `${g.id}.S.${e}`;
  const real = c.facts.byStem.has(stem(f, id)) ? (s: string, e: string): boolean => same.some((g) => g.sketch === s && c.facts.byStem.has(stem(g, e))) : undefined;
  const cut = f.op === 'cut' || f.op === 'intersect', teeth = alikeTeeth(sk, id, n), many = teeth ?? alikeLoops(group, id, n, cut, real);
  if (!many) return [];
  const way = byDimensions(c, many) ?? freely(c.doc, many), go = way && onTheWay(way, c.doc);
  if (!go) return [];
  const name = `All ${many.count} ${many.what} alike`;
  return [{ key: `${sk.id}.${id}.all`, kind: 'side', label: name, far: 0, all: { count: many.count, what: many.what, even: many.even, faces: real && many.sides.flatMap((s) => same.filter((g) => g.sketch === s.sketch).map((g) => stem(g, s.id))) },
    numbers: many.sides.map((s) => ({ feature: s.sketch, path: `entities.${s.id}`, name: 'Side', from: 0 })), apply: (d, a) => (a ? go(d, a * rate) : d) }];
}
type Go = (d: Doc, a: number) => Doc | null;
const bySketch = (m: Alike): Map<string, SideRef[]> => { const out = new Map<string, SideRef[]>(); for (const s of m.sides) out.set(s.sketch, [...(out.get(s.sketch) ?? []), s]); return out; };
/** Shapes in sketches of their own are looked at together: they must not run into each other either. */
function apart(a: Doc, b: Doc, ids: string[]): boolean {
  const one = (d: Doc): Feat => { const l = ids.map((i) => featOf(d, i)!); return l.length === 1 ? l[0] : merged(l); };
  return !collides(one(a), one(b));
}
const joined = new WeakMap<object, Feat>();
function merged(l: Feat[]): Feat {
  const old = joined.get(l[0]);
  if (old && old.of.every((x: Feat, i: number) => x === l[i])) return old;
  const re = (i: number, v: any): any => (typeof v === 'string' ? `${i}/${v}` : Array.isArray(v) ? v.map((x) => re(i, x)) : v);
  const out: Feat = { id: 'all', type: 'sketch', of: l, points: l.flatMap((s, i) => s.points.map((p: Ent) => ({ ...p, id: re(i, p.id) }))),
    entities: l.flatMap((s, i) => s.entities.map((e: Ent) => ({ ...e, id: re(i, e.id), p1: re(i, e.p1), p2: re(i, e.p2), c: re(i, e.c), pts: re(i, e.pts) }))) };
  joined.set(l[0], out);
  return out;
}
/** Shapes far apart again behind each other are no answer: every place on the way must be possible too (looked at by halving). */
function onTheWay(go: Go, doc: Doc): Go {
  const good = [0, 0], bad = [Infinity, Infinity];
  return (d, a) => {
    if (d !== doc) return go(d, a);
    const i = a > 0 ? 1 : 0, x = Math.abs(a);
    if (x >= bad[i]) return null;
    for (let y = x / 2; y > Math.max(good[i], 0.05); y /= 1.5) if (!go(d, a > 0 ? y : -y)) { bad[i] = Math.min(bad[i], y); return null; }
    const out = go(d, a);
    if (out) good[i] = Math.max(good[i], x); else bad[i] = Math.min(bad[i], x);
    return out;
  };
}
/** Moves the sides themselves, with the sides next to them kept on their lines if there is room for that. Null when a dimension holds one of them. */
function freely(doc: Doc, m: Alike): Go | null {
  const groups = bySketch(m), way = (stiff: boolean): Go => (d, a) => {
    let out: Doc | null = d;
    for (const [sk, l] of groups) out = out && withFeat(out, sk, (s) => moveSides(s, l, a, stiff));
    return out && apart(d, out, [...groups.keys()]) ? out : null;
  };
  return [way(false), way(true)].find((go) => go(doc, 0.3) && go(doc, -0.3)) ?? [way(false), way(true)].find((go) => go(doc, 0.01) ?? go(doc, -0.01)) ?? null;
}
/** The dimension that moves side `s` and the least besides it, and by how much it has to change for a millimetre: told from how the sketch begins to move.
 * Null when there is none, undefined when that cannot be told. */
/** A rate that is a plain number but for the dust of the solve. */
const plain = (x: number): number => { const r = Math.round(x * 1e4) / 1e4; return Math.abs(x - r) < 1e-7 * Math.max(1, Math.abs(x)) ? r : x; };
function firstOrder(sk: Feat, s: SideRef, keep: string[]): { dim: string; rate: number } | null | undefined {
  const all = ((sk.constraints ?? []) as Con[]).filter((q) => isDim(q) && !(q.expr && String(q.expr).trim()));
  const ids = (sk.points as Array<{ id: string }>).map((p) => p.id), react = all.length ? piece(() => reactions(sk, all.map((q) => q.id), keep, [...keep, ...ids])) : null;
  if (!react) return undefined;
  let best: { dim: string; rate: number; k: number } | null = null;
  for (const q of all) {
    const go = react.get(q.id)!, t = go.slice(0, keep.length).map((v) => dot2(v, s.n)), way = Math.max(...go.map(([x, y]) => Math.hypot(x, y)));
    if (Math.abs(t[0]) < 1e-3 || t.some((x) => Math.abs(x - t[0]) > 1e-5 * way)) continue;         // it stays, or it turns
    const k = go.slice(keep.length).filter(([x, y]) => Math.hypot(x, y) > 1e-3 * Math.abs(t[0])).length;
    if (!best || k < best.k) best = { dim: q.id, rate: 1 / t[0], k };
  }
  if (!best) return null;
  // in a loose sketch the rest gives way a little in this count, not in the solve: tried once
  const { dim, rate } = best, v = Number(all.find((q) => q.id === dim)!.value) + 0.01 * rate, b = setDim(sk, dim, v, keep), t = b && sideTravel(sk, b, s.id, s.n);
  return t ? { dim, rate: plain((0.01 * rate) / t) } : undefined;
}
interface Together<S> { /** One side for each dimension. */ own: S[]; /** The dimensions of `now` changed so that each side goes that far. */ change(far: number[], now: Feat): Map<string, number> }
/** Many sides at once, each by its own dimension. Null when they have to be done one after the other. */
function together<S extends SideRef & { dim: string }>(sk: Feat, dims: S[]): Together<S> | null {
  const own = [...new Map(dims.map((s) => [s.dim, s])).values()], ends = own.map((s) => endsOfLine(sk, s.id)[0]);
  if (own.length < 2 || own.length > 200 || !firm(sk)) return null;
  const react = piece(() => reactions(sk, own.map((s) => s.dim), [], ends)), n = own.length;
  const per = react && eliminate(own.map((s, i) => Float64Array.from([...own.map((d) => dot2(react.get(d.dim)![i], s.n)), ...own.map((_, j) => (i === j ? 1 : 0))])), n, n);
  if (!per?.every((l) => l.every((v) => Math.abs(v) < 1e3))) return null;
  const rate = per.map((l) => l.map(plain));
  return { own, change: (far, now) => new Map(own.map((s, i) => [s.dim, clean(rate.reduce((v, l, j) => v + l[i] * far[j], Number((now.constraints as Con[]).find((q) => q.id === s.dim)!.value)))])) };
}
/** One dimension for each side, unless it already came along with another. */
function byDimensions(c: Ctx, m: Alike): Go | null {
  const dims: Array<SideRef & { dim: string; rate: number }> = [];
  for (const s of m.sides) {
    const sk = featOf(c.doc, s.sketch)!, keep = endsOfLine(sk, s.id), travel = (t: Feat): number | null => sideTravel(sk, t, s.id, s.n);
    const quick = firstOrder(sk, s, keep);
    if (quick !== undefined) { if (!quick) return null; dims.push({ ...s, ...quick }); continue; }
    const h = 0.01, was = new Map((sk.points as Array<{ id: string; x: number; y: number }>).map((p) => [p.id, p]));
    const stirred = (t: Doc): number => (featOf(t, s.sketch)!.points as Array<{ id: string; x: number; y: number }>).filter((p) => Math.hypot(p.x - was.get(p.id)!.x, p.y - was.get(p.id)!.y) > 1e-5).length;
    // the one that moves the least besides the side
    const best = dimDrives(c, s.sketch, travel, 1, keep, () => '').filter((x) => x.kind === 'dimension').flatMap((x) => { const t = x.apply(c.doc, h); return t ? [{ d: x, t, k: stirred(t) }] : []; }).sort((x, y) => x.k - y.k)[0];
    if (!best) return null;
    const { d, t } = best, v0 = d.numbers[0].from;
    dims.push({ ...s, dim: d.numbers[0].path.split('.')[1], rate: plain((d.read!(t)! - v0) / h) });
  }
  const once = [...bySketch(m).keys()].map((id) => ({ id, by: together(featOf(c.doc, id)!, dims.filter((s) => s.sketch === id)) }));
  return (doc, a) => {
    let out: Doc | null = doc;
    const left = (s: SideRef): number | null => { const t = sideTravel(featOf(doc, s.sketch)!, featOf(out!, s.sketch)!, s.id, s.n); return t === null ? null : Math.abs(t) < 1e-7 ? a : a - t; };   // the others stirred it by dust only
    for (const { id, by } of once) for (let i = 0; by && out && i < 3; i++) {
      const rest = by.own.map((s) => left(s) ?? NaN);
      if (!rest.some((x) => Math.abs(x) > 1e-8)) break;
      const to = by.change(rest, featOf(out, id)!);
      if (![...to.values()].every((v) => v > 0)) break;                              // through zero: one after the other
      out = withFeat(out, id, (sk) => setDims(sk, to));
    }
    if (!out) return null;
    for (const s of dims) {
      const rest = left(s);
      if (rest === null) return null;
      if (Math.abs(rest) < 1e-7) continue;
      const sk = featOf(out, s.sketch)!, v0 = Number((sk.constraints as Con[]).find((q) => q.id === s.dim)!.value);
      for (let v = v0 + rest * s.rate, i = 0; i < 3; i++) {          // what is still missing, once or twice more
        const next = setDim(sk, s.dim, clean(v), endsOfLine(sk, s.id));
        out = next && withFeat(out, s.sketch, () => next);
        if (!out) return null;
        const more = left(s);
        if (more === null) return null;
        if (Math.abs(more) < 1e-8) break;
        v += more * s.rate;
      }
    }
    return dims.every((s) => Math.abs(left(s) ?? 1) < 1e-6) && apart(doc, out, [...bySketch(m).keys()]) ? out : null;
  };
}

/** Moving the sketch line `id`: its driving dimensions, the variables behind them, the free side itself, and its whole outline. */
export function sides(c: Ctx, sketch: string, entity: string): Drive[] {
  const sk = featOf(c.doc, sketch), fr = sketchFrame(c, sketch);
  if (sk?.type !== 'sketch' || !fr) return [];
  const id = lineId(sk, entity), n0 = id ? normalOf(sk, id) : null;
  if (!id || !n0) return [];
  const p = to2d(fr, c.n), k0 = dot2(p, n0);
  const slope = c.copied || Math.abs(k0) < 1e-6 ? 1 : Math.abs(k0);
  const n: V2 = k0 < 0 && !c.copied ? [-n0[0], -n0[1]] : n0;
  const rate = 1 / slope;                                  // side travel per mm of face travel (more than 1 on a drafted wall)
  const across = acrossOf(sk, id, n), word = across?.dir === 'x' ? 'Width' : across?.dir === 'y' ? 'Height' : 'Side position';
  const out: Drive[] = [];
  const ref = (path: string, name: string, from: number) => ({ feature: sketch, path, name, from });

  const travelOf = (t: Feat): number | null => sideTravel(sk, t, id, n);
  const dims = dimDrives(c, sketch, travelOf, rate, endsOfLine(sk, id), (v) => (word !== 'Side position' && Math.abs(v - (across?.span ?? 0)) < 1e-6 ? word : 'Distance'));
  out.push(...dims);
  const alone = across && sideAlone(c, sketch, id, n, dims);
  if (alone) out.push(alone);
  const free = (mode: SideMode, label: string, from: number, kind: Drive['kind']): Drive => ({
    key: `${sketch}.${id}.${mode}`, kind, label, far: 0, numbers: [ref(`entities.${id}`, label, from)],
    apply: (d, a) => withFeat(d, sketch, (s) => moveSide(s, id, n, a * rate, mode)),
  });
  const span = (d: Doc): number | null => { const s = featOf(d, sketch); return s && across ? (acrossOf(s, id, n)?.span ?? null) : null; };
  const main = { ...free('slide', word, across?.span ?? 0, 'side'), read: span };
  const user = c.doc.features.find((f) => f.sketch === sketch && f.type !== 'sketch');
  // an outline centred on the origin can stay centred: the opposite side goes the other way by as much
  const other = across?.dir ? oppositeOf(sk, id, n) : null;
  if (other && across && Math.abs(sideAt(sk, id, n) + sideAt(sk, other, n)) < 1e-6) {
    const m: V2 = [-n[0], -n[1]];
    out.push({ ...main, key: `${sketch}.${id}.both`, label: `${word}, both sides`, far: 1, read: undefined, numbers: [...main.numbers, ref(`entities.${other}`, word, across.span)],
      apply: (d, a) => withFeat(d, sketch, (s) => { const h = moveSide(s, id, n, a * rate); return h && Math.abs(sideTravel(s, h, other, m) ?? 1) < 1e-9 ? moveSide(h, other, m, a * rate) : null; }) });
  }
  out.push(main, { ...free('stiff', `${word}, corners only`, across?.span ?? 0, 'side'), read: span }, free('whole', `Move the whole ${user ? nounOf(user) : 'outline'}`, 0, 'move'));
  return out;
}

/** The dimensions of a sketch that move something, and the variables behind them. `travelOf` measures how far it went in a changed sketch; `keep` are its points. */
function dimDrives(c: Ctx, sketch: string, travelOf: (s: Feat) => number | null, rate: number, keep: string[], nameOf: (v: number) => string): Drive[] {
  const sk = featOf(c.doc, sketch)!, out: Drive[] = [];
  const all = ((sk.constraints ?? []) as Con[]).filter(isDim), react = all.length > 4 ? piece(() => reactions(sk, all.map((q) => q.id), keep, keep)) : null;
  for (const q of all) {
    if (react && !react.get(q.id)!.some(([x, y]) => Math.hypot(x, y) > 1e-5)) continue;      // it does not touch what is pulled
    const v0 = Number(q.value);
    if (q.expr && String(q.expr).trim()) {
      for (const v of rootVariables(c.doc, String(q.expr))) {
        const x0 = scopeOf(c.doc).values[v];
        const go = (d: Doc, x: number): number | null => { const s = resolved(withVariable(d, v, x), sketch); return s ? travelOf(s) : null; };
        const h = Math.max(1e-3, Math.abs(x0) * 1e-3), t = go(c.doc, x0 + h) ?? go(c.doc, x0 - h);
        if (t === null || Math.abs(t) < 1e-9 || out.some((d) => d.key === `var.${v}`)) continue;
        out.push({ key: `var.${v}`, kind: 'variable', label: v, far: 0, numbers: [{ feature: '', path: v, name: v, from: x0 }], read: (d) => scopeOf(d).values[v] ?? null,
          apply(d, a) { if (!a) return d; const x = root((y) => go(d, y), x0, a * rate); return x === null ? null : withVariable(d, v, clean(x)); } });
      }
      continue;
    }
    let last: { v: number; s: Feat | null } | undefined;       // the solve that finds the value is also the answer
    const solved = (v: number): Feat | null => { if (last?.v !== v) last = { v, s: setDim(sk, q.id, v, keep) }; return last.s; };
    const at = (v: number): number | null => { const s = solved(v); return s ? travelOf(s) : null; };
    const h = Math.max(1e-3, Math.abs(v0) * 1e-3);
    let t = at(v0 + h), slope = (t ?? 0) / h;
    if (t === null) { t = at(v0 - h); slope = -(t ?? 0) / h; }
    if (t === null || Math.abs(t) < 1e-3 * h) continue;
    slope = plain(slope);
    const name = q.type === 'angle' ? 'Angle' : q.type === 'radius' ? 'Radius' : q.type === 'diameter' ? 'Diameter' : nameOf(v0);
    out.push({ key: `${sketch}.${q.id}`, kind: 'dimension', label: name, far: 0, numbers: [{ feature: sketch, path: `constraints.${q.id}`, name, from: v0 }],
      read: (d) => Number((featOf(d, sketch)?.constraints as Con[] | undefined)?.find((x) => x.id === q.id)?.value ?? NaN),
      apply(d, a) {
        if (!a) return d;
        const v = root((x) => at(clean(x)), v0, a * rate, slope, 1e-9);
        return v === null ? null : withFeat(d, sketch, (s) => (s === sk ? solved(clean(v)) : null));
      } });
  }
  return out;
}

/** A dimension that places the side moves the whole outline. With the dimension across it as well, the opposite side stays: two numbers. */
function sideAlone(c: Ctx, sketch: string, id: string, n: V2, dims: Drive[]): Drive | null {
  const sk = featOf(c.doc, sketch)!, other = oppositeOf(sk, id, n);
  const plain = dims.filter((d) => d.kind === 'dimension');
  if (!other || !plain.length) return null;
  const rest = (s: Feat): number | null => sideTravel(sk, s, other, n);
  const mineAt = endsOfLine(sk, id), restAt = endsOfLine(sk, other), all = (sk.constraints as Con[]).filter(isDim);
  const react = all.length > 4 ? piece(() => reactions(sk, all.map((q) => q.id), restAt, [...mineAt, ...restAt])) : null;
  const stirs = (q: Con, from: number, to: number): boolean => react!.get(q.id)!.slice(from, to).some(([x, y]) => Math.abs(x * n[0] + y * n[1]) > 1e-5);
  for (const d of plain) {
    const moved = d.apply(c.doc, 0.01), s = moved && featOf(moved, sketch), t = s && rest(s);
    if (!t || Math.abs(t) < 1e-6) continue;
    const mine = d.numbers[0].path.split('.')[1];
    for (const q of (sk.constraints as Con[])) {
      if (!isDim(q) || q.id === mine || (q.expr && String(q.expr).trim())) continue;
      if (react && (stirs(q, 0, mineAt.length) || !stirs(q, mineAt.length, mineAt.length + restAt.length))) continue;
      const v0 = Number(q.value), hold = restAt;
      const back = (st: Feat, v: number): number | null => { const r = setDim(st, q.id, v, hold); return r ? sideTravel(sk, r, other, n) : null; };
      const h = Math.max(1e-3, Math.abs(v0) * 1e-3), g = setDim(sk, q.id, v0 + h, hold), gm = g && sideTravel(sk, g, id, n), go = g && rest(g);
      if (gm === null || !go || Math.abs(gm) > 1e-7) continue;                       // it must move the opposite side and leave this one
      return { ...d, key: `${d.key}+${q.id}`, kind: 'start', far: 2, label: 'This side only', read: undefined, numbers: [...d.numbers, { feature: sketch, path: `constraints.${q.id}`, name: 'Distance', from: v0 }],
        apply(doc, a) {
          const one = d.apply(doc, a), st = one && featOf(one, sketch);
          if (!st) return null;
          const v = root((y) => { const r = back(st, y); return r === null ? null : r - (rest(st) ?? 0); }, v0, -(rest(st) ?? 0));
          return v === null ? null : withFeat(one!, sketch, (x) => setDim(x, q.id, clean(v), hold));
        } };
    }
  }
  return null;
}

/** The entity a face tag stands for: the id itself, or with the letters a rib or lip adds taken off. */
function lineId(sk: Feat, tag: string): string | null {
  const ids = new Set((sk.entities as Ent[] | undefined)?.map((e) => e.id));
  for (let t = tag; t; t = t.slice(0, -1)) if (ids.has(t)) return t;
  return null;
}

/** The sketch as the kernel will solve it when its expressions changed. */
export function resolved(doc: Doc, sketch: string): Feat | null {
  const sk = featOf(doc, sketch);
  if (!sk) return null;
  let s = sk, any = false, over = false;
  const constraints = ((sk.constraints ?? []) as Con[]).map((q) => {
    if (!q.expr || !String(q.expr).trim()) return q;
    const v = valueOf(doc, '=' + String(q.expr).replace(/^\s*=/, ''));
    if (v === null || Math.abs(v - Number(q.value)) <= 1e-12) return q;
    if (/^[hv]dist$/.test(q.type) && v < 0 !== Number(q.value) < 0) over = true;        // past zero the side would be read off the new place, and flip
    any = true;
    return { ...q, value: v };
  });
  if (over) return null;
  if (any) s = { ...sk, constraints };
  return any ? setDim(s, '', 0, [], sk, true) : sk;
}

/** Every number in the history the face could depend on, nudged one at a time: for faces the names say nothing useful about. */
export function anyNumbers(doc: Doc, face: string, max = 60, facts?: Facts, n?: V3): Drive[] {
  const nm = parseName(doc, face);
  const out: Drive[] = [];
  const seen = new Set<string>();
  const queue: Array<[string, number]> = [...(nm?.feature ? [[nm.feature, 0] as [string, number]] : []), ...(nm?.copies ?? []).map((k) => [k.feature, 0] as [string, number])];
  if (!queue.length) for (const f of [...doc.features].reverse()) if (f.type !== 'sketch') queue.push([f.id, 1]);
  const ids = new Set(doc.features.map((f) => f.id));
  const rest = doc.features.filter((f) => f.type !== 'sketch' && f.type !== 'plane').map((f) => [f.id, 3] as [string, number]);
  while ((queue.length || rest.length) && out.length < max) {
    const [id, far] = queue.shift() ?? rest.shift()!;
    if (seen.has(id) || far > 6) continue;
    seen.add(id);
    const f = featOf(doc, id);
    if (!f) continue;
    const walk = (o: any, path: string, depth: number): void => {
      if (out.length >= max || depth > 4) return;
      if (typeof o === 'string' && ids.has(o)) { queue.push([o, far + 1]); return; }
      if (typeof o === 'string' && /^[^@]+\.[A-Z]/.test(o)) { const q = parseName(doc, o); if (q?.feature) queue.push([q.feature, far + 1]); }
      if (typeof o === 'number' || isExpr(o)) { if (valueOf(doc, o) !== null && !/^(count|seq|segments|edges|at|twistCentre|kFactor|visible)/.test(path) && !/\.at\.|^place\.[xyz]\.|Dir\./.test(path)) out.push(...fieldDrives(doc, id, path, 1, { kind: 'other', name: wordOf(path), far })); return; }
      if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, path ? `${path}.${k}` : k, depth + 1);
    };
    for (const [k, v] of Object.entries(f)) {
      if (['id', 'type', 'name', 'constraints', 'group', 'origin', 'seq', 'gear', 'prop', 'cornerHoles', 'part', 'op', 'body'].includes(k) && !(k === 'origin' && Array.isArray(v))) continue;
      if (f.type === 'sketch' && (k === 'points' || k === 'entities')) continue;
      walk(v, k, 0);
    }
    if (f.type === 'sketch' && facts && n) {
      const fr = facts.frames.get(id);
      for (const e of (f.entities ?? []) as Ent[]) {
        const m = fr && e.type === 'line' && !e.construction && out.length < max ? normalOf(f, e.id) : null;
        if (m && Math.abs(dot2(m, to2d(fr!, n))) > 0.7) out.push(...sides({ doc, facts, n, copied: false, depth: 0 }, id, e.id).filter((d) => d.kind !== 'move' && !d.key.endsWith('.stiff')).map((d) => ({ ...d, far })));
      }
    }
    if (f.type === 'sketch') for (const e of (f.entities ?? []) as Ent[]) if (e.type === 'circle' && out.length < max) out.push({ key: `${id}.${e.id}.r`, kind: 'other', label: 'Radius', far, numbers: [{ feature: id, path: `entities.${e.id}.r`, name: 'Radius', from: e.r }], apply: (d, a) => withFeat(d, id, (s) => { const i = s.entities.findIndex((x: Ent) => x.id === e.id); return s.entities[i].r + a > 0 ? setPath(s, `entities.${i}.r`, clean(s.entities[i].r + a)) : null; }) });
  }
  return out;
}
export { getPath };
