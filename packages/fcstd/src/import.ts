// FreeCAD FCStd -> feature tree. Parses Document.xml (the parametric object tree) and reads every result object of the document into one part:
// PartDesign bodies, and objects of the Part and Draft workbenches (partwb.ts). What has no equivalent becomes a warning (never a throw) and a
// step that its stored shape stands in for (verify.ts). Coordinates are kept as FreeCAD has them (no Y-up rotation). See docs/fcstd.md.
import { zipFile, zipEntries, zipRead } from './zip';
import { brepFaces, type BrepFace } from './brep';
import { makeCtx, type Ctx } from './ctx';
import type { Stand } from './attach';
import { type Obj, type Pl, type V3, IDENT, dirBy, isIdentity, labelOf, invPl, parseObjects, pLink, pLinks, placement, ptBy, shapeFile } from './fcdoc';
import { outlineOf } from './outline';
import { pickedSketch } from './spine';
import { sketchTools, type SketchOut } from './fcsketch';
import { baseName, partTools } from './partwb';
import { placesOf } from './places';
import { type BodyPlan, sealBodies } from './plan';
import { type ResultObject, lastOnes, resultObjects } from './results';
export type { Obj } from './fcdoc';

export interface FcWarning { object: string; code: string; message: string; /** our feature it is about */ feature?: string }
/** A FreeCAD parameter the import keeps editable: `path` is `Object.Property` (or `Sheet.alias`), `set` writes a new value (FreeCAD units: mm, degrees) into the imported part. */
export interface FcParam { path: string; set(part: FcImport['part'], value: number): void }
export interface FaceFrame { o: number[]; x: number[]; y: number[]; z: number[] }
/** A feature that needs kernel faces: the faces are described by their outward normal and a point in them, as FreeCAD's stored shape has them. */
export interface FaceRequest {
  /** our id of the feature that gets the ids (and is removed when they are not found, unless `optional`) */
  feature: string;
  fc: string;
  /** the first feature of the FreeCAD step: the faces are looked up in the body just before it */
  before: string;
  names: string[];
  faces: Array<{ normal: [number, number, number]; at: [number, number, number] }>;
  /** false: it cannot be used after all */
  apply(part: FcImport['part'], ids: string[], frames?: Array<FaceFrame | undefined>): boolean | void;
  /** also ask for the frame (origin and axes) of a sketch plane on each face */
  needFrame?: boolean;
  /** the feature stays as it is when the faces are not found (the reason is said, `fixedPlane`) */
  optional?: boolean;
  /** a sketch that is to follow the face of an object (see attach.ts) */
  stand?: Stand;
}
export interface FcStep {
  fc: string; type: string; features: string[]; shape?: string;
  /** the body the step builds (a label of `plan`), and where its stored shape stands in the part (3 x 4 rows) */
  body?: string; place?: number[];
  /** the step adds to or cuts from a body directly: its own shape is not a stage of that body */
  tool?: boolean;
  /** why the stored shape stands in for it */
  held?: string;
  /** the file has no history for it: the stored shape is all there is */
  given?: boolean;
  /** a step without features of its own (a cut whose tools were cut from the body directly): the steps that do its work */
  from?: FcStep[];
}
export interface FcImport {
  name: string;
  part: { format: 'ck-part'; version: number; name: string; features: Array<Record<string, unknown>>; seq: number } & Record<string, unknown>;
  warnings: FcWarning[];
  /** One entry per mapped FreeCAD feature, in order: which of our feature ids it produced and its cached shape file. */
  steps: FcStep[];
  /** FreeCAD features that could not be mapped (their names, in order). */
  skipped: string[];
  /** Fillet / chamfer features waiting for their edges: the edge points (from the cached BRep) to be resolved by the kernel, see resolveEdges. */
  edgeRequests: Array<{ feature: string; fc: string; names: string[]; points: Array<[number, number, number]>; /** the stored shape the names belong to, and its place */ shape?: string; place?: number[]; /** a radius for each edge */ radii?: number[] }>;
  /** Features waiting for faces of the body before them (Thickness, Draft, up to face, sketches on faces): see resolveFaces. */
  faceRequests?: FaceRequest[];
  /** Names of all PartDesign bodies in the file. */
  bodies: string[];
  /** The bodies of the part (see plan.ts). */
  plan?: BodyPlan;
  /** Editable FreeCAD parameters of what was imported (see FcParam). */
  params?: FcParam[];
  /** FreeCAD object type counts, for reports. */
  objectTypes: Record<string, number>;
  /** Cached final shape of the Body Tip (view-only fallback needs a BRep reader). */
  finalShape?: string;
}

export interface ImportOptions {
  /** import only this Body, in its own coordinates */
  body?: string;
  /** import only this object */
  object?: string;
  /** text of the stored shapes by name */
  brp?: (file: string) => string | undefined;
  /** bytes of the other members (edge lists, point lists) */
  bin?: (file: string) => Uint8Array | undefined;
  /** the file is there without a byte in it: FreeCAD had no shape to store */
  empty?: (file: string) => boolean;
  /** GuiDocument.xml: what was visible */
  gui?: string;
  /** the results, when they are known already (`resultObjects`) */
  results?: ResultObject[];
}

export function importFcDocument(xml: string, name = 'FreeCAD part', opts: ImportOptions = {}): FcImport {
  const warnings: FcWarning[] = [], steps: FcStep[] = [], skipped: string[] = [], edgeRequests: FcImport['edgeRequests'] = [], objectTypes: Record<string, number> = {};
  let ctx: (ReturnType<typeof makeCtx> & Ctx) | undefined;
  const names = new Map<string, string>();
  const shown = new Map<string, string>();
  const finish = (): FcImport => {
    const vars = ctx?.P.variables ?? [], plan: BodyPlan = { bodyOf: ctx?.bodyOf ?? new Map(), beside: ctx?.beside ?? new Map(), names, face: new Map(), more: new Map(), shown, other: ctx?.other ?? new Map() }, features = ctx?.features ?? [];
    sealBodies(plan, features);
    return {
      name, part: { format: 'ck-part', version: 1, name, features, seq: ctx?.seq ?? 1, ...(names.size > 1 ? { bodyRules: 2 } : {}), ...(vars.length ? { variables: vars.map((v) => ({ name: v.name, expr: v.expr })) } : {}) },
      warnings, steps, objectTypes, bodies: [], skipped, edgeRequests, faceRequests: ctx?.faceRequests ?? [], params: ctx?.params ?? [], plan,
    };
  };
  const warn = (object: string, code: string, message: string) => { warnings.push({ object, code, message }); };
  let doc: Document;
  try { doc = new DOMParser().parseFromString(xml, 'text/xml'); } catch (e) { warn('Document', 'parse', (e as Error).message); return finish(); }
  if (doc.querySelector('parsererror')) { warn('Document', 'parse', 'Document.xml is not valid XML'); return finish(); }

  const objs = parseObjects(doc);
  for (const o of objs.values()) objectTypes[o.type] = (objectTypes[o.type] ?? 0) + 1;
  /** The faces named `Face<n>` of the stored shape of object `obj`, as planes with outward normals; null (with a warning) when one is not a plane or the shape is not available. */
  function planarFaces(fname: string, obj: string, subs: string[]): Array<{ normal: V3; at: V3; name: string; rim: V3[] }> | null {
    const file = objs.get(obj) ? shapeFile(objs.get(obj)!) : undefined, text = file && opts.brp ? opts.brp(file) : undefined;
    if (!text) { warn(fname, 'faceReferences', `${subs.join(', ')} of ${obj} need its stored shape (${file ?? 'no shape file'})`); return null; }
    let all: BrepFace[] = [];
    try { all = brepFaces(text); } catch { warn(fname, 'faceReferences', `the stored shape of ${obj} cannot be read`); return null; }
    const out: Array<{ normal: V3; at: V3; name: string; rim: V3[] }> = [];
    for (const n of subs) {
      const f: BrepFace | undefined = all[Number(n.slice(4)) - 1];
      if (!f) { warn(fname, 'faceReferences', `${n} is out of range in ${file}`); return null; }
      if (f.surface !== 'plane' || !f.normal) { warn(fname, 'faceReferences', `${n} of ${obj} is a ${f.surface} face; only planar faces are mapped`); return null; }
      out.push({ normal: dirBy(ctx!.M, f.normal), at: ptBy(ctx!.M, f.at), name: n, rim: (f.rim ?? []).map((p) => ptBy(ctx!.M, p)) });
    }
    return out;
  }
  ctx = Object.assign(makeCtx(objs, warnings, opts), { planarFaces });
  const sketches = sketchTools(ctx), places = placesOf(ctx), made = new Map<string, string[]>();
  const profile = (who: string, o: Obj | undefined, sub: string): SketchOut | null => {
    if (!o) { warn(who, 'noProfile', 'no sketch profile'); return null; }
    if (o.type === 'Sketcher::SketchObject') return pickedSketch(ctx!, sketches, who, o, sub);
    return outlineOf(ctx!, sketches, who, o, sub);
  };
  const taken = new Set<string>();
  const label = (want: string) => { let n = want, k = 2; while (taken.has(n)) n = `${want} ${k++}`; taken.add(n); const l = `B${names.size + 1}`; names.set(l, n); return l; };
  const tools = partTools({ ctx, sketches, places, edgeRequests, steps, skipped, made, profile, label });

  const bodies = Array.from(objs.values()).filter((o) => o.type === 'PartDesign::Body');
  // files of 0.14 to 0.16: a Body without a list of its features; they are found from its Tip
  const inOldBody = new Set<string>();
  for (const b of bodies) if (!pLinks(b, 'Group').length) for (let n = pLink(b, 'Tip'); objs.has(n) && !inOldBody.has(n); n = baseName(objs, objs.get(n)!)) inOldBody.add(n);
  const wanted: Array<{ o: Obj; M: Pl }> = [];
  if (opts.object || opts.body) {
    const o = objs.get((opts.object ?? opts.body)!);
    if (!o) { warn((opts.object ?? opts.body)!, 'noObject', `no object ${opts.object ?? opts.body} in the file`); return finish(); }
    wanted.push({ o, M: opts.body && !isIdentity(placement(o)) ? invPl(placement(o)) : IDENT });
  } else {
    const solid = (f: string) => { const t = opts.brp?.(f); return t === undefined ? !opts.empty?.(f) : /\nSo\s/.test(t); };
    for (const r of opts.results ?? lastOnes(resultObjects(xml, opts.gui, solid))) if (!inOldBody.has(r.object)) wanted.push({ o: objs.get(r.object)!, M: r.place ? fromRows(r.place) : IDENT });
    // a document without stored shapes: its Bodies
    if (!wanted.length) for (const o of bodies) wanted.push({ o, M: IDENT });
  }
  if (!wanted.length) {
    const kinds = Object.keys(objectTypes).filter((t) => !t.startsWith('App::')).slice(0, 6).join(', ');
    warn('Document', 'noBody', `the file holds no solid (objects: ${kinds || 'none'}); nothing to import as a feature tree`);
    return finish();
  }
  for (const { o, M } of wanted) {
    ctx.M = M; ctx.B = label(labelOf(o)); shown.set(o.name, ctx.B);
    const st = steps.length;
    tools.make(o, 'new');
    if (steps.length === st && /\nSo\s/.test(opts.brp?.(shapeFile(o) ?? '') ?? '\nSo ')) warn(o.name, 'noFeatures', 'no feature of it could be mapped');
  }
  for (const fz of ctx.finalizers) fz();
  // an expression the import did not use is said, the number FreeCAD computed for it stays
  for (const n of new Set([...steps.filter((s) => !s.held).map((s) => s.fc), ...sketches.names()])) {
    const ob = objs.get(n);
    if (ob) for (const path of ctx.P.exprPaths(ob)) if (!ctx.usedExpr.has(`${n}.${path}`)) warn(n, 'expressions', `${path} is bound by an expression that is not imported; the number FreeCAD computed is kept`);
  }
  for (const v of ctx.P.variables) ctx.params.push({ path: v.path, set: (part, val) => ctx!.setVar(part, v.name, val) });
  const res = finish(), last = wanted[wanted.length - 1].o, tip = objs.get(pLink(last, 'Tip'));
  res.bodies = bodies.map((b) => b.name);
  if (wanted.length === 1) res.finalShape = (tip && shapeFile(tip)) ?? shapeFile(last);
  return res;
}
const fromRows = (m: number[]): Pl => ({ p: [m[3], m[7], m[11]], m: [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]] });

/** Read an FCStd (zip) and map it. */
export async function importFcstd(bytes: Uint8Array, name = 'FreeCAD part', opts: { body?: string; object?: string } = {}): Promise<FcImport> {
  let xml: Uint8Array | null = null;
  try { xml = await zipFile(bytes, 'Document.xml'); } catch (e) {
    return { name, part: { format: 'ck-part', version: 1, name, features: [], seq: 1 }, warnings: [{ object: 'file', code: 'zip', message: (e as Error).message }], steps: [], objectTypes: {}, bodies: [], skipped: [], edgeRequests: [] };
  }
  if (!xml) return { name, part: { format: 'ck-part', version: 1, name, features: [], seq: 1 }, warnings: [{ object: 'file', code: 'noDocument', message: 'no Document.xml in the archive' }], steps: [], objectTypes: {}, bodies: [], skipped: [], edgeRequests: [] };
  // cached BRep files (up to 4 MB each) for fillet / chamfer edge lookup
  const brp = new Map<string, string>(), bin = new Map<string, Uint8Array>();
  let gui: string | undefined;
  try {
    for (const e of zipEntries(bytes)) {
      if (e.name === 'GuiDocument.xml') gui = new TextDecoder().decode(await zipRead(bytes, e));
      else if (/\.brp$/i.test(e.name)) { if (e.size <= 4e6) brp.set(e.name, new TextDecoder().decode(await zipRead(bytes, e))); }
      else if (e.size <= 1e6 && !/[/.]/.test(e.name)) bin.set(e.name, await zipRead(bytes, e)); // lists of edges, points ... are members without an extension
    }
  } catch { /* the document still imports */ }
  return importFcDocument(new TextDecoder().decode(xml), name, { ...opts, gui, brp: (f) => brp.get(f), bin: (f) => bin.get(f), empty: (f) => brp.get(f) === '' });
}

/** Resolves points on the current body to kernel edge references ({faces, at}); null for a point that matches no edge. */
export type EdgeResolver = (partBefore: FcImport['part'], points: Array<[number, number, number]>) => Promise<Array<Record<string, unknown> | null>>;
/** Resolves planar faces of the body before a feature (outward normal and a point in the face) to the kernel's face ids; null for one that is not found. */
export type FaceResolver = (partBefore: FcImport['part'], faces: Array<{ normal: [number, number, number]; at: [number, number, number] }>, opts?: { frames?: boolean }) => Promise<Array<{ id: string; frame?: FaceFrame } | null>>;

/** Take a FreeCAD step out of the part again (its features, its entry in `steps`) and say why. */
function dropStep(imp: FcImport, fc: string, fallbackId: string, code: string, message: string) {
  const st = imp.steps.findIndex((x) => x.fc === fc);
  const ids = new Set(st >= 0 ? imp.steps[st].features : [fallbackId]);
  imp.part.features = imp.part.features.filter((f) => !ids.has(f.id as string));
  if (st >= 0) imp.steps.splice(st, 1);
  imp.skipped.push(fc);
  imp.warnings.push({ object: fc, code, message });
}

/**
 * Fill in the references that need the kernel: the edges of fillets / chamfers and the faces of Thickness, Draft and up-to-face
 * extrusions, in feature order (each is looked up in the body of the features before it). A feature whose references do not
 * resolve is removed again and reported, so the tree stays regenerable. Without a resolver those features are removed too.
 */
export async function resolveReferences(imp: FcImport, resolvers: { edges?: EdgeResolver; faces?: FaceResolver } = {}): Promise<FcImport> {
  type Item = { at: number; run: () => Promise<void> };
  const items: Item[] = [];
  const idx = (id: string) => imp.part.features.findIndex((f) => f.id === id);
  for (const rq of imp.edgeRequests) {
    items.push({ at: idx(rq.feature), run: async () => {
      const at = idx(rq.feature);
      if (at < 0) return;
      const refs = resolvers.edges ? await resolvers.edges({ ...imp.part, features: imp.part.features.slice(0, at) }, rq.points).catch(() => null) : null;
      if (refs && refs.every(Boolean)) { (imp.part.features[at] as { edges: unknown }).edges = refs; return; }
      dropStep(imp, rq.fc, rq.feature, 'edgeReferences', resolvers.edges ? `could not find ${rq.names.join(', ')} on the rebuilt body; feature left out` : 'edge lookup needs the kernel; feature left out');
    } });
  }
  for (const rq of imp.faceRequests ?? []) {
    items.push({ at: idx(rq.before), run: async () => {
      const at = idx(rq.before);
      if (at < 0) return;
      const hits = resolvers.faces ? await resolvers.faces({ ...imp.part, features: imp.part.features.slice(0, at) }, rq.faces, { frames: !!rq.needFrame }).catch(() => null) : null;
      if (hits && hits.every((h) => h && (!rq.needFrame || h.frame)) && rq.apply(imp.part, hits.map((h) => h!.id), hits.map((h) => h!.frame)) !== false) return;
      const msg = resolvers.faces ? `could not find ${rq.names.join(', ')} on the rebuilt body` : 'face lookup needs the kernel';
      if (rq.optional) { imp.warnings.push({ object: rq.fc, code: 'faceReferences', message: `${msg}; the feature keeps its fixed placement` }); return; }
      dropStep(imp, rq.fc, rq.feature, 'faceReferences', `${msg}; feature left out`);
    } });
  }
  items.sort((a, b) => a.at - b.at);
  for (const it of items) await it.run();
  imp.edgeRequests = [];
  imp.faceRequests = [];
  return imp;
}

/** Edges only (see resolveReferences). */
export const resolveEdges = (imp: FcImport, resolver?: EdgeResolver): Promise<FcImport> => resolveReferences(imp, { edges: resolver });
