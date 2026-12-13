// Python CAD (Sand3D-style) import: parse the program text (never run it) and build a ck-part. See interpret.ts.
import { interpret, type InterpretOptions, type Report } from './interpret';
import { parse, looksLikePyCad } from './parser';
import { PyError } from './ast';
import { previewOf, bodyCount, bodiesMade, PREVIEW_BUDGET, type Emitted, type PyCadPreview } from './preview';

export { looksLikePyCad, parse, PyError };
export { diffFeatures } from './diff';
export type { Feat, FeatureDiff, PartEdit } from './diff';
export { runPyCadLive } from './live';
export type { LiveRun, LiveError } from './live';
export { PY_SAMPLES } from './samples';
export type { PySample } from './samples';
export type { Report };
/** `lines`: the line of the program (from 1) that made each body and each part of an assembly, by feature id */
export interface PyCadResult { part: Record<string, unknown>; report: Report; lines: Record<string, number> }

/** The most triangles an import may be expected to draw: the app's view fails (a kernel trap, with only a general error) on one mesh of about 2 million and more. */
export const VIEW_TRIANGLES = 1_500_000;

type Feat = { type: string; id?: string; op?: string; sketch?: string; sketches?: string[]; entities?: Array<{ type: string }>; part?: Record<string, unknown>; step?: string; path?: { id?: string }; lines?: unknown[] };
/**
 * About how many triangles the app draws a part (or an assembly of parts) with, from its features alone: a smooth loft some thousands, one
 * through polygons a few hundred, a round wire along a curve some thousands, a turned shape thousands, a faceted import as many as its
 * faces need. Measured on seven whole programs (from 20 thousand to 2 million triangles) and set on the high side: for each of them the
 * number here is from 1 to 4 times what the app's status bar shows (the largest, at a million triangles, is within 2%).
 */
export function estimateTriangles(part: Record<string, unknown>): number {
  // (the numbers below are what the kernel's view mesh of one part has; the app draws an assembly with about half to two thirds of that)
  return Math.round(kernelTriangles(part) * 0.65);
}
function kernelTriangles(part: Record<string, unknown>): number {
  const feats = (part.features ?? []) as Feat[];
  const sk = new Map(feats.filter((f) => f.type === 'sketch' || f.type === 'sketch3d').map((f) => [f.id as string, f]));
  const curved = (id?: string): boolean => !!sk.get(id ?? '')?.entities?.some((e) => e.type !== 'line' && e.type !== 'point');
  const lines = (id?: string): number => sk.get(id ?? '')?.entities?.filter((e) => e.type === 'line').length ?? 0;
  let n = 0;
  for (const f of feats) {
    if (f.type === 'insertPart' && f.part) n += kernelTriangles(f.part);
    else if (f.type === 'loft') {
      // a section that is a circle or an ellipse costs about 1000 triangles, a closed spline 400, a polygon 8 a side
      const ids = f.sketches ?? [];
      n += ids.some(curved) ? Math.max(3000, ids.reduce((t, id) => t + (sk.get(id)?.entities?.some((e) => e.type === 'circle' || e.type === 'ellipse') ? 1000 : 400), 0)) : Math.max(3, ...ids.map(lines)) * ids.length * 8;
    }
    else if (f.type === 'revolve') n += curved(f.sketch) ? 14000 : 4000;
    else if (f.type === 'sphere') n += 3000;
    else if (f.type === 'sweep') n += curved(f.path?.id) ? 12000 : 300;   // a round wire along a curve is drawn very finely, a straight one is a cylinder
    else if (f.type === 'extrude') n += curved(f.sketch) ? 400 : 4 * Math.max(4, lines(f.sketch));
    else if (f.type === 'importStep' && typeof f.step === 'string') n += f.step.split('ORIENTED_EDGE').length - 1;
    else if (f.type === 'frame' && Array.isArray(f.lines)) n += f.lines.length * 400;
    else if (f.type === 'fillet' || f.type === 'chamfer') n += 200;
  }
  return n;
}
const millions = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : `${Math.round(n / 1000)} thousand`);

/**
 * Build a part from Python CAD program text. Throws PyError (plain words, with a line) when the text is not the supported Python subset.
 * A program that would draw more triangles than the view holds is built lighter, a step at a time (round and smooth shapes with fewer flat
 * sides, very many blades of grass thinned out), and the report says so. `opts.light` set by the caller turns that off.
 */
export function importPyCad(text: string, fileName = 'sand3d program', opts: InterpretOptions = {}, /** called before each build of the program (a lighter one replaces the one before) */ onPass?: () => void): PyCadResult {
  const name = fileName.replace(/\.py$/i, '').replace(/[\\/]/g, '').trim() || 'sand3d program';
  const program = parse(text);
  onPass?.();
  let res = interpret(program, name, opts);
  if (opts.light !== undefined) return res;
  const first = estimateTriangles(res.part);
  let est = first, level = 0;
  while (est > VIEW_TRIANGLES && level < 3) { level += 1; onPass?.(); res = interpret(program, name, { ...opts, light: level }); est = estimateTriangles(res.part); }
  res.report.triangles = est;
  if (level) res.report.lighter = level;
  if (level) res.report.notes.unshift(`made lighter (step ${level} of 3): as written the program would draw about ${millions(first)} triangles, and the view fails on about 2 million. Round and smooth shapes are drawn with fewer flat sides and very many blades of grass are thinned out: now about ${millions(est)} triangles`);
  if (est > VIEW_TRIANGLES) res.report.skipped.unshift(`the import still draws about ${millions(est)} triangles after every lightening step: the view may fail to show it (it fails on about 2 million)`);
  return res;
}

/** The verbs whose parts the kernel can still refuse (booleans with tori, intersections, holes through spline sides): the checked import may drop them again. */
export const FALLBACK_VERBS = ['torus', 'ellipse', 'intersect', 'loft', 'wire', 'spline'] as const;

/**
 * Build with every verb, ask the kernel (`errorsOf`: how many regen errors this part has) and, when it has errors, rebuild with some of the
 * newer verbs skipped, as before: the first configuration (fewest verbs dropped) whose errors are no more than the program has without those verbs.
 * The skipped verbs are listed in the report. So a program never gets more kernel errors than it had without those verbs.
 */
export async function importPyCadChecked(text: string, fileName: string, errorsOf: (part: Record<string, unknown>) => Promise<number>): Promise<PyCadResult> {
  const full = importPyCad(text, fileName);
  const used = FALLBACK_VERBS.filter((v) => new RegExp(`\\b${v}\\s*\\(`).test(text));
  if (!used.length) return full;
  if ((full.part as { kind?: string }).kind === 'assembly') return checkedAssembly(text, fileName, full, used, errorsOf);
  return checkedWhole(text, fileName, full, used, errorsOf);
}

/** The same check on the whole program: all verbs, or the fewest dropped whose errors are no more than the program has without them. */
async function checkedWhole(text: string, fileName: string, full: PyCadResult, used: string[], errorsOf: (part: Record<string, unknown>) => Promise<number>): Promise<PyCadResult> {
  const n0 = await errorsOf(full.part);
  if (n0 === 0) return full;
  // what the program had before these verbs: its own errors are the bar (never more than that)
  const none = importPyCad(text, fileName, { off: used });
  const nb = await errorsOf(none.part);
  if (n0 <= nb) return full;
  let best: { r: PyCadResult; off: string[] } = { r: none, off: [...used] };
  // every other subset of the used verbs to drop, the smallest first: the first one that is no worse than the bar keeps the most verbs
  const subsets: string[][] = [];
  for (let m = 1; m < (1 << used.length) - 1; m++) subsets.push(used.filter((_, k) => m & (1 << k)));
  subsets.sort((a, b) => a.length - b.length);
  for (const off of subsets) {
    const r = importPyCad(text, fileName, { off });
    if ((await errorsOf(r.part)) <= nb) { best = { r, off }; break; }
  }
  best.r.report.notes.push(`the kernel could not build this program with ${best.off.join(', ')}: ${best.off.length > 1 ? 'they were' : 'it was'} skipped`);
  return best.r;
}

/** The plain-text import report: what was built, what was skipped and why, notes. */
export function reportText(r: Report): string {
  const out: string[] = [];
  out.push(`Built (${r.built.length}):`, ...r.built.slice(0, 60).map((l) => `  ${l}`));
  if (r.skipped.length) out.push('', `Skipped (${r.skipped.length}):`, ...r.skipped.map((l) => `  ${l}`));
  if (r.notes.length) out.push('', 'Notes:', ...r.notes.map((l) => `  ${l}`));
  return out.join('\n');
}

type Comp = { type: string; name: string; part: Record<string, unknown> };
const compsOf = (r: PyCadResult): Comp[] => (r.part.features as Comp[]).filter((f) => f.type === 'insertPart');

/** The same check part by part: a part the kernel cannot build with a verb loses that verb only, the other parts keep it. */
async function checkedAssembly(text: string, fileName: string, full: PyCadResult, used: string[], errorsOf: (part: Record<string, unknown>) => Promise<number>): Promise<PyCadResult> {
  const partOff: Record<string, string[]> = {};
  const errs = async (r: PyCadResult, label: string): Promise<number> => { const c = compsOf(r).find((x) => x.name === label); return c ? errorsOf(c.part) : 0; };
  const bad: string[] = [];
  for (const c of compsOf(full)) if ((await errorsOf(c.part)) > 0) bad.push(c.name);
  if (!bad.length) { return (await errorsOf(full.part)) === 0 ? full : checkedWhole(text, fileName, full, used, errorsOf); }   // clean parts, but the assembly itself (mates, pins) may not be
  const subsets: string[][] = [];
  for (let m = 1; m < (1 << used.length) - 1; m++) subsets.push(used.filter((_, k) => m & (1 << k)));
  subsets.sort((a, b) => a.length - b.length);
  const notes: string[] = [];
  for (const label of bad) {
    const n0 = await errs(importPyCad(text, fileName, { partOff: { ...partOff } }), label);
    const nb = await errs(importPyCad(text, fileName, { partOff: { ...partOff, [label]: used } }), label);   // the part as it was before these verbs
    if (n0 <= nb) continue;
    let pick = [...used];
    for (const off of subsets) { if ((await errs(importPyCad(text, fileName, { partOff: { ...partOff, [label]: off } }), label)) <= nb) { pick = off; break; } }
    partOff[label] = pick;
    notes.push(`${label}: the kernel could not build this part with ${pick.join(', ')}: skipped there`);
  }
  const res = Object.keys(partOff).length ? importPyCad(text, fileName, { partOff }) : full;
  res.report.notes.push(...notes);
  // the assembly as a whole must be no worse than the program without these verbs; if the part-by-part answer is, go back to the whole-program search
  const nRes = await errorsOf(res.part);
  if (nRes === 0) return res;
  const nBar = await errorsOf(importPyCad(text, fileName, { off: used }).part);
  if (nRes <= nBar) return res;
  return checkedWhole(text, fileName, full, used, errorsOf);
}

/**
 * Read a Python CAD program once and give back both the part for the kernel (as importPyCad does, made lighter the same way) and the preview
 * picture of it. Throws PyError as importPyCad does.
 */
export function importPyCadWithPreview(text: string, fileName = 'sand3d program', opts: InterpretOptions & { budget?: number; tolerance?: number } = {}): PyCadResult & { preview: PyCadPreview } {
  let shapes: Emitted[] = [];
  const { budget, tolerance, ...rest } = opts;
  const r = importPyCad(text, fileName, { ...rest, shape: (s, label) => { shapes.push({ s, label }); rest.shape?.(s, label); } }, () => { shapes = []; });
  return { ...r, preview: previewOf(r.part, shapes, r.lines, budget, tolerance) };
}

export { previewOf, bodyCount, bodiesMade, PREVIEW_BUDGET };
export type { PyCadPreview, PreviewPart, PreviewBody, PreviewPlace } from './preview';
