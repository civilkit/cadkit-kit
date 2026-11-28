// Captive nut pocket for printed parts: a hexagonal pocket cut from the far side of a through hole, so a nut dropped in from there is held and the bolt
// tightens against it without a spanner. The pocket is a polygon cut (no kernel change): across-flats of the nut plus the print clearance, as deep as the
// nut is thick plus a little, cut against the outward normal of the far face. Pure functions over the hole read by readFastenHole: no DOM, no kernel.
import { NUT_SIZES } from '@kit/script';
import type { FastenHole } from './fastenHole';

type V3 = [number, number, number];

/** Extra width and depth around the nut so a printed pocket takes it, mm (the default suits a 0.4 mm nozzle). */
export const POCKET_CLEARANCE = 0.3;
export const POCKET_DEPTH_EXTRA = 0.4;
/** Material to keep between the pocket floor and the head side, mm. */
export const POCKET_MIN_WEB = 1;

export type PocketIssue = 'blind' | 'farRecess' | 'size' | 'thin';
export interface PocketPlan {
  /** the hole's centre on the far face; the sketch plane */
  origin: V3;
  /** out of the material at the far face: the cut goes against it */
  normal: V3;
  xdir: V3;
  polygon: Array<[number, number]>;
  depth: number;
  /** across flats of the pocket, mm */
  flats: number;
}

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4 + 0;
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The nut's thickness a pocket has to hold, mm, or null for an unknown size. */
export const pocketNutThickness = (size: string): number | null => NUT_SIZES[size]?.m.regular ?? null;

export function planNutPocket(hole: Pick<FastenHole, 'exit' | 'out' | 'through' | 'farRecess' | 'thickness'>, size: string, clearance = POCKET_CLEARANCE): { ok: true; plan: PocketPlan } | { ok: false; issue: PocketIssue } {
  const row = NUT_SIZES[size];
  if (!row) return { ok: false, issue: 'size' };
  if (!hole.through || !hole.exit) return { ok: false, issue: 'blind' };
  if (hole.farRecess) return { ok: false, issue: 'farRecess' };
  const nutM = row.m.regular ?? 0;
  if (!(nutM > 0)) return { ok: false, issue: 'size' };
  const depth = r4(nutM + POCKET_DEPTH_EXTRA);
  if (hole.thickness < depth + POCKET_MIN_WEB) return { ok: false, issue: 'thin' };
  const normal = unit([-hole.out[0], -hole.out[1], -hole.out[2]]);
  // the sketch's x axis: the world axis least along the hole, made square to it
  const least = [0, 1, 2].sort((i, j) => Math.abs(normal[i]) - Math.abs(normal[j]))[0];
  const w: V3 = [0, 0, 0]; w[least] = 1;
  const xdir = unit(cross(cross(normal, w), normal));
  const flats = r4(row.s + clearance);
  const R = flats / Math.sqrt(3);   // corner radius of a hexagon with this across-flats
  const polygon = [0, 1, 2, 3, 4, 5].map((i) => [r4(R * Math.cos((i * Math.PI) / 3)), r4(R * Math.sin((i * Math.PI) / 3))] as [number, number]);
  return { ok: true, plan: { origin: hole.exit.map(r4) as V3, normal: normal.map(r4) as V3, xdir: xdir.map(r4) as V3, polygon, depth, flats } };
}

/** The script that cuts the pocket of each plan: a sketch at the far face, cut into the part. Run in attach mode, so it adds to the part. */
export function nutPocketScript(plans: PocketPlan | PocketPlan[], name = 'Nut pocket'): string {
  const v = (a: V3) => `[${a.join(', ')}]`;
  const one = (p: PocketPlan): string => `p.sketch(at({ origin: ${v(p.origin)}, normal: ${v(p.normal)}, xdir: ${v(p.xdir)} }), (s) => s.polygon(${JSON.stringify(p.polygon)})).cut(${p.depth});\n`;
  return `const p = part(${JSON.stringify(name)});\n${(Array.isArray(plans) ? plans : [plans]).map(one).join('')}`;
}
