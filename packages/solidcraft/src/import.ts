// SolidCraft (.solidcraft) -> feature tree. A .solidcraft file is a zip whose `document.json` ("solidcraft/N") holds the parametric
// feature list (older files are that JSON on its own); the rest (`cache/`) is derived and ignored. SolidCraft is Z-up and this kit Y-up:
// everything is rotated by -90 degrees about X on the way in (see toYUp). Mapped from the sample files only: sketch (line, arc, circle; coincident,
// horizontal, vertical, length), extrude (total distance), box, cylinder and a constant-radius fillet. Everything else is reported
// per feature and kept as a suppressed placeholder carrying the original JSON, so the tree still regenerates and nothing is lost
// silently. Assemblies are refused as a whole. See docs/solidcraft.md.
import { zipFile } from '@kit/fcstd';
import { evalExpr, ExprError, kernelExpr, namesIn, usableName } from './expr';
import { bodyLooks, type ScLook } from './appearance';
import { followSketches, strandedSketches } from './follow';
import { closureOf, finalBodies, NUDGE, nudgeOf, tangentCylinders, type Tangent } from './nudge';
import { IDENTITY4, OUR_PLANE, Unsupported, apply4, area2, axisOf, boundaryRegions, clean, corners2, cross3, dot3, faceFrame, frameFor, geoBox, hasEnclosingOutline, inv4, isMatrix4, loopOutline, mapXY, mirrored, mul4, near2, offsetPolygon, originFrameFor, placeFrame, rigidMove, row4, sampleBSpline, scPlane, swapsAxes, toYUp, turnAbout, unit, type Geo, type M4, type P2, type Placed, type ScFrame, type V3 } from './geom';
import { indexedOutline, outlineSketch } from './regions';
export { type FaceInfo, assembleLoops, axisLabel, boundaryRegions, clean, faceAtPoint, faceOutlines, toYUp, turnAbout, type V3 } from './geom';

export type FeatureJson = Record<string, unknown>;
/** The body rules the importer's parts are built for: 2 is join-by-default (a join of a body that does not touch keeps the target's name). */
export const BODY_RULES = 2;
export interface ScPart { format: 'ck-part'; version: number; bodyRules?: number; name: string; features: FeatureJson[]; seq: number; variables?: Array<{ name: string; expr: string }>; blobs?: Record<string, string>; appearance?: Record<string, ScLook>; view?: { hiddenBodies: string[] } }

/** One line of the import report: what became of one feature of the file. */
export interface ScRow {
  id: number | string;
  name: string;
  /** SolidCraft's feature type ("sketch", "extrude", "box", ...). */
  type: string;
  status: 'converted' | 'unsupported' | 'skipped';
  /** Why a feature was not converted (unsupported) or left alone (skipped). */
  reason?: string;
  /** Things dropped from a feature that was converted (a constraint kind we do not carry): the geometry is kept as stored. Sorted by `noteKind`. */
  notes?: string[];
  /** For a body transfer: how many bodies it moved (to where their component is placed now; see `transferPoses`). */
  moved?: number;
}
/**
 * What a note of a row is about: `constraint`, a sketch constraint not carried (the geometry is kept as stored); `wholeCut`, a cut that takes
 * every profile of a sketch with an outline round other shapes, so it could remove the whole body; `other`, anything else (a font, a thread...).
 */
export type ScNoteKind = 'constraint' | 'wholeCut' | 'nudged' | 'other';
/** The note of a cut that selects all profiles of a sketch holding an outline around other shapes. */
export const WHOLE_CUT_NOTE = 'this cut selects all profiles of its sketch (the file does not name them), and the sketch has an outline around other shapes, so it could remove the whole body';
const CONSTRAINT_DROPPED = / constraint dropped \(/;
/** The end of the note of a cylinder the importer moved 0.01 mm off a face it only touched (see `importOne`): a change of the geometry, always listed. */
export const NUDGE_NOTE_END = 'a stopgap until the kernel handles that contact';
export const noteKind = (note: string): ScNoteKind => (note === WHOLE_CUT_NOTE ? 'wholeCut' : CONSTRAINT_DROPPED.test(note) ? 'constraint' : note.endsWith(NUDGE_NOTE_END) ? 'nudged' : 'other');
/** The summary of the rows: counts by status, all notes, and the notes by kind. */
export interface ScSummary { converted: number; unsupported: number; skipped: number; notes: number; constraints: number; wholeCuts: number; /** bodies moved by body transfers: the rule is inferred from the files, so the app says so */ transferMoves: number }
const summarize = (rows: ScRow[]): ScSummary => {
  const count = (st: ScRow['status']) => rows.filter((r) => r.status === st).length;
  const all = rows.flatMap((r) => r.notes ?? []);
  return { converted: count('converted'), unsupported: count('unsupported'), skipped: count('skipped'), notes: all.length, constraints: all.filter((x) => noteKind(x) === 'constraint').length, wholeCuts: all.filter((x) => noteKind(x) === 'wholeCut').length, transferMoves: rows.reduce((a, r) => a + (r.moved ?? 0), 0) };
};
export interface ScImport {
  name: string;
  /** The part, or null when the file is refused as a whole (see `refused`). */
  part: ScPart | null;
  rows: ScRow[];
  summary: ScSummary;
  /** False when any feature was not converted: the geometry is then partial. */
  geometryComplete: boolean;
  /** Set when nothing was imported: not a SolidCraft file, an unknown format version family, units, or an assembly. */
  refused?: string;
  /** Where the time went, in the order of the phases: `read` (unpacking and parsing the file), `kernel` (the questions put to the resolvers and STEP tools, with how many), `map` (the rest of the feature mapping). Not set for a refused file. */
  timings?: ImportTiming[];
}
export interface ImportTiming { phase: 'read' | 'kernel' | 'map'; ms: number; count?: number }
/** Resolves points on the body built so far to kernel edge references ({faces, at}); null for a point that matches no edge. */
export type EdgeResolver = (partBefore: ScPart, points: V3[], hints?: Array<EdgeHint | undefined>) => Promise<Array<Record<string, unknown> | null>>;
/** What else the file says about an edge, for when its stored position no longer lies on the body (a parameter changed after it was picked): the direction of the edge, in our world. */
export interface EdgeHint { /** the faces the file names for the edge (`F2:side:l5@F5.1|F2:start@F5.1`), as our name prefix and instance suffix: found by name when the stored position is stale */ faces?: [FaceName, FaceName]; /** the body the edge is on, when the file names one: bodies can lie on one another, so the position alone does not tell */ body?: string; dir?: V3; /** the box of the whole body when the edge was picked, in our world: an axis on which it differs from the body now is the one that changed */ box?: { min: V3; max: V3 } }
/** A face by the name the kernel gives it: `prefix` (`F2.S.e5`, `F2.C1`) then maybe a qualifier (`~1`) then the instance suffix (`@F7.1`). */
export interface FaceName { prefix: string; inst?: string }
/** The same for a face the file names as the start or end cap of an extrude (`F2:top`): our id of that extrude and which cap. */
export interface FaceHint { body?: string; cap?: { feature: string; end: 'start' | 'end' } }
/** Resolves points on faces of the body built so far to our face names ("F2.S.e1"); null for a point that matches no single face. */
export type FaceResolver = (partBefore: ScPart, points: V3[], hints?: Array<FaceHint | undefined>) => Promise<Array<string | null>>;
/** The rim of a shell, found by a point on it: the face's name, its outward normal and its outlines (closed polylines in our world, line edges only; null when any edge is curved). */
export interface Rim { name: string; normal: V3; loops: V3[][] | null }
export type RimResolver = (partBefore: ScPart, point: V3) => Promise<Rim | null>;
/** Finds, for each pick, the cylinder face of an inserted part (by its insertPart id) whose axis passes through the point (a circle centre in our world); null when there is no single such face. */
export type AxisFaceResolver = (partBefore: ScPart, picks: Array<{ insert: string; point: V3 }>) => Promise<Array<string | null>>;
export type StepNormal = { ok: true; step: string; volume: number } | { ok: false; reason: string };
export type StepNormalizer = (step: string) => Promise<StepNormal>;
/** A history that rebuilds the stored original solid to within this fraction of its volume is kept. */
export const HISTORY_VOLUME_TOLERANCE = 0.005;

export interface ImportOpts {
  /** Needed to carry revolute joints over as hinge mates: without it they are kept as the pose they were saved in. */
  axisFaceResolver?: AxisFaceResolver;
  /** Needed for lips and grooves: without it they are reported as unsupported. */
  rimResolver?: RimResolver;
  /** Needed for fillets and chamfers: without it they are reported as unsupported. */
  resolver?: EdgeResolver;
  /** Needed for shells and offset faces: without it they are reported as unsupported. */
  faceResolver?: FaceResolver;
  /** Keep a suppressed `importedUnsupported` feature (with the original JSON) in the tree for each unsupported feature. Default true. */
  placeholders?: boolean;
  /** Reads a file of the archive the document came from (a STEP body is kept as `blobs/<sha>.step` beside document.json). Without it a feature that holds imported geometry cannot be carried. `importSolidcraft` sets it. */
  blob?: (path: string) => Promise<Uint8Array | null>;
  /**
   * Turns the STEP text of the original solid into one the kernel reads to the right body (its orientation repaired by the kernel's healing,
   * the text written again by the kernel when the plain reading differs), with the volume of that body; or says why the kernel cannot read it.
   * Without it the text is used as it is: right for the STEP of the program that made the file, wrong for a restatement that has some faces turned.
   */
  normalizeStep?: StepNormalizer;
  /**
   * The volume and error count of a part regenerated in the kernel. With it and `normalizeStep`, a file that keeps its original solid but also
   * builds a body from sketches and operations is checked: when the operations do not rebuild the original solid (volume off by more than 0.5%,
   * or they fail), the original solid is used and the operations that build bodies are skipped, with the volumes in the row.
   */
  volumeOf?: (part: ScPart) => Promise<{ volume: number | null; errors: number }>;
  /** The file's axes are already Y up (set from the file by `importSolidcraftDocument`; see `fromSolidWorks`). */
  yUp?: boolean;
  /**
   * The errors of a part regenerated in the kernel (feature id, error code, the faces it names). With it, a cylinder whose side only touches a
   * flat face of its body along a line, where the kernel's join or cut then fails on those faces, is moved 0.01 mm off the face (to its own axis
   * side) and the row says so: a stopgap for contacts the kernel cannot close. Only the part of the tree that builds the body is regenerated.
   */
  regenErrors?: (part: ScPart) => Promise<Array<{ feature: string; code: string; faces?: string[]; at?: number[] }>>;
  /** Called as the features are read (feature number, number of features); the importer gives the page a turn between calls so it can draw them. */
  onProgress?: (done: number, total: number) => void;
  /** Aborting it stops the import at the next feature: the result is refused with the reason "cancelled". */
  signal?: AbortSignal;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = Record<string, any>;

/** The key under which `importComponents` hands a body transfer its worked-out motion (`TransferPose`) to `importOne`. */
const POSE = Symbol('transferPose');

/**
 * SolidCraft is Z-up and this kit is Y-up, so every point of the file is rotated by -90 degrees about X: (x, y, z) -> (x, z, -y).
 * That is a proper rotation (no mirroring): their ground plane XY becomes our top plane, their up axis becomes ours.
 */
/** Sheet metal: what a contour flange uses where the file is silent (see the `sheet_contour` case). */
const SHEET_THICKNESS = 2.5, SHEET_BEND_RADIUS = 2.5;
const SHEET_SIDE = 'inside';
/**
 * Whether the file's coordinates are already this kit's (Y up, front plane XY). A SolidWorks part is: SolidWorks stores Y up, as the kernel's own
 * `.sldprt` reader and the `.ckpart` Dutchman writes keep it. The file does not say so, but the original solid it keeps names the file it came
 * from, and that name is the convention the importer reads (a file converted from SolidWorks names a `.sldprt`). The answer travels with the
 * import (`ImportOpts.yUp`), so imports can run side by side.
 */
const SOLIDWORKS_FILE = /\.sld(prt|asm)$/i;
/** Whether `doc` was converted from a SolidWorks file (the `import` feature names its source file). */
export const fromSolidWorks = (doc: { features?: unknown }): boolean =>
  Array.isArray(doc.features) && doc.features.some((f: { type?: unknown; file?: unknown }) => f?.type === 'import' && typeof f.file === 'string' && SOLIDWORKS_FILE.test(f.file));
const refuse = (name: string, why: string): ScImport => ({ name, part: null, rows: [], summary: summarize([]), geometryComplete: false, refused: why });

/** True when the bytes look like a plain JSON document (older files are the bare document, newer ones a zip around it). */
const looksLikeJson = (b: Uint8Array): boolean => {
  let i = 0;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) i = 3;   // UTF-8 byte order mark
  while (i < b.length && (b[i] === 0x20 || b[i] === 0x0a || b[i] === 0x0d || b[i] === 0x09)) i++;
  return b[i] === 0x7b;   // {
};

/**
 * A .solidcraft file as a part plus the report. Two containers exist: a zip with `document.json` inside (newer files) and the bare
 * JSON document (older files, format tag `solidcraft/1` ...). Never throws on a bad file: the reason is in `refused`.
 */
export async function importSolidcraft(bytes: Uint8Array, name = 'SolidCraft part', opts: ImportOpts = {}): Promise<ScImport> {
  const t0 = Date.now();
  let raw: Uint8Array | null;
  if (looksLikeJson(bytes)) raw = bytes;
  else {
    try { raw = await zipFile(bytes, 'document.json'); } catch (e) { return refuse(name, `not a SolidCraft file (${(e as Error).message})`); }
    if (!raw) return refuse(name, 'no document.json in the file');
  }
  let doc: Rec;
  try { doc = JSON.parse(new TextDecoder().decode(raw)); } catch { return refuse(name, 'the document is not valid JSON'); }
  const readMs = Date.now() - t0;
  const r = await importSolidcraftDocument(doc, name, { blob: async (p) => (looksLikeJson(bytes) ? null : zipFile(bytes, p)), ...opts });
  if (r.timings) r.timings.unshift({ phase: 'read', ms: readMs });
  return r;
}

/** The same from an already parsed document.json. */
export async function importSolidcraftDocument(doc: Rec, name = 'SolidCraft part', opts: ImportOpts = {}): Promise<ScImport> {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.features)) return refuse(name, 'document.json has no feature list');
  // every question put to the kernel is timed (the resolvers are the slow part of a big file), so the result can say where the time went
  let kernelMs = 0, kernelCalls = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const timed = <F>(fn: F): F => (typeof fn === 'function' ? (async (...a: any[]) => {
    const t = Date.now(); kernelCalls++;
    try { return await (fn as any)(...a); } finally { kernelMs += Date.now() - t; }
  }) as F : fn);
  const inner: ImportOpts = {
    ...opts, yUp: opts.yUp ?? fromSolidWorks(doc),
    resolver: timed(opts.resolver), faceResolver: timed(opts.faceResolver), rimResolver: timed(opts.rimResolver), axisFaceResolver: timed(opts.axisFaceResolver),
    normalizeStep: timed(opts.normalizeStep), volumeOf: timed(opts.volumeOf), regenErrors: timed(opts.regenErrors),
  };
  const t0 = Date.now();
  const r = doc.occurrences?.length ? await importComponents(doc, name, inner) : await importOne(doc, name, inner);
  if (r.part) r.timings = [{ phase: 'kernel', ms: kernelMs, count: kernelCalls }, { phase: 'map', ms: Math.max(0, Date.now() - t0 - kernelMs), count: doc.features.length }];
  return r;
}

/** Lower-case hex SHA-256 of the UTF-8 bytes of `text` (the key of a blob in the part). */
async function sha256Hex(text: string): Promise<string> {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A body transfer that moves its bodies by less than this (mm, at the points that built them) is taken as the identity. */
export const TRANSFER_MOVE_TOLERANCE = 0.02;
/** How a transfer moves its bodies, worked out from the whole document (`transferPoses`): per body the motion in the frame of the part it is built in, and how far it moves. */
interface TransferPose { moves?: Array<{ body: string; m: M4; dist: number }>; refuse?: string }
/** The points the file gives for a body (where its features stand: bases, centres, corners, sketch plane origins), to measure how far a motion moves it. */
function anchorsOf(doc: Rec): Map<string, V3[]> {
  const out = new Map<string, V3[]>();
  const pt = (v: unknown): V3 | null => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as V3) : null);
  for (const f of doc.features as Rec[]) {
    const bodies = ['body_names', 'participants', 'targets'].flatMap((k) => (Array.isArray(f[k]) ? (f[k] as unknown[]).filter((b): b is string => typeof b === 'string') : []));
    if (!bodies.length) continue;
    const pts = [pt(f.base), pt(f.center), pt(f.corner), pt(f.plane?.plane?.origin)].filter((p): p is V3 => !!p);
    const b = pt(f.base), a = pt(f.axis), h = Number(f.height);
    if (b && a && Number.isFinite(h)) { const l = Math.hypot(...a) || 1; pts.push([b[0] + (a[0] / l) * h, b[1] + (a[1] / l) * h, b[2] + (a[2] / l) * h]); }
    for (const nm of bodies) out.set(nm, [...(out.get(nm) ?? []), ...pts]);
  }
  return out;
}
/**
 * Where the transferred bodies end up. A body transfer hands bodies to a component and stores how their coordinates change, so that they stay
 * where they are at that moment: its transform is the inverse of the pose the component had then (in a front suspension the stored turns are about
 * the free spin axis of a ball-jointed tie rod, which only the joint solver moves). The component is placed by its occurrence, which may have
 * moved since; so the body is at its built place times the transform times the occurrence's transform now. The bodies stay in the part they are
 * built in, so each is moved there by that motion, in the frame of that part (whose own occurrence is undone). Refused for a component placed more
 * than once or inside another one.
 */
function transferPoses(doc: Rec, where: Map<Rec, number | undefined>): Map<Rec, TransferPose> {
  const occs = (doc.occurrences ?? []) as Rec[];
  const placed = new Set<number>(occs.map((o) => o.component as number));
  const root = (c: unknown) => c === undefined || c === null || c === 0;
  const poseOf = (c: unknown): M4 | string => {
    if (root(c)) return IDENTITY4;
    const mine = occs.filter((o) => o.component === c);
    if (mine.length !== 1) return mine.length ? 'the component is placed more than once' : 'the component is not placed';
    const o = mine[0];
    if (typeof o.parent === 'number' && placed.has(o.parent) && o.parent !== o.component) return 'the component sits inside another component';
    return isMatrix4(o.transform) ? (o.transform as number[][]).map((r) => r.map(Number)) : 'the component has no placement';
  };
  const anchors = anchorsOf(doc);
  /** per body: who owns it now, the transforms of its transfers so far, and the motion already applied to it */
  const state = new Map<string, { owner: unknown; acc: M4; applied: M4 }>();
  const out = new Map<Rec, TransferPose>();
  for (const f of doc.features as Rec[]) {
    if (f.type !== 'body_transfer' || f.suppressed) continue;
    const bodies = Array.isArray(f.bodies) ? (f.bodies as unknown[]).filter((b): b is string => typeof b === 'string') : [];
    const t = f.transform === undefined ? IDENTITY4 : isMatrix4(f.transform) ? (f.transform as number[][]).map((r) => r.map(Number)) : null;
    const to = poseOf(f.to), home = poseOf(where.get(f));
    const why = !t ? 'a body transfer whose transform is not a 4 x 4 matrix' : typeof to === 'string' ? `a body transfer to a component that cannot be followed: ${to}` : typeof home === 'string' ? `a body transfer from a part that cannot be followed: ${home}` : null;
    if (why) { out.set(f, { refuse: why }); continue; }
    const moves: Array<{ body: string; m: M4; dist: number }> = [];
    let refuse: string | undefined;
    for (const b of bodies) {
      const st = state.get(b) ?? { owner: where.get(f), acc: IDENTITY4, applied: IDENTITY4 };
      if (!(root(st.owner) && root(f.from)) && st.owner !== f.from) { refuse = `a body transfer of "${b}" from a component that does not own it`; break; }
      const acc = mul4(st.acc, t!);
      const target = mul4(mul4(acc, to as M4), inv4(home as M4));
      const m = mul4(inv4(st.applied), target);
      const pts = anchors.get(b) ?? [];
      const dist = Math.max(0, ...(pts.length ? pts : [[0, 0, 0] as V3]).map((p) => { const q = apply4(m, p); return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); }));
      moves.push({ body: b, m, dist });
      state.set(b, { owner: f.to, acc, applied: dist < TRANSFER_MOVE_TOLERANCE ? st.applied : target });
    }
    out.set(f, refuse ? { refuse } : { moves });
  }
  return out;
}

/** The bodies a join, cut or intersect may change: its own `targets`, else its `participants` (what their evaluator does); empty means the bodies of its own component. */
const cutTargets = (f: Rec): string[] => {
  const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const t = names(f.targets);
  return t.length ? t : names(f.participants);
};

/**
 * The part each feature is imported into. A feature belongs to its own component, except when it names a body that was made in
 * another one: a body transferred in (`body_transfer`) is still built where it was made, so the feature that moves, scales, cuts
 * or removes it has to run there (a part of its own would find no such body). That is only done when both components sit at
 * the identity in every occurrence, so the feature's coordinates are the same in both. A feature that names bodies from two
 * different parts, or sits in a placed component, stays where it is and is reported as before.
 */
function partsOf(doc: Rec): Map<Rec, number | undefined> {
  const identity = new Map<number, boolean>();
  for (const occ of (doc.occurrences ?? []) as Rec[]) {
    const m = occ.transform as number[][] | undefined;
    const id = Array.isArray(m) && m.length === 4 && m.every((r, i) => Array.isArray(r) && r.every((v, j) => Math.abs(v - (i === j ? 1 : 0)) < 1e-9));
    identity.set(occ.component as number, (identity.get(occ.component as number) ?? true) && id);
  }
  const placedAtIdentity = (c: number | undefined) => c === undefined || identity.get(c) === true;
  const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' ? [v] : []);
  const home = new Map<string, number | undefined>();
  const out = new Map<Rec, number | undefined>();
  for (const f of doc.features as Rec[]) {
    let part = f.component as number | undefined;
    if (f.type === 'body_transfer') {
      // a transfer runs where its bodies are, so it can move them there (see `transferPoses`)
      const homes = [...new Set(names(f.bodies).filter((b) => home.has(b)).map((b) => home.get(b)))];
      if (homes.length === 1) part = homes[0];
    } else {
      const refs = ['bodies', 'target', 'tools', 'targets', 'participants'].flatMap((k) => names(f[k]));
      const foreign = [...new Set(refs.filter((b) => home.has(b) && home.get(b) !== part).map((b) => home.get(b)))];
      if (foreign.length === 1 && placedAtIdentity(part) && placedAtIdentity(foreign[0])) part = foreign[0];
    }
    out.set(f, part);
    for (const n of names(f.body_names)) home.set(n, part);
    // the copies a pattern or a mirror of bodies makes are named `<body> (2)`, `<body> (3)`, ... (the first free number) and stay where it runs
    if ((f.type === 'pattern' || f.type === 'mirror') && !f.suppressed) {
      const pt = (f.pattern ?? {}) as Rec, count = (v: unknown) => (v === undefined ? 1 : Number(v));
      const copies = f.type === 'mirror' ? (f.combine === true ? 0 : 1) : pt.type === 'circular' ? count(pt.count) - 1 : pt.type === 'rectangular' ? count(pt.count1) * count(pt.count2) - 1 : 0;
      for (const b of names(f.bodies)) for (let i = 0; Number.isInteger(copies) && i < copies; i++) {
        let k = 2;
        while (home.has(`${b} (${k})`)) k++;
        home.set(`${b} (${k})`, part);
      }
    }
  }
  return out;
}

/** The ids of the occurrences along a hidden placement, from the design down, as one key. */
const pathKey = (p: unknown[]): string => p.join('/');
const MAX_NESTING = 24;

/**
 * Components become inserted parts: each component's features are imported as a part of its own, the root features stay in the main part, and every
 * occurrence is an `insertPart` placed by its transform (rows are images of the axes, translation in the last row). An occurrence whose `parent` is a
 * component that is itself placed (a sub-assembly) is inserted into the part of that component, so it moves with it. A placement the file hides
 * (`visibility.hidden_occurrences`, a path of occurrence ids from the design down) has the bodies of its part hidden.
 */
async function importComponents(doc: Rec, name: string, opts: ImportOpts): Promise<ScImport> {
  const yUp = !!opts.yUp, toYUp = frameFor(yUp);
  const comps = new Map<number, Rec>((doc.components ?? []).map((c: Rec) => [c.id as number, c]));
  const where = partsOf(doc);
  const poses = transferPoses(doc, where);
  const sub = (component: number | undefined): Rec => ({ ...doc, components: undefined, occurrences: undefined, assembly: undefined, features: (doc.features as Rec[]).filter((f) => where.get(f) === component).map((f) => (poses.has(f) ? { ...f, [POSE]: poses.get(f) } : f)) });
  const root = await importOne(sub(undefined), name, opts);
  if (!root.part) return root;
  const rows = [...root.rows];
  const occs = (doc.occurrences ?? []) as Rec[];
  const placed = new Set<number>(occs.map((o) => o.component as number));
  /** The component an occurrence sits in: a placed component (a sub-assembly), else the design itself. */
  const parentOf0 = (o: Rec): number | undefined => (typeof o.parent === 'number' && placed.has(o.parent) && o.parent !== o.component ? o.parent : undefined);
  /** Whether the chain of holders of an occurrence ends at the design: an occurrence in a ring of components that hold one another is not reachable from it, and is placed in the design instead. */
  const reachable = (o: Rec): boolean => {
    let at = o, seen = 0;
    for (;;) {
      const up = parentOf0(at);
      if (up === undefined) return true;
      const holder = occs.find((x) => x.component === up);
      if (!holder || ++seen > MAX_NESTING) return false;
      at = holder;
    }
  };
  const parentOf = (o: Rec): number | undefined => (reachable(o) ? parentOf0(o) : undefined);
  const hidden = new Set<string>(((doc.visibility as Rec | undefined)?.hidden_occurrences as unknown[] | undefined ?? []).filter(Array.isArray).map((p) => pathKey(p as unknown[])));
  /** A part being assembled: its features, the ids in use, and what its inserts add to its colours and hidden bodies. */
  interface Host { part: ScPart; used: Set<string>; appearance: Record<string, ScLook>; hiddenBodies: string[]; nid: () => string }
  const hostOf = (part: ScPart): Host => {
    const used = new Set<string>(part.features.map((f) => String(f.id)));
    let seq = part.seq;
    return { part, used, appearance: { ...(part.appearance ?? {}) }, hiddenBodies: [...(part.view?.hiddenBodies ?? [])], nid: () => { let id: string; do id = `F${++seq}`; while (used.has(id)); used.add(id); part.seq = seq; return id; } };
  };
  const finish = (h: Host): ScPart => {
    if (Object.keys(h.appearance).length) h.part.appearance = h.appearance;
    if (h.hiddenBodies.length) h.part.view = { hiddenBodies: [...new Set(h.hiddenBodies)] };
    return h.part;
  };
  const rootHost = hostOf({ ...root.part, features: [...root.part.features] });
  const parts = new Map<number, ScImport>();
  const insertOf = new Map<number, string>();
  /** The part of a component, with the sub-assemblies it holds inserted. */
  const partOf = async (cid: number, trail: number[]): Promise<ScImport> => {
    let imp = parts.get(cid);
    if (imp) return imp;
    const cname = String(comps.get(cid)?.name ?? `Component ${cid}`);
    imp = await importOne(sub(cid), cname, opts);
    parts.set(cid, imp);
    for (const r of imp.rows) rows.push({ ...r, name: `${cname}: ${r.name}` });
    if (imp.part) {
      imp.part = { ...imp.part, features: [...imp.part.features] };
      const host = hostOf(imp.part);
      for (const o of occs.filter((x) => parentOf(x) === cid)) await place(host, o, trail);
      finish(host);
    }
    return imp;
  };
  const place = async (host: Host, occ: Rec, trail: number[]): Promise<void> => {
    const cname = String(comps.get(occ.component as number)?.name ?? `Component ${occ.component}`);
    const label = String(occ.name ?? cname);
    if (trail.length > MAX_NESTING || trail.includes(occ.component as number)) { rows.push({ id: String(occ.id), name: label, type: 'occurrence', status: 'unsupported', reason: 'components that hold themselves' }); return; }
    const imp = await partOf(occ.component as number, [...trail, occ.component as number]);
    if (!imp.part) { rows.push({ id: String(occ.id), name: label, type: 'occurrence', status: 'unsupported', reason: imp.refused ?? 'the component could not be imported' }); return; }
    const m = occ.transform as number[][];
    // the basis turns with the points: their (x, y, z) become our (x, z, -y), or stay when the file is already Y up
    const tr = toYUp(row4(m, 3)), ex = toYUp(row4(m, 0)), ey = yUp ? row4(m, 1) : toYUp(row4(m, 2)), ez = yUp ? row4(m, 2) : (toYUp(row4(m, 1)).map((x) => clean(-x)) as V3);
    const insertId = host.nid();
    // the colours and hidden bodies of the component's bodies, keyed in the assembly as feature-of-the-part @ insert (what its face names say); a body of a
    // sub-assembly keeps the key it has there (feature @ the insert inside the sub-assembly)
    const key = (k: string) => (k.includes('@') ? k : `${k}@${insertId}`);
    for (const [k, v] of Object.entries(imp.part.appearance ?? {})) host.appearance[key(k)] = v;
    for (const k of imp.part.view?.hiddenBodies ?? []) host.hiddenBodies.push(key(k));
    const path = [...ancestry(occ), occ.id as number];
    const hides = hidden.has(pathKey(path));
    if (hides) for (const f of imp.part.features) if (f.type !== 'sketch' && f.type !== 'plane' && typeof f.id === 'string') host.hiddenBodies.push(key(f.id));
    host.part.features.push({ type: 'insertPart', id: insertId, name: label, part: imp.part, place: { o: tr.map(clean), x: ex.map(clean), y: ey.map(clean), z: ez }, fixed: !!occ.grounded });
    if (host === rootHost) insertOf.set(occ.id as number, insertId);
    rows.push({ id: String(occ.id), name: label, type: 'occurrence', status: 'converted', ...(hides ? { notes: ['hidden in the file: its bodies are hidden here too'] } : {}) });
  };
  /** The occurrences that placed the component an occurrence sits in, from the design down (the first one that places it). */
  const ancestry = (occ: Rec): number[] => {
    const out: number[] = [];
    let at = parentOf(occ);
    for (let guard = 0; at !== undefined && guard < MAX_NESTING; guard++) {
      const holder = occs.find((o) => o.component === at);
      if (!holder) break;
      out.unshift(holder.id as number);
      at = parentOf(holder);
    }
    return out;
  };
  for (const occ of occs.filter((o) => parentOf(o) === undefined)) await place(rootHost, occ, []);
  const features = rootHost.part.features;
  const nid = rootHost.nid;
  // the saved transforms already satisfy the joints (the joint value is part of the pose), so the geometry is right; a revolute joint between
  // two circle centres also becomes a hinge mate (concentric cylinders), which keeps the pose and lets the part turn
  for (const j of (doc.assembly?.joints ?? []) as Rec[]) {
    const row = { id: `joint ${j.id}`, name: String(j.name ?? 'Joint'), type: `${j.kind ?? ''} joint`.trim() };
    const ia = insertOf.get(j.a?.occurrence), ib = insertOf.get(j.b?.occurrence);
    const pa = j.a?.snap?.type === 'circle_center' ? j.a.snap.pick : undefined, pb = j.b?.snap?.type === 'circle_center' ? j.b.snap.pick : undefined;
    let why = 'kept as the pose it was saved in; the joint (and so its motion) is not imported';
    if (j.kind === 'revolute' && ia && ib && Array.isArray(pa) && Array.isArray(pb) && opts.axisFaceResolver) {
      const names = await opts.axisFaceResolver({ format: 'ck-part', version: 1, bodyRules: BODY_RULES, name, features, seq: rootHost.part.seq }, [{ insert: ia, point: toYUp(pa as V3).map(clean) as V3 }, { insert: ib, point: toYUp(pb as V3).map(clean) as V3 }]).catch(() => [null, null]);
      if (names[0] && names[1]) {
        features.push({ type: 'mate', id: nid(), name: row.name, kind: 'hinge', a: names[0], b: names[1] });
        rows.push({ ...row, status: 'converted', notes: ['hinge mate on the two cylinders; the saved angle is kept as the pose, its limits are not imported'] });
        continue;
      }
      why = 'kept as the pose it was saved in; no single cylinder lies on each circle centre';
    }
    rows.push({ ...row, status: 'skipped', reason: why });
  }
  const final = finish(rootHost);
  const count = (s: ScRow['status']) => rows.filter((r) => r.status === s).length;
  const unsupported = count('unsupported');
  return { name, part: { ...final, format: 'ck-part', version: 1, bodyRules: BODY_RULES, name }, rows, summary: summarize(rows), geometryComplete: unsupported === 0 };
}

async function importOne(doc: Rec, name: string, opts: ImportOpts): Promise<ScImport> {
  const yUp = !!opts.yUp, toYUp = frameFor(yUp);
  if (!/^solidcraft\/\d+$/.test(String(doc.format ?? ''))) return refuse(name, `unknown document format "${doc.format}"`);
  if (doc.units && doc.units !== 'mm') return refuse(name, `units are ${doc.units}; only mm is supported`);

  const version = Number(String(doc.format).split('/')[1]);   // the file's format: some conventions changed between versions (XZ plane at 6, revolve start at 11)
  const originFrame = (n: string, d = 0): ScFrame => originFrameFor(n, d, version);
  const placeOf = (n: string, d = 0): Placed => placeFrame(originFrame(n, d), false, toYUp);
  const vars: Record<string, number> = {};
  try {
    // a parameter may use one listed after it: evaluate in passes until each is settled; a pass that settles none is the error (a cycle, or a name that is not there)
    const pending = [...(doc.params ?? [])] as Array<{ name: string; expr: string }>;
    while (pending.length) {
      const before = pending.length;
      let last: unknown;
      for (let k = 0; k < pending.length;) {
        try { vars[pending[k].name] = evalExpr(pending[k].expr, vars); pending.splice(k, 1); } catch (e) { last = e; k++; }
      }
      if (pending.length === before) throw last;
    }
  } catch (e) { return refuse(name, `a parameter cannot be evaluated: ${(e as Error).message}`); }
  const num = (x: unknown, what: string): number => {
    try { return clean(evalExpr(x as string | number, vars)); } catch (e) {
      if (e instanceof ExprError) throw new Unsupported(`${what}: ${e.message}`);
      throw e;
    }
  };

  /**
   * The parameters of the file as the part's variables: the ones whose names the part can use, each with its expression when the part's grammar holds
   * it (else its value). A feature field written as an expression over them is carried as that expression (`field`), so changing a variable changes the part.
   */
  const paramNames = new Set<string>(((doc.params ?? []) as Array<{ name: string }>).map((p) => p.name).filter((n) => usableName(n) && Object.prototype.hasOwnProperty.call(vars, n)));
  const variables: Array<{ name: string; expr: string }> = ((doc.params ?? []) as Array<{ name: string; expr: string }>).filter((p) => paramNames.has(p.name)).map((p) => ({ name: p.name, expr: kernelExpr(p.expr, paramNames) ?? String(vars[p.name]) }));
  /** Things on the row of the feature being converted that the caller of `live` found. */
  let liveNotes: string[] = [];
  /** A field: its expression over the variables when it has names in it and the grammar holds it, else the number (said on the row when it had names). */
  const field = (x: unknown, what: string): number | string => {
    const v = num(x, what);
    if (typeof x !== 'string') return v;
    const used = namesIn(x).filter((n) => Object.prototype.hasOwnProperty.call(vars, n));
    if (!used.length) return v;
    const ke = used.every((n) => paramNames.has(n)) ? kernelExpr(x, paramNames) : null;
    if (ke === null) { liveNotes.push(`${what}: "${x.trim()}" is kept as the number ${v}: the part's expressions cannot hold it`); return v; }
    return `=${ke}`;
  };

  const features: FeatureJson[] = [];
  /** STEP texts of the imported geometry, by the SHA-256 of the text (the key the kernel checks). */
  const blobs: Record<string, string> = {};
  const part = (): ScPart => ({ format: 'ck-part', version: 1, bodyRules: BODY_RULES, name, features, seq: 1, ...(variables.length ? { variables } : {}), ...(Object.keys(blobs).length ? { blobs } : {}) });
  const rows: ScRow[] = [];
  let n = 0;
  const nid = () => `F${++n}`;
  let bodies = 0;
  /**
   * The file refers to bodies by name (a target, a move, a combine, a remove, an intersect) or makes several: then every new body is a
   * named `newBody` lump, so what comes later can find it. A file of one body keeps the plain output (`add`).
   */
  const namedBodies = (doc.features as Rec[]).some((q) => !q.suppressed && (['move', 'scale', 'combine', 'remove'].includes(q.type) || (q[POSE as unknown as string] as TransferPose | undefined)?.moves?.some((x) => x.dist >= TRANSFER_MOVE_TOLERANCE) || ((q.type === 'mirror' || q.type === 'pattern') && Array.isArray(q.bodies) && q.bodies.length > 0) || q.type === 'bounding_solid' || q.operation === 'intersect' || cutTargets(q).length > 0))
    || (doc.features as Rec[]).filter((q) => !q.suppressed && (q.operation === 'new_body' || q.type === 'import')).length > 1;
  /** names of the bodies alive, in creation order; `bodyCount` is how many were ever made (unnamed ones are Body1, Body2, ... in that order) */
  let live: string[] = [];
  let bodyCount = 0;
  /** Names a rename freed (`reserved_body_names`, format 33): the counter skips them, so a body made after `Body1` was renamed is `Body2`. */
  const reserved = new Set(Array.isArray(doc.reserved_body_names) ? (doc.reserved_body_names as unknown[]).map(String) : []);
  const autoName = (): string => { let k = bodyCount + 1; while (reserved.has(`Body${k}`) || live.includes(`Body${k}`)) k++; return `Body${k}`; };
  /** the name the feature being converted gives its new lump, and features that must follow it (the combine of a cut that names its targets) */
  let newName: string | undefined;
  let after: Array<() => FeatureJson> = [];
  /** sketch id (theirs) -> our sketch feature, its curve ids, the sketch JSON (to add an axis line) and its placement */
  const sketches = new Map<number | string, { id: string; entityOf: Map<string, string>; placed: Placed; plane: Record<string, unknown>; geo: Map<string, Geo>; construction?: Set<string>; json: { points: FeatureJson[]; entities: FeatureJson[] } }>();
  /** feature name (theirs) -> the ids of the features it made (ours), for patterns and mirrors */
  const named = new Map<string, string[]>();
  /** Surface bodies of the file (surface extrude) by body name, to the feature that makes them: what a thicken refers to. */
  const surfaceBodies = new Map<string, { id: string; front?: 'front' | 'back'; used?: boolean }>();
  /**
   * Whether the drawn curves of one of our sketches make one closed loop (true) or one open chain (false); null for anything else (several
   * pieces, a branch). A circle or an ellipse alone is a loop. Points are compared by id: our sketches share an end point between curves.
   */
  const closedSection = (sketchId: string): boolean | null => {
    const sk = features.find((x) => x.type === 'sketch' && x.id === sketchId);
    const ents = ((sk?.entities ?? []) as FeatureJson[]).filter((e) => !e.construction && e.type !== 'point');
    if (!ents.length) return null;
    if (ents.length === 1 && (ents[0].type === 'circle' || ents[0].type === 'ellipse')) return true;
    if (ents.some((e) => e.type !== 'line' && e.type !== 'arc')) return null;
    const deg = new Map<string, number>(), link = new Map<string, string[]>();
    for (const e of ents) for (const p of [String(e.p1), String(e.p2)]) { deg.set(p, (deg.get(p) ?? 0) + 1); link.set(p, [...(link.get(p) ?? []), String(e.id)]); }
    if ([...deg.values()].some((d) => d > 2)) return null;
    // one connected piece: walk from any curve through shared points
    const seen = new Set<string>([String(ents[0].id)]), todo = [ents[0]];
    while (todo.length) {
      const e = todo.pop()!;
      for (const p of [String(e.p1), String(e.p2)]) for (const o of link.get(p)!) if (!seen.has(o)) { seen.add(o); todo.push(ents.find((x) => String(x.id) === o)!); }
    }
    if (seen.size !== ents.length) return null;
    const ends = [...deg.values()].filter((d) => d === 1).length;
    return ends === 0 ? true : ends === 2 ? false : null;
  };
  /** Features that act on named bodies through a tool body of their own: what a mirror of them needs (the tool body is kept until it is mirrored). */
  const targeted = new Map<string, { tool: string; op: string; targets: string[] }>();
  /**
   * The features a pattern or a mirror repeats, as names: files list them by name or (newer files, `features: [86]`) by their numeric id, which is
   * read as the name of the feature with that id. A name that is also a number keeps its meaning as a name when a feature is called that.
   */
  const nameOfId = new Map<string, string>(((doc.features as Rec[]) ?? []).filter((x) => x.id !== undefined && x.name !== undefined).map((x) => [String(x.id), String(x.name)]));
  const featureNames = new Set<string>(((doc.features as Rec[]) ?? []).map((x) => String(x.name)));
  const seedNames = (list: unknown): string[] => (Array.isArray(list) ? list : []).map((x) => {
    const k = String(x);
    return typeof x === 'number' || !featureNames.has(k) ? nameOfId.get(k) ?? k : k;
  });
  /** How many mirrors and circular feature patterns still to come repeat each feature: a tool body is kept until the last of them has used it. */
  const repeatsLeft = new Map<string, number>();
  for (const x of (doc.features as Rec[]) ?? []) {
    if (x.suppressed) continue;
    const repeats = x.type === 'mirror' ? !(Array.isArray(x.bodies) && x.bodies.length) : x.type === 'pattern' && x.pattern?.type === 'circular' && !(Array.isArray(x.bodies) && x.bodies.length);
    if (repeats) for (const nm of new Set(seedNames(x.features))) repeatsLeft.set(nm, (repeatsLeft.get(nm) ?? 0) + 1);
  }
  /** A mirror or pattern has used the tool body of `nm`: removed after the last one. */
  const releaseTool = (nm: string, by: string): void => {
    const t = targeted.get(nm);
    const left = (repeatsLeft.get(nm) ?? 1) - 1;
    repeatsLeft.set(nm, left);
    if (t && left <= 0) features.push({ type: 'deleteBody', id: nid(), name: `${by} (${nm} tool)`, mode: 'delete', bodies: [{ body: t.tool }] });
  };
  /** Features that worked on named bodies through a tool body and a combine: a pattern of one needs the tool body repeated (not done yet). */
  const toolMade = new Set<string>();
  /** The features of ours a pattern repeats: refused when one is not there or works through a tool body. */
  const patternSeeds = (names: string[]): string[] => names.flatMap((nm) => {
    const ids = named.get(nm);
    if (!ids) throw new Unsupported(`pattern of "${nm}", which was not imported`);
    if (toolMade.has(nm)) throw new Unsupported(`a pattern of "${nm}", which adds to or cuts named bodies through a tool body: repeating the tool body is not supported yet`);
    return ids;
  });
  /** Their feature id -> our id of the extrude it became, for the names the file gives to caps (`F2:top`). */
  const ourExtrude = new Map<number, string>();
  /** Their extrude id -> their sketch id (a side face `F2:side:l5` is the line l5 of that sketch). */
  const extrudeSketch = new Map<number, number | string>();
  /** Their move id -> our moveBody id (the instance suffix `@F5.1` of the copy). */
  const ourMove = new Map<number, string>();
  /** construction planes by name (their frames) */
  const constructionPlanes = new Map<string, ScFrame>();
  const failedSketches = new Set<number | string>();
  /** Their sketch id -> the id of our 3D sketch holding its one spline (a sweep path). */
  const splinePaths = new Map<number | string, string>();
  const placeholders = opts.placeholders !== false;
  /** Their feature id -> the features of ours it made (for the timeline folders). */
  const produced = new Map<unknown, FeatureJson[]>();

  const operation = (f: Rec): 'add' | 'cut' | 'newBody' => {
    const op = f.operation, targets = cutTargets(f);
    const alive = (nm: string): string => { if (!live.includes(nm)) throw new Unsupported(`"${f.name}" refers to the body "${nm}", which does not exist at this point`); return nm; };
    if (op === 'new_body') {
      if (!namedBodies) {
        if (bodies > 0) throw new Unsupported(`"${f.name}" starts a separate body; this kit keeps one connected body per part`);
        bodies++; return 'add';
      }
      const nm = String(f.body_names?.[0] ?? autoName());
      if (live.includes(nm)) throw new Unsupported(`the body name "${nm}" is used twice`);
      bodyCount++; live.push(nm); bodies++; newName = nm;
      return 'newBody';
    }
    if (op === 'join' || op === 'cut' || op === 'intersect') {
      if (op !== 'join' && bodies === 0) throw new Unsupported(`"${f.name}" ${op === 'cut' ? 'cuts' : 'intersects'} but there is nothing to ${op === 'cut' ? 'cut' : 'intersect'} yet`);
      const named = targets.length ? targets : op === 'intersect' ? live : [];
      if (!named.length) {
        if (op === 'intersect') throw new Unsupported(`"${f.name}" intersects but there is no body`);
        if (op === 'join') bodies = Math.max(bodies, 1);
        return op === 'join' ? 'add' : 'cut';
      }
      if (!namedBodies) throw new Unsupported(`"${f.name}" works on named bodies`);
      // limited to some bodies: the shape becomes a body of its own, then a combine with each target
      named.forEach(alive);
      const tool = `__tool${n + 1}`, cop = op === 'join' ? 'union' : op;
      newName = tool;
      const keep = repeatsLeft.has(String(f.name));
      toolMade.add(String(f.name));
      if (keep) targeted.set(String(f.name), { tool, op: cop, targets: [...named] });
      after = named.map((t, i) => () => ({ type: 'combine', id: nid(), name: `${f.name}${named.length > 1 ? ` (${t})` : ''}`, op: cop, target: { body: t }, tools: [{ body: tool }], keepTools: i < named.length - 1 || keep }));
      return 'newBody';
    }
    throw new Unsupported(`operation "${op}" of "${f.name}"`);
  };

  /** Our sketch plane for one of their origin planes at a distance: the standard plane, or an offset plane feature. */
  const planeRef = (pl: Placed): Record<string, unknown> => {
    if (pl.frame) {
      const id = nid();
      features.push({ type: 'plane', id, mode: 'frame', origin: pl.frame.o, xDir: pl.frame.x, yDir: pl.frame.y });
      return { kind: 'feature', id };
    }
    if (Math.abs(pl.offset) < 1e-12) return { kind: 'std', id: pl.std };
    const id = nid();
    features.push({ type: 'plane', id, mode: 'offset', base: { kind: 'std', id: pl.std }, offset: clean(pl.offset) });
    return { kind: 'feature', id };
  };
  /** Their plane, in any of its forms, as a frame in their world. */
  const frameOf = (pl: Rec): ScFrame => {
    switch (pl?.type) {
      case 'origin': return originFrame(pl.name);
      case 'construction': {
        const c = constructionPlanes.get(pl.name);
        if (!c) throw new Unsupported(`construction plane "${pl.name}" is not defined before it is used`);
        return c;
      }
      case 'custom': case 'face': {
        const g = pl.plane;
        if (!g?.origin || !g.x_dir || !g.y_dir) throw new Unsupported(`a ${pl.type} plane without its frame`);
        return { o: g.origin as V3, u: g.x_dir as V3, v: g.y_dir as V3 };   // a face plane carries the frame it had when the sketch was made
      }
      case 'offset': {
        const b = frameOf(pl.base), d = num(pl.distance, 'plane offset'), n = cross3(unit(b.u), unit(b.v));
        return { o: [b.o[0] + n[0] * d, b.o[1] + n[1] * d, b.o[2] + n[2] * d], u: b.u, v: b.v };
      }
      default: throw new Unsupported(`sketch on a ${pl?.type ?? 'unknown'} plane`);
    }
  };
  const placeSketch = (pl: Rec): Placed => placeFrame(frameOf(pl), true, toYUp);

  const extrudeOf = (f: Rec, sketchId: string, depth: number | string, positive: boolean, sign: 1 | -1, regions?: string[], extra: { end?: 'mid' | 'throughBoth'; draft?: number; draftOut?: boolean } = {}): FeatureJson => {
    const op = operation(f);
    // a boss grows along the plane normal and a cut goes against it; `flip` reverses. Their "positive" runs along their normal,
    // which is ours or the opposite of ours (sign).
    const along = (positive ? 1 : -1) * sign;
    const flip = op === 'cut' ? along > 0 : along < 0;
    const e: FeatureJson = depth === 'through' ? { type: 'extrude', id: nid(), op, sketch: sketchId, end: extra.end ?? 'through', name: f.name } : { type: 'extrude', id: nid(), op, sketch: sketchId, end: extra.end ?? 'blind', depth, name: f.name };
    // a symmetric extent has no direction to reverse
    if (flip && !extra.end) e.flip = true;
    if (regions) e.regions = regions;
    if (extra.draft) { e.draft = extra.draft; if (extra.draftOut) e.draftOut = true; }
    if (op === 'newBody') { e.body = newName; newName = undefined; }
    return e;
  };

  /** How far `p` (a point in our world) lies above a placed sketch plane, along the normal of that plane. */
  const heightAbove = (pl: Placed, p: V3): number => {
    if (pl.frame) return dot3([p[0] - pl.frame.o[0], p[1] - pl.frame.o[1], p[2] - pl.frame.o[2]], pl.frame.z);
    return dot3(p, (OUR_PLANE as Record<string, { z: V3 }>)[pl.std].z) - pl.offset;
  };
  /** A point of the plane of a placed sketch (its origin), in our world. */
  const planeOrigin = (pl: Placed): V3 => pl.frame ? pl.frame.o : (OUR_PLANE as Record<string, { z: V3 }>)[pl.std].z.map((c) => c * pl.offset) as V3;

  /** The two faces of an edge by their names in the file (`F2:side:l5@F5.1|F2:start@F5.1`; pieces of a split face carry `#1`, `#2`, which is ignored here: the nearest edge between any pieces of those faces is meant, and the stored position is tried first) as the names this kit gives them; undefined for any other form (a shell's inner faces, other features). */
  const faceNames = (edgeName: string | undefined): [FaceName, FaceName] | undefined => {
    const parts = edgeName?.split('|');
    if (parts?.length !== 2) return undefined;
    const one = (t: string): FaceName | undefined => {
      const m = /^F(\d+):(?:side:(l\d+)|(start|top|end))(?:#\d+)?(?:@F(\d+)\.1)?(?:#\d+)?$/.exec(t);
      if (!m) return undefined;
      const ext = ourExtrude.get(Number(m[1]));
      if (!ext) return undefined;
      let inst: string | undefined;
      if (m[4]) { const mv = ourMove.get(Number(m[4])); if (!mv) return undefined; inst = `@${mv}.1`; }
      if (m[2]) {
        const sk = extrudeSketch.get(Number(m[1])), ent = sk === undefined ? undefined : sketches.get(sk)?.entityOf.get(m[2]);
        return ent ? { prefix: `${ext}.S.${ent}`, ...(inst ? { inst } : {}) } : undefined;
      }
      return { prefix: `${ext}.C${m[3] === 'start' ? 0 : 1}`, ...(inst ? { inst } : {}) };
    };
    const a = one(parts[0]), b = one(parts[1]);
    return a && b ? [a, b] : undefined;
  };

  /** A sketch made of one spline (and the origin) is a path for a sweep: a 3D sketch with the spline through the same points in space. */
  const splinePathOf = (f: Rec): { notes: string[] } | null => {
    const sk = f.sketch as Rec, curves: Rec[] = sk.curves ?? [];
    if (curves.length !== 1 || curves[0].type !== 'spline' || curves[0].closed || curves[0].periodic) return null;
    const ids: unknown[] = curves[0].pts ?? [];
    const pts: Rec[] = sk.points ?? [];
    if (ids.length < 2) return null;
    const fr = frameOf(f.plane), u = unit(fr.u), v = unit(fr.v);
    const at = (i: number): V3 => {
      const q = pts[i]?.pos as P2 | undefined;
      if (!q) throw new Unsupported('a spline through a point that is not in the sketch');
      return [0, 1, 2].map((k) => fr.o[k] + u[k] * q[0] + v[k] * q[1]) as V3;
    };
    let out = ids.map((i) => toYUp(at(Number(i))));
    const notes: string[] = [];
    if (curves[0].control) {
      // the points are the control polygon: the kernel's sweep path takes only a through-points spline, so the curve of the B-spline is sampled
      const p = Number.isInteger(curves[0].degree) ? Number(curves[0].degree) : 3;
      if (p < 1 || out.length < p + 1) throw new Unsupported('a control-vertex spline path with fewer points than its degree needs');
      out = sampleBSpline(out, p, Array.isArray(curves[0].knots) ? (curves[0].knots as number[]) : undefined);
      notes.push(`control-vertex spline path (degree ${p}) is carried as a through-points spline sampled from the curve (${out.length} points)`);
    }
    const id = nid();
    features.push({ type: 'sketch3d', id, name: f.name, points: out.map((q, k) => ({ id: `p${k + 1}`, x: clean(q[0]), y: clean(q[1]), z: clean(q[2]) })), entities: [{ id: 'e1', type: 'spline', pts: out.map((_, k) => `p${k + 1}`) }], constraints: [] });
    splinePaths.set(f.id, id);
    return { notes };
  };

  const sketchOf = (f: Rec): { notes: string[] } => {
    const path = splinePathOf(f);
    if (path) return path;
    const placed = placeSketch(f.plane);
    const plane = planeRef(placed);
    const sk = f.sketch as Rec;
    const pts: Rec[] = sk.points ?? [];
    const curves: Rec[] = sk.curves ?? [];
    // coincident points are one point here (the geometry is then closed without the solver)
    const parent = pts.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (const k of sk.constraints ?? []) if (k.type === 'coincident' && pts[k.p] && pts[k.q]) parent[find(k.p)] = find(k.q);
    const originRoot = pts.findIndex((p) => p.id === 'origin');
    const ids = new Map<number, string>();
    const outPts: FeatureJson[] = [{ id: 'O', x: 0, y: 0, fixed: true }];
    const pid = (i: number): string => {
      const r = find(i);
      const isOrigin = originRoot >= 0 && r === find(originRoot);
      // their sketch origin is the origin of their plane; ours is the plane's, which differs when the plane was moved within its own plane (a custom frame): then it is a point like the others
      const at = (): [number, number] => (isOrigin ? mapXY(placed, 0, 0) : mapXY(placed, ...(pts[r].pos as [number, number])));
      if (isOrigin) { const [ox, oy] = at(); if (Math.hypot(ox, oy) < 1e-9) return 'O'; }
      let id = ids.get(r);
      if (!id) {
        id = `p${ids.size + 1}`;
        ids.set(r, id);
        const [x, y] = at();
        outPts.push({ id, x, y });
      }
      return id;
    };
    const eid = (i: number) => `e${i + 1}`;
    // lettering: the file keeps the string and the outlines of its glyphs (curves linked to it); we keep the string as a text entity
    const textOf = new Map<string, string>();   // link id -> our text entity id
    const notes: string[] = [];
    const texts: FeatureJson[] = [];
    for (const l of (sk.links as Rec[] | undefined) ?? []) {
      if (l?.kind !== 'text' || !l.source?.text) continue;
      const src = l.source as Rec, a = Number(src.angle ?? 0), at = (src.at as P2 | undefined) ?? [0, 0];
      const d = [Math.cos(a), Math.sin(a)], t = placed.t;
      const e: FeatureJson = { id: `tx${texts.length + 1}`, type: 'text', string: String(src.text), font: 'gauge', height: num(src.height, 'text height'), at: mapXY(placed, at[0], at[1]) };
      const ang = (Math.atan2(t[2] * d[0] + t[3] * d[1], t[0] * d[0] + t[1] * d[1]) * 180) / Math.PI;
      if (Math.abs(ang) > 1e-9) e.angle = ang;
      if (mirrored(placed)) e.mirror = true;
      texts.push(e);
      textOf.set(String(l.id), e.id as string);
      if (src.font && src.font !== 'gauge') notes.push(`text "${src.text}": font "${src.font}" is not available here; the built-in sans is used`);
    }
    const textCurve = (c: Rec) => (c.link !== undefined && textOf.has(String(c.link)) ? textOf.get(String(c.link))! : undefined);
    const entities = curves.map((c, i): FeatureJson => {
      const e: FeatureJson = { id: eid(i) };
      if (textCurve(c)) return e;   // a glyph outline: replaced by the text entity
      if (c.type === 'line') Object.assign(e, { type: 'line', p1: pid(c.a), p2: pid(c.b) });
      else if (c.type === 'arc') {
        // counter-clockwise from start to end in their sketch; a mirrored sketch plane turns that round
        const [a, b] = mirrored(placed) ? [c.b, c.a] : [c.a, c.b];
        Object.assign(e, { type: 'arc', c: pid(c.c), p1: pid(a), p2: pid(b) });
      }
      else if (c.type === 'circle') Object.assign(e, { type: 'circle', c: pid(c.c), r: clean(Number(c.r)) });
      // an ellipse: its centre, the end of its major axis and the minor radius (a mirrored or turned plane keeps all three as they are)
      else if (c.type === 'ellipse' && pts[c.c] && pts[c.m] && Number(c.r) > 0) Object.assign(e, { type: 'ellipse', c: pid(c.c), p: pid(c.m), r: clean(Number(c.r)) });
      else if (c.type === 'spline' && Array.isArray(c.pts) && c.pts.length >= 2) {
        // `control` says the points are the control polygon of a B-spline of the given degree; otherwise the curve passes through them
        // a closed spline is `periodic` in their files, and its point list comes back to the first point: here the loop is closed by the flag alone
        const closed = !!(c.closed || c.periodic);
        const through = (c.pts as number[]).slice();
        if (closed && through.length > 2 && find(through[0]) === find(through[through.length - 1])) through.pop();
        const ends = { pts: through.map(pid), ...(closed ? { closed: true } : {}) };
        if (c.control) Object.assign(e, { type: 'cvspline', ...ends, ...(Number.isInteger(c.degree) ? { degree: c.degree } : {}) });
        else Object.assign(e, { type: 'spline', ...ends });
      }
      else throw new Unsupported(`sketch curve "${c.type}"`);
      if (c.construction) e.construction = true;
      return e;
    });
    const constraints: FeatureJson[] = [];
    let kn = 0;
    /** A dimension that names a parameter holding the same number is driven by that variable. */
    const bind = (c: FeatureJson, k: Rec): FeatureJson => {
      const p = k.param;
      if (typeof p === 'string' && paramNames.has(p) && Math.abs(vars[p] - Number(c.value)) < 1e-6 * Math.max(1, Math.abs(vars[p]))) c.expr = `=${p}`;
      return c;
    };
    for (const k of sk.constraints ?? []) {
      if (k.type === 'coincident') continue;
      if (k.type === 'horizontal' || k.type === 'vertical') {
        const kind = swapsAxes(placed) ? (k.type === 'horizontal' ? 'vertical' : 'horizontal') : k.type;
        constraints.push({ id: `k${++kn}`, type: kind, refs: [eid(k.l)] });
        continue;
      }
      if (k.type === 'length' && curves[k.l]?.type === 'line') {
        const c = curves[k.l];
        const [a, b] = [pid(c.a), pid(c.b)];
        if (a !== b) constraints.push(bind({ id: `k${++kn}`, type: 'distance', refs: [a, b], value: Number(k.value) }, k));
        continue;
      }
      // the rest need the curves and points they name to be in the sketch (not glyph outlines of lettering, which are a text entity)
      const keep = (i: unknown) => typeof i === 'number' && !!curves[i] && !textCurve(curves[i]);
      const isRound = (i: unknown) => keep(i) && (curves[i as number].type === 'arc' || curves[i as number].type === 'circle');
      const isLine = (i: unknown) => keep(i) && curves[i as number].type === 'line';
      const num2 = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
      const dim = (type: string, refs: string[]): void => { const v = num2(k.value); if (v !== undefined && v > 0) constraints.push(bind({ id: `k${++kn}`, type, refs, value: clean(v) }, k)); else notes.push(`${k.type} constraint dropped (no usable value)`); };
      if (k.type === 'midpoint' && isLine(k.l) && pts[k.p]) { constraints.push({ id: `k${++kn}`, type: 'midpoint', refs: [pid(k.p), eid(k.l)] }); continue; }
      if ((k.type === 'distance_x' || k.type === 'distance_y') && pts[k.p] && pts[k.q] && find(k.p) !== find(k.q)) {
        const horizontal = (k.type === 'distance_x') !== swapsAxes(placed);   // an axis swap turns their horizontal distance into our vertical one
        dim(horizontal ? 'hdist' : 'vdist', [pid(k.p), pid(k.q)]);
        continue;
      }
      if (k.type === 'distance' && pts[k.p] && pts[k.q] && find(k.p) !== find(k.q)) { dim('distance', [pid(k.p), pid(k.q)]); continue; }
      if ((k.type === 'radius' || k.type === 'diameter') && isRound(k.c)) { dim(k.type, [eid(k.c)]); continue; }
      if (k.type === 'tangent' && keep(k.a) && keep(k.b)) { constraints.push({ id: `k${++kn}`, type: 'tangent', refs: [eid(k.a), eid(k.b)] }); continue; }
      if (k.type === 'symmetric' && pts[k.p] && pts[k.q] && isLine(k.l) && find(k.p) !== find(k.q)) { constraints.push({ id: `k${++kn}`, type: 'symmetric', refs: [pid(k.p), pid(k.q), eid(k.l)] }); continue; }
      if (k.type === 'collinear' && isLine(k.a) && isLine(k.b)) { constraints.push({ id: `k${++kn}`, type: 'collinear', refs: [eid(k.a), eid(k.b)] }); continue; }
      if (k.type === 'point_on_curve' && pts[k.p] && (isLine(k.c) || isRound(k.c))) { constraints.push({ id: `k${++kn}`, type: isLine(k.c) ? 'pointOnLine' : 'pointOnCircle', refs: [pid(k.p), eid(k.c)] }); continue; }
      if ((k.type === 'parallel' || k.type === 'perpendicular') && isLine(k.a) && isLine(k.b)) { constraints.push({ id: `k${++kn}`, type: k.type, refs: [eid(k.a), eid(k.b)] }); continue; }
      if (k.type === 'equal' && keep(k.a) && keep(k.b) && ((isLine(k.a) && isLine(k.b)) || (isRound(k.a) && isRound(k.b)))) { constraints.push({ id: `k${++kn}`, type: 'equal', refs: [eid(k.a), eid(k.b)] }); continue; }
      if (k.type === 'point_line_distance' && pts[k.p] && isLine(k.l)) { dim('pldist', [pid(k.p), eid(k.l)]); continue; }
      if (k.type === 'fix' && pts[k.p]) {
        const at = pid(k.p);
        if (at !== 'O') constraints.push({ id: `k${++kn}`, type: 'fix', refs: [at], value: mapXY(placed, ...(pts[k.p].pos as [number, number])) });
        continue;
      }
      notes.push(`${k.type} constraint dropped (the geometry is kept as stored)`);
    }
    const id = nid();
    const kept = [...entities.filter((e) => e.type !== undefined), ...texts];   // one array: a revolve adds its axis line to it later
    features.push({ type: 'sketch', id, name: f.name, plane, points: outPts, entities: kept, constraints });
    const geo = new Map<string, Geo>();
    for (const c of curves) {
      if (textCurve(c)) continue;
      const at = (i: number) => pts[i].pos as P2;
      if (c.type === 'line') geo.set(String(c.id), { type: 'line', a: at(c.a), b: at(c.b) });
      else if (c.type === 'arc') geo.set(String(c.id), { type: 'arc', a: at(c.a), b: at(c.b), c: at(c.c) });
      else if (c.type === 'circle') geo.set(String(c.id), { type: 'circle', c: at(c.c), r: Number(c.r) });
    }
    const construction = new Set(curves.filter((c) => c.construction).map((c) => String(c.id)));
    sketches.set(f.id, { id, entityOf: new Map(curves.map((c, i) => [String(c.id), textCurve(c) ?? eid(i)])), placed, plane, geo, construction, json: { points: outPts, entities: kept } });
    return { notes };
  };

  /**
   * A pattern along a path, for round seeds (holes, round bosses): we have no such pattern, so each instance is the seed's sketch moved to
   * its place on the path and extruded the same way. Instances are `spacing` apart along one line or arc, the first being the seed itself;
   * the seed does not turn (round seeds look the same turned, so no orientation is needed).
   */
  /**
   * A circular pattern of features: the kernel's `cpattern`, about a world axis when theirs is one through the origin, else about a free axis
   * (`{kind: 'axis', point, dir}`, any point and direction).
   */
  const featureCircularPattern = (f: Rec, pt: Rec, names: string[]): string[] => {
    const tools = names.filter((nm) => targeted.has(nm));
    const seeds = patternSeeds(names.filter((nm) => !targeted.has(nm)));
    const ax = pt.axis as V3 | undefined, org = (pt.origin as V3 | undefined) ?? [0, 0, 0];
    if (!ax || Math.hypot(ax[0], ax[1], ax[2]) < 1e-9) throw new Unsupported('a circular pattern without an axis');
    const at = toYUp(org), dir = unit(toYUp(ax));
    const k = [0, 1, 2].find((i) => Math.abs(Math.abs(dir[i]) - 1) < 1e-6);
    const onWorldAxis = k !== undefined && at.every((c, i) => i === k || Math.abs(c) <= 1e-6);
    const count = num(pt.count, 'pattern count'), angle = pt.angle === undefined ? 360 : num(pt.angle, 'pattern angle');
    if (!(count >= 2) || !Number.isInteger(count)) throw new Unsupported('a pattern with a single instance');
    if (!(Math.abs(angle) > 0)) throw new Unsupported('a circular pattern of no angle');
    const made: string[] = [];
    if (seeds.length) {
      const id = nid();
      const axis = onWorldAxis ? { kind: 'axis', axis: 'xyz'[k!] } : { kind: 'axis', point: at.map(clean), dir: dir.map(clean) };
      const neg = onWorldAxis && dir[k!] < 0;
      features.push({ type: 'cpattern', id, name: f.name, seeds, axis, count, angle: Math.abs(angle), equal: true, ...(neg !== angle < 0 ? { reverse: true } : {}) });
      made.push(id);
    }
    // a seed that joins or cuts named bodies through a tool body: turned copies of the tool body, then one combine of all of them with each target
    const step = Math.abs(Math.abs(angle) - 360) < 1e-9 ? angle / count : angle / (count - 1);
    for (const nm of tools) {
      const t = targeted.get(nm)!;
      const copies: string[] = [];
      for (let i = 1; i < count; i++) {
        const body = `${t.tool}c${i}`;
        features.push({ type: 'moveBody', id: nid(), name: `${f.name} (${nm} ${i + 1})`, bodies: [{ body: t.tool }], copy: true, body, rotate: { axis: dir.map(clean), origin: at.map(clean), angle: clean(step * i) } });
        copies.push(body);
      }
      t.targets.forEach((tg, i) => {
        const id = nid();
        features.push({ type: 'combine', id, name: `${f.name} (${nm}${t.targets.length > 1 ? `, ${tg}` : ''})`, op: t.op, target: { body: tg }, tools: copies.map((b) => ({ body: b })), keepTools: i < t.targets.length - 1 });
        made.push(id);
      });
      releaseTool(nm, String(f.name));
    }
    if (!made.length) throw new Unsupported('a pattern with nothing to repeat');
    named.set(f.name, made);
    return [];
  };
  /** The name their app gives a copy of a body (a pattern or a mirror of bodies): `<body> (2)`, `<body> (3)`, ..., the first that is free. */
  const copyName = (b: string, given?: string[]): string => {
    const g = given?.shift();
    if (g !== undefined) { if (live.includes(g)) throw new Unsupported(`the body name "${g}" is used twice`); return g; }
    let k = 2;
    while (live.includes(`${b} (${k})`)) k++;
    return `${b} (${k})`;
  };
  // A circular pattern of whole bodies: rotated copies about an axis that may lie anywhere (the kernel's own circular pattern only turns about the world axes).
  const circularPattern = (f: Rec, pt: Rec): string[] => {
    const srcs = Array.isArray(f.bodies) ? (f.bodies as string[]) : [];
    const seedList = seedNames(f.features);
    if (!srcs.length && seedList.length) return featureCircularPattern(f, pt, seedList);
    if (!srcs.length) throw new Unsupported('a circular pattern of no body');
    if (seedList.length) throw new Unsupported('a circular pattern of features together with bodies');
    for (const b of srcs) if (!live.includes(b)) throw new Unsupported(`"${f.name}" repeats the body "${b}", which does not exist at this point`);
    const ax = pt.axis as V3 | undefined, org = (pt.origin as V3 | undefined) ?? [0, 0, 0];
    if (!ax || Math.hypot(ax[0], ax[1], ax[2]) < 1e-9) throw new Unsupported('a circular pattern without an axis');
    const count = num(pt.count, 'pattern count'), angle = pt.angle === undefined ? 360 : num(pt.angle, 'pattern angle');
    if (!(count >= 2) || !Number.isInteger(count)) throw new Unsupported('a pattern with a single instance');
    const step = Math.abs(Math.abs(angle) - 360) < 1e-9 ? angle / count : angle / (count - 1);
    const axis = toYUp(ax).map(clean), origin = toYUp(org).map(clean);
    const given = Array.isArray(f.body_names) ? (f.body_names as unknown[]).map(String) : undefined;
    for (const src of srcs) {
      for (let k = 1; k < count; k++) {
        const nm = copyName(src, given);
        bodyCount++; live.push(nm);
        features.push({ type: 'moveBody', id: nid(), name: `${f.name} (${nm})`, bodies: [{ body: src }], copy: true, body: nm, rotate: { axis, origin, angle: clean(step * k) } });
      }
    }
    return [];
  };
const pathPattern = (f: Rec, pt: Rec): string[] => {
    const ps = sketches.get(pt.path_sketch), curveIds = (pt.path as string[] | undefined) ?? [];
    if (!ps || curveIds.length !== 1) throw new Unsupported(curveIds.length > 1 ? 'a path of several curves' : 'a path pattern whose path sketch was not imported');
    const g = ps.geo.get(String(curveIds[0]));
    if (!g || (g.type !== 'line' && g.type !== 'arc')) throw new Unsupported('a path that is not a line or an arc');
    const count = num(pt.count, 'pattern count'), spacing = num(pt.spacing, 'pattern spacing');
    if (!(count >= 2) || !(spacing > 0)) throw new Unsupported('a pattern with a single instance');
    // where the path is, `s` along it, in the path sketch's own coordinates
    let length: number, at: (s: number) => P2;
    if (g.type === 'line') {
      length = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      at = (u) => [g.a[0] + ((g.b[0] - g.a[0]) * u) / length, g.a[1] + ((g.b[1] - g.a[1]) * u) / length];
    } else {
      const r = Math.hypot(g.a[0] - g.c[0], g.a[1] - g.c[1]), a0 = Math.atan2(g.a[1] - g.c[1], g.a[0] - g.c[0]);
      let sweep = Math.atan2(g.b[1] - g.c[1], g.b[0] - g.c[0]) - a0;
      while (sweep <= 1e-12) sweep += 2 * Math.PI;   // arcs run counter-clockwise from start to end
      length = r * sweep;
      at = (u) => [g.c[0] + r * Math.cos(a0 + u / r), g.c[1] + r * Math.sin(a0 + u / r)];
    }
    if ((count - 1) * spacing > length * (1 + 1e-6)) throw new Unsupported('a path shorter than its pattern');
    const frame = (OUR_PLANE as Record<string, { x: V3; y: V3; z: V3 }>)[ps.placed.std];
    if (!frame) throw new Unsupported('a path pattern whose path lies on a tilted plane');
    const world = (q: P2): V3 => { const [x, y] = mapXY(ps.placed, q[0], q[1]); return [0, 1, 2].map((k) => x * frame.x[k] + y * frame.y[k] + ps.placed.offset * frame.z[k]) as V3; };
    const origin = world(at(0));
    const out: string[] = [];
    for (const nm of seedNames(f.features)) {
      const seedIds = patternSeeds([nm]);
      for (const sid of seedIds) {
        const ex = features.find((q) => q.id === sid);
        const sk = ex && features.find((q) => q.type === 'sketch' && q.id === ex.sketch);
        if (!ex || ex.type !== 'extrude' || !sk) throw new Unsupported(`a path pattern of "${nm}", which is not an extrude`);
        // only what the extrude uses is repeated: its chosen profiles, or the whole sketch when it uses all of it
        const chosen = Array.isArray(ex.regions) ? new Set(ex.regions as string[]) : null;
        const ents = (sk.entities as FeatureJson[]).filter((e) => !chosen || chosen.has(e.id as string));
        if (!ents.length || ents.some((e) => e.type !== 'circle')) throw new Unsupported(`a path pattern of "${nm}", which is not made of circles`);
        const pl = sk.plane as { kind: string; id: string };
        const base = pl.kind === 'std' ? { std: pl.id, offset: 0 } : (() => { const q = features.find((x) => x.type === 'plane' && x.id === pl.id); return q && q.mode === 'offset' && (q.base as { kind: string })?.kind === 'std' ? { std: (q.base as { id: string }).id, offset: Number(q.offset) } : null; })();
        const sf = base && (OUR_PLANE as Record<string, { x: V3; y: V3; z: V3 }>)[base.std];
        if (!base || !sf) throw new Unsupported(`a path pattern of "${nm}", whose sketch plane is not a standard or offset plane`);
        for (let i = 1; i < count; i++) {
          const p = world(at(i * spacing)), d: V3 = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
          if (Math.abs(dot3(d, sf.z)) > 1e-6) throw new Unsupported(`a path that leaves the plane of "${nm}"`);
          const dx = clean(dot3(d, sf.x)), dy = clean(dot3(d, sf.y));
          const nsid = nid();
          features.push({ type: 'sketch', id: nsid, name: `${f.name} ${i}`, plane: sk.plane, points: (sk.points as FeatureJson[]).map((q) => (q.id === 'O' ? { ...q } : { ...q, x: clean(Number(q.x) + dx), y: clean(Number(q.y) + dy) })), entities: JSON.parse(JSON.stringify(ents)), constraints: [], visible: false });
          const nex = { ...ex, id: nid(), sketch: nsid, name: `${f.name} ${i}` };
          features.push(nex);
          out.push(nex.id as string);
        }
      }
    }
    if (!out.length) throw new Unsupported('a pattern with nothing to repeat');
    named.set(f.name, out);
    return [];
  };

  /**
   * A sketch of ours that holds exactly the curves `ids` of their sketch `src` (lines and arcs, joined by shared points): the sketch itself when
   * it draws nothing else, else a hidden copy. A sweep path or a guide rail is the whole drawn content of the sketch it is given as.
   */
  /**
   * The side of a surface revolve a positive thicken grows to, as our thicken's side. Ours grows towards the axis ('front'). Theirs, read from
   * their app: a revolve saved with `faced` faces along the profile's direction crossed with its sketch normal (the profile is the curves it
   * lists, in their order, or the sketch's one chain); one saved before it (no `faced`) faces away from the axis. Undefined when it cannot be told
   * (a profile square to the axis, a profile that is not one chain).
   */
  const revolveFront = (f: Rec, s: { placed: Placed; geo: Map<string, Geo>; construction?: Set<string> }, axis: { o: P2; d: P2 }): 'front' | 'back' | undefined => {
    const curves = Array.isArray(f.curves) ? (f.curves as unknown[]).map(String) : typeof f.curves === 'string' ? [f.curves] : [...s.geo.keys()].filter((c) => !s.construction?.has(c));
    const gs = curves.map((c) => s.geo.get(c));
    if (!gs.length || gs.some((g) => !g || g.type === 'circle')) return undefined;
    const first = gs[0] as Exclude<Geo, { type: 'circle' }>;
    // the point and the direction of the profile there (their sketch), in the order of the chain
    let p: P2, t: P2;
    if (first.type === 'line') { p = [(first.a[0] + first.b[0]) / 2, (first.a[1] + first.b[1]) / 2]; t = [first.b[0] - first.a[0], first.b[1] - first.a[1]]; }
    else {
      const ra = Math.atan2(first.a[1] - first.c[1], first.a[0] - first.c[0]);
      let rb = Math.atan2(first.b[1] - first.c[1], first.b[0] - first.c[0]);
      if (rb <= ra) rb += 2 * Math.PI;
      const m = (ra + rb) / 2, r = Math.hypot(first.a[0] - first.c[0], first.a[1] - first.c[1]);
      p = [first.c[0] + r * Math.cos(m), first.c[1] + r * Math.sin(m)]; t = [-Math.sin(m), Math.cos(m)];
    }
    if (gs.length > 1) {
      const next = gs[1] as Exclude<Geo, { type: 'circle' }>;
      if (![next.a, next.b].some((q) => near2(q, first.b))) t = [-t[0], -t[1]];
    }
    // into our sketch's coordinates (a mirrored plane reverses the turn; their normal is ours times `sign`)
    const P = mapXY(s.placed, p[0], p[1]), Q = mapXY(s.placed, p[0] + t[0], p[1] + t[1]), T: P2 = [Q[0] - P[0], Q[1] - P[1]];
    const dl = Math.hypot(axis.d[0], axis.d[1]), d: P2 = [axis.d[0] / dl, axis.d[1] / dl];
    const w: P2 = [P[0] - axis.o[0], P[1] - axis.o[1]], k = w[0] * d[0] + w[1] * d[1];
    const out: P2 = [w[0] - k * d[0], w[1] - k * d[1]];   // from the axis to the profile
    if (Math.hypot(...out) < 1e-9) return undefined;
    const N: P2 = [s.placed.sign * T[1], -s.placed.sign * T[0]];   // T x n, in the plane
    const across = N[0] * out[0] + N[1] * out[1];
    if (Math.abs(across) < 1e-9 * Math.hypot(...N) * Math.hypot(...out)) return undefined;   // the profile runs square to the axis
    const away = f.faced === true ? across > 0 : true;
    return away ? 'back' : 'front';
  };

  const curveSketch = (src: number | string, ids: string[], name: string, path = true): string => {
    const s = sketches.get(src);
    if (!s) throw new Unsupported(failedSketches.has(src) ? `depends on sketch ${src}, which was not imported` : `refers to sketch ${src}, which is not in the file`);
    if (path && ids.some((c) => s.geo.get(String(c))?.type === 'circle')) throw new Unsupported('a path or rail that is not made of lines and arcs');
    const chosen = new Set(ids.map((c) => s.entityOf.get(String(c))));
    if (chosen.has(undefined)) throw new Unsupported('a curve that is not in its sketch');
    const drawn = s.json.entities.filter((e) => !e.construction && e.type !== 'text');
    if (drawn.every((e) => chosen.has(e.id as string)) && [...chosen].every((c) => drawn.some((e) => e.id === c))) return s.id;
    if (ids.some((c) => { const g = s.geo.get(String(c)); return !g || g.type === 'circle'; })) throw new Unsupported('some of the curves of a sketch, among them a circle or a curve that is not a line or an arc');
    const pts: FeatureJson[] = [{ id: 'O', x: 0, y: 0, fixed: true }], ents: FeatureJson[] = [], at = new Map<string, string>();
    const m = (q: P2): string => {
      const [x, y] = mapXY(s.placed, q[0], q[1]), key = `${x.toFixed(6)},${y.toFixed(6)}`;
      let id = at.get(key);
      if (!id) { id = `q${pts.length}`; pts.push({ id, x, y }); at.set(key, id); }
      return id;
    };
    for (const cid of ids.map(String)) {
      const g = s.geo.get(cid);
      if (!g || g.type === 'circle') throw new Unsupported('a path or rail that is not made of lines and arcs');
      if (g.type === 'line') ents.push({ id: `c${ents.length + 1}`, type: 'line', p1: m(g.a), p2: m(g.b) });
      else { const [a, b] = mirrored(s.placed) ? [g.b, g.a] : [g.a, g.b]; ents.push({ id: `c${ents.length + 1}`, type: 'arc', c: m(g.c), p1: m(a), p2: m(b) }); }
    }
    const nsid = nid();
    features.push({ type: 'sketch', id: nsid, name, plane: s.plane, points: pts, entities: ents, constraints: [], visible: false });
    return nsid;
  };

  /** The regions a revolve or a sheet base takes: all of the sketch, or the ones its outlines name (an outline that runs along only part of a curve is not carried). */
  const wholeRegions = (f: Rec, s: { entityOf: Map<string, string>; geo: Map<string, Geo> }, what: string): string[] | undefined => {
    const sel = f.profiles as Rec | undefined;
    if (sel?.type === 'all') return undefined;
    if (sel?.type === 'whole_boundaries') return boundaryRegions(sel, s.entityOf);
    if (sel?.type === 'curves' && Array.isArray(sel.loops) && sel.loops.length) {
      const loops = (sel.loops as unknown[]).map((l) => (Array.isArray(l) ? l : Array.isArray((l as Rec)?.curves) ? (l as Rec).curves : [])) as string[][];
      if (loops.some((l) => !l.length)) throw new Unsupported(`${what} with an empty profile`);
      if (loops.some((l) => !loopOutline(l.map(String), s.geo).whole)) throw new Unsupported(`${what} with a profile that runs along only part of a curve`);
      const ids = loops.flat().map((c) => s.entityOf.get(String(c)));
      if (ids.some((x) => !x)) throw new Unsupported('the chosen profile refers to a curve that is not in the sketch');
      return [...new Set(ids as string[])];
    }
    throw new Unsupported(`${what} profile selection "${sel?.type}"`);
  };

  const convert = async (f: Rec): Promise<string[]> => {
    switch (f.type) {
      case 'sketch': return sketchOf(f).notes;
      case 'extrude': {
        const s = sketches.get(f.sketch);
        if (!s) throw new Unsupported(failedSketches.has(f.sketch) ? `depends on sketch ${f.sketch}, which was not imported` : `refers to sketch ${f.sketch}, which is not in the file`);
        // which regions of the sketch: all, or the ones bounded by the listed curves
        let regions: string[] | undefined;
        let sk = s;
        if (f.profiles?.type === 'curves' && Array.isArray(f.profiles.loops)) {
          const loops = (f.profiles.loops as unknown[]).map((l) => (Array.isArray(l) ? l : Array.isArray((l as Rec)?.curves) ? (l as Rec).curves : [])) as string[][];
          if (!loops.length || loops.some((l) => !l.length)) throw new Unsupported('an extrude with an empty profile');
          // loops made of the outlines of lettering select the text entity; the others are handled as below
          const isText = (l: string[]) => l.every((c) => String(s.entityOf.get(String(c))).startsWith('tx'));
          const letterIds = [...new Set(loops.filter(isText).flat().map((c) => s.entityOf.get(String(c))!))];
          const shapeLoops = loops.filter((l) => !isText(l));
          const plans = shapeLoops.map((l) => loopOutline(l.map(String), s.geo));
          if (letterIds.length && plans.some((p) => !p.whole)) throw new Unsupported('lettering together with an outline that uses only part of its curves');
          if (plans.every((p) => p.whole)) {
            regions = [...shapeLoops.flat().map((c) => s.entityOf.get(String(c))!), ...letterIds];
            if (regions.some((r) => !r)) throw new Unsupported('the chosen profile refers to a curve that is not in the sketch');
          } else {
            // a loop runs along only part of a curve: draw just the chosen outline(s) on the same plane and extrude that
            const outline: Geo[] = plans.flatMap((p, li): Geo[] => (p.whole ? shapeLoops[li].map((cid) => s.geo.get(String(cid))!) : p.corners.map((a, k) => ({ type: 'line', a, b: p.corners[(k + 1) % p.corners.length] }))));
            const nsid = nid();
            features.push({ type: 'sketch', id: nsid, name: `${f.name} profile`, plane: s.plane, ...outlineSketch(outline, (q) => mapXY(s.placed, q[0], q[1]), mirrored(s.placed)), constraints: [], visible: false });
            sk = { ...s, id: nsid };
          }
        } else if (f.profiles?.type === 'indices') {
          // profiles by their place in their profile list: find the sketch's regions and draw the outline of the listed ones
          const chosen = Array.isArray(f.profiles.indices) ? (f.profiles.indices as unknown[]).map(Number) : [];
          if (!chosen.length) throw new Unsupported('an extrude with an empty profile');
          const outline = indexedOutline([...s.entityOf.keys()].filter((id) => !s.construction?.has(id)), s.geo, chosen);
          const nsid = nid();
          features.push({ type: 'sketch', id: nsid, name: `${f.name} profile`, plane: s.plane, ...outlineSketch(outline, (q) => mapXY(s.placed, q[0], q[1]), mirrored(s.placed)), constraints: [], visible: false });
          sk = { ...s, id: nsid };
        } else if (f.profiles?.type === 'whole_boundaries') regions = boundaryRegions(f.profiles, s.entityOf);
        else if (f.profiles?.type !== 'all') throw new Unsupported(`extrude profile selection "${f.profiles?.type}"`);
        // older files have no `convention`; their extents are the same total distance. `legacy_per_side` only differs from the total for a
        // symmetric extent (the distance on each side).
        const ext = (f.extent ?? {}) as Rec;
        const conv = ext.convention ?? 'total_distance';
        if (conv !== 'total_distance' && conv !== 'legacy_per_side') throw new Unsupported(`extrude extent "${conv}"`);
        const symmetric = ext.direction === 'symmetric';
        if (!symmetric && ext.direction !== 'positive' && ext.direction !== 'negative') throw new Unsupported(`extrude direction "${ext.direction}"`);
        const dist2 = ext.distance2 !== undefined ? num(ext.distance2, 'second extrude distance') : undefined;
        // two sides: a distance each way, or Through All one way and a distance the other
        if (dist2 !== undefined && (symmetric || conv !== 'total_distance' || (ext.direction !== 'positive' && !ext.through_all) || ext.to !== undefined || !(dist2 > 0))) throw new Unsupported('an extrude with a second distance (two sides) that is not a plain distance each way');
        const taper = ext.taper !== undefined ? num(ext.taper, 'extrude taper') : 0;
        if (taper !== 0 && (symmetric || dist2 !== undefined || ext.through_all || ext.to !== undefined)) throw new Unsupported('a tapered extrude that is symmetric, two-sided, through all or stops at a face');
        if (ext.to_offset !== undefined && num(ext.to_offset, 'end offset') !== 0) throw new Unsupported('an extrude that stops at an offset from a face');
        // a negative distance runs the other way: "-100 mm" going positive is 100 mm going negative
        const dist = ext.through_all ? 0 : num(ext.distance, 'extrude distance');
        let forward = symmetric || (ext.direction === 'positive') !== (dist < 0);
        if (!ext.through_all && Math.abs(dist) < 1e-12) throw new Unsupported('an extrude of zero distance');
        if (dist2 !== undefined && dist < 0) throw new Unsupported('an extrude with a second distance (two sides) that is not a plain distance each way');
        // an extent "to" a point or face: the extrude runs to the plane through that point that is parallel to the sketch (the usual
        // target, a face facing the sketch). The depth is fixed here at what it reaches now; the stored distance is only the value the
        // file last had and is not used when it differs.
        let reachDepth: number | undefined;
        const stops: string[] = [];
        if (ext.to !== undefined) {
          const to = ext.to as V3 | undefined;
          if (!Array.isArray(to) || ext.through_all || symmetric) throw new Unsupported('an extrude that stops at a point or face');
          const startAt = ext.start_offset !== undefined ? num(ext.start_offset, 'start offset') : 0;
          // the direction follows the target: towards the plane through the point, whatever the stored direction says
          const gap = heightAbove(s.placed, toYUp(to));
          reachDepth = Math.abs(gap) - startAt;
          if (!(reachDepth > 1e-9)) throw new Unsupported('an extrude whose target lies at or before its start');
          forward = gap * s.placed.sign > 0;
          stops.push(`${f.name}: stops at a face; imported as the fixed depth ${+reachDepth.toFixed(4)} it reaches now${Math.abs(reachDepth - Math.abs(dist)) > 1e-3 * Math.max(1, Math.abs(dist)) ? ` (the stored distance ${Math.abs(dist)} is not used)` : ''}`);
        }
        // a start offset moves the profile along the extrude direction before it is extruded: the same sketch on an offset plane
        const startOffset = ext.start_offset !== undefined ? num(ext.start_offset, 'start offset') : 0;
        let delta = (forward ? 1 : -1) * s.placed.sign * startOffset;   // in our normal
        // a start "from" a face: the profile starts on the plane through that point, parallel to the sketch
        if (ext.from !== undefined) {
          if (!Array.isArray(ext.from) || ext.from.length !== 3 || symmetric) throw new Unsupported('an extrude that starts at a point or face');
          if (!forward && Math.abs(startOffset) > 1e-12) throw new Unsupported('an extrude that starts at a face plus an offset and runs against its sketch normal');
          const at = heightAbove(s.placed, toYUp(ext.from as V3));
          delta += at;
          stops.push(`${f.name}: starts at a face; imported as the profile moved ${+at.toFixed(4)} from its sketch plane`);
        }
        let total = reachDepth ?? Math.abs(dist);
        if (dist2 !== undefined) {
          if (Math.abs(startOffset) > 1e-12 || ext.from !== undefined) throw new Unsupported('an extrude with a second distance (two sides) and a start offset');
          // the sketch plane lies inside the solid: start the profile the second distance back and run the two distances together
          delta = (forward ? -1 : 1) * s.placed.sign * dist2;
          total = Math.abs(dist) + dist2;
        }
        if (Math.abs(delta) > 1e-12) {
          const src = features.find((q) => q.type === 'sketch' && q.id === sk.id);
          if (!src) throw new Unsupported('an offset start for a sketch that cannot be copied');
          const fz = s.placed.frame?.z;
          const moved: Placed = { ...s.placed, offset: s.placed.offset + delta, ...(s.placed.frame && fz ? { frame: { ...s.placed.frame, o: s.placed.frame.o.map((c, k) => clean(c + fz[k] * delta)) as V3 } } : {}) };
          const nsid = nid();
          features.push({ type: 'sketch', id: nsid, name: `${f.name} start`, plane: planeRef(moved), points: JSON.parse(JSON.stringify(src.points)), entities: JSON.parse(JSON.stringify(src.entities)), constraints: [], visible: false });
          sk = { ...s, id: nsid };
        }
        if (symmetric) {
          const half = conv === 'legacy_per_side' ? 2 : 1;
          features.push(extrudeOf(f, sk.id, ext.through_all ? 'through' : Math.abs(dist) * half, true, s.placed.sign, regions, { end: ext.through_all ? 'throughBoth' : 'mid' }));
        } else features.push(extrudeOf(f, sk.id, ext.through_all ? 'through' : dist2 === undefined && reachDepth === undefined && dist > 0 ? field(ext.distance, 'extrude distance') : total, forward, s.placed.sign, regions, taper !== 0 ? { draft: Math.abs(taper), draftOut: taper > 0 } : {}));
        named.set(f.name, [features[features.length - 1].id as string]);
        if (f.profiles?.type === 'all' && f.operation === 'cut' && hasEnclosingOutline(s.geo, s.construction)) stops.push(WHOLE_CUT_NOTE);
        return stops;
      }
      case 'surface_extrude': {
        const s = sketches.get(f.sketch);
        if (!s) throw new Unsupported(failedSketches.has(f.sketch) ? `depends on sketch ${f.sketch}, which was not imported` : `refers to sketch ${f.sketch}, which is not in the file`);
        // this kit extrudes every closed outline of the sketch as a sheet: a selection of only some of them cannot be carried
        const picked = wholeRegions(f, s, 'a surface extrude');
        if (picked) {
          const outlines = s.json.entities.filter((e) => !e.construction).map((e) => String(e.id));
          if (outlines.some((id) => !picked.includes(id))) throw new Unsupported('a surface extrude of only some of the outlines of its sketch');
        }
        const ext = (f.extent ?? {}) as Rec;
        const conv = ext.convention ?? 'total_distance';
        if (conv !== 'total_distance' && conv !== 'legacy_per_side') throw new Unsupported(`surface extrude extent "${conv}"`);
        const symmetric = ext.direction === 'symmetric';
        if (!symmetric && ext.direction !== 'positive' && ext.direction !== 'negative') throw new Unsupported(`surface extrude direction "${ext.direction}"`);
        if (ext.through_all || ext.to !== undefined || ext.from !== undefined || ext.distance2 !== undefined || (ext.taper !== undefined && num(ext.taper, 'taper') !== 0) || (ext.start_offset !== undefined && num(ext.start_offset, 'start offset') !== 0)) throw new Unsupported('a surface extrude that is not a plain distance');
        const dist = num(ext.distance, 'surface extrude distance');
        if (Math.abs(dist) < 1e-12) throw new Unsupported('a surface extrude of zero distance');
        const forward = symmetric || (ext.direction === 'positive') !== (dist < 0);
        const along = (forward ? 1 : -1) * s.placed.sign;
        const half = symmetric && conv === 'legacy_per_side' ? 2 : 1;
        const e: FeatureJson = { type: 'surfaceExtrude', id: nid(), name: f.name, sketch: s.id, end: symmetric ? 'mid' : 'blind', depth: dist > 0 && !symmetric && half === 1 ? field(ext.distance, 'surface extrude distance') : Math.abs(dist) * half };
        if (!symmetric && along < 0) e.flip = true;
        features.push(e);
        const bn = (f.body_names as unknown[] | undefined)?.map(String) ?? [];
        if (bn[0]) surfaceBodies.set(bn[0], { id: e.id as string });
        return [];
      }
      case 'thicken': {
        const refs = Array.isArray(f.bodies) ? (f.bodies as unknown[]).map(String) : [];
        if (!refs.length) throw new Unsupported('a thicken with no surface named');
        if (refs.length > 1) throw new Unsupported('a thicken of more than one surface');
        const surf = surfaceBodies.get(refs[0]);
        if (!surf) throw new Unsupported(`thickens "${refs[0]}", which is not a surface built by a surface extrude, loft, revolve or sweep in this file`);
        if (surf.used) throw new Unsupported(`thickens "${refs[0]}" a second time (the kernel's thicken uses its surface up)`);
        if (f.operation !== 'new_body' && f.operation !== 'join') throw new Unsupported(`a thicken that does "${f.operation}"`);
        if (f.operation === 'new_body' && namedBodies) throw new Unsupported('a thicken that starts a named body');
        if (f.direction !== undefined || f.flip) throw new Unsupported('a thicken with a direction other than the default');
        const targets = cutTargets(f);
        if (f.operation === 'join' && targets.length) {
          // the kernel's thicken joins the wall to the body it touches and has no body filter: a join limited to the bodies that exist is the same
          for (const t of targets) if (!live.includes(t)) throw new Unsupported(`"${f.name}" refers to the body "${t}", which does not exist at this point`);
          if (live.some((b) => !targets.includes(b))) throw new Unsupported('a thicken that joins only some of the bodies (the kernel\'s thicken has no body filter)');
          bodies = Math.max(bodies, 1);
        } else operation(f);
        newName = undefined;
        surf.used = true;
        // a negative thickness grows the wall against the surface's normal
        const t = num(f.thickness, 'thickness');
        if (!(Math.abs(t) > 0)) throw new Unsupported('a thicken of zero thickness');
        const front = surf.front ?? 'front', back = front === 'front' ? 'back' : 'front';
        const side = f.symmetric ? 'both' : t > 0 ? front : back;
        features.push({ type: 'thicken', id: nid(), name: f.name, surface: surf.id, thickness: t > 0 ? field(f.thickness, 'thickness') : -t, side });
        return f.symmetric || surf.front ? [] : [`${f.name}: thickened on the ${side} side of the surface (its natural normal${t < 0 ? ', reversed for the negative thickness' : ''}); the file's own side is not read, so check it and switch sides if the wall grew the wrong way`];
      }
      case 'box': {
        // a rectangle on their XY plane at z = corner z, extruded up; a `centred` box has its centre at `corner` (all three axes) instead of its corner
        const L = num(f.length, 'box length'), W = num(f.width, 'box width'), H = num(f.height, 'box height');
        const c0 = f.corner as V3;
        if (f.centred !== undefined && typeof f.centred !== 'boolean') throw new Unsupported(`a box centred as ${JSON.stringify(f.centred)}`);
        const [cx, cy, cz] = f.centred === true ? [clean(c0[0] - L / 2), clean(c0[1] - W / 2), clean(c0[2] - H / 2)] : c0;
        const pl = placeOf('XY', cz);
        const plane = planeRef(pl);
        const sid = nid();
        const c = [[cx, cy], [cx + L, cy], [cx + L, cy + W], [cx, cy + W]].map(([x, y]) => mapXY(pl, x, y));
        features.push({ type: 'sketch', id: sid, name: `${f.name} sketch`, plane, points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...c.map(([x, y], i) => ({ id: `p${i + 1}`, x, y }))], entities: [1, 2, 3, 4].map((i) => ({ id: `e${i}`, type: 'line', p1: `p${i}`, p2: `p${i % 4 + 1}` })), constraints: [] });
        features.push(extrudeOf(f, sid, H, true, pl.sign));
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'cylinder': {
        // a circle on the origin plane across the axis, extruded along it (a negative axis runs the other way)
        const b = f.base as V3;
        const len = Math.hypot(...(f.axis as V3));
        const ax = (f.axis as V3).map((c) => c / (len || 1)) as V3;   // the axis as a unit vector
        const hit = (['YZ', 'XZ', 'XY'] as const).map((name) => {
          const { u, v } = scPlane(name, version)!, nrm = cross3(u, v), d = dot3(ax, nrm);
          return len > 0 && Math.abs(Math.abs(d) - 1) < 1e-9 ? { name, u, v, nrm, positive: d > 0 } : null;   // |d| = 1 for a unit vector means it IS the plane normal
        }).find(Boolean);
        if (!(len > 0)) throw new Unsupported('a cylinder with no axis');
        // along another direction: the circle stands on a plane through the base with the axis as its normal (a tilted plane of ours)
        const pl = hit ? placeOf(hit.name, dot3(b, hit.nrm)) : placeFrame(faceFrame(b, ax), true, toYUp);
        const plane = planeRef(pl);
        const [cx, cy] = hit ? mapXY(pl, dot3(b, hit.u), dot3(b, hit.v)) : [0, 0];
        const sid = nid();
        features.push({ type: 'sketch', id: sid, name: `${f.name} sketch`, plane, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: cx, y: cy }], entities: [{ id: 'e1', type: 'circle', c: 'p1', r: num(f.radius, 'cylinder radius') }], constraints: [] });
        features.push(extrudeOf(f, sid, field(f.height, 'cylinder height'), hit ? hit.positive : true, pl.sign));
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'cone': {
        // the half section (base radius, top radius, height) on a plane through the axis, turned a full turn about the axis
        const b = (f.base ?? [0, 0, 0]) as V3, axRaw = (f.axis ?? [0, 0, 1]) as V3;
        if (!Array.isArray(axRaw) || Math.hypot(...axRaw) < 1e-12) throw new Unsupported('a cone with no axis');
        const r = num(f.radius ?? 0, 'cone radius'), rt = num(f.top_radius ?? 0, 'cone top radius'), h0 = num(f.height, 'cone height');
        if (!(r >= 0 && rt >= 0) || r + rt === 0 || h0 === 0) throw new Unsupported('a cone with no size');
        const a = unit(toYUp(axRaw).map((c) => (h0 < 0 ? -c : c)) as V3), h = Math.abs(h0), o = toYUp(b);
        // any direction across the axis: the world axis least along it, made square to it
        const w: V3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => e as V3).sort((p, q) => Math.abs(dot3(p, a)) - Math.abs(dot3(q, a)))[0];
        const k = dot3(w, a), x = unit([w[0] - k * a[0], w[1] - k * a[1], w[2] - k * a[2]]);
        const op = operation(f);
        const pid = nid(), sid = nid();
        features.push({ type: 'plane', id: pid, mode: 'frame', origin: o.map(clean), xDir: x.map(clean), yDir: a.map(clean), visible: false });
        const corners = ([[0, 0], [r, 0], [rt, h], [0, h]] as P2[]).filter((q, i) => i === 0 || i === 3 || q[0] > 0);
        const points = [{ id: 'O', x: 0, y: 0, fixed: true }, ...corners.map(([px, py], i) => ({ id: `p${i + 1}`, x: clean(px), y: clean(py) })), { id: 'a1', x: 0, y: 0 }, { id: 'a2', x: 0, y: 10 }];
        const entities: FeatureJson[] = corners.map((_, i) => ({ id: `e${i + 1}`, type: 'line', p1: `p${i + 1}`, p2: `p${(i + 1) % corners.length + 1}` }));
        entities.push({ id: 'ax', type: 'line', p1: 'a1', p2: 'a2', construction: true });
        features.push({ type: 'sketch', id: sid, name: `${f.name} section`, plane: { kind: 'feature', id: pid }, points, entities, constraints: [], visible: false });
        features.push({ type: 'revolve', id: nid(), op, sketch: sid, axis: 'ax', end: 'blind', angle: 360, name: f.name, ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'pipe': {
        // a round section, solid or with a wall, swept along a path of the sketch's lines and arcs
        if (f.path_body !== undefined || f.path_edges !== undefined) throw new Unsupported('a pipe along the edges of a body');
        const curveIds = Array.isArray(f.path) ? (f.path as unknown[]).map(String) : typeof f.path === 'string' ? [f.path] : [];
        if (!curveIds.length) throw new Unsupported('a pipe without a path');
        const pathId = curveSketch(f.path_sketch, curveIds, `${f.name} path`);
        const d = field(f.diameter, 'pipe diameter');
        const op = operation(f);
        features.push({ type: 'pipe', id: nid(), name: f.name, op, path: { kind: 'sketch', id: pathId }, radius: typeof d === 'number' ? clean(d / 2) : `=(${d.slice(1)}) / 2`, ...(f.wall !== undefined && num(f.wall, 'pipe wall') > 0 ? { wall: field(f.wall, 'pipe wall') } : {}), ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'bounding_solid': {
        // a box around bodies, as a body of its own (ours too is a box along the world axes, and their axes turn into ours)
        if (f.component !== undefined && !Array.isArray(f.bodies)) throw new Unsupported('a bounding solid around a component');
        if (Array.isArray(f.margins)) throw new Unsupported('a bounding solid with a margin per side');
        const srcs = Array.isArray(f.bodies) && f.bodies.length ? (f.bodies as unknown[]).map(String) : [...live];
        if (!srcs.length) throw new Unsupported('a bounding solid around no body');
        for (const b of srcs) if (!live.includes(b)) throw new Unsupported(`"${f.name}" surrounds the body "${b}", which does not exist at this point`);
        const margin = f.margin === undefined ? 0 : num(f.margin, 'bounding margin');
        if (margin < 0) throw new Unsupported('a bounding solid set into its bodies');
        const op = operation({ ...f, operation: 'new_body' });
        features.push({ type: 'boundingSolid', id: nid(), name: f.name, op, bodies: srcs.map((b) => ({ body: b })), ...(margin ? { padding: field(f.margin, 'bounding margin') } : {}), ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'dome': {
        // the kernel's dome is the spherical cap on a flat face bounded by one circle; their default quarter-ellipse dome is not built there yet
        if (f.shape !== 'spherical') throw new Unsupported('an elliptical dome (the kernel builds only the spherical dome, on a round face)');
        if (f.reverse === true) throw new Unsupported('a dome cut into the body');
        if (!opts.faceResolver) throw new Unsupported('needs the kernel to find its faces');
        const at = Array.isArray(f.face) ? toYUp(f.face as V3) : null;
        if (!at) throw new Unsupported('a dome without a position on its face');
        const [nm] = await opts.faceResolver(part(), [at], typeof f.body === 'string' ? [{ body: f.body }] : undefined).catch(() => [null]);
        if (!nm) throw new Unsupported('a face was not found, or not found uniquely, on the body built so far');
        features.push({ type: 'dome', id: nid(), name: f.name, face: nm, height: field(f.height, 'dome height') });
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'draft': {
        // faces turned about where they meet the neutral plane, pulled along its normal (or the pull direction given)
        if (!opts.faceResolver) throw new Unsupported('needs the kernel to find its faces');
        const points = (Array.isArray(f.faces) ? (f.faces as unknown[]) : []).filter((p): p is V3 => Array.isArray(p) && p.length === 3).map(toYUp);
        if (!points.length) throw new Unsupported('no face positions in the file');
        const nfr = frameOf(f.neutral as Rec);
        const nrm = unit(cross3(nfr.u, nfr.v));
        const pull = Array.isArray(f.pull) ? unit(f.pull as V3) : nrm;
        const along = dot3(pull, nrm);
        if (Math.abs(Math.abs(along) - 1) > 1e-9) throw new Unsupported('a draft pulled along a direction that is not square to its neutral plane');
        const names = await opts.faceResolver(part(), points, typeof f.body === 'string' ? points.map(() => ({ body: f.body as string })) : undefined).catch(() => null);
        if (!names || !names.every(Boolean)) throw new Unsupported('a face was not found, or not found uniquely, on the body built so far');
        const pl = placeFrame(nfr, true, toYUp);
        features.push({ type: 'draft', id: nid(), name: f.name, neutral: planeRef(pl), faces: names, angle: field(f.angle, 'draft angle'), ...((along < 0) !== (pl.sign < 0) ? { flip: true } : {}) });
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'sphere': {
        const op = operation(f);
        features.push({ type: 'sphere', id: nid(), name: f.name, op, center: toYUp(f.center as V3).map(clean), radius: field(f.radius, 'sphere radius'), ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'torus': {
        // a ring about their Z axis: a circle of the tube's radius, revolved about a vertical line through the centre, in a plane through that axis
        const c = f.center as V3 | undefined;
        if (!c) throw new Unsupported('a torus without a centre');
        if (yUp) throw new Unsupported('a torus in a file that is already Y up');
        const major = num(f.major, 'torus major radius'), minor = num(f.minor, 'torus minor radius');
        if (!(minor > 0 && major > minor)) throw new Unsupported('a torus whose tube is as wide as its ring');
        const op = operation(f);
        const [cx, cy, cz] = toYUp(c);
        const plane = planeRef({ std: 'front', offset: clean(cz), t: [1, 0, 0, 1], s: [0, 0], sign: 1 });
        const sid = nid();
        features.push({ type: 'sketch', id: sid, name: `${f.name} section`, plane, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: clean(cx + major), y: clean(cy) }, { id: 'a1', x: clean(cx), y: clean(cy) }, { id: 'a2', x: clean(cx), y: clean(cy + 10) }], entities: [{ id: 'e1', type: 'circle', c: 'p1', r: minor }, { id: 'e2', type: 'line', p1: 'a1', p2: 'a2', construction: true }], constraints: [], visible: false });
        features.push({ type: 'revolve', id: nid(), op, sketch: sid, axis: 'e2', end: 'blind', angle: 360, name: f.name, ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'sheet_base': {
        // a flat sheet from a closed profile: the profile extruded by the thickness of the sheet rule it names (bend settings of the rule are not kept)
        const s = sketches.get(f.sketch);
        if (!s) throw new Unsupported(failedSketches.has(f.sketch) ? `depends on sketch ${f.sketch}, which was not imported` : `refers to sketch ${f.sketch}, which is not in the file`);
        const regions = wholeRegions(f, s, 'sheet base');
        const rule = ((doc.sheet as Rec | undefined)?.rules as Rec[] | undefined)?.find((r) => r.name === f.rule);
        if (!rule) throw new Unsupported(`the sheet rule "${f.rule}" is not in the file`);
        const T = num(rule.thickness, 'sheet thickness');
        if (!(T > 0)) throw new Unsupported('a sheet of no thickness');
        const ex = extrudeOf({ ...f, operation: bodies === 0 ? 'new_body' : 'join' }, s.id, T, f.flip !== true, s.placed.sign, regions);
        features.push(ex);
        named.set(f.name, [ex.id as string]);
        return [`a sheet metal base flange is carried as a plain extrude of its thickness ${T} mm; the bend rule is not kept`];
      }
      case 'hole': {
        // their hole is a position, a drilling direction (into the material) and sizes; ours is a sketch of points on the face with the hole drilled into it.
        // The sketch stands on the face at the hole: its normal points out of the material, so the drill (against the normal) runs along their direction.
        if (bodies === 0) throw new Unsupported('a hole with no body to drill');
        const dir = f.direction as V3 | undefined, entry0 = f.position as V3 | undefined;
        if (!dir) throw new Unsupported('a hole without a drilling direction');
        const kind = (f.hole as Rec | undefined)?.type ?? 'simple';
        // where the axes meet the surface, in their world: the hole's own position, or the chosen points of a sketch (on that sketch's plane)
        let at: V3[];
        if (f.points) {
          const ps = f.points as { sketch: number; ids: string[] };
          const raw = (doc.features as Rec[]).find((q) => q.id === ps.sketch && q.type === 'sketch');
          if (!raw) throw new Unsupported('a hole at the points of a sketch that is not in the file');
          const fr = frameOf(raw.plane as Rec), pts = (raw.sketch as Rec).points as Rec[];
          at = ps.ids.map((pid) => {
            const q = pts.find((x) => x.id === pid);
            if (!q) throw new Unsupported(`a hole at the sketch point "${pid}", which is not in the sketch`);
            const [x, y] = q.pos as [number, number];
            return [0, 1, 2].map((k) => fr.o[k] + fr.u[k] * x + fr.v[k] * y) as V3;
          });
        } else {
          if (!entry0) throw new Unsupported('a hole without a position');
          at = [entry0];
        }
        if (!at.length) throw new Unsupported('a hole at no points');
        const d = unit(dir), out: V3 = [-d[0], -d[1], -d[2]];
        const fr = faceFrame(at[0], out), pl = placeFrame(fr, false, toYUp), plane = planeRef(pl);
        const u = unit(fr.u), v = unit(fr.v);
        const sid = nid();
        const pts: FeatureJson[] = [{ id: 'O', x: 0, y: 0, fixed: true }], ents: FeatureJson[] = [];
        at.forEach((q, i) => {
          const rel: V3 = [q[0] - at[0][0], q[1] - at[0][1], q[2] - at[0][2]];
          if (Math.abs(dot3(rel, d)) > 1e-6) throw new Unsupported('a hole at points that are not on one plane across the drill');
          const [x, y] = mapXY(pl, dot3(rel, u), dot3(rel, v));
          pts.push({ id: `p${i + 1}`, x, y }); ents.push({ id: `e${i + 1}`, type: 'point', p: `p${i + 1}` });
        });
        features.push({ type: 'sketch', id: sid, name: `${f.name} points`, plane, points: pts, entities: ents, constraints: [], visible: false });
        const notes: string[] = [];
        const h: FeatureJson = { type: 'hole', id: nid(), name: f.name, sketch: sid, diameter: field(f.diameter, 'hole diameter') };
        if (f.to !== undefined && f.to !== null) {
          // up to a face: the depth to the plane through that point across the drill (the face the file names is square to the drill)
          const target = f.to as V3 | undefined;
          if (!Array.isArray(target) || target.length !== 3) throw new Unsupported('a hole drilled up to a face or point that the file does not locate');
          const reach = dot3([target[0] - at[0][0], target[1] - at[0][1], target[2] - at[0][2]], d);
          if (!(reach > 1e-9)) throw new Unsupported('a hole whose end face lies at or behind its start');
          h.end = 'blind'; h.depth = clean(reach);
        } else if (f.depth === undefined || f.depth === null) h.end = 'through'; else { h.end = 'blind'; h.depth = field(f.depth, 'hole depth'); }
        if (pl.sign < 0) h.flip = true;   // their drill runs against the normal of the sketch we stand on; ours does too, unless the plane faces the other way
        const hk = f.hole as Rec | undefined;
        if (kind === 'simple') h.kind = 'simple';
        else if (kind === 'drilled') {
          h.kind = 'simple'; h.tip = true;
          if (Math.abs(num(hk!.tip_angle, 'tip angle') - 118) > 0.5) notes.push('the drill point is the standard 118 degrees; theirs is a different angle');
        } else if (kind === 'counterbore') { h.kind = 'cbore'; h.cboreDiameter = field(hk!.cb_diameter, 'counterbore diameter'); h.cboreDepth = field(hk!.cb_depth, 'counterbore depth'); }
        else if (kind === 'countersink') { h.kind = 'countersink'; h.cskDiameter = num(hk!.cs_diameter, 'countersink diameter'); h.cskAngle = num(hk!.cs_angle, 'countersink angle'); }
        else throw new Unsupported(`a ${kind} hole`);
        features.push(h);
        if (Array.isArray(f.references) && f.references.length) notes.push('placed by distances from edges: kept at the place they give now, so it will not follow those edges');
        if (f.thread) notes.push(`the cosmetic thread "${String(f.thread)}" is not kept (an annotation, no geometry)`);
        named.set(f.name, [h.id as string]);
        return notes;
      }
      case 'fillet': case 'chamfer': {
        if (!opts.resolver) throw new Unsupported('needs the kernel to find its edges');
        const points = (f.edges as V3[] | undefined)?.map(toYUp);   // the edge positions are in their Z-up world
        if (!points?.length) throw new Unsupported('no edge positions in the file');
        // the stored direction of each edge: when a parameter changed after the pick, the point is off the body but the line is not
        let hints = points.map((_, i): EdgeHint | undefined => {
          const r = (f.edge_refs as Rec[] | undefined)?.[i];
          const d = r?.dir as V3 | undefined, lo = r?.min as V3 | undefined, hi = r?.max as V3 | undefined;
          const h: EdgeHint = {};
          if (d && Math.hypot(d[0], d[1], d[2]) > 0.5) h.dir = toYUp(d);
          if (lo && hi) {
            const a = toYUp(lo), b = toYUp(hi);
            h.box = { min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] };
          }
          if (typeof f.body === 'string') h.body = f.body;
          const fn = faceNames((f.edge_names as string[] | undefined)?.[i]);
          if (fn) h.faces = fn;
          return h.dir || h.box || h.body || h.faces ? h : undefined;
        });
        if (!hints && typeof f.body === 'string') hints = points.map(() => ({ body: f.body as string }));
        const refs = await opts.resolver(part(), points, hints).catch(() => null);
        if (!refs || !refs.every(Boolean)) throw new Unsupported('an edge was not found on the body built so far');
        if (f.type === 'fillet') features.push({ type: 'fillet', id: nid(), name: f.name, radius: field(f.radius, 'fillet radius'), edges: refs });
        else {
          if (f.distance2 !== undefined || f.angle !== undefined) throw new Unsupported('a chamfer with two distances or an angle');
          features.push({ type: 'chamfer', id: nid(), name: f.name, chamferType: 'equal', distance: field(f.distance, 'chamfer distance'), edges: refs });
        }
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'shell': case 'offset_face': {
        if (!opts.faceResolver) throw new Unsupported('needs the kernel to find its faces');
        const points = (f.faces as V3[] | undefined)?.map(toYUp);
        if (!points?.length) throw new Unsupported('no face positions in the file');
        // `F2:top` and `F2:start` name the end and start cap of extrude 2: found by name when the stored point is off the body
        let hints = (f.face_names as string[] | undefined)?.map((n): FaceHint | undefined => {
          const m = /^F(\d+):(top|start)$/.exec(n ?? '');
          const mine = m ? ourExtrude.get(Number(m[1])) : undefined;
          const body = typeof f.body === 'string' ? f.body : undefined;
          return m && mine ? { ...(body ? { body } : {}), cap: { feature: mine, end: m[2] === 'top' ? 'end' : 'start' } } : body ? { body } : undefined;
        });
        if (!hints && typeof f.body === 'string') hints = points.map(() => ({ body: f.body as string }));
        const names = await opts.faceResolver(part(), points, hints).catch(() => null);
        if (!names || !names.every(Boolean)) throw new Unsupported('a face was not found, or not found uniquely, on the body built so far');
        if (f.type === 'shell') {
          if (f.direction !== undefined && f.direction !== 'inside' && f.direction !== 'outside') throw new Unsupported(`shell direction "${f.direction}"`);
          const sh: FeatureJson = { type: 'shell', id: nid(), name: f.name, faces: names, thickness: field(f.thickness, 'shell thickness') };
          if (f.direction === 'outside') sh.outward = true;
          features.push(sh);
        } else features.push({ type: 'moveFace', id: nid(), name: f.name, faces: names, mode: 'offset', distance: num(f.distance, 'offset distance') });
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'move': {
        const srcs = Array.isArray(f.bodies) ? (f.bodies as string[]) : [];
        if (!srcs.length) throw new Unsupported('a move of no body');
        for (const b of srcs) if (!live.includes(b)) throw new Unsupported(`"${f.name}" moves the body "${b}", which does not exist at this point`);
        const t = ((f.translate as unknown[] | undefined) ?? [0, 0, 0]).map((x) => num(x, 'move distance'));
        if (t.length !== 3) throw new Unsupported('a move that is not given as three distances');
        const m: FeatureJson = { type: 'moveBody', id: nid(), name: f.name, bodies: srcs.map((b) => ({ body: b })) };
        if (f.angle !== undefined && Number(num(f.angle, 'move angle')) !== 0) {
          const ax = f.rotate_axis as V3 | undefined;
          if (!ax || Math.hypot(ax[0], ax[1], ax[2]) < 1e-9) throw new Unsupported('a rotation without an axis');
          m.rotate = { axis: toYUp(ax).map(clean), origin: [0, 0, 0], angle: num(f.angle, 'move angle') };
        }
        const tv = toYUp([t[0], t[1], t[2]]).map(clean);
        if (tv.some((x) => x !== 0)) m.translate = tv;
        if (f.copy === true) {
          if (srcs.length !== 1) throw new Unsupported('a copy of several bodies at once');
          const nm = String(f.body_names?.[0] ?? autoName());
          if (live.includes(nm)) throw new Unsupported(`the body name "${nm}" is used twice`);
          bodyCount++; live.push(nm); m.copy = true; m.body = nm;
        }
        features.push(m);
        return [];
      }
      case 'scale': {
        // a scale of whole bodies about a point: one factor, or one per axis (`factors` wins; the lone `factor` is dead
        // when it is there); their Z-up axes become ours (their y is our z, their z our y)
        const srcs = Array.isArray(f.bodies) ? (f.bodies as string[]) : [];
        if (!srcs.length) throw new Unsupported('a scale of no body');
        for (const b of srcs) if (!live.includes(b)) throw new Unsupported(`"${f.name}" scales the body "${b}", which does not exist at this point`);
        const fs = Array.isArray(f.factors) && f.factors.length === 3 ? (f.factors as unknown[]).map((x) => num(x, 'scale factor')) : [num(f.factor ?? 1, 'scale factor')];
        if (fs.some((x) => !(x > 0))) throw new Unsupported('a scale factor that is not above zero');
        const about = toYUp((((f.origin as unknown[] | undefined) ?? [0, 0, 0]).map((x) => num(x, 'scale origin'))) as V3).map(clean);
        const m: FeatureJson = { type: 'scale', id: nid(), name: f.name, bodies: srcs.map((b) => ({ body: b })), factor: fs.length === 3 ? [fs[0], fs[2], fs[1]].map(clean) : fs[0], at: about };
        if (fs.length === 1 ? fs[0] !== 1 : fs.some((x) => x !== 1)) features.push(m);
        return [];
      }
      case 'combine': {
        const target = f.target as string | undefined, tools = Array.isArray(f.tools) ? (f.tools as string[]) : [];
        for (const b of [target, ...tools]) if (!b || !live.includes(b)) throw new Unsupported(`"${f.name}" combines the body "${b}", which does not exist at this point`);
        const cop = ({ cut: 'cut', join: 'union', union: 'union', intersect: 'intersect' } as Record<string, string>)[String(f.operation)];
        if (!cop) throw new Unsupported(`a combine with operation "${f.operation}"`);
        features.push({ type: 'combine', id: nid(), name: f.name, op: cop, target: { body: target }, tools: tools.map((b) => ({ body: b })), keepTools: f.keep_tools === true });
        if (f.keep_tools !== true) live = live.filter((b) => !tools.includes(b));
        return [];
      }
      case 'remove': {
        const gone = Array.isArray(f.bodies) ? (f.bodies as string[]) : [];
        if (!gone.length) throw new Unsupported('a remove of no body');
        for (const b of gone) if (!live.includes(b)) throw new Unsupported(`"${f.name}" removes the body "${b}", which does not exist at this point`);
        features.push({ type: 'deleteBody', id: nid(), name: f.name, mode: 'delete', bodies: gone.map((b) => ({ body: b })) });
        live = live.filter((b) => !gone.includes(b));
        return [];
      }
      case 'construction_plane': {
        // sketches carry their own plane, so the plane needs no feature of its own; it is remembered for what refers to it by name
        constructionPlanes.set(String(f.name), frameOf(f.plane));
        return [];
      }
      case 'coil': {
        if (f.sketch !== undefined) throw new Unsupported('a coil swept from a sketch profile: the file does not state the radius of its helix');
        // a helix of the coil's size on a plane across its axis, and the wire's section on a plane through the axis at the helix start, swept along it
        const sect = f.section === undefined ? 'circular' : String(f.section).toLowerCase();
        if (sect !== 'circular' && sect !== 'circle' && sect !== 'square') throw new Unsupported(`a coil with a "${f.section}" section`);
        const ax = f.axis as V3 | undefined;
        if (!ax || !f.base) throw new Unsupported('a coil without an axis or a base point');
        const a = unit(toYUp(ax)), o = toYUp(f.base as V3);
        const diameter = num(f.diameter, 'coil diameter'), size = num(f.section_size, 'coil section size'), turns = num(f.turns ?? f.revolutions, 'coil turns');
        const pitch = f.pitch !== undefined ? num(f.pitch, 'coil pitch') : num(f.height, 'coil height') / turns;
        if (!(diameter > 0 && size > 0 && turns > 0 && pitch > 0)) throw new Unsupported('a coil with no size');
        const where = f.section_position === 'outside' ? 1 : f.section_position === 'inside' ? -1 : 0;
        const rc = diameter / 2 + (where * size) / 2;   // the wire's centre line: the diameter is the centre line's when centred, the wire's inner or outer edge otherwise
        if (!(rc > size / 2)) throw new Unsupported('a coil whose wire reaches the axis');
        // the coil starts where their world X axis, projected square to the coil's axis, points (an axis along X: their axis x Y, which is their Z), and a start angle turns right-handed from there
        const xAxis: V3 = [1, 0, 0], kx = dot3(a, xAxis);
        const x0 = Math.hypot(...cross3(a, xAxis)) > 1e-6 ? unit([xAxis[0] - a[0] * kx, xAxis[1] - a[1] * kx, xAxis[2] - a[2] * kx]) : unit(cross3(a, toYUp([0, 1, 0]))), y0 = cross3(a, x0);
        const op = operation(f);
        const start = f.start_angle === undefined ? 0 : num(f.start_angle, 'coil start angle');
        // the section's plane holds the axis and the helix start, so the sweep starts square to the section whatever the start angle
        const xs = turnAbout(x0, a, start);
        const across = nid(), through = nid(), helixSketch = nid(), helix = nid(), wire = nid();
        features.push({ type: 'plane', id: across, mode: 'frame', origin: o.map(clean), xDir: x0.map(clean), yDir: y0.map(clean) });
        features.push({ type: 'plane', id: through, mode: 'frame', origin: o.map(clean), xDir: xs.map(clean), yDir: a.map(clean) });
        features.push({ type: 'sketch', id: helixSketch, name: `${f.name} helix`, plane: { kind: 'feature', id: across }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: 0, y: 0 }], entities: [{ id: 'e1', type: 'circle', c: 'p1', r: clean(rc) }], constraints: [] });
        features.push({ type: 'helix', id: helix, name: `${f.name} path`, sketch: helixSketch, definedBy: 'pitchRevs', pitch: clean(pitch), revolutions: clean(turns), startAngle: clean(start), ...(f.clockwise === true ? { leftHand: true } : {}) });
        const h = size / 2;
        const section = sect === 'square'
          ? { points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...[[-h, -h], [h, -h], [h, h], [-h, h]].map(([dx, dy], k) => ({ id: `p${k + 1}`, x: clean(rc + dx), y: clean(dy) }))], entities: [1, 2, 3, 4].map((k) => ({ id: `e${k}`, type: 'line', p1: `p${k}`, p2: `p${k % 4 + 1}` })) }
          : { points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: clean(rc), y: 0 }], entities: [{ id: 'e1', type: 'circle', c: 'p1', r: clean(h) }] };
        features.push({ type: 'sketch', id: wire, name: `${f.name} section`, plane: { kind: 'feature', id: through }, ...section, constraints: [] });
        features.push({ type: 'sweep', id: nid(), op, sketch: wire, path: { kind: 'curve', id: helix }, name: f.name, ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'surface_sweep':
        // the kernel's sweep has no sheet form yet (`surface: true` is refused), and its procedural sheet sweep (`sweepSurface`) fits one
        // B-spline, which fails on a path of lines and arcs that meet with a jump in curvature, and does not carry a profile placed off the path
        throw new Unsupported('a surface sweep: the kernel cannot build an open sheet swept along a sketch path yet');
      case 'sweep': {
        const s = sketches.get(f.sketch);
        if (!s) throw new Unsupported(failedSketches.has(f.sketch) ? `depends on sketch ${f.sketch}, which was not imported` : 'its profile sketch is not in the file');
        // the profile: the whole sketch, or (`curves`) the loops it lists with the closed shapes inside them as holes (as their app does: a
        // tube's section lists its outer outline only); other shapes beside the listed loops are left out with a copy of just those loops
        let profileId = s.id;
        if (f.profiles?.type === 'curves') {
          const loops = (Array.isArray(f.profiles.loops) ? f.profiles.loops : []).map((l: unknown) => (Array.isArray(l) ? l : Array.isArray((l as Rec)?.curves) ? (l as Rec).curves : [])) as unknown[][];
          if (!loops.length || loops.some((l) => !l.length)) throw new Unsupported('a sweep with an empty profile');
          const listed = new Set(loops.flat().map(String));
          for (const l of loops) if (!loopOutline(l.map(String), s.geo).whole) throw new Unsupported('a sweep profile that runs along only part of a curve');
          const src = (features.find((q) => q.type === 'sketch' && q.id === s.id)?.entities ?? []) as FeatureJson[];
          const drawnIds = [...s.entityOf].filter(([, ours]) => src.some((e) => e.id === ours && !e.construction && e.type !== 'text')).map(([theirs]) => theirs);
          const others = drawnIds.filter((c) => !listed.has(c));
          if (others.length) {
            const boxes = [...listed].map((c) => s.geo.get(c)).filter((g): g is Geo => !!g).map(geoBox);
            const lo = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1]))], hi = [Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
            const within = (c: string) => { const g = s.geo.get(c); if (!g) return false; const b = geoBox(g); return b[0] > lo[0] && b[1] > lo[1] && b[2] < hi[0] && b[3] < hi[1]; };
            if (!others.every(within)) profileId = curveSketch(f.sketch, [...listed, ...others.filter(within)], `${f.name} profile`);
          }
        } else if (f.profiles?.type !== 'all') throw new Unsupported(`sweep profile selection "${f.profiles?.type}"`);
        if (f.orientation !== undefined) throw new Unsupported('a sweep whose profile keeps a fixed or given orientation along the path');
        if (f.scale !== undefined && num(f.scale, 'sweep scale') !== 1) throw new Unsupported('a sweep that scales its profile along the path');
        if (Array.isArray(f.rails) && f.rails.length) throw new Unsupported('a sweep guided by a rail');
        const spline = splinePaths.get(f.path_sketch);
        const curveIds = Array.isArray(f.path) ? (f.path as unknown[]).map(String) : [];
        if (f.path_body !== undefined || f.path_edges !== undefined) throw new Unsupported('a sweep along the edges of a body');
        if (!spline && !failedSketches.has(f.path_sketch) && !sketches.has(f.path_sketch)) throw new Unsupported('its path sketch is not in the file');
        if (spline && curveIds.length > 1) throw new Unsupported('a path of several curves');
        if (!spline && !curveIds.length) throw new Unsupported('a sweep without a path');
        const pathId = spline ?? curveSketch(f.path_sketch, curveIds, `${f.name} path`);
        const twist = f.twist !== undefined ? num(f.twist, 'sweep twist') : 0;
        const op = operation(f);
        features.push({ type: 'sweep', id: nid(), op, sketch: profileId, path: { kind: 'sketch', id: pathId }, name: f.name, ...(twist !== 0 ? { twist: field(f.twist, 'sweep twist') } : {}), ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'revolve': case 'surface_revolve': {
        const surface = f.type === 'surface_revolve';
        const s = sketches.get(f.sketch);
        if (!s) throw new Unsupported(failedSketches.has(f.sketch) ? `depends on sketch ${f.sketch}, which was not imported` : 'its sketch is not in the file');
        if (f.angle2 !== undefined) throw new Unsupported('a revolve with a second angle (two sides)');
        // a surface revolve turns the curves it lists (open or closed), or the whole sketch; ours turns every drawn curve of its sketch, so a
        // selection of curves becomes a sketch of just those
        let regions: string[] | undefined;
        let sk: { id: string; points: FeatureJson[]; entities: FeatureJson[] } = { id: s.id, points: s.json.points, entities: s.json.entities };
        if (surface) {
          const curves = Array.isArray(f.curves) ? (f.curves as unknown[]).map(String) : typeof f.curves === 'string' ? [f.curves] : [];
          if (curves.length) {
            if (f.profiles !== undefined && f.profiles?.type !== 'all') throw new Unsupported('a surface revolve of curves and profiles together');
            const id = curveSketch(f.sketch, curves, `${f.name} profile`, false);
            if (id !== s.id) {
              const copy = features.find((q) => q.type === 'sketch' && q.id === id)!;
              sk = { id, points: copy.points as FeatureJson[], entities: copy.entities as FeatureJson[] };
            }
          } else if (f.profiles !== undefined && f.profiles?.type !== 'all') throw new Unsupported('a surface revolve of only some of the regions of its sketch');
        } else regions = wholeRegions(f, s, 'revolve');
        // the axis: their forms, including the newer `{type: world, axis}` and the plain string of the command (x / y of the sketch, X / Y / Z of the world, a line id)
        let ax = (typeof f.axis === 'string' ? (/^[xy]$/.test(f.axis) ? { type: 'sketch_axis', axis: f.axis } : /^[XYZ]$/.test(f.axis) ? { type: 'world', axis: f.axis } : { type: 'sketch_line', curve: f.axis }) : f.axis) as Rec | undefined;
        if (ax && ax.type === undefined && Array.isArray(ax.dir)) ax = { type: 'line', origin: ax.origin ?? [0, 0, 0], dir: ax.dir };
        if (ax?.type === 'world') {
          const k = ['X', 'Y', 'Z'].indexOf(String(ax.axis).toUpperCase());
          if (k < 0) throw new Unsupported(`a revolve about the world axis "${ax.axis}"`);
          ax = { type: 'line', origin: [0, 0, 0], dir: [0, 1, 2].map((i) => (i === k ? 1 : 0)) };
        }
        if (ax?.type === 'sketch_line' && ax.sketch !== undefined && ax.sketch !== f.sketch) throw new Unsupported('a revolve about a line of another sketch');
        if (ax?.type !== 'sketch_axis' && ax?.type !== 'sketch_line' && ax?.type !== 'line') throw new Unsupported(`a revolve about "${ax?.type ?? 'an unknown axis'}"`);
        if (ax.type === 'sketch_axis' && ax.axis !== 'x' && ax.axis !== 'y') throw new Unsupported(`a revolve about "${ax.type}"`);
        if (ax.type === 'line' && (!Array.isArray(ax.dir) || ax.dir.length !== 3)) throw new Unsupported('a revolve about a line without a direction');
        const pl = s.placed;
        // the axis as a line of the profile's sketch: one of its own lines, or a construction line through the given place
        let axisId: string | undefined;
        let axisLine: { o: P2; d: P2 } | undefined;
        if (ax.type === 'sketch_line') {
          const g = s.geo.get(String(ax.curve));
          const ours = s.entityOf.get(String(ax.curve));
          if (!ours || g?.type !== 'line') throw new Unsupported('a revolve about a curve of its sketch that is not a straight line');
          // the profile may be a copy of some of the sketch's curves: the axis line then goes into the copy as a construction line
          const a = mapXY(pl, g.a[0], g.a[1]), b = mapXY(pl, g.b[0], g.b[1]);
          axisLine = { o: a, d: [clean(b[0] - a[0]), clean(b[1] - a[1])] };
          if (sk.id === s.id) axisId = ours;
        } else if (ax.type === 'line') {
          const o = toYUp((ax.origin ?? [0, 0, 0]) as V3), d = unit(toYUp(ax.dir as V3));
          const nrm = pl.frame ? pl.frame.z : (OUR_PLANE as Record<string, { z: V3 }>)[pl.std].z;
          if (Math.abs(heightAbove(pl, o)) > 1e-6 || Math.abs(dot3(d, nrm)) > 1e-6) throw new Unsupported('a revolve about an axis that is not in the plane of its sketch');
          const fr = pl.frame ?? { o: [0, 0, 0] as V3, ...(OUR_PLANE as Record<string, { x: V3; y: V3 }>)[pl.std] };
          const rel = (p: V3): V3 => [p[0] - fr.o[0], p[1] - fr.o[1], p[2] - fr.o[2]];
          axisLine = { o: [clean(dot3(rel(o), fr.x)), clean(dot3(rel(o), fr.y))], d: [clean(dot3(d, fr.x)), clean(dot3(d, fr.y))] };
        } else {
          axisLine = { o: mapXY(pl, 0, 0), d: ax.axis === 'x' ? [pl.t[0], pl.t[2]] : [pl.t[1], pl.t[3]] };
        }
        const op = surface ? 'add' : operation(f);
        const angle = num(f.angle ?? 360, 'revolve angle');
        if (!axisId) {
          const k = sk.entities.length + 1, { o, d } = axisLine!;
          sk.points.push({ id: `ax${k}a`, x: o[0], y: o[1] }, { id: `ax${k}b`, x: clean(o[0] + d[0] * 10), y: clean(o[1] + d[1] * 10) });
          sk.entities.push({ id: `ax${k}`, type: 'line', p1: `ax${k}a`, p2: `ax${k}b`, construction: true });
          axisId = `ax${k}`;
        }
        // a symmetric extent turns half the angle each way from the sketch plane (a full turn has no sides)
        const mid = (f.symmetric === true || f.direction === 'symmetric') && Math.abs(angle) < 360 - 1e-9;
        const id = nid();
        if (surface) {
          features.push({ type: 'surfaceRevolve', id, name: f.name, sketch: sk.id, axis: axisId, end: mid ? 'mid' : 'blind', angle: angle > 0 ? field(f.angle ?? 360, 'revolve angle') : Math.abs(angle), ...(angle < 0 ? { flip: true } : {}) });
          const bn = (f.body_names as unknown[] | undefined)?.map(String) ?? (f.body_name !== undefined ? [String(f.body_name)] : []);
          if (bn[0]) surfaceBodies.set(bn[0], { id, front: revolveFront(f, s, axisLine!) });
          named.set(f.name, [id]);
          return [];
        }
        features.push({ type: 'revolve', id, op, sketch: s.id, axis: axisId, end: mid ? 'mid' : 'blind', angle: angle > 0 ? field(f.angle, 'revolve angle') : angle, name: f.name, ...(regions ? { regions } : {}), ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [id]);
        return [];
      }
      case 'loft': case 'surface_loft': {
        const surface = f.type === 'surface_loft';
        const given = (f.sections as Rec[] | undefined) ?? [];
        if (given.some((q) => q.body !== undefined || q.face !== undefined)) throw new Unsupported('a loft section taken from the edges or a face of a body');
        if (surface && Array.isArray(f.continuity) && (f.continuity as unknown[]).some((c) => String(c).toLowerCase() !== 'g0')) throw new Unsupported('a surface loft that repeats the tangent or curvature of a surface at its ends');
        if (surface && Array.isArray(f.crown) && (f.crown as unknown[]).some((c) => Number(c) !== 0)) throw new Unsupported('a surface loft with a crown at its ends');
        // a surface loft's section may list the curves of its sketch it runs through (an open chain, or one loop of several): a sketch of just those
        const secs = given.map((q, i) => (surface && Array.isArray(q.curves) && q.curves.length ? curveSketch(q.sketch, (q.curves as unknown[]).map(String), `${f.name} section ${i + 1}`, false) : sketches.get(q.sketch)?.id));
        if (secs.length < 2 || secs.some((x) => !x)) throw new Unsupported('a loft section whose sketch was not imported');
        if (given.some((q) => q.profiles && q.profiles.type !== 'all')) throw new Unsupported('a loft section that uses only some of the regions of its sketch');
        if (surface) {
          if (given.some((q) => q.point !== undefined)) throw new Unsupported('a surface loft through a point');
          const closed = secs.map((id) => closedSection(id!));
          if (closed.some((c) => c === null)) throw new Unsupported('a surface loft section that is not one chain of curves');
          if (closed.some((c) => c !== closed[0])) throw new Unsupported('a surface loft through open and closed sections together');
          const rails = Array.isArray(f.rails) ? (f.rails as Rec[]) : [];
          if (rails.length > 2) throw new Unsupported('a loft guided by more than two rails');
          const guides = rails.map((r) => ({ sketch: curveSketch(r.sketch, (r.curves as unknown[]).map(String), `${f.name} rail`), influence: 'next' }));
          const id = nid();
          features.push({ type: 'loft', id, op: 'add', surface: true, sketches: secs, ...(guides.length ? { guides } : {}), name: f.name });
          const bn = (f.body_names as unknown[] | undefined)?.map(String) ?? (f.body_name !== undefined ? [String(f.body_name)] : []);
          // the side a thicken grows to. Through closed sections their app faces the walls out of the region (`faced`, the default of newer
          // files) or, in a loft saved before that (no `faced`), along the skinned normal, which points into the region whatever the order of
          // the sections. Ours faces out when the loft runs from its first section along that section's plane normal, else in.
          let front: 'front' | 'back' | undefined;
          if (closed[0]) {
            const a = sketches.get(given[0].sketch)?.placed, b = sketches.get(given[given.length - 1].sketch)?.placed;
            const along = a && b ? heightAbove(a, planeOrigin(b)) : 0;
            if (Math.abs(along) > 1e-9) front = (along > 0) === (f.faced === true) ? 'front' : 'back';
          }
          if (bn[0]) surfaceBodies.set(bn[0], { id, front });
          named.set(f.name, [id]);
          return [];
        }
        // a section that is a point (the apex of a cone): the sketch holds only its origin, which the part wants as a point entity
        given.forEach((q, i) => {
          if (q.point === undefined) return;
          const sk = features.find((x) => x.type === 'sketch' && x.id === secs[i]);
          if (!sk || (sk.entities as FeatureJson[]).length) throw new Unsupported('a loft section that is a point of a sketch that holds curves');
          if (i !== 0 && i !== given.length - 1) throw new Unsupported('a loft with a point section in the middle');
          (sk.entities as FeatureJson[]).push({ id: 'pt1', type: 'point', p: 'O' });
        });
        const rails = Array.isArray(f.rails) ? (f.rails as Rec[]) : [];
        if (rails.length > 2) throw new Unsupported('a loft guided by more than two rails');
        const guides = rails.map((r) => ({ sketch: curveSketch(r.sketch, (r.curves as unknown[]).map(String), `${f.name} rail`), influence: 'next' }));
        const op = operation(f);
        features.push({ type: 'loft', id: nid(), op, sketches: secs, ...(guides.length ? { guides } : {}), name: f.name, ...(op === 'newBody' ? { body: newName } : {}) });
        newName = undefined;
        named.set(f.name, [features[features.length - 1].id as string]);
        return [];
      }
      case 'mirror': {
        const names = seedNames(f.features);
        if (Array.isArray(f.bodies) && f.bodies.length) {
          // whole bodies: a mirrored copy of each, kept as a body of its own or united with the original
          if (names.length) throw new Unsupported('a mirror of bodies together with features');
          const plane = planeRef(placeFrame(frameOf(f.plane), true, toYUp));
          for (const b of f.bodies as string[]) {
            if (!live.includes(b)) throw new Unsupported(`"${f.name}" mirrors the body "${b}", which does not exist at this point`);
            const nm = copyName(b);
            bodyCount++; live.push(nm);
            features.push({ type: 'moveBody', id: nid(), name: `${f.name} (${nm})`, bodies: [{ body: b }], copy: true, body: nm, mirror: plane });
            if (f.combine === true) {
              features.push({ type: 'combine', id: nid(), name: `${f.name} (${b})`, op: 'union', target: { body: b }, tools: [{ body: nm }], keepTools: false });
              live = live.filter((x) => x !== nm);
            }
          }
          return [];
        }
        const plain = names.filter((nm) => !targeted.has(nm));
        const seeds = plain.flatMap((nm) => named.get(nm) ?? (() => { throw new Unsupported(`mirror of "${nm}", which was not imported`); })());
        if (!seeds.length && plain.length === names.length) throw new Unsupported('a mirror with nothing to mirror');
        const plane = planeRef(placeFrame(frameOf(f.plane), true, toYUp));
        if (seeds.length) { features.push({ type: 'mirror', id: nid(), name: f.name, seeds, plane, body: false }); named.set(f.name, [features[features.length - 1].id as string]); }
        // a feature that worked on named bodies through a tool body: the tool body is mirrored (a copy about the plane), the original tool
        // removed, and the mirrored tool does the same operation on the same bodies
        for (const nm of names.filter((x) => targeted.has(x))) {
          const t = targeted.get(nm)!, mt = `${t.tool}m`;
          features.push({ type: 'moveBody', id: nid(), name: `${f.name} (${nm})`, bodies: [{ body: t.tool }], copy: true, body: mt, mirror: plane });
          t.targets.forEach((tg, i) => features.push({ type: 'combine', id: nid(), name: `${f.name} (${nm}${t.targets.length > 1 ? `, ${tg}` : ''})`, op: t.op, target: { body: tg }, tools: [{ body: mt }], keepTools: i < t.targets.length - 1 }));
          releaseTool(nm, String(f.name));
        }
        return [];
      }
      case 'pattern': {
        const pt = f.pattern as Rec | undefined;
        if (pt?.type === 'path') return pathPattern(f, pt);
        if (pt?.type === 'circular') return circularPattern(f, pt);
        if (pt?.type !== 'rectangular') throw new Unsupported(`a ${pt?.type ?? 'unknown'} pattern`);
        // the grid is the seed and copies `spacing` apart along each direction; any other way of setting it out is not carried
        const DEFAULTS: Record<string, unknown> = { alignment: 'right', alignment2: 'right', reversed: false, reversed2: false, distance1: 'count_spacing', distance2: 'count_spacing', copy_at_end1: false, copy_at_end2: false };
        const extra = Object.keys(pt).filter((k) => !['type', 'dir1', 'dir2', 'count1', 'count2', 'spacing1', 'spacing2'].includes(k) && !(k in DEFAULTS && DEFAULTS[k] === pt[k]));
        if (extra.length) throw new Unsupported(`a rectangular pattern set out with ${extra.join(', ')}`);
        if (f.join === true) throw new Unsupported('a rectangular pattern whose copies are joined');
        const srcs = Array.isArray(f.bodies) ? (f.bodies as unknown[]).map(String) : [];
        if (srcs.length) {
          // whole bodies: a moved copy of each body at every place of the grid but the first, named as their app names copies
          if (seedNames(f.features).length) throw new Unsupported('a rectangular pattern of features together with bodies');
          for (const b of srcs) if (!live.includes(b)) throw new Unsupported(`"${f.name}" repeats the body "${b}", which does not exist at this point`);
          const rows = ([[pt.dir1, pt.count1, pt.spacing1], [pt.dir2, pt.count2, pt.spacing2]] as Array<[V3 | undefined, unknown, unknown]>)
            .map(([dir, count, spacing]) => ({ dir, c: count === undefined ? 1 : num(count, 'pattern count'), d: spacing === undefined ? 0 : num(spacing, 'pattern spacing') }))
            .filter((r) => r.dir && r.c > 1);
          if (!rows.length) throw new Unsupported('a pattern with a single instance');
          if (rows.some((r) => !Number.isInteger(r.c) || Math.hypot(...r.dir!) < 1e-9)) throw new Unsupported('a rectangular pattern without a direction or a whole count');
          const steps = rows.map((r) => { const u = unit(toYUp(r.dir!)); return u.map((x) => x * r.d) as V3; });
          const given = Array.isArray(f.body_names) ? (f.body_names as unknown[]).map(String) : undefined;
          for (const src of srcs) {
            for (let j = 0; j < (rows[1]?.c ?? 1); j++) for (let i = 0; i < rows[0].c; i++) {
              if (i === 0 && j === 0) continue;
              const by = [0, 1, 2].map((k) => clean(steps[0][k] * i + (steps[1] ? steps[1][k] * j : 0))) as V3;
              const nm = copyName(src, given);
              bodyCount++; live.push(nm);
              features.push({ type: 'moveBody', id: nid(), name: `${f.name} (${nm})`, bodies: [{ body: src }], copy: true, body: nm, translate: by });
            }
          }
          return [];
        }
        let cur = patternSeeds(seedNames(f.features));
        if (!cur.length) throw new Unsupported('a pattern with nothing to repeat');
        const made: string[] = [];
        for (const [dir, count, spacing] of [[pt.dir1, pt.count1, pt.spacing1], [pt.dir2, pt.count2, pt.spacing2]] as Array<[V3 | undefined, unknown, unknown]>) {
          const c = count === undefined ? 1 : num(count, 'pattern count');
          if (!dir || c <= 1) continue;
          const a = axisOf(dir, 'a pattern direction', toYUp);
          const id = nid();
          features.push({ type: 'lpattern', id, name: f.name, seeds: cur, dir: { kind: 'axis', axis: a.axis }, count: c, spacing: field(spacing, 'pattern spacing'), reverse: a.neg });
          made.push(id);
          cur = [...cur, id];   // the second direction repeats the first row too
        }
        if (!made.length) throw new Unsupported('a pattern with a single instance');
        named.set(f.name, made);
        return [];
      }
      case 'lip': {
        if (!opts.rimResolver) throw new Unsupported('needs the kernel to find its rim');
        const at = f.face as V3 | undefined;
        if (!at) throw new Unsupported('a lip without a position on the rim');
        const w = num(f.width, 'lip width'), H = num(f.height, 'lip height');
        if (f.gap !== undefined && num(f.gap, 'lip clearance') !== 0) throw new Unsupported('a lip or groove with a clearance gap');
        if (!(w > 0 && H > 0)) throw new Unsupported('a lip with no size');
        const rim = await opts.rimResolver(part(), toYUp(at)).catch(() => null);
        if (!rim) throw new Unsupported('the rim face was not found on the body built so far');
        if (!rim.loops) throw new Unsupported('a lip on a rim with curved edges');
        if (rim.loops.length < 2) throw new Unsupported('a lip on a face that has no inner edge');
        const std = Object.entries(OUR_PLANE).find(([, fr]) => Math.abs(Math.abs(dot3(rim.normal, fr.z)) - 1) < 1e-6);
        if (!std) throw new Unsupported('a rim that is not parallel to one of the three standard planes');
        const [stdName, fr] = std;
        const zsign = dot3(rim.normal, fr.z) > 0 ? 1 : -1;
        const offset = dot3(rim.loops[0][0], fr.z);
        const flat = rim.loops.map((l) => l.map((q): P2 => [dot3(q, fr.x), dot3(q, fr.y)]));
        const order = flat.map((l, i) => ({ i, a: Math.abs(area2(l)) })).sort((x, y) => x.a - y.a);
        const inner = flat[order[0].i], outer = flat[order[order.length - 1].i];
        const groove = f.groove === true, outside = f.outside === true;
        // the band: next to the inner edge (growing outwards into the wall) or next to the outer edge (shrinking inwards)
        const edge = outside ? outer : inner;
        const other = offsetPolygon(edge, outside ? -w : w);
        const plane = planeRef({ std: stdName, offset, t: [1, 0, 0, 1], s: [0, 0], sign: 1 });
        const sid = nid();
        const pts: FeatureJson[] = [{ id: 'O', x: 0, y: 0, fixed: true }], ents: FeatureJson[] = [];
        [corners2(edge), other].forEach((loop, li) => {
          const ids = loop.map((q, k) => { const id = `l${li}_${k}`; pts.push({ id, x: q[0], y: q[1] }); return id; });
          ids.forEach((id, k) => ents.push({ id: `le${li}_${k}`, type: 'line', p1: id, p2: ids[(k + 1) % ids.length] }));
        });
        features.push({ type: 'sketch', id: sid, name: `${f.name} band`, plane, points: pts, entities: ents, constraints: [], visible: false });
        // a lip stands up from the rim (along its outward normal); a groove is cut down into it
        const wantZ = (groove ? -1 : 1) * zsign;
        const ex = extrudeOf({ operation: groove ? 'cut' : 'join', name: f.name }, sid, H, wantZ > 0, 1);
        features.push(ex);
        named.set(f.name, [ex.id as string]);
        return [];
      }
      case 'boss': case 'rest': case 'snap_fit': {
        // plastic features as plain sketches and extrudes on the face they stand on
        const position = f.position as V3 | undefined;
        if (!position) throw new Unsupported(`a ${f.type} without a position`);
        const bodyHere = bodies > 0;
        if (!bodyHere) throw new Unsupported(`a ${f.type} with no body to stand on`);
        const dir = (f.direction as V3 | undefined) ?? undefined;
        if (!dir) throw new Unsupported(`a ${f.type} without a direction (their face normal is not stored)`);
        const joinOp = { operation: 'join', name: f.name };
        const stand = (frame: ScFrame, name: string, build: (pl: Placed) => { points: FeatureJson[]; entities: FeatureJson[] }) => {
          const pl = placeFrame(frame, false, toYUp);
          const plane = planeRef(pl);
          const sid = nid();
          const g = build(pl);
          features.push({ type: 'sketch', id: sid, name, plane, points: [{ id: 'O', x: 0, y: 0, fixed: true }, ...g.points], entities: g.entities, constraints: [], visible: false });
          return { sid, pl };
        };
        /** closed polygon / circle entities from corner lists in the frame's own coordinates (u, v) */
        const poly = (pl: Placed, loops: P2[][], tag: string) => {
          const points: FeatureJson[] = [], entities: FeatureJson[] = [];
          loops.forEach((loop, li) => {
            const ids = loop.map((q, k) => { const [x, y] = mapXY(pl, q[0], q[1]); const id = `${tag}${li}_${k}`; points.push({ id, x, y }); return id; });
            ids.forEach((id, k) => entities.push({ id: `${tag}e${li}_${k}`, type: 'line', p1: id, p2: ids[(k + 1) % ids.length] }));
          });
          return { points, entities };
        };
        const circle = (pl: Placed, r: number, tag: string) => { const [x, y] = mapXY(pl, 0, 0); return { points: [{ id: `${tag}c`, x, y }], entities: [{ id: `${tag}e`, type: 'circle', c: `${tag}c`, r }] }; };
        const rect = (l: number, w: number): P2[] => [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]];
        const added: string[] = [];
        const push = (e: FeatureJson) => { features.push(e); added.push(e.id as string); };
        const draftOf = (x: unknown): number => (x === undefined || x === null ? 0 : num(x, 'draft'));
        if (f.type === 'boss') {
          if (f.fillet !== undefined && num(f.fillet, 'boss fillet') > 0) throw new Unsupported('a boss with a fillet at its foot');
          if (f.ribs !== undefined && num(f.ribs, 'boss ribs') > 0) throw new Unsupported('a boss with ribs');
          const D = num(f.diameter, 'boss diameter'), H = num(f.height, 'boss height');
          if (!(D > 0 && H > 0)) throw new Unsupported('a boss with no size');
          const fr = faceFrame(position, dir);
          const { sid, pl } = stand(fr, `${f.name} boss`, (p) => circle(p, D / 2, 'b'));
          const ex = extrudeOf(joinOp, sid, H, true, pl.sign);
          const dr = draftOf(f.draft);
          if (dr) ex.draft = dr;
          push(ex);
          if (f.hole_diameter !== undefined) {
            const d = num(f.hole_diameter, 'boss hole'), depth = f.hole_depth !== undefined ? num(f.hole_depth, 'boss hole depth') : H;
            if (!(d > 0 && d < D)) throw new Unsupported('a boss hole that is not narrower than the boss');
            // from the boss top, down into the boss
            const nn = unit(dir);
            const top = faceFrame([position[0] + nn[0] * H, position[1] + nn[1] * H, position[2] + nn[2] * H], dir);
            const h = stand(top, `${f.name} hole`, (p) => circle(p, d / 2, 'h'));
            push(extrudeOf({ operation: 'cut', name: `${f.name} hole` }, h.sid, depth, false, h.pl.sign));
          }
        } else if (f.type === 'rest') {
          const w = num(f.width, 'rest width'), H = num(f.height, 'rest height');
          const l = f.length !== undefined ? num(f.length, 'rest length') : undefined;
          const t = f.thickness !== undefined ? num(f.thickness, 'rest wall') : 0;
          if (!(w > 0 && H > 0)) throw new Unsupported('a rest with no size');
          const fr = faceFrame(position, dir, f.along as V3 | undefined);
          const { sid, pl } = stand(fr, `${f.name} pad`, (p) => {
            if (l === undefined) {
              if (t > 0) throw new Unsupported('a round hollow rest');
              return circle(p, w / 2, 'r');
            }
            // length along their `along`, width across it
            return poly(p, t > 0 ? [rect(l, w), rect(l - 2 * t, w - 2 * t)] : [rect(l, w)], 'r');
          });
          if (t > 0 && (2 * t >= w || (l !== undefined && 2 * t >= l))) throw new Unsupported('a rest whose wall is thicker than half its width');
          const ex = extrudeOf(joinOp, sid, H, true, pl.sign);
          const dr = draftOf(f.draft);
          if (dr) ex.draft = dr;
          push(ex);
        } else {
          // snap fit: an arm standing on the face (length along the face normal, thickness along the hook, width across both) and a
          // triangular catch on the hook side at the arm's free end, deepest at its lower end
          const hook = unit(f.hook as V3), n = unit(dir);
          const L = num(f.length, 'snap fit length'), T = num(f.thickness, 'snap fit thickness'), W = num(f.width, 'snap fit width');
          const cd = num(f.catch_depth, 'catch depth'), cl = num(f.catch_length, 'catch length');
          if (Math.abs(dot3(hook, n)) > 1e-6) throw new Unsupported('a snap fit whose hook points along its arm');
          if (!(L > 0 && T > 0 && W > 0 && cd > 0 && cl > 0 && cl < L)) throw new Unsupported('a snap fit with no usable size');
          // the arm: a rectangle T x W on the face, centred on the position, thickness along the hook
          const armFrame = faceFrame(position, dir, hook);   // u = hook, v = n x hook (across)
          const arm = stand(armFrame, `${f.name} arm`, (p) => poly(p, [rect(T, W)], 'a'));
          push(extrudeOf(joinOp, arm.sid, L, true, arm.pl.sign));
          // the catch: a triangle in the (hook, arm) plane, extruded across the width
          // the catch sketch lies in the plane holding the hook and arm directions (its normal is hook x n), started half a width to one
          // side so that extruding it across the width is centred on the arm
          const nrm = unit(cross3(hook, n));
          const catchFrame: ScFrame = { o: [position[0] - nrm[0] * W / 2, position[1] - nrm[1] * W / 2, position[2] - nrm[2] * W / 2], u: hook, v: n };
          const top = L, h0 = T / 2;
          const cat = stand(catchFrame, `${f.name} catch`, (p) => poly(p, [[[h0, top], [h0, top - cl], [h0 + cd, top - cl]]], 'k'));
          push(extrudeOf(joinOp, cat.sid, W, true, cat.pl.sign));
        }
        named.set(f.name, added);
        return [];
      }
      case 'sheet_contour': {
        // A contour flange: a sheet of constant thickness along the path of the sketch, bent at its corners, as wide as `distance`.
        // The file stores neither the thickness nor the bend radius (they are the app's settings); 2.5 mm and an inner bend radius of the same
        // reproduce the volume, area and box its own evaluator saved for the one sample. The sheet lies to the right of the path, the way it runs.
        const sk = sketches.get(f.sketch);
        if (!sk) throw new Unsupported(failedSketches.has(f.sketch) ? `depends on sketch ${f.sketch}, which was not imported` : `refers to sketch ${f.sketch}, which is not in the file`);
        const ids = Array.isArray(f.curves) ? (f.curves as unknown[]).map(String) : [];
        if (!ids.length) throw new Unsupported('a contour flange without curves');
        const lines = ids.map((c) => { const g = sk.geo.get(c); if (!g || g.type !== 'line') throw new Unsupported('a contour flange along something other than lines'); return g; });
        for (let i = 1; i < lines.length; i++) if (!near2(lines[i - 1].b, lines[i].a)) throw new Unsupported('a contour flange whose curves do not run end to end');
        const T = SHEET_THICKNESS, R = SHEET_BEND_RADIUS, W = num(f.distance, 'flange distance');
        const dirs = lines.map((g): P2 => { const l = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]); return [(g.b[0] - g.a[0]) / l, (g.b[1] - g.a[1]) / l]; });
        // per corner: trim along both lines and the arc of the path (the path is the outer side of a bend that turns towards the sheet)
        const corner = lines.slice(1).map((g, i) => {
          const d1 = dirs[i], d2 = dirs[i + 1], cr = d1[0] * d2[1] - d1[1] * d2[0], th = Math.atan2(Math.abs(cr), d1[0] * d2[0] + d1[1] * d2[1]);
          if (th < 1e-6) return null;
          const rp = cr < 0 ? R + T : R, trim = rp * Math.tan(th / 2), v = g.a;
          const p1: P2 = [v[0] - d1[0] * trim, v[1] - d1[1] * trim], p2: P2 = [v[0] + d2[0] * trim, v[1] + d2[1] * trim];
          const nIn: P2 = cr > 0 ? [-d1[1], d1[0]] : [d1[1], -d1[0]];
          return { trim, p1, p2, c: [p1[0] + nIn[0] * rp, p1[1] + nIn[1] * rp] as P2, left: cr > 0 };
        });
        const pts: FeatureJson[] = [{ id: 'O', x: 0, y: 0, fixed: true }], ents: FeatureJson[] = [];
        const pt = (q: P2): string => { const [x, y] = mapXY(sk.placed, q[0], q[1]); const id = `p${pts.length}`; pts.push({ id, x, y }); return id; };
        let prev: string | undefined;
        lines.forEach((g, i) => {
          const before = i > 0 ? corner[i - 1] : null, after = i < corner.length ? corner[i] : null;
          const a: P2 = before ? before.p2 : g.a, b: P2 = after ? after.p1 : g.b;
          if ((b[0] - a[0]) * dirs[i][0] + (b[1] - a[1]) * dirs[i][1] < -1e-9) throw new Unsupported('a contour flange whose bends are larger than its flat parts');
          const ia = prev ?? pt(a), ib = pt(b);
          ents.push({ id: `e${ents.length + 1}`, type: 'line', p1: ia, p2: ib });
          prev = ib;
          if (after) {
            const ic = pt(after.c), ip = pt(after.p2);
            let [s1, s2] = after.left ? [ib, ip] : [ip, ib];   // counter-clockwise from start to end
            if (mirrored(sk.placed)) [s1, s2] = [s2, s1];
            ents.push({ id: `e${ents.length + 1}`, type: 'arc', c: ic, p1: s1, p2: s2 });
            prev = ip;
          }
        });
        const sid = nid();
        features.push({ type: 'sketch', id: sid, name: `${f.name} path`, plane: sk.plane, points: pts, entities: ents, constraints: [], visible: false });
        const ex = extrudeOf({ ...f, operation: bodies === 0 ? 'new_body' : 'join' }, sid, W, true, sk.placed.sign);
        ex.thin = { thickness: T, side: SHEET_SIDE, ends: 'flat', cornerStyle: 'mitre' };
        features.push(ex);
        named.set(f.name, [ex.id as string]);
        return [`thickness ${T} mm and inner bend radius ${R} mm are assumed: the file stores neither`];
      }
      case 'import': {
        // the original solid of a part converted from another CAD system: a STEP body kept in the archive. It becomes an importStep
        // feature holding the text, turned from their Z-up to our Y-up like every point of the file.
        const why = 'the file holds the original solid as imported geometry (a STEP body of a part converted from another CAD system) but its STEP data could not be read, so only the sketches and operations around it are carried';
        let text = await stepTextOf(f);
        if (!text.includes('ISO-10303-21')) throw new Unsupported(why + (f.step_blob && !opts.blob ? ' (the archive was not given to the importer)' : ''));
        if (opts.normalizeStep) {
          const n = await opts.normalizeStep(text);
          if (!n.ok) throw new Unsupported(`the file holds the original solid as imported geometry, but the kernel cannot read it (${n.reason}), so only the sketches and operations around it are carried`);
          text = n.step;
        }
        const key = await sha256Hex(text);
        let nm: string | undefined;
        if (namedBodies) {
          nm = String(f.body_names?.[0] ?? autoName());
          if (live.includes(nm)) throw new Unsupported(`the body name "${nm}" is used twice`);
          bodyCount++; live.push(nm);
        } else if (bodies > 0) throw new Unsupported(`"${f.name}" holds a separate body; this kit keeps one connected body per part`);
        bodies++;
        blobs[key] = text;
        const id = nid();
        features.push({ type: 'importStep', id, name: String(f.name ?? 'Imported body'), blob: key, ...(nm ? { body: nm } : {}) });
        if (yUp) return ['the solid is the STEP body stored in the file, in the axes of the file (Y up, as this kit\'s)'];
        features.push({ type: 'moveBody', id: nid(), name: `${f.name} (Y up)`, bodies: [nm ? { body: nm } : { feature: id }], rotate: { axis: 'x', origin: [0, 0, 0], angle: -90 } });
        return ['the solid is the STEP body stored in the file, turned to this kit\'s Y-up axes'];
      }
      default: throw new Unsupported(`feature type "${f.type}"`);
    }
  };

  /** The STEP text of an `import` feature: inline, or the blob of the archive it names. */
  const stepTextOf = async (f: Rec): Promise<string> => {
    let text = typeof f.step === 'string' && f.step.includes('ISO-10303-21') ? f.step : '';
    if (!text && typeof f.step_blob === 'string' && opts.blob) {
      let data: Uint8Array | null = null;
      try { data = await opts.blob(f.step_blob); } catch { data = null; }
      if (data) text = new TextDecoder().decode(data);
    }
    return text;
  };

  /**
   * Cylinders whose side only touches a flat face of their body: the bodies they are in are rebuilt on their own, and each such cylinder that a
   * failed join or cut names is moved 0.01 mm off the face (a `moveBody` right after it); kept only when that rebuild then no longer fails on it.
   */
  const nudgeTangents = async (regenErrors: NonNullable<ImportOpts['regenErrors']>): Promise<void> => {
    const value = (x: unknown): number | null => { if (typeof x === 'number') return x; if (typeof x !== 'string' || !x.startsWith('=')) return null; try { return evalExpr(x.slice(1), vars); } catch { return null; } };
    // only contacts with the flat ring of a revolve (a brake hose against a caliper face): those against an extrude's cap or side (a rail as tall
    // as its mount) cost a rebuild of a large body each and are left to the kernel
    const tangents = tangentCylinders(features, value, ['ring']);
    if (!tangents.length) return;
    // each cylinder is checked in the bodies it ends up in (through combines of any depth)
    const final = finalBodies(features);
    const byBody = new Map<string, Tangent[]>();
    for (const t of tangents) for (const c of final(t.body)) (byBody.get(c) ?? byBody.set(c, []).get(c)!).push(t);
    const failure = (errs: Awaited<ReturnType<typeof regenErrors>>, t: Tangent) => errs.find((e) => e.code === 'booleanFailed' && (e.faces ?? []).some((nm) => nm === `${t.extrude}.S.e1` || nm.startsWith(`${t.extrude}.S.e1~`) || nm.startsWith(`${t.extrude}.S.e1@`)));
    const failing = (errs: Awaited<ReturnType<typeof regenErrors>>, t: Tangent) => !!failure(errs, t);
    const rebuild = async (body: string) => { try { return await regenErrors({ ...part(), features: closureOf(features, body) as FeatureJson[] }); } catch { return null; } };
    const done = new Set<string>();
    for (const [body, list] of byBody) {
      const todo = list.filter((t) => !done.has(t.extrude));
      if (!todo.length) continue;
      const before = await rebuild(body);
      const bad = before ? todo.filter((t) => failing(before, t)) : [];
      if (!bad.length) continue;
      const added = bad.map((t) => {
        const at = features.findIndex((x) => x.id === t.extrude);
        const ex = features[at];
        const move = nudgeOf(t, failure(before!, t)?.at);
        const mv: FeatureJson = { type: 'moveBody', id: nid(), name: `${ex.name} (moved off a face it only touches)`, bodies: [{ body: t.body }], translate: move.map(clean) };
        features.splice(at + 1, 0, mv);
        return { t, mv, move };
      });
      const after = await rebuild(body);
      for (const { t, mv, move } of added) {
        const scId = [...produced].find(([, made]) => made.some((x) => x.id === t.extrude))?.[0];
        const row = rows.find((r) => r.id === scId);
        // a move is kept only with a note on the row of the feature it moves: it changes the geometry, so it is never silent
        if (after && !failing(after, t) && row) {
          done.add(t.extrude);
          // in their axes: the one coordinate that changes, from and to (a move along no single axis is given as a vector)
          const back = (p: V3): V3 => (yUp ? p : [p[0], -p[2], p[1]]);
          const theirs = back(move), on = back(t.axisPoint);
          const k = [0, 1, 2].find((i) => [0, 1, 2].every((j) => j === i || Math.abs(theirs[j]) < 1e-12));
          const how = k === undefined ? `by (${theirs.map((x) => +x.toFixed(4)).join(', ')}) mm` : `${NUDGE} mm, its axis from ${'xyz'[k]} = ${+on[k].toFixed(4)} to ${+(on[k] + theirs[k]).toFixed(4)}`;
          const note = `moved ${how} (their axes): its side only touched a flat face of "${body}" along a line and the kernel could not join or cut there; ${NUDGE_NOTE_END}`;
          row.notes = [...(row.notes ?? []), note];
        } else features.splice(features.indexOf(mv), 1);
      }
    }
  };
  const all = doc.features as Rec[];
  for (const [fi, f] of all.entries()) {
    if (opts.onProgress && fi % 20 === 0) { opts.onProgress(fi, all.length); await new Promise((r) => setTimeout(r, 0)); }
    if (opts.signal?.aborted) return refuse(name, 'cancelled');
    const row = { id: f.id, name: String(f.name ?? f.type), type: String(f.type) };
    if (f.suppressed) { rows.push({ ...row, status: 'skipped', reason: typeof f.skipReason === 'string' ? f.skipReason : 'suppressed in the file' }); continue; }
    if (f.type === 'body_transfer') {
      // hands bodies from one component to another; the bodies are built where the file builds them, so with the identity transform nothing moves and only the grouping is lost
      const pose = f[POSE as unknown as string] as TransferPose | undefined;
      const stay = 'the bodies stay where they were built; which component owns them is not kept';
      if (!pose) {
        const m = f.transform as number[][] | undefined, still = !m || m.every((r, i) => r.every((x, j) => Math.abs(Number(x) - (i === j ? 1 : 0)) < 1e-9));
        rows.push(still ? { ...row, status: 'skipped', reason: stay } : { ...row, status: 'unsupported', reason: 'a body transfer that also moves the bodies' });
        continue;
      }
      const mark = features.length;
      try {
        if (pose.refuse) throw new Unsupported(pose.refuse);
        const moving = pose.moves!.filter((x) => x.dist >= TRANSFER_MOVE_TOLERANCE);
        for (const mv of moving) {
          if (!live.includes(mv.body)) throw new Unsupported(`"${row.name}" moves the body "${mv.body}", which does not exist at this point`);
          features.push({ type: 'moveBody', id: nid(), name: `${row.name} (${mv.body})`, bodies: [{ body: mv.body }], ...rigidMove(mv.m, toYUp) });
        }
        if (moving.length) { produced.set(f.id, features.slice(mark)); rows.push({ ...row, status: 'converted', moved: moving.length }); continue; }
        const most = Math.max(0, ...pose.moves!.map((x) => x.dist));
        rows.push({ ...row, status: 'skipped', reason: most > 0 ? `${stay}; the component's pose moves them by ${+most.toPrecision(2)} mm, under ${TRANSFER_MOVE_TOLERANCE} mm` : stay });
      } catch (e) {
        features.length = mark;
        const reason = e instanceof Unsupported ? e.message : `could not read this feature (${(e as Error).message})`;
        if (placeholders) features.push({ type: 'importedUnsupported', id: nid(), name: row.name, suppressed: true, reason, original: f });
        rows.push({ ...row, status: 'unsupported', reason });
      }
      continue;
    }
    if (f.type === 'thread' && !f.modeled) { rows.push({ ...row, status: 'skipped', reason: 'a cosmetic thread is an annotation: it has no geometry to rebuild' }); continue; }
    const mark = features.length, bodiesBefore = bodies, nBefore = n, liveBefore = [...live], countBefore = bodyCount;
    newName = undefined; after = [];
    try {
      liveNotes = [];
      const notes = [...(await convert(f))];
      notes.push(...liveNotes);
      for (const make of after) features.push(make());
      after = [];
      if (f.type === 'extrude' || f.type === 'box' || f.type === 'cylinder') { const mine = named.get(f.name)?.[0]; if (mine) { ourExtrude.set(f.id, mine); if (f.sketch !== undefined) extrudeSketch.set(f.id, f.sketch); } }
      if (f.type === 'move') { const mv = features.slice(mark).find((x) => x.type === 'moveBody'); if (mv) ourMove.set(f.id, String(mv.id)); }
      produced.set(f.id, features.slice(mark));
      rows.push({ ...row, status: 'converted', ...(notes.length ? { notes } : {}) });
    } catch (e) {
      features.length = mark; bodies = bodiesBefore; n = nBefore; live = liveBefore; bodyCount = countBefore; newName = undefined; after = [];   // drop what the feature half-added
      if (f.type === 'sketch') failedSketches.add(f.id);
      // a mirror or pattern that could not be made still counts as a use of a kept tool body, so the tool body does not stay behind as a body of its own
      if (f.type === 'mirror' || f.type === 'pattern') for (const nm of new Set(seedNames(f.features))) if (targeted.has(nm)) releaseTool(nm, String(f.name));
      // a feature we do not understand, or one whose data is not what we expect, is reported; a bad file never aborts the import
      const reason = e instanceof Unsupported || e instanceof ExprError ? e.message : `could not read this feature (${(e as Error).message})`;
      if (placeholders) features.push({ type: 'importedUnsupported', id: nid(), name: row.name, suppressed: true, reason, original: f });
      rows.push({ ...row, status: 'unsupported', reason });
    }
  }
  if (opts.regenErrors && !opts.signal?.aborted) await nudgeTangents(opts.regenErrors);
  // the file keeps its original solid (suppressed, because its operations are meant to rebuild it) and also builds a body from sketches and
  // operations: when those do not give the original back, the original is the body and the operations that build bodies are skipped
  if (opts.volumeOf && opts.normalizeStep && !opts.signal?.aborted) {
    const original = all.find((x) => x.type === 'import' && x.suppressed);
    const builds = rows.some((r) => r.status === 'converted' && r.type !== 'sketch' && r.type !== 'construction_plane');
    const text = original && builds ? await stepTextOf(original) : '';
    const norm = text ? await opts.normalizeStep(text) : null;
    if (original && norm?.ok && norm.volume > 0) {
      let built: { volume: number | null; errors: number } | null = null;
      try { built = await opts.volumeOf(part()); } catch { built = null; }
      const off = !built || built.errors > 0 || !built.volume || Math.abs(built.volume - norm.volume) > HISTORY_VOLUME_TOLERANCE * norm.volume;
      if (off) {
        const num = (v: number | null | undefined) => (v ? String(Math.round(v * 100) / 100) : 'none');
        const why = `the operations of the file do not rebuild its original solid (volume ${num(built?.volume)} mm3 against ${num(norm.volume)} mm3${built && built.errors ? `, ${built.errors} error(s)` : ''}): the stored solid is the body`;
        const patched = { ...doc, features: all.map((x) => (x === original ? { ...x, suppressed: false } : x.type === 'sketch' || x.type === 'construction_plane' ? x : { ...x, suppressed: true, skipReason: why })) };
        return importOne(patched, name, { ...opts, volumeOf: undefined });
      }
    }
  }
  const count = (s: ScRow['status']) => rows.filter((r) => r.status === s).length;
  const unsupported = count('unsupported');
  // their sketches and datum planes are consumed by the features that use them and are not drawn; ours stay out of the way the same way (shown again from the tree)
  // a moved body leaves its sketches behind: copies of them at its pose (shown when few), and the originals, which no body is at any more, hidden
  const stranded = strandedSketches(features);
  features.push(...followSketches(features, nid));
  for (const f of features) if (f.type === 'sketch' && stranded.has(f.id as string)) f.visible = false;
  // the same for the helices of coils and the 3D sketches of sweep paths: drawn by their features, not on their own
  for (const f of features) if (['sketch', 'plane', 'helix', 'sketch3d'].includes(f.type as string) && f.visible === undefined) f.visible = false;
  // the timeline folders of the file: the features a folder lists carry its name as their cosmetic group
  for (const g of Array.isArray(doc.timeline_groups) ? (doc.timeline_groups as Rec[]) : []) {
    const folder = typeof g?.name === 'string' ? g.name.trim() : '';
    if (!folder || !Array.isArray(g.features)) continue;
    for (const id of g.features as unknown[]) for (const made of produced.get(id) ?? []) if (made.group === undefined) made.group = folder;
  }
  return {
    name, part: { ...part(), ...bodyLooks(doc, features, live) }, rows,
    summary: summarize(rows),
    geometryComplete: unsupported === 0,
  };
}
