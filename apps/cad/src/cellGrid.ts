// Cell Grid: a regular grid of cells (vents, grilles, perforations) cut into a flat face or round a cylinder wall as ONE feature.
// Pure helpers for the creator command and the options form; the kernel does the cutting (see docs/kernel-interface.md, cellGrid).
export type CellShape = 'rect' | 'circle' | 'hex' | 'slot';
export const CELL_SHAPES: CellShape[] = ['hex', 'circle', 'rect', 'slot'];
type Wire = Record<string, unknown>;

/** The most cells one feature can cut (the kernel answers cellGridTooMany above it). */
export const MAX_CELLS = 1000;

/** A new grid: honeycomb holes through the picked face, sized from the body so the first result is visible and fits a face of ordinary size. */
export function newCellGrid(face: string, cell: number): Wire {
  const size = +cell.toPrecision(3);
  return { type: 'cellGrid', face, shape: 'hex', size, web: +(size * 0.3).toPrecision(2), stagger: true, margin: size, angle: 0, rows: 4, columns: 6, depth: 'through', keepPartial: false };
}

/** Rect and slot cells have a width and a height; circle and hex one size. */
export const hasTwoSizes = (shape: unknown): boolean => shape === 'rect' || shape === 'slot';
export const sizeOf = (eff: Wire): [number, number] => {
  const s = eff.size;
  if (Array.isArray(s)) return [Number(s[0]) || 0, Number(s[1] ?? s[0]) || 0];
  const n = typeof s === 'number' ? s : 0;
  return [n, n];
};
/** The size patch for a changed shape: one number for circle/hex, a pair for rect/slot (a slot starts twice as long as it is wide). */
export function shapePatch(eff: Wire, shape: CellShape): Wire {
  const [w, h] = sizeOf(eff);
  const base = w || h || 1;
  if (hasTwoSizes(shape)) return { shape, size: hasTwoSizes(eff.shape) ? [w, h] : [base, shape === 'slot' ? +(base * 2).toPrecision(3) : base], ...(shape === 'slot' ? {} : {}) };
  return { shape, size: base };
}
export function sizePatch(eff: Wire, axis: 0 | 1, v: number | string): Wire {
  if (!hasTwoSizes(eff.shape)) return { size: v };
  const [w, h] = sizeOf(eff);
  return { size: axis === 0 ? [v, h] : [w, v] };
}

/** Spacing: the wall left between cells (`web`) or the centre-to-centre pitch, whichever the feature carries. */
export const spacingOf = (eff: Wire): 'web' | 'pitch' => (Array.isArray(eff.pitch) ? 'pitch' : 'web');
export function spacingPatch(eff: Wire, mode: 'web' | 'pitch', cell: [number, number]): Wire {
  if (mode === 'pitch') {
    const web = typeof eff.web === 'number' ? eff.web : 0;
    return { web: null, pitch: [+(cell[0] + web).toPrecision(4), +(cell[1] + web).toPrecision(4)] };
  }
  const p = Array.isArray(eff.pitch) ? Number(eff.pitch[0]) : NaN;
  return { pitch: null, web: Number.isFinite(p) ? Math.max(0.1, +(p - cell[0]).toPrecision(3)) : 1 };
}

/** How many cells: a fixed rows x columns, or a filled area (its width left out on a cylinder: all the way round). */
export const fillOf = (eff: Wire): 'count' | 'area' => (eff.area && typeof eff.area === 'object' ? 'area' : 'count');
export function fillPatch(mode: 'count' | 'area', cell: number): Wire {
  return mode === 'area'
    ? { rows: null, columns: null, area: { width: +(cell * 8).toPrecision(3), height: +(cell * 5).toPrecision(3), offset: [0, 0] } }
    : { area: null, rows: 4, columns: 6 };
}
export const areaOf = (eff: Wire): { width: number | null; height: number; offset: [number, number] } => {
  const a = (eff.area && typeof eff.area === 'object' ? eff.area : {}) as Wire;
  const o = Array.isArray(a.offset) ? a.offset : [];
  return { width: typeof a.width === 'number' ? a.width : null, height: typeof a.height === 'number' ? a.height : 0, offset: [Number(o[0]) || 0, Number(o[1]) || 0] };
};
export function areaPatch(eff: Wire, key: 'width' | 'height' | 'dx' | 'dy', v: number | string): Wire {
  const a = areaOf(eff);
  const next: Wire = { height: a.height, offset: [...a.offset] };
  if (a.width !== null) next.width = a.width;
  if (key === 'width') { if (v === '' || v === null) delete next.width; else next.width = v; }
  else if (key === 'height') next.height = v;
  else (next.offset as unknown[])[key === 'dx' ? 0 : 1] = v;
  return { area: next };
}

/** Blind or through. */
export const isThrough = (eff: Wire): boolean => eff.depth === 'through' || eff.depth === undefined || eff.depth === null;

/** The live count line from the kernel's marker, or null before there is one. */
export interface CellMarker { cells: number; columns: number; rows: number; shape: string; surface: string }
export function markerOf(m: unknown): CellMarker | null {
  if (!m || typeof m !== 'object') return null;
  const o = m as Wire;
  return typeof o.cells === 'number' ? { cells: o.cells, columns: Number(o.columns) || 0, rows: Number(o.rows) || 0, shape: String(o.shape ?? ''), surface: String(o.surface ?? '') } : null;
}
