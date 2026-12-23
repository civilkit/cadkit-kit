// SubD (Catmull-Clark) solids from a primitive cage: box, ball and cylinder. The cage is the feature's editable source; the
// kernel turns it into B-spline faces (exact for regular quads, a measured approximation elsewhere) and reports the deviation
// in the regen result's `subd` entries (see subdReport below). Pure functions: the document and the body on screen in, one edit out.
import type { EditOp } from '@ck/session';
import { subd } from '@ck/part-model';
import { niceSize, type Ctx } from './featureCommands';
import { t } from './i18n';
import { panelCage, panelSource, sectionsOf, sectionsPlan, type SkippedSection, type SketchLike } from './subd/sections';
import { panelFeature } from './subd/edit';

/** The size of a new SubD primitive: half the longest side of the body on screen, 20 mm with no body. */
export function subdSize(c: Ctx): number {
  if (!c.box) return 20;
  const span = Math.max(...[0, 1, 2].map((i) => c.box!.max[i] - c.box!.min[i]), 1e-9);
  return niceSize({ min: [0, 0, 0], max: [span, span, span] }, 0.5);
}

/** "SubD box 2": what it is, numbered after the SubD features there are (without a name the tree shows only an id). */
const named = (c: Ctx, what: string): string => `${what} ${1 + (c.doc?.features ?? []).filter((f) => f.type === 'subd').length}`;
const make = (name: string, cage: subd.SubdCage): EditOp[] => [{ op: 'add', feature: { type: 'subd', op: 'add', name, cage, level: 1 } }];

/** A SubD box cage (2 x 2 x 2 quads per side, so it can be shaped) at the origin. */
export function subdBoxOps(c: Ctx): EditOp[] | null {
  if (!c.doc) return null;
  const s = subdSize(c);
  return make(named(c, t('cmd.add-subd-box')), subd.boxCage([s, s, s], [2, 2, 2]));
}

/**
 * A flat SubD plane: a sheet of 4 x 4 quads lying in the XY plane at the origin, facing up, with its four corners held. It is a
 * surface (an open cage), the start of a body panel: shape it, add edge loops, mirror it (Mirror half) and give it a thickness.
 */
export function subdPlaneOps(c: Ctx): EditOp[] | null {
  if (!c.doc) return null;
  const s = subdSize(c) * 1.5, n = 4;
  const at = (i: number) => -s / 2 + (s * i) / n;
  const id = (ix: number, iy: number) => iy * (n + 1) + ix;
  const points: Array<[number, number, number]> = [];
  for (let iy = 0; iy <= n; iy++) for (let ix = 0; ix <= n; ix++) points.push([at(ix), at(iy), 0]);
  const faces: number[][] = [];
  for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) faces.push([id(ix, iy), id(ix + 1, iy), id(ix + 1, iy + 1), id(ix, iy + 1)]);
  return [{ op: 'add', feature: { type: 'subd', op: 'surface', name: named(c, t('cmd.add-subd-plane')), cage: { points, faces }, corners: [id(0, 0), id(n, 0), id(0, n), id(n, n)], level: 1 } }];
}

/** A ball-like SubD cage at the origin (its radius within about 2% of half the size). */
export function subdBallOps(c: Ctx): EditOp[] | null {
  if (!c.doc) return null;
  return make(named(c, t('cmd.add-subd-ball')), subd.sphereCage(subdSize(c) / 2));
}

/** A SubD cylinder cage about Z at the origin: 8 sides, 2 bands, height = diameter. */
export function subdCylinderOps(c: Ctx): EditOp[] | null {
  if (!c.doc) return null;
  const s = subdSize(c);
  return make(named(c, t('cmd.add-subd-cylinder')), subd.cylinderCage(s / 2, s, 8, 2));
}

/** One `subd` entry of the regen result (features/subd.rs in the kernel). */
export interface SubdReport {
  id: string;
  level: number;
  faces: number;
  exactFaces: number;
  maxDeviation: number;
  normalJumpDeg: number;
  worstFace?: string;
  note?: string;
}

/** The report of feature `id` in a regen result, if it has one. */
export function subdReport(result: { subd?: unknown } | null | undefined, id: string): SubdReport | null {
  const list = Array.isArray(result?.subd) ? (result!.subd as SubdReport[]) : [];
  return list.find((r) => r && r.id === id) ?? null;
}

/** Deviation in mm with 2 significant figures ("0.035", "1.2e-5"); 0 prints as "0". */
export function fmtDeviation(mm: number): string {
  if (!(mm > 0)) return '0';
  return mm >= 1e-3 ? String(+mm.toPrecision(2)) : mm.toExponential(1);
}

const pickedSketches = (c: Ctx): Array<SketchLike & { type?: string }> => {
  const feats = (c.doc?.features ?? []) as unknown as Array<SketchLike & { type?: string }>;
  return (c.selectedIds ?? []).map((id) => feats.find((f) => f.id === id)).filter((f): f is SketchLike => !!f && (f.type === 'sketch' || f.type === 'sketch3d'));
};

/** The sketches selected in the tree that hold one open chain each, with their world polylines; null when fewer than two (a SubD panel needs two or more sections). */
export function panelSections(c: Ctx): { ids: string[]; lines: Array<Array<[number, number, number]>> } | null {
  return sectionsOf(pickedSketches(c), (id) => c.sketchFrame?.(id) ?? null);
}

export interface PanelPlan {
  ids: string[]; lines: Array<Array<[number, number, number]>>;
  /** picked sketches that are left out, each with the reason */
  skipped: SkippedSection[];
  /** why no panel can be made (a sentence saying what to change), or null */
  problem: string | null;
  /** what is worth a look in a panel that can be made: left-out sketches, ends that do not quite line up, a large miss of the section points */
  warnings: string[];
}
/** What a SubD panel from the picked sketches would be, and anything wrong with it: nothing is left out or twisted without a sentence saying so. */
export function panelPlan(c: Ctx): PanelPlan {
  const r = sectionsPlan(pickedSketches(c), (id) => c.sketchFrame?.(id) ?? null);
  const skippedWhy = r.skipped.map((x) => x.why);
  if (r.ids.length < 2) {
    const picked = pickedSketches(c).length;
    if (!picked) return { ...r, problem: 'Pick two or more section sketches in the tree first: a SubD panel is a sheet through sketches that each hold one open curve.', warnings: [] };
    const base = `A SubD panel needs two or more section sketches that each hold one open curve; ${r.ids.length} of the ${picked} picked can be used.`;
    return { ...r, problem: [base, ...skippedWhy.map((w) => w.replace(/, so it was left out$/, '') + '.')].join(' '), warnings: [] };
  }
  const names = r.ids.map((id) => String((pickedSketches(c).find((f) => f.id === id) as { name?: string } | undefined)?.name || id));
  try {
    const cage = panelCage(r.lines, { labels: names });
    return { ...r, problem: null, warnings: [...skippedWhy.map((w) => w + '.'), ...cage.warnings] };
  } catch (e) { return { ...r, problem: (e as Error).message, warnings: [] }; }
}
export const canSubdPanel = (c: Ctx): boolean => !!c.doc && panelSections(c) !== null;

/**
 * SubD panel from sections: the sketches picked in the tree (in the order picked, one open chain each) become an open sheet whose smooth surface passes
 * through the points of each section. The sections are kept in the feature, so the cage can be rebuilt from them (which replaces hand edits).
 */
export function subdPanelOps(c: Ctx): EditOp[] | null {
  const r = panelPlan(c);
  if (r.problem) return null;
  const names = r.ids.map((id) => String((pickedSketches(c).find((f) => f.id === id) as { name?: string } | undefined)?.name || id));
  try { return [{ op: 'add', feature: panelFeature(panelCage(r.lines, { labels: names }).data, panelSource(r.ids)) } as EditOp]; } catch { return null; }
}
