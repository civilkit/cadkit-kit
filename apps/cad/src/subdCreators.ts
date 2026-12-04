// SubD (Catmull-Clark) solids from a primitive cage: box, ball and cylinder. The cage is the feature's editable source; the
// kernel turns it into B-spline faces (exact for regular quads, a measured approximation elsewhere) and reports the deviation
// in the regen result's `subd` entries (see subdReport below). Pure functions: the document and the body on screen in, one edit out.
import type { EditOp } from '@ck/session';
import { subd } from '@ck/part-model';
import { niceSize, type Ctx } from './featureCommands';

/** The size of a new SubD primitive: half the longest side of the body on screen, 20 mm with no body. */
export function subdSize(c: Ctx): number {
  if (!c.box) return 20;
  const span = Math.max(...[0, 1, 2].map((i) => c.box!.max[i] - c.box!.min[i]), 1e-9);
  return niceSize({ min: [0, 0, 0], max: [span, span, span] }, 0.5);
}

const make = (cage: subd.SubdCage): EditOp[] => [{ op: 'add', feature: { type: 'subd', op: 'add', cage, level: 1 } }];

/** A SubD box cage (2 x 2 x 2 quads per side, so it can be shaped) at the origin. */
export function subdBoxOps(c: Ctx): EditOp[] | null {
  if (!c.doc) return null;
  const s = subdSize(c);
  return make(subd.boxCage([s, s, s], [2, 2, 2]));
}

/** A ball-like SubD cage at the origin (its radius within about 2% of half the size). */
export function subdBallOps(c: Ctx): EditOp[] | null {
  if (!c.doc) return null;
  return make(subd.sphereCage(subdSize(c) / 2));
}

/** A SubD cylinder cage about Z at the origin: 8 sides, 2 bands, height = diameter. */
export function subdCylinderOps(c: Ctx): EditOp[] | null {
  if (!c.doc) return null;
  const s = subdSize(c);
  return make(subd.cylinderCage(s / 2, s, 8, 2));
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
