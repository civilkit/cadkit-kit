// What the Wire mesh panel remembers, kept in the document as `wireMesh`.
import { SPLITS, type Split } from './flat';
import { PATTERNS, type FramePattern } from './frame';
import type { V3 } from './surface';

export const DOC_KEY = 'wireMesh';
export const MATERIALS = { steel: 7850, stainless: 7900, aluminium: 2700 } as const;
export type Material = keyof typeof MATERIALS;
export const SIDES = ['view', '-y', '+y', '-x', '+x', '+z', '-z'] as const;
export type Side = (typeof SIDES)[number];

export interface MeshSettings {
  body: string; cell: number; wire: number; material: Material;
  /** drape a sheet of mesh over one side, or make a frame of single wires all over the skin */ mode: 'drape' | 'frame' | 'panels';
  /** flat panels: where the seams go, and whether the wire pattern is drawn on them */ split: Split; onPanels: boolean; /** flat panels: extra round each panel for the joint (mm) */ allowance: number;
  framePattern: FramePattern; /** wire frame: how far apart the wires are */ spacing: number;
  side: Side; /** the direction toward the reader when the side is "as I looked at it" */ view: V3;
  angle: number; start: V3 | null;
  wall: number; hole: number; bed: V3;
  /** the drawing laid on the mesh: its SVG text, size (1 = as drawn) and how far its middle is from the start point */
  pattern: { name: string; text: string; scale: number; x: number; y: number } | null;
}
/** A drawing longer than this is used but not kept in the document. */
export const PATTERN_KEPT = 200_000;

const DIRS: Record<Exclude<Side, 'view'>, V3> = { '-x': [-1, 0, 0], '+x': [1, 0, 0], '-y': [0, -1, 0], '+y': [0, 1, 0], '-z': [0, 0, -1], '+z': [0, 0, 1] };
export const frontOf = (s: MeshSettings): V3 => (s.side === 'view' ? s.view : DIRS[s.side]);

const num = (v: unknown, d: number, min = 0): number => (typeof v === 'number' && Number.isFinite(v) && v >= min ? v : d);
const v3 = (v: unknown): V3 | null => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as V3) : null);
const nice = (x: number): number => { const p = 10 ** Math.floor(Math.log10(x)); return ([1, 2, 2.5, 5, 10].find((m) => m * p >= x) ?? 10) * p; };

/** A starting cell for a part of this size: about fifty across. */
export const defaultCell = (diag: number): number => Math.max(1, nice(diag / 60));

const readDrawing = (raw: unknown): MeshSettings['pattern'] => {
  const p = raw as Record<string, unknown> | null | undefined;
  if (!p || typeof p.text !== 'string') return null;
  const n = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return { name: typeof p.name === 'string' ? p.name : '', text: p.text, scale: Math.max(0.01, n(p.scale, 1)), x: n(p.x, 0), y: n(p.y, 0) };
};

export function readSettings(raw: unknown, fresh: { body: string; view: V3; diag: number }): MeshSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const cell = num(r.cell, defaultCell(fresh.diag), 0.1), bed = v3(r.bed);
  return {
    body: typeof r.body === 'string' ? r.body : fresh.body, cell, wire: num(r.wire, +(cell * 0.12).toFixed(2)),
    material: typeof r.material === 'string' && r.material in MATERIALS ? (r.material as Material) : 'steel',
    side: SIDES.includes(r.side as Side) ? (r.side as Side) : 'view', view: v3(r.view) ?? fresh.view,
    angle: typeof r.angle === 'number' && Number.isFinite(r.angle) ? r.angle : 0, start: v3(r.start),
    mode: r.mode === 'frame' || r.mode === 'panels' ? r.mode : 'drape', split: SPLITS.includes(r.split as Split) ? (r.split as Split) : 'sides', onPanels: r.onPanels === true, allowance: num(r.allowance, 0), framePattern: PATTERNS.includes(r.framePattern as FramePattern) ? (r.framePattern as FramePattern) : 'sections', spacing: num(r.spacing, +(cell * 3).toFixed(1), 0.5),
    wall: num(r.wall, 3, 0.4), hole: num(r.hole, 1.6), bed: bed && bed.every((x) => x > 10) ? bed : [220, 220, 250],
    pattern: readDrawing(r.pattern),
  };
}
