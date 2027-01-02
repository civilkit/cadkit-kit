// Stress analysis, the pure part: what the user set up, the request made of it, refusals in plain words, and the coloured
// result mesh. The analysis itself is the solver wasm in solver.ts; only its types are used here.
import type { FeaRefusal, FeaResult, FeaSetup, FeaSurface } from './types';
import type { MaterialDef } from '../materials';

export type V3 = [number, number, number];
export type LoadKind = 'force' | 'pressure';
export const LOAD_DIRS = ['into', 'out', '+x', '-x', '+y', '-y', '+z', '-z'] as const;
export type LoadDir = (typeof LOAD_DIRS)[number];
/** A force (newtons, total over its faces) or a pressure (MPa, into the part) on some faces. */
export interface LoadItem { id: number; kind: LoadKind; faces: string[]; value: number; dir: LoadDir }

export interface FeaInput {
  supports: string[];
  loads: LoadItem[];
  material: MaterialDef;
  /** element size in mm; null is automatic */
  meshSize: number | null;
  /** the part's own weight as a load: the unit vector it pulls along */
  down?: V3;
}

export const NODE_LIMIT = 30_000;
export const DEFAULT_MATERIAL = 'Mild steel';

/** Materials with the constants an isotropic analysis needs. Woods are left out: they are far from isotropic. */
export const usableMaterials = (all: MaterialDef[]): MaterialDef[] =>
  all.filter((m) => m.category !== 'Wood' && (m.youngs ?? 0) > 0 && m.poisson !== undefined && m.poisson >= 0 && m.poisson < 0.5);

/** The part's own material when it can be analysed, else mild steel. */
export function defaultMaterial(partMaterial: string | undefined, all: MaterialDef[]): MaterialDef {
  const list = usableMaterials(all);
  const named = (n: string) => list.find((m) => m.name.toLowerCase() === n.toLowerCase());
  return (partMaterial ? named(partMaterial) : undefined) ?? named(DEFAULT_MATERIAL) ?? list[0]!;
}

export interface FaceGeom { area: number; /** outward unit normal; null where the face curves too much to have one */ normal: V3 | null }

/** Area and mean outward normal of every face of the tessellation. */
export function faceGeometry(s: FeaSurface): Map<string, FaceGeom> {
  const acc = new Map<string, { area: number; n: V3 }>();
  const p = s.positions;
  for (let t = 0; t < s.triFace.length; t++) {
    const name = s.faces[s.triFace[t]!];
    if (name === undefined) continue;
    const o = 9 * t;
    const u = [p[o + 3]! - p[o]!, p[o + 4]! - p[o + 1]!, p[o + 5]! - p[o + 2]!], v = [p[o + 6]! - p[o]!, p[o + 7]! - p[o + 1]!, p[o + 8]! - p[o + 2]!];
    const c: V3 = [(u[1]! * v[2]! - u[2]! * v[1]!) / 2, (u[2]! * v[0]! - u[0]! * v[2]!) / 2, (u[0]! * v[1]! - u[1]! * v[0]!) / 2];
    const a = acc.get(name) ?? { area: 0, n: [0, 0, 0] as V3 };
    a.area += Math.hypot(...c);
    a.n = [a.n[0] + c[0], a.n[1] + c[1], a.n[2] + c[2]];
    acc.set(name, a);
  }
  const out = new Map<string, FaceGeom>();
  for (const [name, a] of acc) {
    const l = Math.hypot(...a.n);
    out.set(name, { area: a.area, normal: l > 0.9 * a.area ? [a.n[0] / l, a.n[1] / l, a.n[2] / l] : null });
  }
  return out;
}

export const bboxDiagonal = (s: FeaSurface): number => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < s.positions.length; i++) { const k = i % 3, v = s.positions[i]!; if (v < lo[k]!) lo[k] = v; if (v > hi[k]!) hi[k] = v; }
  return Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!);
};

const refuse = (code: string, faces: string[] = [], message = ''): FeaRefusal => ({ ok: false, error: { code, message, faces } });

/** What can be refused before the kernel is asked for anything. */
export function checkInput(i: FeaInput): FeaRefusal | null {
  if (!i.supports.length) return refuse('no_supports');
  const used = i.loads.filter((l) => l.faces.length);
  if (!used.length && !i.down) return refuse('no_loads');
  // a second load left without faces is a mistake, not nothing
  if (i.loads.length > 1 && used.length < i.loads.length) return refuse('load_no_faces');
  if (used.some((l) => !Number.isFinite(l.value) || l.value === 0)) return refuse('bad_value');
  if (i.meshSize !== null && !(i.meshSize > 0)) return refuse('bad_size');
  const both = used.flatMap((l) => l.faces).filter((f) => i.supports.includes(f));
  if (both.length) return refuse('load_on_support', [...new Set(both)]);
  return null;
}

const AXIS: Record<string, V3> = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };

/** The analysis request for `surface`: forces are shared over their faces by area. `maxSize` overrides the input's. */
export function buildSetup(surface: FeaSurface, i: FeaInput, maxSize: number): FeaSetup | FeaRefusal {
  const geom = faceGeometry(surface);
  const used = i.loads.filter((l) => l.faces.length);
  const missing = [...i.supports, ...used.flatMap((l) => l.faces)].filter((f) => !geom.has(f));
  if (missing.length) return refuse('unknown_face', [...new Set(missing)]);
  const loads: NonNullable<FeaSetup['loads']> = [];
  for (const l of used) {
    if (l.kind === 'pressure') { for (const face of l.faces) loads.push({ face, pressure: l.value }); continue; }
    const total = l.faces.reduce((n, f) => n + geom.get(f)!.area, 0);
    for (const face of l.faces) {
      const g = geom.get(face)!;
      let d = AXIS[l.dir];
      if (!d) {
        if (!g.normal) return refuse('curved_direction', [face]);
        d = l.dir === 'into' ? [-g.normal[0], -g.normal[1], -g.normal[2]] : g.normal;
      }
      const share = total > 0 ? (l.value * g.area) / total : 0;
      loads.push({ face, force: [d[0] * share, d[1] * share, d[2] * share] });
    }
  }
  return {
    material: { youngsModulus: i.material.youngs! * 1000, poissonsRatio: i.material.poisson!, ...(i.material.yield ? { yieldStrength: i.material.yield } : {}), ...(i.down ? { density: i.material.density * 1e-12 } : {}) },
    ...(i.down ? { gravity: i.down.map((v) => v * 9810 + 0) as V3 } : {}),
    supports: i.supports.map((face) => ({ face })),
    loads,
    maxSize,
    maxNodes: NODE_LIMIT,
  };
}

/** The element size when none is given: a twentieth of the part, or half its wall where that is smaller (2V/A is the
 *  thickness of a thin part), so a thin section is not one coarse element thick. */
export function autoSize(s: FeaSurface): number {
  const long = bboxDiagonal(s);
  let area = 0;
  for (const g of faceGeometry(s).values()) area += g.area;
  return Math.min(long / 20, Math.max(area > 0 ? s.volume / area : long, long / 60));
}

/** Refusals a different element size may get round (only tried when the size is automatic). */
export function retryFactor(code: string, attempt: number): number | null {
  if (code === 'too_large' || code === 'too_large_to_solve') return attempt < 4 ? 1.6 : null;
  if (code === 'poor_quality' || code === 'boundary_not_recovered' || code === 'check_failed') return attempt < 1 ? 0.7 : null;
  return null;
}

/** The message key of a refusal code (locales/stress.ts). */
export const REFUSAL_CODES = [
  'no_supports', 'no_loads', 'load_no_faces', 'bad_value', 'bad_size', 'load_on_support', 'unknown_face', 'curved_direction', 'no_solid', 'tessellation_failed', 'tessellation_mismatch',
  'bad_request', 'bad_input', 'bad_material', 'bad_load', 'conflicting_supports', 'open_surface', 'non_manifold', 'bad_orientation', 'self_intersection', 'degenerate_triangle',
  'boundary_not_recovered', 'poor_quality', 'check_failed', 'too_large', 'too_large_to_solve', 'under_constrained', 'solve_failed', 'ill_conditioned', 'engine_failure', 'module_missing',
] as const;
export const refusalKey = (code: string): string => 'fea.refused.' + ((REFUSAL_CODES as readonly string[]).includes(code) ? code : 'other');

export type ResultView = 'stress' | 'displacement';

export const SCALES = ['rainbow', 'heat'] as const;
export type ScaleName = (typeof SCALES)[number];
const STOPS: Record<ScaleName, V3[]> = {
  rainbow: [[0.11, 0.25, 0.82], [0, 0.7, 0.85], [0.15, 0.75, 0.25], [0.96, 0.85, 0.1], [0.86, 0.12, 0.1]],
  heat: [[0.13, 0.62, 0.25], [0.55, 0.77, 0.16], [0.96, 0.85, 0.1], [0.95, 0.52, 0.08], [0.82, 0.09, 0.09]],
};
/** 0..1 along a scale: blue to red, or green through yellow and orange to red. */
export function ramp(x: number, scale: ScaleName = 'rainbow'): V3 {
  const t = Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0)) * 4;
  const stops = STOPS[scale];
  const i = Math.min(3, Math.floor(t)), f = t - i, a = stops[i]!, b = stops[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** The nodes on the outside of the analysed mesh (all of them when none is listed). */
export const surfaceNodes = (r: FeaResult): number[] => {
  const on = new Set(r.boundaryFaces.flatMap((f) => f.nodes));
  return on.size ? [...on] : r.vonMises.map((_, i) => i);
};
/** The node on the surface with the least stress, where it can be seen. */
export const lowestStressNode = (r: FeaResult): number => surfaceNodes(r).reduce((best, i) => (r.vonMises[i]! < r.vonMises[best]! ? i : best), surfaceNodes(r)[0]!);

export function nodeValues(r: FeaResult, view: ResultView): number[] {
  return view === 'stress' ? r.vonMises : r.displacements.map((d) => Math.hypot(d[0], d[1], d[2]));
}

export interface ResultMesh { positions: number[]; normals: number[]; indices: number[]; colors: number[]; /** element sides, as line segments */ edges?: number[] }
/** `range`: the values the scale runs between (beyond them the end colours); else 0 to the largest. `colours` false draws it plain. */
export interface ResultLook { scale?: ScaleName; range?: [number, number] | null; edges?: boolean; colours?: boolean }
const PLAIN: V3 = [0.68, 0.75, 0.8];
const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** The boundary of the analysed mesh (each 6-node triangle as 4), coloured by the value at each node with a light shading.
 *  With `deform`, each node is drawn moved by that many times its displacement. */
export function resultMesh(r: FeaResult, view: ResultView, deform = 0, look: ResultLook = {}): ResultMesh {
  const values = nodeValues(r, view);
  let max = 0;
  for (const v of values) if (v > max) max = v;
  const out: ResultMesh = { positions: [], normals: [], indices: [], colors: [] };
  const [lo, hi] = look.range ?? [0, max];
  const colour = (v: number): V3 => (look.colours === false ? PLAIN : ramp(hi > lo ? (v - lo) / (hi - lo) : v > hi ? 1 : 0, look.scale));
  const drawn: V3[] = deform ? r.nodes.map((p, i) => [0, 1, 2].map((k) => p[k]! + (r.displacements[i]?.[k] ?? 0) * deform) as V3) : r.nodes;
  // corners a, b, c then the mid nodes ab, bc, ca
  const SUB = [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]];
  for (const f of r.boundaryFaces) {
    for (const sub of SUB) {
      const ids = sub.map((k) => f.nodes[k]!);
      const [a, b, c] = ids.map((i) => drawn[i]!) as [V3, V3, V3];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
      n = [n[0]! / l, n[1]! / l, n[2]! / l];
      const shade = 0.75 + 0.25 * Math.abs(n[0]! * 0.4 + n[1]! * 0.55 + n[2]! * 0.73);
      for (const i of ids) {
        out.indices.push(out.positions.length / 3);
        out.positions.push(...drawn[i]!);
        out.normals.push(n[0]!, n[1]!, n[2]!);
        const col = colour(values[i]!);
        // the view takes vertex colours as linear light: these are screen colours, as the legend's are
        out.colors.push(linear(col[0] * shade), linear(col[1] * shade), linear(col[2] * shade));
      }
    }
  }
  if (look.edges) {
    // each side of a six-node triangle through its mid node
    const SIDES = [[0, 3], [3, 1], [1, 4], [4, 2], [2, 5], [5, 0]];
    out.edges = r.boundaryFaces.flatMap((f) => SIDES.flatMap((side) => side.flatMap((k) => drawn[f.nodes[k]!]!)));
  }
  return out;
}

export const formatValue = (v: number): string =>
  !Number.isFinite(v) ? '?' : v === 0 ? '0' : Math.abs(v) >= 100000 || Math.abs(v) < 0.001 ? v.toExponential(2) : String(Number(v.toPrecision(3)));
