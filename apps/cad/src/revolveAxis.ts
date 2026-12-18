// The axis of a revolve, in words. The kernel takes ANY straight line of the sketch as the axis (construction or not: a profile
// edge that lies on the axis stays in the profile), so the GUI never asks the user to turn an edge into a construction line.
// With no axis chosen it uses the sketch's own vertical axis: a profile edge on it if there is one, else a construction line
// along it that is added to the sketch in the same edit (what `revolve(360)` of the script layer does).
import type { EditOp } from '@ck/session';
import { t } from './i18n';

type Feat = { id: string; type: string; [k: string]: unknown };
interface Pt { id: string; x: unknown; y: unknown }
interface Ent { id: string; type: string; p1?: string; p2?: string; construction?: boolean }
const EPS = 1e-6;

const ents = (sk: Feat): Ent[] => (sk.entities as Ent[] | undefined) ?? [];
const pts = (sk: Feat): Pt[] => (sk.points as Pt[] | undefined) ?? [];

/** A straight line of the sketch with its end points in sketch coordinates, or null when a point is not a plain number. */
function lineEnds(sk: Feat, e: Ent): { a: [number, number]; b: [number, number] } | null {
  if (e.type !== 'line') return null;
  const pa = pts(sk).find((p) => p.id === e.p1), pb = pts(sk).find((p) => p.id === e.p2);
  if (!pa || !pb || [pa.x, pa.y, pb.x, pb.y].some((v) => typeof v !== 'number')) return null;
  return { a: [pa.x as number, pa.y as number], b: [pb.x as number, pb.y as number] };
}
const onSketchY = (g: { a: number[]; b: number[] }): boolean => Math.abs(g.a[0]) < EPS && Math.abs(g.b[0]) < EPS && Math.abs(g.a[1] - g.b[1]) > EPS;
const onSketchX = (g: { a: number[]; b: number[] }): boolean => Math.abs(g.a[1]) < EPS && Math.abs(g.b[1]) < EPS && Math.abs(g.a[0] - g.b[0]) > EPS;
const num = (n: number): string => String(+n.toFixed(3));

/** Where a line lies, in words: vertical at x = .., horizontal at y = .., or from one end to the other. */
function whereWords(g: { a: number[]; b: number[] }): string {
  if (Math.abs(g.a[0] - g.b[0]) < EPS) return t('opt.axis.vertical', { x: num(g.a[0]) });
  if (Math.abs(g.a[1] - g.b[1]) < EPS) return t('opt.axis.horizontal', { y: num(g.a[1]) });
  return t('opt.axis.fromTo', { x1: num(g.a[0]), y1: num(g.a[1]), x2: num(g.b[0]), y2: num(g.b[1]) });
}

/** How a line is named in the Axis list: a construction line or an edge of the profile, and where it lies. */
export function axisLabel(sk: Feat, id: string, o: { addAxes?: boolean } = {}): string {
  if (id === SKETCH_X || id === SKETCH_Y) return t(id === SKETCH_X ? 'opt.axis.addSketchX' : 'opt.axis.addSketchY');
  const e = ents(sk).find((x) => x.id === id);
  const g = e ? lineEnds(sk, e) : null;
  if (!e || !g) return id;
  const how = e.construction ? '' : ' ' + t('opt.axis.profileEdge');
  if (onSketchY(g)) return t('opt.axis.sketchY') + how;
  if (onSketchX(g)) return t('opt.axis.sketchX') + how;
  // outside a revolve (a plane's axis) a profile is not in play: a plain line
  return t(e.construction ? 'opt.axis.construction' : o.addAxes ? 'opt.axis.edge' : 'opt.axis.lineAt', { where: whereWords(g) });
}

/** The Axis list choices that stand for a sketch axis with no line on it yet: choosing one adds a construction line there. */
export const SKETCH_X = '@sketchX', SKETCH_Y = '@sketchY';

/**
 * Every straight line of the sketch that can serve as the axis, as [id, words]: construction lines first (they are drawn to be
 * axes), then the sketch's own horizontal and vertical axes (a line on one, or a choice that adds a construction line there),
 * then the edges of the profile. With `addAxes` (the revolve's own list) a sketch axis with no line on it is offered too.
 */
export function axisChoices(sk: Feat, o: { addAxes?: boolean } = {}): Array<[string, string]> {
  const lines = ents(sk).flatMap((e) => { const g = lineEnds(sk, e); return g ? [{ e, g }] : []; });
  const onAxis = (l: { g: { a: number[]; b: number[] } }) => onSketchX(l.g) || onSketchY(l.g);
  const cons = lines.filter((l) => l.e.construction && !onAxis(l));
  const axes = lines.filter(onAxis);
  const edges = lines.filter((l) => !l.e.construction && !onAxis(l));
  const out: Array<[string, string]> = [...cons, ...axes].map((l) => [l.e.id, axisLabel(sk, l.e.id, o)]);
  if (o.addAxes && lines.some((l) => !l.e.construction)) {   // the revolve's list, for a sketch with something to revolve: a new axis line
    if (!axes.some((l) => onSketchX(l.g))) out.push([SKETCH_X, axisLabel(sk, SKETCH_X)]);
    if (!axes.some((l) => onSketchY(l.g))) out.push([SKETCH_Y, axisLabel(sk, SKETCH_Y)]);
  }
  return [...out, ...edges.map((l): [string, string] => [l.e.id, axisLabel(sk, l.e.id, o)])];
}

/** The sketch with a construction line added along its horizontal (`SKETCH_X`) or vertical (`SKETCH_Y`) axis, and the line's id. */
export function withSketchAxisLine(sk: Feat, which: string): { axis: string; sketch: Feat } {
  const taken = new Set([...pts(sk).map((p) => p.id), ...ents(sk).map((e) => e.id)]);
  const a = free(taken, 'axA'), b = free(taken, 'axB'), id = free(taken, 'axis');
  const end = which === SKETCH_X ? { x: 10, y: 0 } : { x: 0, y: 10 };
  const next = { ...sk, points: [...pts(sk), { id: a, x: 0, y: 0 }, { id: b, ...end }], entities: [...ents(sk), { id, type: 'line', p1: a, p2: b, construction: true }] };
  return { axis: id, sketch: next };
}

/** The construction line of a sketch that serves as the revolve axis (the first one), or null. */
export function axisLine(sk: Feat): string | null {
  return ents(sk).find((x) => x.type === 'line' && x.construction)?.id ?? null;
}

const free = (taken: Set<string>, base: string): string => { let i = 0, id = base; while (taken.has(id)) id = base + ++i; taken.add(id); return id; };

/**
 * The axis a new revolve of this sketch gets, and the sketch edit that makes it exist (when it must be added).
 * Order: the sketch's construction line; a profile edge on the sketch's vertical axis; a new construction line along that axis.
 * Null when the sketch has nothing to revolve.
 */
export function defaultAxis(sk: Feat): { axis: string; sketch?: Feat } | null {
  const c = axisLine(sk);
  if (c) return { axis: c };
  const edge = ents(sk).find((e) => { const g = lineEnds(sk, e); return !!g && onSketchY(g); });
  if (edge) return { axis: edge.id };
  if (!ents(sk).some((e) => !e.construction)) return null;
  return withSketchAxisLine(sk, SKETCH_Y);
}

/** The edit for a new full revolve of the sketch: add the vertical axis line first when it has none. Null when there is nothing to revolve. */
export function revolveEdit(sk: Feat): EditOp[] | null {
  const d = defaultAxis(sk);
  if (!d) return null;
  const rev = { op: 'add' as const, feature: { type: 'revolve', op: 'add', sketch: sk.id, axis: d.axis, end: 'blind', angle: 360 } };
  return d.sketch ? [{ op: 'replace', id: sk.id, feature: d.sketch }, rev] : [rev];
}
