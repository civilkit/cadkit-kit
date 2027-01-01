// A FreeCAD file as a part, with what a person may rely on: the full history, the history up to a step with the rest as an exact solid, or
// the exact solid. Every step was compared with its own stored shape (verify.ts; the stored one stands in for a step that differs); the history is
// only shown after the finished part was compared once more with the shapes the document stores for its results. The way of showing it is that of the
// SolidWorks import (apps/cad/src/files/sldprtImport.ts).
import { brpText, holdsSolid } from './brpText';
import { importFcDocument, type FcImport, type FcParam, type FcStep, type FcWarning } from './import';
import { sizesOf, type FcSize } from './sizes';
import { labelOf, parseObjects } from './fcdoc';
import { behind } from './behind';
import { blindStep } from './blind';
import { backM, resultObjects, shapePlace, type ResultObject } from './results';
import { isWhy, startClock, stopClock, StoredShapes, undrawn, type FcKernel } from './stored';
import { verifySteps } from './verify';
import { type ZipEntry, zipEntries, zipRead } from './zip';

export type FcKind =
  /** every step was rebuilt and the part is the stored solid; `imported` and `drawn` count the parts of it that have no history in the file. When
   *  there are only those, `reason` is DRAWN_ONLY and nobody may call it a history */
  | 'full'
  /** some steps were rebuilt, the rest is held as an exact solid; the part is the stored solid */
  | 'partial'
  /** the stored solid without its history */
  | 'solid'
  /** no exact solid could be made; `part` holds what there is, if anything */
  | 'none';
export interface FcResultStep { fc: string; /** its name in FreeCAD */ label: string; type: string; /** `held`: its stored shape stands in; `left`: not in the part (part of the exact solid) */ state: 'rebuilt' | 'held' | 'left'; why?: string; /** a solid without a history in the file: held, and nothing is missing */ imported?: true; /** drawn from its stored shape, not from a history */ drawn?: true }
export interface FcResult {
  kind: FcKind;
  part: FcImport['part'];
  /** partial: the last step that was rebuilt; missing when steps after the first one that is held were rebuilt too (another body, for one) */
  upTo?: string;
  /** why it is not the full history (or not a solid), in plain words */
  reason?: string;
  steps: FcResultStep[];
  /** `none`, but `part` holds a solid: it could not be shown to be the stored one, and whoever shows it must say so */
  unchecked?: boolean;
  /** how many parts are solids without a history in the file (imported or simplified ones), held as they are */
  imported: number;
  /** how many parts were drawn from their stored shape (the program that made them is not in the file): sizes to change, but no history */
  drawn: number;
  /** the sketches of the history that stay where they are when a size of the body they stand on changes, each with the reason */
  notFollowing: Array<{ sketch: string; label: string; why: string }>;
  /** the results of the document that the part holds */
  objects: Array<{ object: string; label: string }>;
  params: FcParam[];
  /** the numbers that can be changed, with name, value and unit */
  sizes: FcSize[];
  warnings: FcWarning[];
  imp: FcImport;
}

const blank = (name: string): FcImport['part'] => ({ format: 'ck-part', version: 1, name, features: [], seq: 1 });
const noImport = (name: string, warnings: FcWarning[] = []): FcImport => ({ name, part: blank(name), warnings, steps: [], skipped: [], edgeRequests: [], bodies: [], objectTypes: {} });
/** Why a stored shape stands in for the step; an object that has no history in the file (`given`) is as complete as it can be. */
const heldOf = (s: FcStep): string | undefined => ((s as FcStep & { given?: boolean }).given ? undefined : s.held);
/** The reason of an exact solid that is all there is. */
export const NO_HISTORY = 'the file has no history for it';
/** The reason of a part whose solids were all drawn from their shape (or are imported ones beside such). */
export const DRAWN_ONLY = 'the file has no history for it; its sizes can be changed';
/** Steps that only put solids side by side: when all of those are imported ones, there is no history. */
const groups = (s: { type: string }) => /^(Part::Compound2?|App::\w+)$/.test(s.type);
const isGiven = (s: FcStep) => !!(s as FcStep & { given?: boolean }).given;
/** A step that only shows other objects again (a copy, a link, a script object around them): the steps it shows. */
const shows = (s: FcStep): FcStep[] => (/(Python|^App::Link|::FeatureBase)$/.test(s.type) && !s.held ? s.from ?? [] : []);
/** A solid without a history in the file, or a copy of one. */
const isImported = (s: FcStep): boolean => (isGiven(s) ? !!s.held : shows(s).length > 0 && shows(s).every((x) => isImported(x) || groups(x)));

/** Is there a step that was rebuilt from the file's own history, not drawn from a shape? */
export const hasHistory = (steps: readonly FcResultStep[]): boolean => steps.some((s) => s.state === 'rebuilt' && !s.drawn && !groups(s));

/** A step that makes nothing but exact solids: a copy or an image of an object that is held as its stored shape. */
export const REPEATED = 'it repeats an object that is held as its stored shape';
export const repeatsHeld = (features: ReadonlyArray<{ id?: unknown; type?: unknown }>, s: Pick<FcStep, 'features' | 'held' | 'from'>): boolean => {
  const own = features.filter((f) => s.features.includes(f.id as string));
  return !s.held && (own.length ? own.every((f) => f.type === 'importStep') : !!s.from?.length && s.from.every((x) => x.held || isGiven(x))); // (a copy without features of its own is made with what it shows)
};

const faces = (n: number) => (Number.isFinite(n) ? `${n} face${n === 1 ? '' : 's'}` : 'faces');

/** A step that was drawn from its stored shape, and is in the part like that. */
function isDrawn(imp: FcImport): (s: FcStep) => boolean {
  const by = new Set(imp.warnings.filter((w) => w.code === 'drawnFromShape').map((w) => w.object));
  const is = (s: FcStep): boolean => (by.has(s.fc) && s.type !== 'combine' && !s.held) || (shows(s).length > 0 && shows(s).every((x) => is(x) || groups(x)));
  return is;
}

/** How many of these steps are parts: what a copy shows is made with it and is not one more. */
const parts = (imp: FcImport, is: (s: FcStep) => boolean): number => { const inner = new Set(imp.steps.flatMap(shows)); return imp.steps.filter((s) => is(s) && !inner.has(s)).length; };
/** The lengths of the solids that were drawn as an extruded outline: FreeCAD has no name for them. (The rest of their sizes is in the sketches.) */
function drawnSizes(imp: FcImport, label: (fc: string) => string): FcSize[] {
  const by = new Set(imp.warnings.filter((w) => w.code === 'drawnFromShape').map((w) => w.object)), find = (part: FcImport['part'], id: string) => part.features.find((f) => f.id === id);
  return imp.steps.filter((s) => by.has(s.fc) && !s.held).flatMap((s) => {
    const ids = s.features.filter((id) => { const f = find(imp.part, id); return f?.type === 'extrude' && typeof f.depth === 'number'; });
    return ids.map((id, i): FcSize => ({ path: `${s.fc}.drawn.${id}`, object: s.fc, label: label(s.fc), name: ids.length > 1 ? `Length ${i + 1}` : 'Length', value: Math.round((find(imp.part, id)!.depth as number) * 1e9) / 1e9, unit: 'mm',
      set: (part, v) => { const f = find(part, id); if (f) f.depth = v; } }));
  });
}

/** Two objects may have the same label; bodies need names of their own. */
function namesOf(res: ResultObject[]): string[] {
  const seen = new Set<string>();
  return res.map((r) => { let n = r.label.trim() || r.object; for (let i = 2; seen.has(n); i++) n = `${r.label} (${i})`; seen.add(n); return n; });
}

/** Every result of the document as an exact solid of its own; `missing` names the ones that could not be made. */
export async function storedOnly(shapes: StoredShapes, res: ResultObject[], name: string): Promise<{ part: FcImport['part']; made: ResultObject[]; missing: Array<{ label: string; why: string }> }> {
  const part = blank(name), made: ResultObject[] = [], missing: Array<{ label: string; why: string }> = [], names = namesOf(res);
  for (const [i, r] of res.entries()) {
    const f = await shapes.feature(part, r.shape, { id: `F${part.seq}`, name: names[i], body: names[i], place: shapePlace(r) });
    if (isWhy(f)) { missing.push({ label: names[i], why: f.why }); continue; }
    part.features.push(f.feature); part.seq++; made.push(r);
  }
  return { part, made, missing };
}

export interface OpenOptions {
  /** leave the history out, for this reason: only the exact solid is made (a file whose history takes too long) */
  noHistory?: string;
  /** set by the import itself: steps that must be their stored shapes, with why, and the shapes read so far */
  again?: { hold: Map<string, string>; shapes: StoredShapes; /** results whose stored solid cannot be read: the others are opened without them */ without?: Set<string> };
  /** the time the history may take to be rebuilt and checked, in ms; the steps that are left then are held, with this as the reason */
  timeMs?: number;
  /** what is being done, for a progress line */
  onStage?: (stage: 'reading' | 'history' | 'checking' | 'solid') => void;
}

/** Long enough that only a history of no use to anybody comes to it, also on a busy machine. */
const TIME = 120000;
const busy = new WeakMap<object, Promise<unknown>>();
/** Open a file. One after the other on the same kernel: the checks use scratch bodies there, and two files at once would write over each other's. */
export function openFcstd(k: FcKernel, bytes: Uint8Array, name = 'FreeCAD part', opts: OpenOptions = {}): Promise<FcResult> {
  const job = () => openNow(k, bytes, name, opts), p = (busy.get(k) ?? Promise.resolve()).then(job, job);
  busy.set(k, p);
  return p;
}
async function openNow(k: FcKernel, bytes: Uint8Array, name: string, opts: OpenOptions): Promise<FcResult> {
  const stage = (s: Parameters<NonNullable<OpenOptions['onStage']>>[0]) => { try { opts.onStage?.(s); } catch { /* a display problem must not stop the import */ } };
  const withHistory = (kind: FcKind) => kind === 'full' || kind === 'partial', labels = new Map<string, string>();
  let xml = '', gui = '';
  const stuck = (part: FcImport['part'], imp: FcImport) => {
    const here = new Set(part.features.map((f) => f.id)), list = new Map(imp.warnings.filter((w) => w.code === 'fixedPlane' && here.has(w.feature)).map((w) => [w.object, w.message.replace(/^.*? below it: /, '')]));
    return [...list].map(([sketch, why]) => ({ sketch, label: labels.get(sketch) ?? sketch, why }));
  };
  const end = (kind: FcKind, part: FcImport['part'], imp: FcImport, res: ResultObject[], x: Partial<FcResult> = {}): FcResult => ({
    kind, part, imp, imported: parts(imp, isImported), drawn: withHistory(kind) ? parts(imp, isDrawn(imp)) : 0, notFollowing: withHistory(kind) ? stuck(part, imp) : [], steps: [], params: withHistory(kind) ? imp.params ?? [] : [], sizes: withHistory(kind) ? [...sizesOf(xml, imp), ...drawnSizes(imp, label)] : [], warnings: imp.warnings, objects: res.map((r) => ({ object: r.object, label: r.label })), ...x,
  });
  stage('reading');
  const empty = new Set<string>(), files = new Map<string, string>(), lists = new Map<string, Uint8Array>();
  try {
    const read = async (e: ZipEntry) => {
      if (e.name === 'Document.xml') xml = new TextDecoder().decode(await zipRead(bytes, e));
      else if (e.name === 'GuiDocument.xml') gui = new TextDecoder().decode(await zipRead(bytes, e));
      else if (/\.(brp|bin)$/i.test(e.name) && e.size > 0) { const raw = await zipRead(bytes, e); try { files.set(e.name, brpText(raw)); } catch { /* not a shape, or one that cannot be read: said when it is needed */ } }
      else if (/\.brp$/i.test(e.name)) empty.add(e.name);
      else if (e.size <= 1e6 && !/[/.]/.test(e.name)) lists.set(e.name, await zipRead(bytes, e)); // lists of edges and points are members without an extension
    };
    // a document can have more than a thousand members: some at a time
    const all = zipEntries(bytes);
    for (let i = 0; i < all.length; i += 32) await Promise.all(all.slice(i, i + 32).map(read));
  } catch (e) { return end('none', blank(name), noImport(name, [{ object: 'file', code: 'zip', message: (e as Error).message }]), [], { reason: `the file cannot be read (${(e as Error).message})` }); }
  if (!xml) return end('none', blank(name), noImport(name, [{ object: 'file', code: 'noDocument', message: 'no Document.xml in the archive' }]), [], { reason: 'it is not a FreeCAD document' });

  const shapes = opts.again?.shapes ?? new StoredShapes(k, (f) => files.get(f)), hold = opts.again?.hold ?? new Map<string, string>();
  const seen = resultObjects(xml, gui, (f) => holdsSolid(files.get(f) ?? '')), at = (r: ResultObject) => ({ file: r.shape, place: shapePlace(r) }), covered = new Set<string>();
  for (const r of seen) for (const n of r.madeFrom ?? []) if (!covered.has(n) && await shapes.contains(at(r), at(seen.find((x) => x.object === n)!))) covered.add(n);
  const res = seen.filter((r) => !covered.has(r.object) && !opts.again?.without?.has(r.object));

  let objs: ReturnType<typeof parseObjects> = new Map();
  try { objs = parseObjects(new DOMParser().parseFromString(xml, 'text/xml')); for (const o of objs.values()) labels.set(o.name, labelOf(o)); } catch { /* the import says what is wrong with the document */ }
  const label = (fc: string) => labels.get(fc) ?? fc;

  // the history
  let imp: FcImport;
  if (opts.noHistory && res.length) imp = noImport(name, [{ object: 'file', code: 'noHistory', message: opts.noHistory }]);
  else {
    stage('history');
    try {
      imp = importFcDocument(xml, name, { brp: (f) => files.get(f), bin: (f) => lists.get(f), empty: (f) => empty.has(f), gui, results: res });
      for (const s of imp.steps) if (hold.has(s.fc) && !s.held) { s.held = hold.get(s.fc); imp.warnings.push({ object: s.fc, code: 'stepDiffers', message: `${s.fc}: ${s.held}; its stored shape is used instead` }); }
      if (res.length) stage('checking');
      startClock(k, opts.timeMs ?? TIME);
      imp = await verifySteps(k, shapes, imp, res.map((r) => ({ object: r.object, file: r.shape, place: shapePlace(r) })));
    } catch (e) { imp = noImport(name, [{ object: 'file', code: 'import', message: `the history could not be read (${(e as Error).message})` }]); } finally { stopClock(k); }
  }
  if (imp.steps.length || imp.skipped.length) {
    // nothing is passed over without a word: what lies behind a step that is not rebuilt has its reason from there
    const drawnOnes = imp.warnings.filter((w) => w.code === 'drawnFromShape').map((w) => w.object), stops = new Set([...imp.steps.filter((s) => s.held || isGiven(s)).map((s) => s.fc), ...imp.skipped, ...drawnOnes]);
    for (const [object, stop] of behind(objs, res.map((r) => r.object), new Set([...imp.steps.map((s) => s.fc), ...imp.skipped, ...imp.warnings.map((w) => w.object)]), stops))
      imp.warnings.push({ object, code: 'behind', message: stop ? `it goes into ${label(stop)}, which is not rebuilt from what it is made of` : 'no step that was read uses it' });
  }
  const failed = (fc: string) => imp.warnings.find((w) => w.object === fc)?.message ?? 'it could not be rebuilt';
  const made = imp.steps.filter((s) => !s.held && !isGiven(s) && !isImported(s)), rebuilt = made.every(groups) ? [] : made, held = imp.steps.filter((s) => heldOf(s));
  const upTo = (): string | undefined => { const n = imp.steps.findIndex((s) => heldOf(s) || isGiven(s)), last = n > 0 ? imp.steps[n - 1] : n < 0 ? imp.steps.at(-1) : undefined; return last && rebuilt.at(-1) === last ? label(last.fc) : undefined; };
  const known = new Set(imp.steps.map((s) => s.fc)), left = [...new Set(imp.skipped)].filter((fc) => !known.has(fc));
  const drawn = isDrawn(imp);
  const stepList = (partial = false): FcResultStep[] => [
    ...imp.steps.map((s): FcResultStep => (partial && !groups(s) && !isGiven(s) && !isImported(s) && !drawn(s) && repeatsHeld(imp.part.features, s) ? { fc: s.fc, label: label(s.fc), type: s.type, state: 'held', why: REPEATED } : heldOf(s) || isGiven(s) || isImported(s) ? { fc: s.fc, label: label(s.fc), type: s.type, state: 'held', why: s.held, ...(isGiven(s) || isImported(s) ? { imported: true as const } : {}) } : { fc: s.fc, label: label(s.fc), type: s.type, state: 'rebuilt', ...(drawn(s) ? { drawn: true as const } : {}) })),
    ...left.map((fc): FcResultStep => ({ fc, label: label(fc), type: '', state: 'left', why: failed(fc) })),
  ];
  if (!res.length) {
    const reason = Object.keys(imp.objectTypes).some((t) => t.startsWith('Mesh::')) ? 'the file holds meshes, no solid' : 'the file stores no solid';
    return imp.part.features.length && rebuilt.length ? end('none', imp.part, imp, [], { unchecked: true, reason: `${reason}, so its history cannot be checked`, steps: stepList() }) : end('none', blank(name), imp, [], { reason });
  }

  const lost = held.find((x) => !/^it went into /.test(heldOf(x)!)) ?? held[0], reason = lost ? `${label(lost.fc)}: ${heldOf(lost)}` : imp.skipped.length ? `${label(imp.skipped[0])}: ${failed(imp.skipped[0])}` : undefined;
  let why = '';
  if (imp.part.features.length && rebuilt.length) {
    // the import puts the part where the document shows it; one object alone may be in its own coordinates
    const one = res.length === 1 ? res[0] : null;
    const frames: Array<Array<{ file: string; place?: number[] }>> = [res.map((r) => ({ file: r.shape, place: shapePlace(r) }))];
    if (one?.own) frames.push([{ file: one.shape, ...(one.inside ? {} : { place: backM(one.own) }) }]);
    for (const f of frames) {
      const c = await shapes.sameAll(imp.part, f);
      const blank = c.same ? await undrawn(k) : 0;
      if (blank) {
        why = `the rebuilt history has ${faces(blank)} that cannot be drawn`;
        const s = hold.size < 3 ? await blindStep(k, imp) : null;
        if (!s) break;
        return openNow(k, bytes, name, { ...opts, again: { ...opts.again, shapes, hold: new Map([...hold, [s.fc, 'a face of it cannot be drawn']]) } });
      }
      if (c.same) return reason ? end('partial', imp.part, imp, res, { steps: stepList(true), upTo: upTo(), reason }) : end('full', imp.part, imp, res, { steps: stepList(), ...(hasHistory(stepList()) || !imp.steps.some(drawn) ? {} : { reason: DRAWN_ONLY }) });
      why ||= c.diff;
      if (!c.got) break;
    }
    if (!/cannot be drawn$/.test(why)) why = `the rebuilt history is not the stored solid: ${why}`;
  } else why = reason ?? (imp.steps.length ? NO_HISTORY : imp.warnings[0]?.message ?? 'the file has no history');

  for (const s of why === NO_HISTORY ? imp.steps.filter((x) => groups(x) && !x.held) : []) if (!imp.warnings.some((w) => w.object === s.fc)) imp.warnings.push({ object: s.fc, code: 'group', message: 'it only puts solids side by side that have no history in the file' });
  stage('solid');
  // (an imported solid is in the part as it was; the groups of them are no steps)
  const s = await storedOnly(shapes, res, name), all = why === NO_HISTORY ? stepList().filter((x) => x.imported) : stepList().map(({ fc, label: l, type, why: w }): FcResultStep => ({ fc, label: l, type, state: 'left', why: w || `it is not in the part, which is the stored solid only (${why})` }));
  if (s.missing.length) {
    const out = end('none', s.part, imp, s.made, { steps: all, reason: `${s.missing.length === 1 && res.length === 1 ? 'its solid' : s.missing.map((x) => x.label).join(', ')} could not be read: ${s.missing[0].why}` });
    if (!s.made.length || !rebuilt.length || opts.again?.without) return out;
    // the others keep their history: each of them is still checked, and what is missing is named
    const r = await openNow(k, bytes, name, { ...opts, again: { shapes, hold, without: new Set(res.filter((x) => !s.made.includes(x)).map((x) => x.object)) } }), told = new Set(r.steps.map((x) => x.fc));
    return withHistory(r.kind) && hasHistory(r.steps) ? { ...r, kind: 'none', reason: out.reason, steps: [...r.steps, ...all.filter((x) => !told.has(x.fc))] } : out;
  }
  // the part as a person gets it, once more against the file: a solid that cannot be shown to be right is never called exact
  const c = await shapes.sameAll(s.part, res.map((r) => ({ file: r.shape, place: shapePlace(r) }))), blind = c.same ? await undrawn(k) : 0;
  if (!c.same || blind) return end('none', s.part, imp, res, { steps: all, unchecked: true, reason: `the solid could not be fully checked: ${c.same ? `${faces(blind)} of it cannot be drawn` : c.diff}` });
  return end('solid', s.part, imp, res, { steps: all, reason: why });
}
