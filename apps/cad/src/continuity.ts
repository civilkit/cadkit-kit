// Continuity between faces: reads the kernel's `continuity` request (G0 gap, G1 angle, G2 curvature difference, G3 rate along an edge) into
// what the viewport and the quality bar show. Pure apart from `queryContinuity`; the kernel does all the geometry.
import type { Session } from '@ck/session';
import { sessionQuery } from './inspect/kernel';

export type Level = 'G0' | 'G1' | 'G2' | 'G3';
export const LEVELS: readonly Level[] = ['G0', 'G1', 'G2', 'G3'];
export const levelNo = (l: Level): number => LEVELS.indexOf(l);
export type Status = 'ok' | 'warn' | 'fail';
export interface Tolerances { gap: number; angle: number; curvature: number; rate: number }
/** The kernel's own defaults (continuity.rs `Settings::default`): 0.01 mm, 0.1 degree, 5 % curvature, 10 % rate. */
export const DEFAULT_TOL: Tolerances = { gap: 0.01, angle: 0.1, curvature: 0.05, rate: 0.1 };

/** One sample along an edge. gap, angle and g2 are null where the kernel did not measure them (a missing number is never read as 0, which would look perfect). */
export interface ContSample { at: number[]; gap: number | null; angle: number | null; g2: number | null; g3: number | null; status: Status }
export interface ContEdge {
  key: string; faces: string[]; kind: 'judged' | 'corner' | 'open'; status: Status | null; length: number;
  /** worst value over the edge per level: gap, angle, g2, g3 (null where not measured) */
  max: Array<number | null>;
  worst: ContSample | null; samples: ContSample[];
}
export interface ContReport { required: Level; tol: Tolerances; edges: ContEdge[] }

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const status = (v: unknown): Status | null => (v === 'ok' || v === 'warn' || v === 'fail' ? v : null);

function sampleOf(raw: unknown): ContSample | null {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!r || !Array.isArray(r.at) || r.at.length !== 3 || !r.at.every((x) => typeof x === 'number')) return null;
  return { at: r.at as number[], gap: num(r.gap), angle: num(r.angle), g2: num(r.g2), g3: num(r.g3), status: status(r.status) ?? 'ok' };
}

/** The kernel's reply as a report, tolerant of missing fields (a reply that is not one gives null). */
export function readReport(raw: unknown): ContReport | null {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!r || !Array.isArray(r.edges)) return null;
  const tolRaw = (r.tol && typeof r.tol === 'object' ? r.tol : {}) as Record<string, unknown>;
  const tol: Tolerances = { gap: num(tolRaw.gap) ?? DEFAULT_TOL.gap, angle: num(tolRaw.angle) ?? DEFAULT_TOL.angle, curvature: num(tolRaw.curvature) ?? DEFAULT_TOL.curvature, rate: num(tolRaw.rate) ?? DEFAULT_TOL.rate };
  const edges: ContEdge[] = [];
  for (const e of r.edges) {
    const o = e && typeof e === 'object' ? (e as Record<string, unknown>) : null;
    if (!o || typeof o.key !== 'string') continue;
    const worst = o.worst ? sampleOf(o.worst) : null;
    edges.push({
      key: o.key, faces: Array.isArray(o.faces) ? o.faces.filter((x): x is string => typeof x === 'string') : [],
      kind: o.kind === 'judged' || o.kind === 'corner' ? o.kind : 'open', status: status(o.status), length: num(o.length) ?? 0,
      max: Array.isArray(o.max) ? o.max.slice(0, 4).map(num) : [null, null, null, null], worst,
      samples: Array.isArray(o.samples) ? o.samples.map(sampleOf).filter((s): s is ContSample => !!s) : [],
    });
  }
  return { required: (LEVELS as readonly unknown[]).includes(r.required) ? (r.required as Level) : 'G2', tol, edges };
}

export interface ContinuityQuery { required: Level; whole: boolean; tol?: Partial<Tolerances> }
/** Ask the kernel for the edges of `faces` (all judged edges of the body when `whole`). */
export async function queryContinuity(s: Session, faces: string[], q: ContinuityQuery): Promise<ContReport | null> {
  const raw = await sessionQuery<unknown>(s, { type: 'continuity', required: q.required, ...(q.tol ? { tol: q.tol } : {}), refs: q.whole ? [] : faces.map((id) => ({ kind: 'face', id })), whole: q.whole });
  return readReport(raw);
}

// ---- what a selection asks for ----

export interface ContPlan {
  /** Faces whose edges are asked for (empty with `whole`). */
  faces: string[]; whole: boolean;
  /** Which of the returned edges the selection means. */
  accept(e: ContEdge): boolean;
  /** `edge`: one edge; `pair`: the edges two faces share; `face`: every edge of a face; `all`: the whole body. */
  kind: 'edge' | 'pair' | 'face' | 'all';
  /** For `edge`: the selected edge names. Two edges can share a pair of faces; the one whose key is the selected name wins, else the first. */
  wanted?: string[];
}
const isEdgeName = (n: string): boolean => n.includes('|');
const facesOfEdge = (n: string): string[] => n.replace(/#\d+$/, '').split('|');

/** What to ask the kernel for a selection: one edge, two faces (the edges they share), one face (its edges), or with `whole` the whole body. Null for anything else. */
export function planFor(selection: readonly string[], whole: boolean): ContPlan | null {
  if (whole) return { faces: [], whole: true, accept: () => true, kind: 'all' };
  const edges = selection.filter(isEdgeName), faces = selection.filter((n) => !isEdgeName(n) && n.length > 0);
  if (edges.length && faces.length) return null;
  if (edges.length) {
    const wanted = edges.slice(0, 8);
    return { faces: [...new Set(wanted.flatMap(facesOfEdge))], whole: false, kind: 'edge', wanted, accept: (e) => wanted.some((w) => sameFaces(e.faces, facesOfEdge(w))) };
  }
  if (faces.length === 1) return { faces, whole: false, accept: () => true, kind: 'face' };
  if (faces.length === 2) return { faces, whole: false, accept: (e) => faces.every((f) => e.faces.includes(f)), kind: 'pair' };
  return null;
}
const sameFaces = (a: string[], b: string[]): boolean => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/** The edges of a report a plan means. An edge asked for that came back more than once (found through each of its two faces) is listed once. */
export function pickEdges(report: ContReport, plan: ContPlan): ContEdge[] {
  const seen = new Set<string>();
  const all = report.edges.filter((e) => plan.accept(e) && !seen.has(e.key) && !!seen.add(e.key));
  if (plan.kind !== 'edge' || !plan.wanted) return all;
  const out: ContEdge[] = [];
  for (const w of plan.wanted) {
    const same = all.filter((e) => sameFaces(e.faces, facesOfEdge(w)));
    const hit = same.find((e) => e.key === w) ?? same[0];
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

// ---- numbers to colours and words ----

export interface Ratios { gap: number; angle: number; curvature: number; rate: number | null }
/** How far a sample is over each tolerance (1 = exactly at it). Levels above `required` are not judged and count as 0. A judged level the kernel did not measure counts as 1 (at the tolerance: never green, never proof). */
export function ratiosOf(s: ContSample, tol: Tolerances, required: Level): Ratios {
  const n = levelNo(required);
  const q = (v: number | null, t: number): number => (v === null ? 1 : v / t);
  return { gap: q(s.gap, tol.gap), angle: n >= 1 ? q(s.angle, tol.angle) : 0, curvature: n >= 2 ? q(s.g2, tol.curvature) : 0, rate: n >= 3 && s.g3 !== null ? s.g3 / tol.rate : null };
}
/** The worst ratio of a sample over the levels up to `required`: what colours it. */
export function worstRatio(s: ContSample, tol: Tolerances, required: Level): number {
  const r = ratiosOf(s, tol, required);
  return Math.max(r.gap, r.angle, r.curvature, r.rate ?? 0);
}

export interface Polyline { points: number[][]; ratios: number[] }
/** An edge as a coloured polyline for the viewport. */
export function polylineOf(e: ContEdge, tol: Tolerances, required: Level): Polyline | null {
  if (e.kind !== 'judged' || e.samples.length < 2) return null;
  return { points: e.samples.map((s) => s.at), ratios: e.samples.map((s) => worstRatio(s, tol, required)) };
}

export type MetricId = 'gap' | 'angle' | 'curvature' | 'rate';
export interface Metric { id: MetricId; level: Level; /** worst value over the edge, in the unit shown; null when the kernel did not measure this level */ value: number | null; /** the tolerance in the same unit */ tol: number; ratio: number | null; unit: 'mm' | 'deg' | '%' }
/** The rows of the quality bar for one edge, for the levels up to `required`. */
export function metricsOf(e: ContEdge, tol: Tolerances, required: Level): Metric[] {
  if (e.kind !== 'judged') return [];
  const n = levelNo(required);
  const out: Metric[] = [];
  // a level up to G2 the kernel did not measure stays in the list as 'not measured'; the rate (G3) is optional and is left out when absent
  const add = (id: MetricId, level: Level, value: number | null, t: number, unit: Metric['unit'], scale = 1) => { if (value !== null) out.push({ id, level, value: value * scale, tol: t * scale, ratio: value / t, unit }); else if (id !== 'rate') out.push({ id, level, value: null, tol: t * scale, ratio: null, unit }); };
  add('gap', 'G0', e.max[0], tol.gap, 'mm');
  if (n >= 1) add('angle', 'G1', e.max[1], tol.angle, 'deg');
  if (n >= 2) add('curvature', 'G2', e.max[2], tol.curvature, '%', 100);
  if (n >= 3) add('rate', 'G3', e.max[3], tol.rate, '%', 100);
  return out;
}

/** The highest level every level up to it meets its tolerance at (G0 first): 'none' when even the gap is open. */
export function achievedLevel(e: ContEdge, tol: Tolerances): Level | 'none' {
  if (e.kind !== 'judged') return 'none';
  const t = [tol.gap, tol.angle, tol.curvature, tol.rate];
  let got: Level | 'none' = 'none';
  for (let i = 0; i < 4; i++) {
    const v = e.max[i];
    if (v === null || v === undefined || v > t[i]) break;
    got = LEVELS[i];
  }
  return got;
}

/** The worst edge of a list by the largest tolerance ratio (the one the badge reports), or null. */
export function worstEdge(edges: ContEdge[], tol: Tolerances, required: Level): ContEdge | null {
  let best: ContEdge | null = null, bv = -1;
  for (const e of edges) {
    if (e.kind !== 'judged') continue;
    const v = Math.max(0, ...metricsOf(e, tol, required).map((m) => m.ratio ?? 1));
    if (v > bv) { bv = v; best = e; }
  }
  return best;
}
