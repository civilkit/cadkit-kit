// Cell Grid "Fit to the area": from the area, the rim, the columns and the rows work out the cell size and the wall so a grid of regular hexagons
// fills the area minus the rim evenly and no cell is cut. The kernel takes the plain numbers (size, web, rows, columns, area, margin); nothing here
// needs a kernel change (an internal design note). Hexagons only; the wall is an output.
import { MAX_CELLS } from './cellGrid';

type Wire = Record<string, unknown>;

const A = Math.sqrt(3) / 2;       // column pitch over row pitch of a honeycomb
const K = 2 / Math.sqrt(3);       // corner-to-corner over across-flats
/** A cell smaller than this, or a wall thinner than this, is refused (the kernel's own floor for a wall is 0.02 mm). */
export const MIN_CELL = 1;
export const MIN_WALL = 0.2;
/** The size is cut by this much so a fit that touches the rim exactly is not refused for a rounding error. */
const SHAVE = 0.01;

export type FitProblem = 'rim' | 'counts' | 'tooMany' | 'noFit' | 'tooSmall' | 'wallThin';
export interface Fit { size: number; web: number; /** the rim left at the sides (along x) and at the top and bottom, a hair above the asked one */ rimX: number; rimY: number }
export type FitResult = { ok: true; fit: Fit; /** the wall is wider than the cell: legal, but not much of a honeycomb */ fat: boolean } | { ok: false; problem: FitProblem };

const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;

/** What the grid takes along x and along y (cell outlines only), for a size and a wall. */
export function extentOf(size: number, web: number, columns: number, rows: number, stagger: boolean): [number, number] {
  const p = size + web;
  if (stagger) return [(columns - 1) * A * p + K * size, (rows - 0.5) * p + size];
  return [(columns - 1) * (K * size + web) + K * size, (rows - 1) * p + size];
}

/** The size and wall of regular hexagons that fill width x height minus `rim` on every side with `columns` x `rows` cells. */
export function fitHex(width: number, height: number, rim: number, columns: number, rows: number, stagger: boolean): FitResult {
  if (![width, height, rim, columns, rows].every(Number.isFinite) || !(width > 0) || !(height > 0) || rim < 0) return { ok: false, problem: 'rim' };
  const X = width - 2 * rim, Y = height - 2 * rim;
  if (X <= 0 || Y <= 0) return { ok: false, problem: 'rim' };
  const n = Math.round(columns), m = Math.round(rows);
  if (n < 1 || m < 1) return { ok: false, problem: 'counts' };
  if (n * m > MAX_CELLS) return { ok: false, problem: 'tooMany' };
  // two linear equations in the cell size s and the wall w (stagger: in s and the row pitch p = s + w)
  let s: number, w: number;
  if (stagger) {
    // (m-0.5) p + s = Y ;  (n-1) A p + K s = X
    const a = m - 0.5, b = (n - 1) * A;
    const det = a * K - b;
    if (Math.abs(det) < 1e-12) return { ok: false, problem: 'noFit' };
    const p = (Y * K - X) / det;
    s = (a * X - b * Y) / det;
    w = p - s;
  } else {
    // K n s + (n-1) w = X ;  m s + (m-1) w = Y
    const det = K * n * (m - 1) - (n - 1) * m;
    if (Math.abs(det) < 1e-12) {
      // a single row and a single column: only the size is free
      if (n === 1 && m === 1) { s = Math.min(X / K, Y); w = 0; } else return { ok: false, problem: 'noFit' };
    } else {
      s = (X * (m - 1) - (n - 1) * Y) / det;
      w = (K * n * Y - m * X) / det;
    }
  }
  if (!(s > 0) || !(w >= 0)) return { ok: false, problem: 'noFit' };
  const size = r4(s - SHAVE), web = r4(w + SHAVE);
  if (size < MIN_CELL) return { ok: false, problem: 'tooSmall' };
  if (web < MIN_WALL) return { ok: false, problem: 'wallThin' };
  const [ex, ey] = extentOf(size, web, n, m, stagger);
  return { ok: true, fit: { size, web, rimX: r4((width - ex) / 2), rimY: r4((height - ey) / 2) }, fat: web > size };
}

/** The counts that fit nicely for a wanted cell size: the nearest few (columns, rows) whose wall is neither thin nor fatter than the cell. */
export function suggestFit(width: number, height: number, rim: number, stagger: boolean, wanted: number, limit = 4): Array<{ columns: number; rows: number; size: number; web: number }> {
  const out: Array<{ columns: number; rows: number; size: number; web: number }> = [];
  if (!(wanted > 0)) return out;
  for (let n = 1; n <= 60; n++) {
    for (let m = 1; m <= 60; m++) {
      if (n * m > MAX_CELLS) continue;
      const r = fitHex(width, height, rim, n, m, stagger);
      if (!r.ok || r.fat || r.fit.web < 0.12 * r.fit.size) continue;
      out.push({ columns: n, rows: m, size: r.fit.size, web: r.fit.web });
    }
  }
  // only counts near the wanted size: a 2 mm cell is not an alternative to a 6 mm one
  const near = out.filter((x) => Math.abs(x.size - wanted) <= 0.5 * wanted);
  out.length = 0;
  out.push(...near);
  out.sort((a, b) => Math.abs(a.size - wanted) - Math.abs(b.size - wanted) || a.columns * a.rows - b.columns * b.rows);
  return out.slice(0, limit);
}

/** A feature is in Fit mode when it holds an area and counts together: the numbers below are then worked out, not typed. */
export const isFit = (eff: Wire): boolean => !!eff.area && typeof eff.area === 'object' && Number(eff.rows) > 0 && Number(eff.columns) > 0;

const num = (x: unknown, d = 0): number => (typeof x === 'number' && Number.isFinite(x) ? x : Number.isFinite(Number(x)) && x !== '' && x !== null ? Number(x) : d);

/** What a Fit feature reads: the area, the rim (the margin), the counts and the staggering. */
export function fitInputs(eff: Wire): { width: number; height: number; rim: number; columns: number; rows: number; stagger: boolean } {
  const a = (eff.area && typeof eff.area === 'object' ? eff.area : {}) as Wire;
  return { width: num(a.width), height: num(a.height), rim: num(eff.margin), columns: num(eff.columns), rows: num(eff.rows), stagger: eff.stagger !== false };
}

/** The size and wall the feature gets from its inputs, as a patch; null when there is no fit (the numbers stay as they were and the note says why). */
export function fitPatch(eff: Wire): { patch: Wire; fit: Fit } | { problem: FitProblem } {
  const i = fitInputs(eff);
  const r = fitHex(i.width, i.height, i.rim, i.columns, i.rows, i.stagger);
  if (!r.ok) return { problem: r.problem };
  return { patch: { size: r.fit.size, web: r.fit.web, pitch: null }, fit: r.fit };
}

/** Switching a hexagon grid to Fit: keep what the grid takes now as the area (so nothing moves), with the rim as the margin. */
export function enterFitPatch(eff: Wire): Wire {
  const size = typeof eff.size === 'number' ? eff.size : Array.isArray(eff.size) ? Number(eff.size[0]) : 6;
  const web = typeof eff.web === 'number' ? eff.web : Array.isArray(eff.pitch) ? Math.max(0.2, Number(eff.pitch[1]) - size) : Math.max(0.2, +(size * 0.3).toPrecision(2));
  const columns = Math.max(1, Math.round(num(eff.columns, 6))), rows = Math.max(1, Math.round(num(eff.rows, 4)));
  const stagger = eff.stagger !== false;
  const rim = Math.max(0, num(eff.margin, web));
  const a = (eff.area && typeof eff.area === 'object' ? eff.area : null) as Wire | null;
  const [ex, ey] = extentOf(size, web, columns, rows, stagger);
  const width = a && num(a.width) > 0 ? num(a.width) : +(ex + 2 * rim).toPrecision(4);
  const height = a && num(a.height) > 0 ? num(a.height) : +(ey + 2 * rim).toPrecision(4);
  const o = a && Array.isArray(a.offset) ? a.offset : [0, 0];
  const area = { width, height, offset: [num(o[0]), num(o[1])] };
  const next: Wire = { area, rows: a ? Math.max(1, Math.round(num(eff.rows, 4))) : rows, columns, margin: rim, keepPartial: false };
  const f = fitPatch({ ...eff, ...next });
  return 'patch' in f ? { ...next, ...f.patch } : next;
}
