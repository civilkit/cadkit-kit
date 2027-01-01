// The shapes FreeCAD stored in the document (`*.brp` text, `*.bin` binary), read by the kernel (`importBrep`): measured, compared with a part
// that was rebuilt from the history, and put into a part as an exact solid where a history cannot be rebuilt. The shape is read once per file
// and kept under a tag of its own; the exact solid is the kernel's STEP of that body, held by an `importStep` feature (as a SolidWorks import
// does it, apps/cad/src/files/sldprtImport.ts), and it is only used when it measures the same as the stored shape.
import { type Piece, piecesOutside } from './within';
import type { FaceFrame } from './import';
import type { ResolveSession } from './resolve';
import { roundSurfaces, turnedSpheres } from './roundSurfaces';
import { untouched } from './touching';
import { brpText, placeBrp } from './brpText';
import { stepOfBrep } from './brepStep';

export interface FcKernel { request(msg: Record<string, unknown>): Promise<{ ok?: boolean; trap?: string; error?: unknown; result?: unknown }> }
export type Brp = string | Uint8Array;
export interface Measure {
  volume: number; area: number;
  com: number[] | null;
  /** the second moments about the centre of mass in world axes (3 x 3, rows): tells turned and mirrored shapes of the same volume apart */
  inertia: number[] | null;
  solids: number;
}
export type Why = { why: string };
export interface PartLike { features: Array<Record<string, unknown>>; [k: string]: unknown }
export interface Comparison { same: boolean; /** what differs, in words; '' when the same */ diff: string; got: Measure | null }
export const isWhy = (x: unknown): x is Why => !!x && typeof (x as Why).why === 'string';

/** Two shapes are the same when volume and area agree to `rel`, the centre to `rel` of the size, and points of each lie on the other to `mm` + `rel` of the size, at most `most`. */
export const SAME = { rel: 1e-4, mm: 1e-3, most: 1e-2 };
/** How far a point may be off, for a shape with this area. In right parts it is 0.006 mm at most (a rounding), however large they are; a small corner cut another way is 0.03 mm and more. */
const near = (area: number) => Math.min(SAME.mm + SAME.rel * Math.sqrt(area), SAME.most);

type Obj = Record<string, any>;
const flat = (m: unknown): number[] | null => (Array.isArray(m) ? (m.flat(2) as unknown[]).map(Number) : null);
const say = (e: unknown): string => {
  const x = (Array.isArray(e) && Array.isArray(e[1]) ? e[1] : Array.isArray(e) ? e[1] ?? e[0] : e) as Obj | string | null;
  if (typeof x === 'string') return x;
  const p = x?.params as Obj | undefined;
  return String(p?.detail ?? p?.message ?? x?.code ?? 'the kernel gave no reason');
};

/** Lower-case hex SHA-256 of a text: the key of an entry of a part's `blobs`. */
export async function blobKey(text: string): Promise<string> {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function massOf(k: FcKernel, tag: string, bodies?: string[]): Promise<Measure | Why> {
  const r = await k.request({ type: 'massProps', tag, bodies: true });
  const m = r.ok && !r.trap ? (r.result as Obj | null) : null;
  if (!m) return { why: r.trap ? `the kernel stopped (${r.trap})` : 'there is no solid' };
  const all = (m.bodies ?? []) as Array<{ volume: number; area: number; com: number[]; name?: string | null }>;
  if (!bodies) return { volume: Number(m.volume), area: Number(m.area), com: m.com ?? null, inertia: flat(m.inertia), solids: all.length };
  const mine = all.filter((b) => b.name != null && bodies.includes(b.name));
  if (!mine.length) return { why: `the part has no body ${bodies.join(', ')}` };
  const volume = mine.reduce((s, b) => s + b.volume, 0);
  return { volume, area: mine.reduce((s, b) => s + b.area, 0), com: volume ? [0, 1, 2].map((i) => mine.reduce((s, b) => s + b.volume * b.com[i], 0) / volume) : null, inertia: null, solids: mine.length };
}

/** Volume and area of the triangles of a body (`{positions: {data}}`, three points each), as a second opinion on its exact numbers. */
function meshNumbers(mesh: Obj | null | undefined): { volume: number; area: number } | null {
  const p = mesh?.positions?.data as Float32Array | undefined;
  if (!p?.length) return null;
  let volume = 0, area = 0;
  // about the first point, so that a part far from the origin loses no digits
  const [ox, oy, oz] = p;
  for (let i = 0; i + 8 < p.length; i += 9) {
    const ax = p[i] - ox, ay = p[i + 1] - oy, az = p[i + 2] - oz, bx = p[i + 3] - ox - ax, by = p[i + 4] - oy - ay, bz = p[i + 5] - oz - az, cx = p[i + 6] - ox - ax, cy = p[i + 7] - oy - ay, cz = p[i + 8] - oz - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    volume += (ax * nx + ay * ny + az * nz) / 6; area += Math.hypot(nx, ny, nz) / 2;
  }
  return { volume, area };
}
const gap = (m: Measure, t: { volume: number; area: number } | null) => (t ? Math.max(Math.abs(m.volume - t.volume) / Math.abs(t.volume || 1), Math.abs(m.area - t.area) / (t.area || 1)) : 0);

/**
 * What the check of a file has cost: the features of all rebuilds so far (a number that is the same on a fast and on a busy machine), and the time at
 * which it must stop. The clock is only the last limit, for the file as a whole: a step may take half of what is left, so that one that never ends
 * leaves some for the others; it is held then, and says so. (The kernel's own limit for a rounding, 40 s, cannot be set from here.)
 */
const meters = new WeakMap<object, { work: number; end: number }>();
const meter = (k: FcKernel) => { let m = meters.get(k); if (!m) meters.set(k, m = { work: 0, end: Infinity }); return m; };
export const workOf = (k: FcKernel): number => meter(k).work;
export const startClock = (k: FcKernel, ms: number): void => { meter(k).end = Date.now() + ms; };
export const stopClock = (k: FcKernel): void => { meter(k).end = Infinity; };
export const timeUp = (k: FcKernel): boolean => Date.now() >= meter(k).end;
export const OUT_OF_TIME = 'the time for the whole file ran out before it was rebuilt', TOO_LONG = 'it takes too much of the time for the whole file to rebuild';
/** Was it stopped by a clock? Another reading of the step is no help then. */
export const isTooLong = (why: string): boolean => why === OUT_OF_TIME || why === TOO_LONG || /did not finish within \d+ s/.test(why);
/** Rebuild a part under `tag` without its picture; the reason when it has errors. */
async function build(k: FcKernel, part: PartLike, tag: string): Promise<Why | null> {
  const m = meter(k), ms = Math.ceil(Math.max(m.end - Date.now(), 0) / 2), timed = ms < Infinity && !part.features.every((f) => f.type === 'importStep');
  m.work += part.features.length;
  for (const limit of timed ? [{ featureTimeMs: ms, regenTimeMs: ms }, {}] : [{}]) {
    if (timed && !ms) return { why: OUT_OF_TIME };
    const r = await k.request({ type: 'regen', tag, part, opts: { noView: true, ...limit } });
    if (!r.ok || r.trap) return { why: `the kernel could not rebuild it (${String(r.trap ?? r.error ?? 'no answer')})` };
    const e = ((r.result as Obj | null)?.errors ?? []) as unknown[], id = String((e[0] as unknown[])?.[0] ?? '');
    if (!e.length) return null;
    if (!('featureTimeMs' in limit) || !/BudgetExceeded"/.test(JSON.stringify(e[0]))) return { why: `${id}: ${say(e[0])}` };
    // (a stored solid may take as long as it needs to be read)
    if (part.features.find((f) => f.id === id)?.type !== 'importStep') return { why: TOO_LONG };
  }
  return null;
}

const OPEN = 3e-4; // small round bodies come to 6e-5 at the quality of the view (it is the coarseness of the triangles), a face drawn too wide to 3e-2
/** For each body how far its triangles are from a closed skin: as vectors the areas of one add up to nothing, those of one with a hole, or with a face drawn too wide, do not. */
const torn = (m: Obj): number => gapes(m).filter((x) => x > OPEN).length;
const gape = (m: Obj): number => Math.max(0, ...gapes(m));
function gapes(m: Obj): number[] {
  const p = m.positions?.data as Float32Array | undefined, of = m.triBody?.data ?? m.triBody, sum = new Map<number, number[]>();
  for (let i = 0; p && i + 8 < p.length; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], b = Number(of?.[i / 9] ?? 0), c = sum.get(b) ?? [0, 0, 0, 0];
    c[0] += n[0]; c[1] += n[1]; c[2] += n[2]; c[3] += Math.hypot(...n); sum.set(b, c);
  }
  return [...sum.values()].map((c) => Math.hypot(c[0], c[1], c[2]) / c[3] || 0);
}
/** Faces of the body under `tag` that are not drawn, or not as they are: their area may be right, but nobody sees that, and nothing says that the region is. */
export async function undrawn(k: FcKernel, tag = 'fc-part'): Promise<number> {
  // (the coarse mesh is the quickest, but it leaves out a face now and then that the mesh of the view has: only what is missing in both counts)
  let left: unknown[] | null = null, open = Infinity;
  for (const quality of ['coarse', 'normal', 'fine']) {
    const r = await k.request({ type: 'exportMesh', tag, quality }), m = r.ok && !r.trap ? (r.result as Obj | null) : null;
    if (!m?.triangles || !Array.isArray(m.failed)) return Infinity;
    const failed = m.failed as unknown[];
    open = Math.min(open, torn(m));
    left = left ? left.filter((f) => failed.includes(f)) : failed;
    if (!left.length && !open) return 0;
    // (what the coarseness of the triangles leaves open goes with finer ones, a hole does not: only then the fine mesh is asked)
    if (quality === 'normal' && (left.length || !(gape(m) < 0.01))) break;
  }
  return left!.length || open;
}

export async function measurePart(k: FcKernel, part: PartLike, bodies?: string[], tag = 'fc-part'): Promise<Measure | Why> {
  return (await build(k, part, tag)) ?? massOf(k, tag, bodies);
}

/** Each point once. */
const points = (list: number[][]) => [...new Map(list.filter((p) => p?.length === 3 && p.every(Number.isFinite)).map((p) => [p.map((x) => x.toFixed(6)).join(), p])).values()];

/** At most `n` of a list, spread over it. */
const some = <T>(list: T[], n: number): T[] => (list.length > n ? list.filter((_, i) => i % Math.ceil(list.length / n) === 0) : list);
/** The ends and middles of the edges of a stored shape. */
const ends = (l: Pick<Loaded, 'edges'>) => points(l.edges.filter((e) => !e.degenerate).flatMap((e) => [e.mid, e.start, e.end]));

/** Does one of the triangles (three points each) come within `r` of the point? */
export function nearTriangles(p: number[], t: ArrayLike<number>, r: number): boolean {
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i + 8 < t.length; i += 9) {
    if ([0, 1, 2].some((x) => Math.min(t[i + x], t[i + 3 + x], t[i + 6 + x]) > p[x] + r || Math.max(t[i + x], t[i + 3 + x], t[i + 6 + x]) < p[x] - r)) continue;
    const q = [0, 3, 6].map((o) => [t[i + o] - p[0], t[i + o + 1] - p[1], t[i + o + 2] - p[2]]), e = [0, 1, 2].map((j) => q[(j + 1) % 3].map((v, x) => v - q[j][x]));
    const n = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]], l = Math.hypot(...n);
    // over the inside of the triangle it is the height, else the nearest of the three sides
    const over = l > 0 && e.every((d, j) => dot(n, [d[1] * -q[j][2] - d[2] * -q[j][1], d[2] * -q[j][0] - d[0] * -q[j][2], d[0] * -q[j][1] - d[1] * -q[j][0]]) >= 0);
    const d = over ? Math.abs(dot(n, q[0])) / l : Math.min(...e.map((d2, j) => { const u = Math.max(0, Math.min(1, -dot(q[j], d2) / (dot(d2, d2) || 1))); return Math.hypot(...q[j].map((v, x) => v + u * d2[x])); }));
    if (d <= r) return true;
  }
  return false;
}

/** The time the kernel may take for a list of points. It decides nothing: points it did not come to are asked for again. */
export const ROOM = { timeMs: 60000 };
const BOX = 1; // mm: the boxes are those of the triangles, a round face reaches a little further
const FAR = 1000; // mm
/** A solid lies inside another when no more than this share of it is outside. */
const OUTSIDE = 1e-3;
/** A place that moves nothing is none: a shape asked for in both ways is read once. */
const moved = (m?: number[]) => (m && [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].every((v, i) => m[i] === v) ? undefined : m);
const ofVolume = (x: { code?: string }) => /^(volumeUnverified|VOLUME_NONPOSITIVE)$/.test(x.code ?? '');
const nameOf = (file: string) => file.replace(/\.(Shape\.)?(brp|bin)$/i, '');
/** Other ways to write the same solid, for a copy that is not read back as it should be. */
function* otherTexts(text: string): Generator<string> {
  const round = roundSurfaces(text);
  yield* round;
  yield* turnedSpheres(round[0] ?? text);
}

/** The turn and shift of a rigid 3 x 4 map as `moveBody` takes them. */
export function motionOf(m: number[]): { rotate?: { axis: number[]; origin: number[]; angle: number }; translate: number[] } {
  const v = [m[9] - m[6], m[2] - m[8], m[4] - m[1]], s = Math.hypot(...v), t = m[0] + m[5] + m[10] - 1, angle = (Math.atan2(s, t) * 180) / Math.PI, translate = [m[3], m[7], m[11]];
  if (angle < 1e-10) return { translate };
  // near half a turn the axis is the longest column of (R + 1)
  const col = [0, 1, 2].map((j) => [0, 1, 2].map((i) => m[i * 4 + j] + (i === j ? 1 : 0))).sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0];
  const axis = s > 1e-6 ? v : col, n = Math.hypot(...axis);
  return { rotate: { axis: axis.map((x) => x / n), origin: [0, 0, 0], angle }, translate };
}

const pct = (x: number) => (x >= 0.001 ? `${(x * 100).toFixed(x >= 0.1 ? 0 : 1)} %` : x.toExponential(1));
/** Compare the numbers of two shapes (the cheap half of the check). */
export function sameShape(got: Measure, want: Measure): { same: boolean; diff: string } {
  const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-9);
  const v = rel(got.volume, want.volume), a = rel(got.area, want.area), size = Math.sqrt(Math.max(want.area, 1e-9));
  if (!(v <= SAME.rel)) return { same: false, diff: `the volume differs by ${pct(v)}` };
  if (!(a <= SAME.rel)) return { same: false, diff: `the area differs by ${pct(a)}` };
  if (got.solids !== want.solids) return { same: false, diff: `it is ${got.solids} solid${got.solids === 1 ? '' : 's'} instead of ${want.solids}` };
  if (got.com && want.com) {
    const d = Math.hypot(...got.com.map((x, i) => x - want.com![i]));
    if (!(d <= SAME.rel * size)) return { same: false, diff: `its centre of mass is ${d.toPrecision(2)} mm away` };
  }
  if (got.inertia && want.inertia) {
    const top = Math.max(...want.inertia.map(Math.abs), 1e-12), d = Math.max(...got.inertia.map((x, i) => Math.abs(x - want.inertia![i]))) / top;
    if (!(d <= 5 * SAME.rel)) return { same: false, diff: 'its material lies elsewhere (the moments of inertia differ)' };
  }
  return { same: true, diff: '' };
}

/** The `open` that `fcstdResolvers` takes, on a kernel that is already running (the regen cache keeps the earlier features). */
export function openOn(k: FcKernel, tag = 'fc-ask'): (part: PartLike) => Promise<ResolveSession> {
  return async (part) => {
    const bad = await build(k, part, tag);
    if (bad) throw new Error(bad.why);
    return {
      resolve: async (descriptions) => ((await k.request({ type: 'resolve', tag, descriptions })).result as Obj | null)?.results ?? [],
      bodyForView: async () => { // the reply lists sketches as pairs of id and sketch
        const r = await k.request({ type: 'regen', tag, part }), list = (r.result as { sketches?: Array<[string, { frame: FaceFrame }]> } | null)?.sketches;
        return list ? { sketches: list.map(([id, s]) => ({ id, frame: s.frame })) } : null;
      },
      close: () => {},
    };
  };
}

export interface StoredEdge { index: number; faces: number[]; mid: number[]; start: number[]; end: number[]; kind: string; length: number; degenerate: boolean }
interface Loaded { /** its text in the file, as it was read */ data?: string; tag: string; measure: Measure; edges: StoredEdge[]; faces: Array<{ index: number; id: string; kind: string; status: string }>; box: { min: number[]; max: number[] } | null }

/** The stored shapes of one document. */
export class StoredShapes {
  private static made = 0;
  private readonly loads = new Map<string, Promise<Loaded | Why>>();
  private readonly steps = new Map<string, Promise<string | Why>>();
  private readonly id = ++StoredShapes.made;
  private n = 0;
  constructor(private readonly k: FcKernel, private readonly read: (file: string) => Brp | undefined | Promise<Brp | undefined>) {}

  /** The shape in the kernel, under a tag of its own. `place`: a 3 x 4 matrix (rows) put before the shape's own placement. */
  load(file: string, at?: number[]): Promise<Loaded | Why> {
    const place = moved(at);
    const key = file + (place ? '@' + place.join() : '');
    let p = this.loads.get(key);
    if (!p) this.loads.set(key, (p = this.loadNow(file, place)));
    return p;
  }
  private async loadNow(file: string, place?: number[]): Promise<Loaded | Why> {
    const raw = await this.read(file);
    if (!raw || !raw.length) return { why: 'the file holds no shape for it' };
    const m = place;
    if (m && m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]) < 0) return this.loadMirrored(file, m);
    let data: string;
    try { data = brpText(raw); if (place) data = placeBrp(data, place); } catch (e) { return { why: (e as Error).message }; }
    const tag = `fc-stored-${this.id}-${++this.n}`;
    let r = await this.readIn(tag, file, data);
    // (the edges and faces keep the numbers the file gives them, whatever is tried below)
    const index = isWhy(r) ? undefined : r.index;
    if (isWhy(r) || r.unfit) {
      const own = (await this.loadWritten(file, data, index)) ?? (await this.loadLoose(tag, file, r));
      if (own) return own;
      const apart = untouched(data), again = apart ? await this.readIn(tag, file, apart) : r, more = apart ? await this.loadLoose(tag, file, again, index) : null;
      if (more) return more;
      if (!isWhy(again) && !again.unfit) r = again;
      else return (index && (isWhy(again) || again.volume) && await this.loadFar(file, apart ?? data, index)) || { why: isWhy(r) ? r.why : r.unfit! };
    }
    const measure = await massOf(this.k, tag);
    if (isWhy(measure)) return measure;
    if (!(measure.volume > 0)) return { why: 'the stored shape has no volume' };
    const res = r.res, loaded: Loaded = { data, tag, measure, edges: index?.edges ?? [], faces: index?.faces ?? [], box: res.body.box ?? null };
    // the numbers of the shape as it was read can be wrong on a face whose curves run over the seam; its triangles are not, and neither is its copy
    if (gap(measure, meshNumbers(res.body.mesh)) > 2e-3) { const c = await this.copyOf(loaded, file); if (!isWhy(c) && c.judged) return c.judged; }
    return loaded;
  }
  /** Read a BRep text under `tag`; `unfit`: why it does not come out as solids. */
  private async readIn(tag: string, file: string, data: string): Promise<{ res: Obj; index: Pick<Loaded, 'edges' | 'faces'>; unfit?: string; /** all that is wrong: its volume does not add up, or comes out as nothing */ loose?: boolean; /** its volume is among what is wrong */ volume?: boolean } | Why> {
    const r = await this.k.request({ type: 'importBrep', tag, name: file, data });
    if (!r.ok || r.trap) return { why: `the kernel could not read the stored shape (${String(r.trap ?? r.error)})` };
    const res = r.result as Obj, im = (res.import ?? {}) as Obj;
    if (res.errors?.length) return { why: say(res.errors[0]) };
    const parts = (im.parts ?? []) as Array<{ outcome: string; reasons?: Array<{ code?: string; message?: string }> }>, bad = parts.filter((x) => x.outcome !== 'solid');
    const index = { edges: im.sourceIndex?.edges ?? [], faces: im.sourceIndex?.faces ?? [] };
    return { res, index, ...(bad.length || !res.body ? { unfit: bad[0]?.reasons?.[0]?.message ?? 'the stored shape is not a solid', loose: !!res.body && bad.every((x) => x.reasons?.length === 1 && ofVolume(x.reasons[0])), volume: bad.some((x) => x.reasons?.some(ofVolume)) } : {}) };
  }
  /**
   * A shape the kernel does not read as a solid, by way of the STEP text we write from it ourselves. It stands for the shape when it is as many sound
   * solids as the file says, drawn whole, with the numbers of its own triangles, and with every stored edge on it.
   */
  private async loadWritten(file: string, data: string, index?: Pick<Loaded, 'edges' | 'faces'>): Promise<Loaded | null> {
    const text = index?.edges.length ? stepOfBrep(data, nameOf(file)) : null, solids = text?.match(/=(?:MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS)\(/g)?.length;
    if (!text) return null;
    for (const t of [text, ...otherTexts(text)]) {
      const tag = `fc-written-${this.id}-${++this.n}`, got = await this.readText(t, tag);
      if (isWhy(got) || got.solids !== solids || !await this.sound(tag, got) || await undrawn(this.k, tag)) continue;
      const loaded: Loaded = { data, tag, measure: got, box: null, edges: index!.edges, faces: index!.faces };
      if (!(await this.farthest([loaded], tag) <= near(got.area))) continue;
      this.copies.set(tag, { text: t });
      return loaded;
    }
    return null;
  }
  /** A STEP text as a part of its own under `tag`: its numbers. */
  private async readText(t: string, tag: string): Promise<Measure | Why> { const blob = await blobKey(t); return measurePart(this.k, { format: 'ck-part', version: 1, name: 'x', seq: 2, blobs: { [blob]: t }, features: [{ type: 'importStep', id: 'F1', blob, heal: true }] }, undefined, tag); }
  /** The body under `tag` is valid and its numbers are those of its triangles. */
  private async sound(tag: string, m: Measure): Promise<boolean> {
    const mesh = m.volume > 0 ? ((await this.k.request({ type: 'exportMesh', tag, quality: 'fine' })).result as Obj | null) : null, fine = meshNumbers(mesh);
    // (of a big thin part the triangles miss more of the volume: as much as they lie off the faces, all over)
    const room = Math.min(0.01, Math.max(2e-3, (Number(mesh?.chord) * m.area) / m.volume || 0));
    return !!fine && Math.abs(m.area - fine.area) <= 2e-3 * fine.area && Math.abs(m.volume - fine.volume) <= room * fine.volume && ((await this.k.request({ type: 'validate', tag })).result as { ok?: boolean } | null)?.ok === true;
  }
  /**
   * A closed shape whose faces the kernel does not trust: it read the region of one of them wrong, and keeps surfaces. In the written copy that face
   * is worked out anew. The copy stands for the shape when it is a sound solid that is drawn whole, with the numbers of its own triangles and of those
   * of the shape as it was read, and with every stored edge on it.
   */
  private async loadLoose(tag: string, file: string, r: { res: Obj; index: Pick<Loaded, 'edges' | 'faces'>; loose?: boolean } | Why, index?: Pick<Loaded, 'edges' | 'faces'>): Promise<Loaded | null> {
    if (isWhy(r) || !r.loose) return null;
    // (what came in as surfaces is listed beside the solids: a name and its mesh)
    const drawn = [r.res.body, ...((r.res.surfaces ?? []) as Obj[][]).map((x) => x[1])].map((b) => meshNumbers(b?.mesh)).reduce((s, m) => (m ? { volume: (s?.volume ?? 0) + m.volume, area: (s?.area ?? 0) + m.area } : s), null);
    if (!drawn) return null;
    const written = (await this.k.request({ type: 'step', tag, name: file.replace(/\.(Shape\.)?(brp|bin)$/i, '') })).result, copy = `${tag}-copy`, at = index ?? r.index;
    if (typeof written !== 'string') return null;
    for (const text of [written, ...otherTexts(written)]) {
      const blob = await blobKey(text), got = await measurePart(this.k, { format: 'ck-part', version: 1, name: 'x', seq: 2, blobs: { [blob]: text }, features: [{ type: 'importStep', id: 'F1', blob, heal: true }] }, undefined, copy);
      if (isWhy(got) || !(got.volume > 0) || got.solids !== (r.res.import.parts as unknown[]).length) continue;
      // (triangles against triangles: on small roundings those of the view are off by more than the copy may be)
      if (gap(got, drawn) > 2e-3) { const same = meshNumbers((await this.k.request({ type: 'exportMesh', tag: copy, quality: 'normal' })).result as Obj | null); if (!same || gap({ ...got, ...same }, drawn) > 5e-4) continue; }
      const fine = meshNumbers((await this.k.request({ type: 'exportMesh', tag: copy, quality: 'fine' })).result as Obj | null);
      if (!fine || gap(got, fine) > 2e-3 || ((await this.k.request({ type: 'validate', tag: copy })).result as { ok?: boolean } | null)?.ok !== true || await undrawn(this.k, copy)) continue;
      const loaded: Loaded = { tag: copy, measure: got, box: null, edges: at.edges, faces: at.faces };
      if (!(await this.farthest([loaded], copy) <= near(got.area))) continue;
      this.copies.set(copy, { text });
      return loaded;
    }
    return null;
  }
  /**
   * A shape whose volume comes out as nothing or less (only then: other faults are the same anywhere, and every reading takes its time). A face that is read a turn too wide adds a volume that grows with the distance from the
   * origin: far enough away on the right side the shape is a solid for the kernel, and its written copy, where that face is worked out anew, is
   * checked like every other (its numbers, its triangles, the stored edges). The copy is then put back in its place.
   */
  private async loadFar(file: string, data: string, index: Pick<Loaded, 'edges' | 'faces'>): Promise<Loaded | null> {
    for (const d of [[0, 0, FAR], [0, 0, -FAR], [FAR, 0, 0], [-FAR, 0, 0], [0, FAR, 0], [0, -FAR, 0]]) {
      let there: string;
      try { there = placeBrp(data, [1, 0, 0, d[0], 0, 1, 0, d[1], 0, 0, 1, d[2]]); } catch { return null; } // (a text without a shape at its end)
      const tag = `fc-stored-${this.id}-${++this.n}`, r = await this.readIn(tag, file, there);
      if (isWhy(r)) return null;
      if (r.unfit) continue;
      const measure = await massOf(this.k, tag), move = (p: number[]) => p.map((x, i) => x + d[i]);
      if (isWhy(measure) || !(measure.volume > 0)) continue;
      const text = await this.copyOf({ tag, measure, box: null, faces: index.faces, edges: index.edges.map((e) => ({ ...e, mid: move(e.mid), start: move(e.start), end: move(e.end) })) }, file);
      if (isWhy(text)) return null;
      const blob = await blobKey(text.text), back = `${tag}-back`;
      const got = await measurePart(this.k, { format: 'ck-part', version: 1, name: 'x', seq: 3, blobs: { [blob]: text.text }, features: [{ type: 'importStep', id: 'F1', blob, heal: true }, { type: 'moveBody', id: 'F2', translate: d.map((x) => -x) }] }, undefined, back);
      if (isWhy(got) || !(got.volume > 0)) return null;
      const loaded: Loaded = { tag: back, measure: got, box: null, edges: index.edges, faces: index.faces };
      return (await this.farthest([loaded], back)) <= near(got.area) ? loaded : null;
    }
    return null;
  }
  private readonly copies = new Map<string, { text: string; judged?: Loaded }>();
  /** The STEP text of a shape in the kernel, read back and compared; when the two differ, the triangles say which is right. */
  private async copyOf(l: Loaded, file: string): Promise<{ text: string; judged?: Loaded } | Why> {
    const had = this.copies.get(l.tag);
    if (had) return had;
    const r = await this.k.request({ type: 'step', tag: l.tag, name: nameOf(file) });
    let text = r.result as string;
    if (!r.ok || typeof text !== 'string' || !text.includes('ISO-10303-21')) return { why: 'the solid could not be written out again' };
    const tag = `fc-copy-${this.id}-${++this.n}`;
    const readBack = (t: string) => this.readText(t, tag);
    let best = text, back = await readBack(text), s = isWhy(back) ? null : sameShape(back, l.measure);
    // (the text of a face that is a circle turned about an axis can be written in more than one way: the first that measures the same and is drawn whole)
    let whole = !!s?.same && !(await undrawn(this.k, tag)), other = false;
    const mine = whole || !l.data ? null : stepOfBrep(l.data, nameOf(file)), kernels = text;
    const others = function* () { if (mine) yield mine; yield* otherTexts(kernels); if (mine) yield* otherTexts(mine); };
    if (!whole) for (const t of others()) {
      other = true;
      const again = await readBack(t);
      if (isWhy(again) || !sameShape(again, l.measure).same) continue;
      whole = !(await undrawn(this.k, tag));
      if (whole || !s?.same) { back = again; s = { same: true, diff: '' }; best = t; }
      if (whole) break;
    }
    if (other && !whole) back = await readBack(best);
    // (what was read back, written once more, is sometimes drawn right)
    if (s?.same && !whole) {
      const t = (await this.k.request({ type: 'step', tag, name: 'copy' })).result, again = typeof t === 'string' ? await readBack(t) : null;
      if (again && !isWhy(again) && sameShape(again, l.measure).same && !(await undrawn(this.k, tag))) { back = again; best = t as string; }
    }
    text = best;
    if (isWhy(back) && !mine) return { why: `the solid could not be read back: ${back.why}` };
    const out: { text: string; judged?: Loaded } = { text };
    if (!s?.same) {
      // one of the two is wrong. It is the first when its numbers are not those of its own triangles (or it has faces that cannot be drawn), while
      // the copy agrees with its own, is a sound solid, and has every stored edge on it
      const first = meshNumbers((await this.k.request({ type: 'exportMesh', tag: l.tag, quality: 'fine' })).result as Obj | null), bad = first && (gap(l.measure, first) > 2e-3 || !await this.sound(l.tag, l.measure));
      // (or neither is: where the stored curves lie loosely on their faces, two readings of the same faces and curves differ in the fourth digit)
      const loose = (b: Measure) => Math.abs(b.volume - l.measure.volume) <= 5e-4 * b.volume && Math.abs(b.area - l.measure.area) <= 5e-4 * b.area;
      for (const t of [...(bad ? [best] : []), ...(mine ? [mine] : [])]) {
        const b = t === best ? back : await readBack(t);
        if (isWhy(b) || !(bad || loose(b)) || b.solids !== l.measure.solids || !await this.sound(tag, b) || !(await this.farthest([l], tag) <= near(b.area))) continue;
        out.text = t; out.judged = { ...l, tag, measure: b }; this.copies.set(tag, { text: t });
        break;
      }
      if (!out.judged) return { why: isWhy(back) ? `the solid could not be read back: ${back.why}` : `the copy of the solid is not exact: ${s?.diff}` };
    }
    this.copies.set(l.tag, out);
    return out;
  }

  /** The shape placed by a map with a reflection in it: the kernel mirrors its exact copy about XY and moves the image; the stored edges are mapped along. */
  private async loadMirrored(file: string, m: number[]): Promise<Loaded | Why> {
    const l = await this.load(file), text = isWhy(l) ? l : await this.step(file);
    if (isWhy(l)) return l;
    if (isWhy(text)) return text;
    const blob = await blobKey(text as string), names = Array.from({ length: l.measure.solids }, (_, i) => (i ? `Shape ${i + 1}` : 'Shape')), tag = `fc-stored-${this.id}-${++this.n}`;
    const turned = [m[0], m[1], -m[2], m[3], m[4], m[5], -m[6], m[7], m[8], m[9], -m[10], m[11]];
    const bad = await build(this.k, { format: 'ck-part', version: 1, name: 'x', seq: 5, blobs: { [blob]: text as string }, features: [
      { type: 'importStep', id: 'F1', blob, heal: true, body: 'Shape' },
      { type: 'moveBody', id: 'F2', copy: true, mirror: { kind: 'std', id: 'front' }, body: 'Image' },
      { type: 'deleteBody', id: 'F3', mode: 'delete', bodies: names.map((body) => ({ body })) },
      { type: 'moveBody', id: 'F4', ...motionOf(turned) },
    ] }, tag);
    if (bad) return { why: `its mirror image could not be made: ${bad.why}` };
    const measure = await massOf(this.k, tag);
    if (isWhy(measure)) return measure;
    const at = (p: number[]) => [0, 1, 2].map((i) => m[i * 4] * p[0] + m[i * 4 + 1] * p[1] + m[i * 4 + 2] * p[2] + m[i * 4 + 3]);
    return { tag, measure, box: null, faces: l.faces, edges: l.edges.map((e) => ({ ...e, mid: at(e.mid), start: at(e.start), end: at(e.end) })) };
  }

  async measure(file: string, place?: number[]): Promise<Measure | Why> { const l = await this.load(file, place); return isWhy(l) ? l : l.measure; }

  /** Several stored shapes side by side as one: their numbers together. */
  async together(list: Array<{ file: string; place?: number[] }>): Promise<{ measure: Measure; loads: Loaded[] } | Why> {
    const loads: Loaded[] = [];
    for (const x of list) { const l = await this.load(x.file, x.place); if (isWhy(l)) return l; loads.push(l); }
    if (loads.length === 1) return { measure: loads[0].measure, loads };
    const ms = loads.map((l) => l.measure), volume = ms.reduce((s, m) => s + m.volume, 0), com = [0, 1, 2].map((i) => ms.reduce((s, m) => s + m.volume * m.com![i], 0) / volume);
    // the moments about the common centre (each solid's own, shifted there)
    const inertia = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => ms.reduce((s, m) => { const d = m.com!.map((x, q) => x - com[q]); return s + m.inertia![i * 3 + j] + m.volume * ((i === j ? d[0] * d[0] + d[1] * d[1] + d[2] * d[2] : 0) - d[i] * d[j]); }, 0)));
    return { measure: { volume, area: ms.reduce((s, m) => s + m.area, 0), com, inertia, solids: ms.reduce((s, m) => s + m.solids, 0) }, loads };
  }

  /** Is the whole of `part` the given stored shapes side by side? */
  async sameAll(part: PartLike, list: Array<{ file: string; place?: number[] }>): Promise<Comparison> {
    const want = await this.together(list);
    if (isWhy(want)) return { same: false, diff: `it cannot be checked: ${want.why}`, got: null };
    const got = await measurePart(this.k, part);
    if (isWhy(got)) return { same: false, diff: got.why, got: null };
    const s = sameShape(got, want.measure);
    if (!s.same) return { ...s, got };
    const off = await this.apart(want.loads, part);
    return off ? { same: false, diff: off, got } : { same: true, diff: '', got };
  }

  /** Build `part` and compare it (or only its bodies named `bodies`) with the stored shape: the numbers first, then points of the stored edges on the part's surface. */
  async sameSolid(part: PartLike, file: string, opts: { bodies?: string[]; place?: number[] } = {}): Promise<Comparison> {
    const want = await this.load(file, opts.place);
    if (isWhy(want)) return { same: false, diff: `it cannot be checked: ${want.why}`, got: null };
    const got = await measurePart(this.k, part, opts.bodies);
    if (isWhy(got)) return { same: false, diff: got.why, got: null };
    const s = sameShape(got, want.measure);
    if (!s.same) return { ...s, got };
    const off = await this.apart([want], part, opts.bodies);
    return off ? { same: false, diff: off, got } : { same: true, diff: '', got };
  }

  /**
   * Does `inner` lie inside `outer`, as they stand in the document? At most a thousandth of its volume may be outside. Lines through the triangles
   * of both tell it; near the limit what is left of it without the other is measured. What cannot be told is no.
   */
  async contains(outer: { file: string; place?: number[] }, inner: { file: string; place?: number[] }): Promise<boolean> {
    const X = await this.load(outer.file, outer.place), E = await this.load(inner.file, inner.place);
    if (isWhy(X) || isWhy(E) || X.measure.volume < (1 - OUTSIDE) * E.measure.volume) return false;
    if (X.box && E.box && [0, 1, 2].some((i) => X.box!.min[i] > E.box!.max[i] || X.box!.max[i] < E.box!.min[i])) return false;
    const share = await this.outside(E, X);
    if (share !== null && (share < OUTSIDE / 2 || share > OUTSIDE * 2)) return share < OUTSIDE;
    const left = await this.without(inner, outer, E.measure.solids, X.measure.solids);
    return left !== null ? left <= OUTSIDE * E.measure.volume : share !== null && share <= OUTSIDE;
  }
  /** The share of `e` that is outside `x`; null when it cannot be told. */
  private async outside(e: Loaded, x: Loaded): Promise<number | null> {
    const mesh = async (l: Loaded) => ((await this.k.request({ type: 'exportMesh', tag: l.tag, quality: 'fine' })).result as Obj | null)?.positions?.data as Float32Array | undefined;
    const [a, b] = [await mesh(e), await mesh(x)], o = a?.length && b?.length ? piecesOutside(a, b) : null;
    if (!o) return null;
    // where a face of one lies on a face of the other, their triangles are a little apart: a piece as near to the surface as that is none
    const sum = (l: Piece[]) => l.reduce((s, p) => s + p.length, 0), limit = near(Math.max(e.measure.area, x.measure.area));
    if (sum(o.pieces) <= (OUTSIDE / 2) * o.all) return sum(o.pieces) / o.all;
    const list = some([...o.pieces].sort((p, q) => q.length - p.length), 2000), d = await this.distances(list.map((p) => p.mid), x.tag);
    return d && (sum(o.pieces) / o.all) * (sum(list.filter((_, i) => d[i] > limit)) / sum(list));
  }
  /** The volume that is left of one stored shape when another is cut from it; null when it cannot be told. */
  private async without(a: { file: string; place?: number[] }, b: { file: string; place?: number[] }, na: number, nb: number): Promise<number | null> {
    const [ta, tb] = [await this.step(a.file, a.place), await this.step(b.file, b.place)];
    if (isWhy(ta) || isWhy(tb) || na > 20) return null;
    const [ka, kb] = [await blobKey(ta as string), await blobKey(tb as string)], names = (n: number, s: string) => Array.from({ length: n }, (_, i) => (i ? `${s} ${i + 1}` : s));
    const read = (id: string, blob: string, body: string) => ({ type: 'importStep', id, blob, heal: true, body }), head = { format: 'ck-part', version: 1, name: 'x', seq: 4, blobs: { [ka]: ta as string, [kb]: tb as string } };
    let left = 0;
    // one solid at a time; the others stay as they are, so what is left of this one is the volume of all without theirs
    for (const body of names(na, 'A')) {
      const whole = await measurePart(this.k, { ...head, features: [read('F1', ka, 'A')] }, undefined, 'fc-left'), one = isWhy(whole) ? whole : await massOf(this.k, 'fc-left', [body]);
      if (isWhy(whole) || isWhy(one)) return null;
      // the other is cut away solid by solid (its solids may overlap): a cut that fails leaves more, never less
      const tools = names(nb, 'B'), cuts = tools.map((x, i) => ({ type: 'combine', id: `F${i + 3}`, op: 'cut', target: { body }, tools: [{ body: x }] }));
      const r = await this.k.request({ type: 'regen', tag: 'fc-left', part: { ...head, features: [read('F1', ka, 'A'), read('F2', kb, 'B'), ...cuts] } as never }), errors = ((r.result as Obj | null)?.errors ?? []) as Array<[string, Obj]>;
      if (errors.some((x) => x[1]?.code === 'combineEmpty')) continue;
      const rest = !r.ok || r.trap ? null : await massOf(this.k, 'fc-left'), still = errors.length ? await massOf(this.k, 'fc-left', tools) : null;
      if (!rest || isWhy(rest)) return null;
      left += Math.max(0, rest.volume - (still && !isWhy(still) ? still.volume : 0) - (whole.volume - one.volume));
    }
    return left;
  }

  /**
   * Points of each on the other, for shapes whose numbers agree (a turned ring of holes, a small corner that is cut another way): the ends and
   * middles of the stored edges on the part under `fc-part`, then those of the part's edges on the stored shapes. What is wrong, or ''.
   */
  private async apart(want: Loaded[], part: PartLike, bodies?: string[]): Promise<string> {
    const limit = near(want.reduce((s, l) => s + l.measure.area, 0));
    const say = (d: number, what: string) => (d <= limit ? '' : Number.isFinite(d) ? `${what} lies ${d.toPrecision(2)} mm off` : 'its surface could not be compared');
    // (several side by side were each compared alone, or are exact solids: there it is about where they are)
    const most = want.length > 1 ? 400 : 6000;
    const bad = say(await this.off(want.flatMap((l) => some(ends(l), most)), [{ tag: 'fc-part', box: null }], limit), 'an edge of it');
    if (bad) return bad;
    const mine = await this.edgesOf(part, bodies);
    return mine ? say(await this.off(some(mine, most * want.length), want, limit), 'an edge made here') : 'its edges could not be compared';
  }
  /**
   * How far the points are at most from the nearest of the bodies; 0 when each is within `limit` of one (those that are not asked for again, and
   * only of the bodies whose box they are in: with many bodies that is most of the time). On a wound face the kernel misses the nearest place now
   * and then. The triangles tell: when they pass by the point many times closer than it says, its answer is wrong, and the point is on the body as
   * far as the triangles can say.
   */
  private async off(list: number[][], bodies: Array<Pick<Loaded, 'tag' | 'box'>>, limit: number): Promise<number> {
    const far = list.map(() => Infinity), left = new Set(list.keys());
    const by = (l: Pick<Loaded, 'box'>) => [...left].filter((i) => !l.box || list[i].every((v, x) => v >= l.box!.min[x] - BOX && v <= l.box!.max[x] + BOX));
    for (const l of bodies) {
      const here = by(l), d = here.length ? await this.distances(here.map((i) => list[i]), l.tag) : [];
      if (!d) return Infinity;
      here.forEach((i, q) => { far[i] = Math.min(far[i], d[q]); if (d[q] <= limit) left.delete(i); });
    }
    // (in no box: at least as far off as the nearest of them)
    for (const i of left) if (far[i] === Infinity) far[i] = Math.min(...bodies.map((l) => (l.box ? Math.hypot(...list[i].map((v, x) => Math.max(l.box!.min[x] - v, v - l.box!.max[x], 0))) : Infinity)));
    const most = [...left].reduce((m, i) => Math.max(m, far[i]), 0);
    for (const l of bodies) {
      const here = by(l);
      if (!here.length) continue;
      const m = (await this.k.request({ type: 'exportMesh', tag: l.tag, quality: 'fine' })).result as Obj | null, t = m?.positions?.data as Float32Array | undefined, r = Number(m?.chord) + limit;
      if (t?.length && r > limit) for (const i of here) if (10 * r < far[i]) { if (nearTriangles(list[i], t, r)) left.delete(i); else if (bodies.length === 1) break; }
    }
    return left.size ? most : 0;
  }
  /** The ends and middles of the edges of the part under `fc-part` (or of its bodies with these names). */
  private async edgesOf(part: PartLike, bodies?: string[]): Promise<number[][] | null> {
    const r = await this.k.request({ type: 'regen', tag: 'fc-part', part }), b = r.ok && !r.trap ? (r.result as Obj | null)?.body as Obj | undefined : undefined;
    if (!Array.isArray(b?.edges)) return null;
    const of = new Map(((b.faces ?? []) as Array<{ id: string }>).map((f, i) => [f.id, b.bodyNames?.[b.faceBody?.data?.[i] ?? b.faceBody?.[i] ?? 0] as string | null]));
    const edges = (b.edges as Array<{ pts: number[][]; mid?: number[]; faces: string[] }>).filter((e) => !bodies || e.faces.some((f) => bodies.includes(of.get(f) ?? '')));
    return points(edges.flatMap((e) => [e.pts[0], e.mid ?? e.pts[e.pts.length >> 1], e.pts[e.pts.length - 1]]));
  }

  /** How far a point of the stored edges is from the surface of the body under `tag` at most. */
  private async farthest(want: Loaded[], tag: string): Promise<number> {
    const d = await this.distances(want.flatMap((l) => some(ends(l), 400)), tag);
    return d ? d.reduce((a, b) => Math.max(a, b), 0) : Infinity;
  }
  /**
   * How far each point is from the surface of the body under `tag`; asked for at once, since the kernel prepares the whole body anew for every
   * question. It takes 2000 points at most, and has a time for each question (`ROOM`; the 8 s it takes otherwise can go into preparing a big body,
   * again and again): the points it did not come to (null) are asked for again.
   */
  private async distances(list: number[][], tag: string): Promise<number[] | null> {
    const out = list.map(() => Infinity);
    for (let next = [...list.keys()], n = 2000; next.length;) {
      const here = next.slice(0, n), r = await this.k.request({ type: 'closestPoint', tag, points: here.map((i) => list[i]), on: 'face', opts: ROOM }), got = (r.result as Obj | null)?.results as Array<Obj | null> | undefined;
      if (!r.ok || !Array.isArray(got) || got.length !== here.length) return null;
      const missed = here.filter((_, q) => !got[q]);
      here.forEach((i, q) => { const d = Math.abs(Number(got[q]?.distance ?? Infinity)); out[i] = Number.isNaN(d) ? Infinity : d; });
      if (missed.length === here.length) return null;
      if (missed.length) n = Math.max(20, here.length - missed.length);
      next = [...missed, ...next.slice(here.length)];
    }
    return out;
  }

  /** The STEP text of the stored shape, checked: read back it has the same numbers. */
  step(file: string, at?: number[]): Promise<string | Why> {
    const place = moved(at);
    const key = file + (place ? '@' + place.join() : '');
    let p = this.steps.get(key);
    if (!p) this.steps.set(key, (p = this.stepNow(file, place)));
    return p;
  }
  private async stepNow(file: string, place?: number[]): Promise<string | Why> {
    const l = await this.load(file, place);
    if (isWhy(l)) return l;
    const c = await this.copyOf(l, file);
    if (isWhy(c)) return c;
    if (c.judged) this.loads.set(file + (place ? '@' + place.join() : ''), Promise.resolve(c.judged));
    return c.text;
  }

  /** An `importStep` feature that holds the stored shape as an exact solid. Its text goes into `part.blobs`; the feature is returned, not added. */
  async feature(part: PartLike, file: string, at: { id: string; name: string; body?: string; place?: number[] }): Promise<{ feature: Record<string, unknown> } | Why> {
    const text = await this.step(file, at.place);
    if (isWhy(text)) return text;
    const blob = await blobKey(text as string);
    part.blobs = { ...((part.blobs as Record<string, string> | undefined) ?? {}), [blob]: text as string };
    return { feature: { type: 'importStep', id: at.id, name: at.name, blob, heal: true, ...(at.body ? { body: at.body } : {}) } };
  }
}
