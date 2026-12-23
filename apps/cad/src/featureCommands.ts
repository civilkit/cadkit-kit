// Feature-creation commands: fillet, chamfer, shell, hole, revolve and the two patterns. The functions that decide
// what a new feature contains are pure (they take the document, the selection and the body on screen), so they are
// tested against the real kernel without a DOM; `featureCommands` turns them into palette and ribbon commands.
import { defaultThickness } from './thinRules';
import type { Command } from '@kit/ui';
import type { EditOp } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { BODY } from '@kit/store';
import { defaultShellThickness } from './editorFixes';
import { t } from './i18n';
import { revolveEdit } from './revolveAxis';
export { axisLine } from './revolveAxis';
import { newHole, type HolePrefs } from './holeData';
import { cylindersOfFaces, sameSizeFaces } from './threadData';
import { chainSelection, rememberRoundPick } from './roundChain';
import { junctionEdgeKeys } from './junction';
import { edgeRefs, niceSize, type Box, type EdgeRef, type ViewEdge } from './edgeRefs';
export { edgeRefs, niceSize };
export type { Box, EdgeRef, ViewEdge };
import { rememberedChamfer, rememberedRadius, rememberedThickness } from './featureMemory';

type Feat = { id: string; type: string; [k: string]: unknown };


/** Reference fields that take several names; the editor keeps following the selection for these. */
export const LIST_PATHS = new Set(['edges', 'faces']);

const isEdgeName = (n: string): boolean => n.includes('|');


/** The selected edges as references, with the edges that continue them tangentially when `chain` is on (what the Fillet and Chamfer commands round). */
export function chainedEdgeRefs(selection: string[], edges: ViewEdge[], chain: boolean): EdgeRef[] {
  const seeds = edgeRefs(selection, edges);
  if (!chain || !seeds.length) return seeds;
  const all = edgeRefs(chainSelection(selection, edges).keys, edges);
  rememberRoundPick(seeds, all);
  return all;
}

/** The selected faces, by name. */
export const faceNames = (selection: string[]): string[] => selection.filter((n) => !isEdgeName(n) && n !== BODY && !n.startsWith('@body:') && !n.startsWith('v:') && !n.startsWith('mp:'));

/** The edges to round when faces are picked (SolidWorks "face fillet"): every edge two of the faces share. For exactly two faces that is their common edges
 *  (a ring split into arcs gives every arc); for more faces, all shared edges between selected pairs. */
export function faceEdgeRefs(faces: string[], edges: ViewEdge[]): EdgeRef[] {
  const picked = new Set(faces);
  const out: EdgeRef[] = [];
  const seen = new Set<string>();
  for (const e of edges) {
    if (!e.faces || e.faces.length !== 2 || !e.mid || e.faces[0] === e.faces[1]) continue;
    if (!picked.has(e.faces[0]) || !picked.has(e.faces[1])) continue;
    const id = e.key ?? e.faces.join('|') + '@' + e.mid.join(',');
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ faces: [...e.faces], at: [...e.mid] });
  }
  return out;
}

/** One selected face stands for its boundary edges (SolidWorks: pick a face, Fillet rounds all its edges); the tangent chain applies to them as to picked edges. */
export function faceBoundaryRefs(face: string, edges: ViewEdge[], chain: boolean): EdgeRef[] {
  const own = edges.filter((e) => e.faces?.length === 2 && e.faces[0] !== e.faces[1] && e.faces.includes(face) && e.mid);
  const keys = own.map((e) => e.key).filter((k): k is string => !!k);
  const refs = keys.length === own.length ? chainedEdgeRefs(keys, edges, chain) : [];
  return refs.length ? refs : own.map((e) => ({ faces: [...e.faces!], at: [...e.mid!] }));
}

/** What a fillet or chamfer rounds for this selection: the selected edges (edge mode), else the edges shared by the selected faces (two or more), else all edges of the one selected face. */
export function roundTargets(c: Ctx): { edges: EdgeRef[]; viaFaces: boolean } {
  const direct = c.mode === 'edge' || c.mode === 'vertex' ? chainedEdgeRefs(c.selection, c.edges, !!c.tangentChain) : [];
  if (direct.length) return { edges: direct, viaFaces: false };
  const faces = faceNames(c.selection);
  if (faces.length === 1) return { edges: faceBoundaryRefs(faces[0], c.edges, !!c.tangentChain), viaFaces: false };
  return faces.length >= 2 ? { edges: faceEdgeRefs(faces, c.edges), viaFaces: true } : { edges: [], viaFaces: false };
}

/** What a reference field takes from the current selection: the edge references, the face names, or the first name. Null when nothing fits. */
export function pickValue(path: string, selection: string[], edges: ViewEdge[], chain = false): unknown {
  if (path === 'edges') {
    // an open border edge of a surface body has one face; surface edits (fill, extend) take those, fillets take the two-face edges
    const r = chainedEdgeRefs(selection, edges, chain);
    const keys = new Set(edges.filter((e) => e.faces?.length === 1).map((e) => e.key));
    const faces = faceNames(selection);
    if (!r.length && faces.length >= 2) { const f = faceEdgeRefs(faces, edges); if (f.length) return f; }
    const border = selection.filter((k) => keys.has(k)).map((k) => edges.find((e) => e.key === k)!).filter((e) => e.mid).map((e) => ({ faces: [...e.faces!], at: [...e.mid!] }));
    const all = [...r, ...border];
    return all.length ? all : null;
  }
  if (path === 'sections') { const f = faceNames(selection); return f.length >= 2 ? f.slice(0, 2).map((id) => ({ kind: 'face', id })) : null; }   // a loft between two body faces: ends when the second face is picked
  if (path === 'faces') { const r = faceNames(selection); return r.length ? r : null; }
  if (path === 'face') return faceNames(selection)[0] ?? null;   // an offset curve's support face
  if (path === 'side1' || path === 'center' || path === 'side2') return faceNames(selection)[0] ?? null;   // a full round's faces
  // a plane, neutral-plane, or connector anchor field takes a face as a reference object (the kernel rejects a bare name)
  if (path === 'neutral' || path === 'plane' || path === 'to' || path === 'to2' || path === 'anchor') { const f = faceNames(selection)[0]; return f ? { kind: 'face', id: f } : null; }
  // a pattern direction or axis takes an edge (its two faces and a point on it) or a round face (its axis)
  if (path === 'axis' || path === 'dir' || path === 'dir2') {
    const e = edgeRefs(selection, edges)[0];
    if (e) return { kind: 'edge', faces: e.faces, at: e.at };
    const f = faceNames(selection)[0];
    return f ? { kind: 'face', id: f } : null;
  }
  if (path === 'endRef' || path === 'startRef') return objectRef(selection, edges, path === 'endRef');
  return selection[0] ?? null;
}

/** The To object / From object reference of a pick (extrude `endRef` / `startRef`): a face, a named body (an end only), or a
 *  corner named by the faces of the edges that end there (so it follows them; a point no edge ends at stays a fixed point). */
export function objectRef(selection: string[], edges: ViewEdge[], body: boolean): unknown {
  const n = selection[0];
  if (!n || isEdgeName(n) || n === BODY || n.startsWith('mp:')) return null;   // a point on a reference mesh is no kernel entity
  if (n.startsWith('@body:')) return body ? { kind: 'body', name: n.slice(6) } : null;
  if (n.startsWith('v:')) {
    const at = n.slice(2).split(',').map(Number);
    if (at.length !== 3 || at.some((v) => !Number.isFinite(v))) return null;
    const faces: string[] = [];
    const tol = 1e-6 * Math.max(1, ...at.map(Math.abs));
    const hit = (p?: number[]) => !!p && p.length === 3 && p.every((v, i) => Math.abs(v - at[i]) <= tol);
    for (const e of edges) {
      if (!e.pts?.length || !(hit(e.pts[0]) || hit(e.pts[e.pts.length - 1]))) continue;
      for (const f of e.faces ?? []) if (!faces.includes(f)) faces.push(f);
    }
    return faces.length ? { kind: 'vertex', faces: faces.sort(), at } : { kind: 'point', at };
  }
  return { kind: 'face', id: n };
}

export interface Ctx {
  doc: PartDoc | null;
  selection: string[];
  mode: string;
  box: Box | null;
  edges: ViewEdge[];
  /** Id of the feature highlighted in the tree, if any. */
  selectedId?: string | null;
  /** Every feature selected in the tree, in selection order (the Loft takes the sketches among them). */
  selectedIds?: string[];
  /** The type of the feature whose editor is open now (null when none). */
  editing?: string | null;
  /** The standard plane (front / top / right) chosen in the tree or the viewport, if any. */
  refPlane?: string | null;
  /** Fillet and chamfer also round the edges that continue the selected ones tangentially (the "Tangent chain" choice). */
  tangentChain?: boolean;
  /** The bodies on screen with the faces of each (read lazily: only Combine needs it). */
  bodyRows?(): Array<{ docName?: string; faces: string[] }>;
  /** The plane frame of a sketch as it stands on screen (origin and axes in the world), for the commands that read a sketch in 3D (SubD panel from sections). */
  sketchFrame?(id: string): { o: [number, number, number]; x: [number, number, number]; y: [number, number, number]; z: [number, number, number] } | null;
}

const feats = (doc: PartDoc | null): Feat[] => (doc?.features ?? []) as unknown as Feat[];

/** Fillet and chamfer take selected edges, one selected face (all its edges), or two or more selected faces (then the edges they share; if there are none the command says so). */
export const canFillet = (c: Ctx): boolean => !!c.doc && (roundTargets(c).edges.length > 0 || faceNames(c.selection).length >= 2);
/** Fillet, chamfer and shell only need a body: with nothing suitable selected their editor opens and the edges or faces are picked in it. */
export const canModify = (c: Ctx): boolean => !!c.doc && !!c.box;
export const modifyWhy = (c: Ctx): string | undefined => (canModify(c) ? undefined : t(c.doc ? 'why.needBody' : 'why.noDocument'));

/** A feature with nothing picked yet: kept suppressed, its editor open with the picker armed, until the first edges or faces are chosen. */
export const emptyDraft = (feature: Record<string, unknown>): EditOp[] => [{ op: 'add', feature: { ...feature, suppressed: true, draftNew: true } as never }];
export const canShell = (c: Ctx): boolean => !!c.doc && c.mode === 'face' && faceNames(c.selection).length > 0;

export const hasPointEntities = (f: { type: string; entities?: unknown }): boolean => f.type === 'sketch' && ((f.entities as Array<{ type: string }> | undefined) ?? []).some((e) => e.type === 'point');
const hasSolid = (c: Ctx): boolean => !!c.box;

/** A sketch of points made earlier: the selected one in the tree, else the last one no hole drills yet. */
export function pointSketch(c: Ctx): Feat | null {
  const all = feats(c.doc);
  const list = all.filter(hasPointEntities);
  const used = new Set(all.filter((f) => f.type === 'hole').map((f) => (f as { sketch?: unknown }).sketch));
  return list.find((f) => f.id === c.selectedId) ?? list.filter((f) => !used.has(f.id)).at(-1) ?? null;
}
/** A thread goes on each of the selected cylindrical faces (the wall of a hole, a shaft) of a body: judged from the circular edges the view has. */
export const canThread = (c: Ctx): boolean => !!c.doc && hasSolid(c) && c.mode === 'face' && cylindersOfFaces(faceNames(c.selection), c.edges) !== null;
/** "Select same size" needs one or more cylinder faces; it selects every cylinder of the same diameter and kind. */
export const canSelectSame = canThread;
/** Hole needs a body: with a face selected it sketches the centres there, with a point sketch it drills that, else it asks for a face. */
export const canHole = (c: Ctx): boolean => !!c.doc && hasSolid(c);

/** The sketch to revolve: the one selected in the tree, else the last sketch of the document. */
export function revolveSketch(c: Ctx): Feat | null {
  const sk = feats(c.doc).filter((f) => f.type === 'sketch');
  return sk.find((f) => f.id === c.selectedId) ?? sk[sk.length - 1] ?? null;
}
export const canRevolve = (c: Ctx): boolean => !!c.doc && revolveSketch(c) !== null;

/** The feature a pattern repeats: the one selected in the tree, else the last one that is not itself a sketch or pattern. */
export function patternSeed(c: Ctx): Feat | null {
  const list = feats(c.doc).filter((f) => !['sketch', 'sketch3d', 'lpattern', 'cpattern', 'curvepattern', 'plane', 'axis', 'connector'].includes(f.type));
  return list.find((f) => f.id === c.selectedId) ?? list[list.length - 1] ?? null;
}
export const canPattern = (c: Ctx): boolean => !!c.doc && patternSeed(c) !== null;

// ---- the edits (each is ONE edit) ----

export function filletOps(c: Ctx): EditOp[] | null {
  const { edges } = roundTargets(c);
  if (!edges.length) return null;
  return [{ op: 'add', feature: { type: 'fillet', radius: rememberedRadius(niceSize(c.box)), edges } }];
}
export function chamferOps(c: Ctx): EditOp[] | null {
  const { edges } = roundTargets(c);
  if (!edges.length) return null;
  return [{ op: 'add', feature: { type: 'chamfer', ...rememberedChamfer(niceSize(c.box)), edges } }];
}
export function shellOps(c: Ctx): EditOp[] | null {
  const faces = faceNames(c.selection);
  if (!faces.length) return null;
  return [{ op: 'add', feature: { type: 'shell', faces, thickness: rememberedThickness(defaultShellThickness(c.box)) } }];
}
/** A hole from a sketch of points. `flip` comes from the sketch's plane against the body (see Controller.extrudeFlip). The type, size and fit are the last ones used (default: simple M6 normal, through). */
export function holeOps(sketchId: string, flip: boolean, prefs?: HolePrefs): EditOp[] {
  return [{ op: 'add', feature: newHole(sketchId, flip, prefs) }];
}
/** A new full revolve of the sketch about its construction line, a profile edge on its vertical axis, or a vertical axis line it adds (see revolveAxis.ts). */
export function revolveOps(sketch: Feat): EditOp[] | null {
  return revolveEdit(sketch);
}
/** A world axis picked by the body's size: the longest (a row runs along it) or the shortest (a ring turns about it). */
function worldAxis(box: Box | null, which: 'longest' | 'shortest'): 'x' | 'y' | 'z' {
  if (!box) return which === 'longest' ? 'x' : 'z';
  const d = [0, 1, 2].map((i) => box.max[i] - box.min[i]);
  return (['x', 'y', 'z'] as const)[d.indexOf(which === 'longest' ? Math.max(...d) : Math.min(...d))];
}
export function linearPatternOps(seed: Feat, box: Box | null): EditOp[] {
  const axis = worldAxis(box, 'longest');
  const i = ['x', 'y', 'z'].indexOf(axis);
  const size = box ? box.max[i] - box.min[i] : 30;
  const spacing = Math.max(niceSize({ min: [0], max: [size] }, 0.2), 1);
  return [{ op: 'add', feature: { type: 'lpattern', seeds: [seed.id], dir: { kind: 'axis', axis }, spacing, count: 3 } }];
}
export function circularPatternOps(seed: Feat, box: Box | null): EditOp[] {
  return [{ op: 'add', feature: { type: 'cpattern', seeds: [seed.id], axis: { kind: 'axis', axis: worldAxis(box, 'shortest') }, count: 3, angle: 360, equal: true } }];
}

// ---- commands ----

export interface FeatureActions {
  context(): Ctx;
  /** Run the edit and open the Editor on the new feature. */
  create(ops: EditOp[]): void;
  /** Start a sketch on a face in the Point tool; when it is confirmed, add a hole from it. */
  holeOnFace(face: string): void;
  /** Nothing to drill yet: ask for the face (or plane) to place the hole centres on, then go on as holeOnFace. */
  holePickFace?(): void;
  /** The flip a hole from this sketch needs so it drills into the body. */
  holeFlip(sketchId: string): boolean;
  /** Add a thread on this cylindrical face (needs the thread tables, so it is async) and open the Thread editor. */
  addThread(faces: string[]): void;
  /** Replace the selection (the "Select same size" action). */
  select?(names: string[]): void;
  /** Switch to edge picking and select these edges ("Select junction edges"). */
  selectEdges?(keys: string[]): void;
  notify(text: string, level?: 'error' | 'warn' | 'info'): void;
}

export function featureCommands(a: FeatureActions): Command[] {
  const c = () => a.context();
  const run = (f: (c: Ctx) => EditOp[] | null) => () => { const ops = f(c()); if (ops) a.create(ops); };
  const cmd = (id: string, enabled: (c: Ctx) => boolean, go: () => void, why?: (c: Ctx) => string | undefined): Command => ({ id, label: t('cmd.' + id), tab: 'Home', group: 'Features', enabled: () => enabled(c()), why: () => (enabled(c()) ? undefined : why?.(c())), run: go });
  // two or more faces whose shared edges are none: the button stays enabled and says so
  const round = (f: (c: Ctx) => EditOp[] | null, blank: (c: Ctx) => Record<string, unknown>) => () => { const ops = f(c()); if (ops) a.create(ops); else if (roundTargets(c()).viaFaces) a.notify(t('app.round.noSharedEdge'), 'warn'); else a.create(emptyDraft(blank(c()))); };
  return [
    cmd('add-fillet', canModify, round(filletOps, (x) => ({ type: 'fillet', radius: rememberedRadius(niceSize(x.box)), edges: [] })), modifyWhy),
    cmd('add-chamfer', canModify, round(chamferOps, (x) => ({ type: 'chamfer', ...rememberedChamfer(niceSize(x.box)), edges: [] })), modifyWhy),
    cmd('add-shell', canModify, () => { const x = c(); a.create((canShell(x) ? shellOps(x) : null) ?? emptyDraft({ type: 'shell', faces: [], thickness: rememberedThickness(defaultShellThickness(x.box)) })); }, modifyWhy),
    cmd('add-hole', canHole, () => {
      const ctx = c();
      const face = ctx.mode === 'face' ? faceNames(ctx.selection) : [];
      if (face.length === 1) { a.holeOnFace(face[0]); return; }
      const sk = pointSketch(ctx);
      if (sk) a.create(holeOps(sk.id, a.holeFlip(sk.id)));
      else a.holePickFace?.();
    }, (x) => (x.doc ? t('need.add-hole') : t('why.noDocument'))),
    cmd('add-thread', canThread, () => { const f = faceNames(c().selection); if (f.length) a.addThread(f); }, (x) => (x.doc ? t('need.add-thread') : t('why.noDocument'))),
    cmd('select-same-size', canSelectSame, () => {
      const ctx = c();
      const all = faceNames(ctx.selection).flatMap((f) => sameSizeFaces(f, ctx.edges));
      a.select?.([...new Set(all)]);
    }, (x) => (x.doc ? t('need.select-same-size') : t('why.noDocument'))),
    cmd('select-junction', (x) => !!x.selectedId && junctionEdgeKeys(x.selectedId, x.edges).length > 0, () => { const x = c(); if (x.selectedId) a.selectEdges?.(junctionEdgeKeys(x.selectedId, x.edges)); }, (x) => (x.selectedId ? t('why.junction.none') : t('why.junction.pick'))),
    cmd('add-revolve', canRevolve, () => {
      const sk = revolveSketch(c());
      const ops = sk ? revolveOps(sk) : null;
      if (ops) a.create(ops); else a.notify(t('app.noAxis'), 'error');
    }, (x) => (x.doc ? t('need.add-revolve') : t('why.noDocument'))),
    cmd('add-thin-revolve', canRevolve, () => {
      const sk = revolveSketch(c());
      const ops = sk ? revolveOps(sk) : null;
      if (!ops || !sk) { a.notify(t('app.noAxis'), 'error'); return; }
      const thin = { thickness: defaultThickness(sk), side: 'inside', ends: 'flat', cornerStyle: 'mitre' };
      a.create(ops.map((o) => (o.op === 'add' ? { ...o, feature: { ...(o as { feature: object }).feature, thin } } : o)) as EditOp[]);
    }, (x) => (x.doc ? t('need.add-revolve') : t('why.noDocument'))),
    cmd('add-lpattern', canPattern, () => { const s = patternSeed(c()); if (s) a.create(linearPatternOps(s, c().box)); }, (x) => (x.doc ? t('need.add-pattern') : t('why.noDocument'))),
    cmd('add-cpattern', canPattern, () => { const s = patternSeed(c()); if (s) a.create(circularPatternOps(s, c().box)); }, (x) => (x.doc ? t('need.add-pattern') : t('why.noDocument'))),
  ];
}
