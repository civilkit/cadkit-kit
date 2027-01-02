// What the stress panel draws over the part (held faces, loads, the peak) and what it calls a face. Pure geometry.
import { bboxDiagonal, formatValue, lowestStressNode, type LoadItem, type ResultView, type V3 } from './feaModel';
import type { FeaResult, FeaSurface } from './types';
import { componentOfName, insertIds } from '../assembly/model';
import { distance } from '../mech/stress/request';
import { t } from '../i18n';

export interface Anchor { at: V3; normal: V3; /** one outward direction over the whole face */ flat: boolean; area: number; /** where symbols go: `at`, or a grid over a large flat face */ spread: V3[] }
/** A flat face this large against the part's size (area over diagonal squared) gets a grid of symbols. */
const LARGE = 0.08;

function gridOn(list: Array<{ p: [V3, V3, V3] }>, n: V3, area: number): V3[] {
  const u = unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(n, u);
  const pts = list.flatMap((x) => x.p);
  const us = pts.map((q) => dot(q, u)), vs = pts.map((q) => dot(q, v)), depth = dot(pts[0]!, n);
  const u0 = Math.min(...us), v0 = Math.min(...vs), du = Math.max(...us) - u0, dv = Math.max(...vs) - v0;
  const out: V3[] = [], STEPS = [1 / 6, 1 / 2, 5 / 6];
  for (const a of STEPS) for (const b of STEPS) {
    const q = [0, 1, 2].map((k) => u[k]! * (u0 + a * du) + v[k]! * (v0 + b * dv) + n[k]! * depth) as V3;
    if (list.some((x) => distance(q, ...x.p) < 1e-6 * Math.sqrt(area))) out.push(q);
  }
  return out;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

/** A point on each face with the outward normal there: the face's true centre where that is on the face, else the
 *  triangle centre nearest to it (a ring, a tube, a face with a hole in the middle). */
export function faceAnchors(s: FeaSurface): Map<string, Anchor> {
  const tris = new Map<string, Array<{ p: [V3, V3, V3]; c: V3; n: V3; area: number }>>();
  const p = s.positions;
  for (let i = 0; i < s.triFace.length; i++) {
    const name = s.faces[s.triFace[i]!];
    if (name === undefined) continue;
    const [a, b, c] = [0, 3, 6].map((k) => [p[9 * i + k]!, p[9 * i + k + 1]!, p[9 * i + k + 2]!] as V3) as [V3, V3, V3];
    const n = cross(sub(b, a), sub(c, a));
    const len = Math.hypot(...n);
    if (!len) continue;
    let list = tris.get(name);
    if (!list) tris.set(name, (list = []));
    list.push({ p: [a, b, c], c: [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as V3, n: unit(n), area: len / 2 });
  }
  const out = new Map<string, Anchor>();
  const span = bboxDiagonal(s);
  for (const [name, list] of tris) {
    let area = 0;
    const mid: V3 = [0, 0, 0], sum: V3 = [0, 0, 0];
    for (const x of list) { area += x.area; for (let k = 0; k < 3; k++) { mid[k]! += x.c[k]! * x.area; sum[k]! += x.n[k]! * x.area; } }
    for (let k = 0; k < 3; k++) mid[k]! /= area;
    const mean = unit(sum);
    const flat = list.every((x) => dot(x.n, mean) > 0.999);
    let near = list[0]!, best = Infinity;
    for (const x of list) { const d = Math.hypot(...sub(x.c, mid)); if (d < best) { best = d; near = x; } }
    const on = flat && list.some((x) => distance(mid, ...x.p) < 1e-6 * Math.sqrt(area));
    const at = on ? mid : near.c;
    const grid = flat && area > LARGE * span * span ? gridOn(list, mean, area) : [];
    out.set(name, { at, normal: near.n, flat, area, spread: grid.length > 1 ? grid : [at] });
  }
  return out;
}

function sideKey(a: Anchor, up: 'y' | 'z'): string {
  if (!a.flat) return 'fea.face.curved';
  const [x, y, z] = a.normal;
  const upward = up === 'z' ? z : y, toFront = up === 'z' ? -y : z;
  const parts: Array<[number, string]> = [[upward, 'top'], [-upward, 'bottom'], [toFront, 'front'], [-toFront, 'back'], [x, 'right'], [-x, 'left']];
  const hit = parts.find(([v]) => v > 0.9);
  return hit ? `fea.face.${hit[1]}` : 'fea.face.slope';
}

/** "Extrude 1, top": what owns the face and the side it looks to; faces that would read the same are numbered. */
export function faceTitles(anchors: ReadonlyMap<string, Anchor>, nameOf: (face: string) => string | undefined, up: 'y' | 'z'): Map<string, string> {
  const raw = [...anchors].map(([face, a]) => ({ face, title: t(sideKey(a, up), { name: nameOf(face) ?? t('fea.face.unnamed') }) }));
  const count = new Map<string, number>(), seen = new Map<string, number>();
  for (const r of raw) count.set(r.title, (count.get(r.title) ?? 0) + 1);
  return new Map(raw.map((r) => {
    if (count.get(r.title) === 1) return [r.face, r.title];
    const n = (seen.get(r.title) ?? 0) + 1;
    seen.set(r.title, n);
    return [r.face, `${r.title} ${n}`];
  }));
}

/** What owns a face, by name: the inserted part in an assembly, else the feature; its own name, else its type as the
 *  tree shows it. */
export function featureTitle(doc: { features: ReadonlyArray<{ id: string; type: string; name?: unknown }> } | null | undefined, face: string): string | undefined {
  if (!doc) return undefined;
  const id = componentOfName(face, insertIds(doc as never)) ?? face.split('.')[0];
  const f = doc.features.find((x) => x.id === id);
  if (!f) return undefined;
  return typeof f.name === 'string' && f.name ? f.name : t('feature.' + f.type, undefined, f.type);
}

export type Mark =
  /** `more`: further places for the same symbol on a large face */
  | { kind: 'support'; key: string; at: V3; normal: V3; more?: V3[] }
  /** `nth`: its place among the loads on the same face */
  | { kind: 'load'; key: string; at: V3; normal: V3; dir: V3; push: boolean; label: string; nth: number; /** arrow length against the largest load of its kind, 0.4 to 1 */ length?: number; more?: V3[] }
  | { kind: 'min'; key: string; at: V3; around?: V3[]; label: string }
  /** `around`: the way each analysed triangle at the peak faces (several on an edge or corner) */
  | { kind: 'peak'; key: string; at: V3; around?: V3[]; label: string };

/** Seen unless every surface meeting there looks away. */
export const visibleFrom = (around: readonly V3[], facing: (n: V3) => boolean): boolean => !around.length || around.some(facing);

const AXIS: Record<string, V3> = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];


/** The way each analysed triangle at a node faces (several on an edge or corner). */
function facingAt(result: FeaResult, node: number): V3[] {
  const out = new Map<string, V3>();
  for (const f of result.boundaryFaces) {
    if (!f.nodes.includes(node)) continue;
    const [a, b, c] = f.nodes.slice(0, 3).map((i) => result.nodes[i]!) as [V3, V3, V3];
    const n = unit(cross(sub(b, a), sub(c, a)));
    out.set(n.map((v) => Math.round(v * 100)).join(), n);
  }
  return [...out.values()];
}
/** `deform` is the scale of the drawn deformed shape: every mark stays on it. */
export function marks(anchors: ReadonlyMap<string, Anchor>, setup: { supports: string[]; loads: LoadItem[] }, result: FeaResult | null, view: ResultView, deform = 0): Mark[] {
  const out: Mark[] = [];
  /** the places of a large face's symbols other than the anchor's own */
  const rest = (a: Anchor): V3[] => a.spread.filter((q) => Math.hypot(...sub(q, a.at)) > 1e-6);
  const moved = (at: V3): V3 => {
    if (!result || !deform) return at;
    let best = Infinity, node = 0;
    result.nodes.forEach((p, i) => { const d = (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2 + (p[2] - at[2]) ** 2; if (d < best) { best = d; node = i; } });
    const d = result.displacements[node] ?? [0, 0, 0];
    return [0, 1, 2].map((k) => at[k]! + d[k]! * deform) as V3;
  };
  for (const face of setup.supports) {
    const a = anchors.get(face);
    if (a) out.push({ kind: 'support', key: 's:' + face, at: moved(a.at), normal: a.normal, more: rest(a).map(moved) });
  }
  const onFace = new Map<string, number>();
  // what one face gets: a force is shared by area, a pressure is the same on each
  const on = (l: LoadItem, face: string): number => {
    const total = l.faces.reduce((sum, f) => sum + (anchors.get(f)?.area ?? 0), 0);
    return l.kind === 'pressure' ? Math.abs(l.value) : (Math.abs(l.value) * (anchors.get(face)?.area ?? 0)) / (total || 1);
  };
  const largest = (kind: string) => Math.max(...setup.loads.filter((l) => l.kind === kind && Number.isFinite(l.value)).flatMap((l) => l.faces.map((f) => on(l, f))));
  for (const l of setup.loads) {
    if (!Number.isFinite(l.value) || !l.value) continue;
    // a force is shared over its faces by area, as the analysis applies it (feaModel.buildSetup)
    const total = l.faces.reduce((sum, f) => sum + (anchors.get(f)?.area ?? 0), 0);
    for (const face of l.faces) {
      const a = anchors.get(face);
      if (!a) continue;
      const along = l.kind === 'pressure' || l.dir === 'into' ? neg(a.normal) : l.dir === 'out' ? a.normal : AXIS[l.dir]!;
      const dir = l.value < 0 ? neg(along) : along;
      const whole = Math.abs(l.value);
      const label = l.kind === 'pressure' ? `${formatValue(whole)} MPa`
        : l.faces.length > 1 ? t('fea.share', { share: formatValue((whole * a.area) / total), total: formatValue(whole) }) : `${formatValue(whole)} N`;
      const nth = onFace.get(face) ?? 0;
      onFace.set(face, nth + 1);
      const length = 0.4 + 0.6 * Math.sqrt(on(l, face) / (largest(l.kind) || 1));
      out.push({ kind: 'load', key: `l${l.id}:${face}`, at: moved(a.at), normal: a.normal, dir, push: dot(dir, a.normal) <= 0, label, nth, length, more: rest(a).map(moved) });
    }
  }
  if (result) {
    const peak = view === 'stress' ? result.maxVonMises : result.maxDisplacement;
    const d = result.displacements[peak.node] ?? [0, 0, 0];
    out.push({
      kind: 'peak', key: 'peak', at: [0, 1, 2].map((k) => peak.position[k]! + d[k]! * deform) as V3,
      around: facingAt(result, peak.node),
      label: t('fea.peak', { value: `${formatValue(peak.value)} ${view === 'stress' ? 'MPa' : 'mm'}` }),
    });
  }
  if (result && view === 'stress' && result.vonMises.length) {
    // the smallest movement is nothing, at the supports: only stress has a minimum worth marking
    const node = lowestStressNode(result), d = result.displacements[node] ?? [0, 0, 0];
    out.push({ kind: 'min', key: 'min', at: [0, 1, 2].map((k) => result.nodes[node]![k]! + d[k]! * deform) as V3, around: facingAt(result, node), label: t('fea.min', { value: `${formatValue(result.vonMises[node]!)} MPa` }) });
  }
  return out;
}

export interface Point { x: number; y: number }
export const ARROW_PX = 48;

/** An arrow along the direction from `at` to `ahead` (both projected), `sideOn` being the pixels that length covers when
 *  seen side on: full length side on, shorter the more it points towards or away, and `endOn` when nearly straight. */
export function arrowOnScreen(at: Point, ahead: Point, push: boolean, sideOn: number, length = 1): { from: Point; to: Point; endOn: boolean } {
  const dx = ahead.x - at.x, dy = ahead.y - at.y, len = Math.hypot(dx, dy);
  const share = sideOn > 0 ? Math.min(1, len / sideOn) : 0;
  // within about 30 degrees of the line of sight: a head-on push seen away from the middle of a perspective view included
  if (share < 0.5) return { from: at, to: at, endOn: true };
  const px = ARROW_PX * length * share, step = { x: (dx / len) * px, y: (dy / len) * px };
  return push ? { from: { x: at.x - step.x, y: at.y - step.y }, to: at, endOn: false } : { from: at, to: { x: at.x + step.x, y: at.y + step.y }, endOn: false };
}

/** The factor that draws the largest movement as a twentieth of the part's size; never shrinks a movement that is already that large. */
export function deformScale(r: FeaResult, size: number): number {
  const most = r.maxDisplacement.value;
  return most > 0 ? Math.max(1, (0.05 * size) / most) : 0;
}
