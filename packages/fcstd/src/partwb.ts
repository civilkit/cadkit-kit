// The Part and Draft workbenches: objects that hold a whole shape (an extrusion of a sketch, a boolean of two others ...) as features of
// ours. An object is read "into" a body: as its first solid, or straight into the body being built as an add or a cut, the way a person
// would draw it. What cannot go straight in becomes a body of its own that is then combined. Placements are carried down to the sketches
// (ctx.M). See docs/fcstd.md.
import { type Obj, type Pl, type SketchCons, type SketchGeo, type V3, EPS, IDENT, add3, col, dirBy, dot, first, handOf, hollow, invPl, kindOf, labelOf, mirrorPl, mulPl, pBool, pLink, pLinkSub, pLinks, pNum, pVec, pl12, placement, ptBy, shapeFile, subName, unit } from './fcdoc';
import { drawFlat } from './outline';
import { type Plain, addedOf, plainOf } from './plain';
import { type Ctx, type Feat, storedEdges } from './ctx';
import { partHelix } from './helix';
import { slanted } from './slanted';
import { type Ring, bent, movedBy, pipeRing, ringSection, shiftsOf } from './scripted';
import { roundCorners, startOf, sweepAlong } from './spine';
import type { FcImport, FcStep } from './import';
import type { SketchOut, SketchTools } from './fcsketch';
import type { Places } from './places';
import { partDesignFeature } from './partdesign';
import { type Op, opOf, primitiveTools } from './partprims';

export interface PartDeps {
  ctx: Ctx; sketches: SketchTools; places: Places; edgeRequests: FcImport['edgeRequests']; steps: FcStep[]; skipped: string[]; made: Map<string, string[]>;
  profile(who: string, o: Obj | undefined, sub: string): SketchOut | null;
  /** a new label for a body, shown as `name` */
  label(name: string): string;
}

const DATUM = /^(Sketcher::SketchObject.*|PartDesign::(Plane|Line|Point|CoordinateSystem|ShapeBinder|SubShapeBinder)|Part::Datum(Plane|Line|Point)|App::.*)$/;
const LEAF = /^(Part::(Box|Cylinder|Sphere|Cone|Torus|Prism|Ellipsoid|Wedge|Extrusion|Revolution|Loft|Sweep))$/;
export const isDatum = (o: Obj) => DATUM.test(o.type) && o.type !== 'App::Link';
/** The objects a boolean or a compound takes, by name. */
export const operands = (o: Obj): string[] => (/^Part::(Cut|Fuse|Common)$/.test(o.type) ? [pLink(o, 'Base'), pLink(o, 'Tool')] : o.type === 'Part::Compound' ? pLinks(o, 'Links') : pLinks(o, 'Shapes')).filter(Boolean);
const BOOL = /^Part::(Cut|Fuse|MultiFuse|Common|MultiCommon|Compound)$/;

export function partTools(deps: PartDeps) {
  const { ctx, sketches, edgeRequests, steps, skipped, made } = deps;
  const { objs, warn, features, nextId, bind, faceRequests, planarFaces, featOf } = ctx;
  const { primitive, extrude, revolve } = primitiveTools(ctx, sketches);
  const within = <T>(o: Obj, run: () => T): T => { const M = ctx.M; ctx.M = mulPl(M, placement(o)); try { return run(); } finally { ctx.M = M; } };

  /** Part::Extrusion: `Dir` is the direction (and, in files before 0.17, the length), in the coordinates of the source. */
  function extrusion(o: Obj, op: Op): boolean {
    const src = objs.get(pLink(o, 'Base')), name = labelOf(o);
    if (!src) { warn(o.name, 'noProfile', 'it has no base'); return false; }
    if (src.type === 'Sketcher::SketchObject' && !pBool(o, 'Solid')) { warn(o.name, 'surface', 'an extrusion that is not a solid is not mapped'); return false; }
    const d = pVec(o, 'Dir') ?? [0, 0, 1], size = Math.hypot(...d), u = unit(dirBy(ctx.M, d)), isNew = o.props.has('LengthFwd');
    if (!u) { warn(o.name, 'extrudeDirection', 'it has no direction'); return false; }
    let fwd = isNew ? pNum(o, 'LengthFwd') : size;
    const back = isNew ? pNum(o, 'LengthRev') : 0;
    if (isNew && !fwd && !back) fwd = size;
    // one that begins away from its sketch: the sketch is moved to where it begins
    const away = fwd * back < 0 ? -back * (pBool(o, 'Reversed') ? -1 : 1) : 0, M0 = ctx.M;
    if (away) { ctx.away = add3([0, 0, 0], u, away); ctx.M = { ...M0, p: add3(M0.p, ctx.away) }; }
    const flat = src.type === 'Sketcher::SketchObject' ? unit(dirBy(M0, col(placement(src).m, 2))) : null;
    if (flat && Math.abs(dot(u, flat)) < 1 - 1e-9) { // slanted
      ctx.M = M0; ctx.away = undefined;
      if (pNum(o, 'TaperAngle') || pNum(o, 'TaperAngleRev') || Math.abs(dot(u, flat)) < 1e-6) { warn(o.name, 'extrudeDirection', 'a slanted extrusion with a taper is not mapped'); return false; }
      const way = pBool(o, 'Reversed') ? -1 : 1, half = pBool(o, 'Symmetric') ? fwd / 2 : 0;
      return slanted(ctx, () => deps.profile(o.name, src, ''), u, way * (half ? -half : -back), way * (half || fwd), opOf(op), name);
    }
    const s = deps.profile(o.name, src, '');
    ctx.M = M0; ctx.away = undefined;
    if (!s) return false;
    const along = dot(u, s.frame.z);
    if (Math.abs(Math.abs(along) - 1) > 1e-9) { warn(o.name, 'extrudeDirection', 'an extrusion at an angle to its profile is not mapped'); return false; }
    const dir = (along > 0 ? 1 : -1) * (pBool(o, 'Reversed') ? -1 : 1);
    const draft = (a: number): Feat => (a ? { draft: Math.abs(a), ...(a > 0 ? { draftOut: true } : {}) } : {});
    const t1 = pNum(o, 'TaperAngle'), t2 = pNum(o, 'TaperAngleRev');
    if (pBool(o, 'Symmetric')) {
      if (t1) { warn(o.name, 'taper', 'a taper both ways is not mapped'); return false; }
      bind(o, 'LengthFwd', extrude(s, op, dir, { end: 'mid', depth: Math.abs(fwd) }, name), 'depth');
      return true;
    }
    if (away) { const l = fwd + back; if (Math.abs(l) < EPS) return false; extrude(s, op, l > 0 ? dir : -dir, { depth: Math.abs(l), ...draft(t1) }, name); return true; }
    if (fwd && back && op === 'intersect') return false;
    const taper = (f: Feat, prop: string) => { if (f.draft) bind(o, prop, f, 'draft', (ff, v) => { ff.draft = Math.abs(v); if (v > 0) ff.draftOut = true; else delete ff.draftOut; }); return f; };
    if (fwd) { const f = taper(extrude(s, op, fwd > 0 ? dir : -dir, { depth: Math.abs(fwd), ...draft(t1) }, name), 'TaperAngle'); if (isNew) bind(o, 'LengthFwd', f, 'depth'); }
    if (back) bind(o, 'LengthRev', taper(extrude(s, fwd && op === 'new' ? 'add' : op, back > 0 ? -dir : dir, { depth: Math.abs(back), ...draft(t2) }, name), 'TaperAngleRev'), 'depth');
    return !!(fwd || back);
  }

  function revolution(o: Obj, op: Op): boolean {
    const src = objs.get(pLink(o, 'Source'));
    if (!src) { warn(o.name, 'noProfile', 'it has no base'); return false; }
    if (src.type === 'Sketcher::SketchObject' && o.props.has('Solid') && !pBool(o, 'Solid')) { warn(o.name, 'surface', 'a revolution that is not a solid is not mapped'); return false; }
    const at = ptBy(ctx.M, pVec(o, 'Base') ?? [0, 0, 0]), u = unit(dirBy(ctx.M, pVec(o, 'Axis') ?? [0, 0, 1])), s = u && deps.profile(o.name, src, '');
    if (!s) return false;
    const ax = sketches.axisLine(s, at, u);
    if (!ax) { warn(o.name, 'axisUnsupported', 'its axis does not lie in the plane of its sketch'); return false; }
    bind(o, 'Angle', revolve(s, op, ax, pNum(o, 'Angle', 360), labelOf(o), pBool(o, 'Symmetric') ? { end: 'mid' } : {}), 'angle');
    return true;
  }

  function loft(o: Obj, op: Op): boolean {
    const src = pLinks(o, 'Sections').map((n) => objs.get(n)).filter(Boolean) as Obj[];
    if (!pBool(o, 'Solid')) { warn(o.name, 'surface', 'a loft that is not a solid is not mapped'); return false; }
    if (pBool(o, 'Closed') || src.length < 2) { warn(o.name, 'loft', 'a closed loft is not mapped'); return false; }
    const s: SketchOut[] = [];
    for (const q of src) { const p = deps.profile(o.name, q, ''); if (!p) return false; s.push(p); }
    const add = (ids: SketchOut[]) => features.push({ type: 'loft', id: nextId(), name: labelOf(o), op: opOf(op), sketches: ids.map((x) => x.sketchId) });
    if (!pBool(o, 'Ruled') || s.length === 2) add(s);
    else for (let i = 1; i < s.length; i++) add([s[i - 1], s[i]]); // straight between each pair of sections
    return true;
  }

  function sweep(o: Obj, op: Op): boolean {
    const secs = pLinks(o, 'Sections').map((n) => objs.get(n)).filter(Boolean) as Obj[], sp = objs.get(pLinkSub(o, 'Spine').obj);
    if (!pBool(o, 'Solid') || !secs.length || !sp) { warn(o.name, 'sweep', 'only a solid sweep is mapped'); return false; }
    if (sp.type === 'Part::Helix') {
      if (secs.length > 1) { warn(o.name, 'sweep', 'a sweep along a helix has one section'); return false; }
      const h = within(sp, () => partHelix(ctx, sketches, sp, labelOf(sp)));
      if ('why' in h) { warn(o.name, 'sweep', h.why); return false; }
      const s = deps.profile(o.name, secs[0], '');
      if (!s) return false;
      features.push({ type: 'sweep', id: nextId(), name: labelOf(o), op: opOf(op), sketch: s.sketchId, path: { kind: 'curve', id: h.id } });
      return true;
    }
    const why = sweepAlong(ctx, sketches, o.name, { name: labelOf(o), op: opOf(op) }, sp, Array.from(o.props.get('Spine')?.querySelectorAll('Sub') ?? []).map((x) => subName(x)), secs, deps.profile, '', pNum(o, 'Transition') === 2);
    if (why) { warn(o.name, 'sweep', why); return false; }
    return true;
  }

  const sourceOfClone = (o: Obj) => objs.get(pLinks(o, 'Objects')[0] ?? pLink(o, 'LinkedObject'));
  const parts = (o: Obj) => operands(o).map((n) => objs.get(n)).filter((c): c is Obj => !!c && !/^(App::VarSet|Spreadsheet::Sheet|App::DocumentObjectGroup)$/.test(c.type)); // (a compound may list its table of sizes)

  /** The features before a PartDesign feature that is in no Body, back to the first one or to the object it stands on. */
  function chainOf(o: Obj): { base?: Obj; list: Obj[] } {
    const list: Obj[] = [];
    let cur: Obj | undefined = o;
    while (cur && !list.includes(cur)) {
      if (!cur.type.startsWith('PartDesign::') || /::(Body|FeatureBase)$/.test(cur.type)) return { base: cur, list };
      list.unshift(cur);
      const b: Obj | undefined = objs.get(baseName(objs, cur));
      cur = b && !isDatum(b) ? b : undefined;
    }
    return { list };
  }

  /** How many tool bodies deep: the copies of a pattern that adds would grow together with the body the tool is for, so such a pattern is made on its own. */
  let beside = 0;
  /** The object that is put to another body as a whole. */
  let tool: Obj | null = null;
  /** Whether an object can be added to or cut from a body directly, without being made on its own first. */
  function direct(o: Obj, op: Op, deep = 0): boolean {
    if (op === 'new') return true;
    if (deep > 40) return false;
    const k = kindOf(o);
    if (LEAF.test(k)) return op !== 'intersect' || !/Loft|Sweep/.test(k);
    if (k === 'Part::Mirroring' || k === 'Clone') { const s = k === 'Clone' ? sourceOfClone(o) : objs.get(pLink(o, 'Source')); return !!s && direct(s, op, deep + 1); }
    if (op === 'intersect') return false;
    if (k === 'TubeFeature') return true;
    if (k === 'PathArray') { const s = objs.get(pLink(o, 'Base')); return !!s && direct(s, op, deep + 1); }
    if (k === 'Array') { if (op === 'add' && beside) return false; let s = objs.get(pLink(o, 'Base')); for (let i = 0; s && kindOf(s) === 'Array' && i < 9; i++) s = objs.get(pLink(s, 'Base')); return !!s && LEAF.test(kindOf(s)); }
    if (/^Part::(Fuse|MultiFuse|Compound)$/.test(k)) return parts(o).every((c) => direct(c, op, deep + 1));
    if (k === 'PartDesign::Pad') { const c = chainOf(o); return op === 'add' && !c.base && c.list.length === 1; }
    return false;
  }

  /** Read `o` into the body being built and record its steps; false when nothing of it could be made (the reason is in the warnings). */
  function make(o: Obj, op: Op, deep = 0): boolean {
    if (deep > 60) { warn(o.name, 'cycle', 'the objects refer to each other in a circle'); return false; }
    if (!direct(o, op)) return apart(o, op, deep);
    const mark = features.length, st = steps.length, sk = skipped.length, er = edgeRequests.length, fr = faceRequests.length, M = ctx.M, seen = ctx.warnings.length;
    const ok = build(o, op, deep);
    ctx.M = M;
    if (ok) {
      for (const rq of faceRequests.slice(fr)) if (!rq.before) rq.before = rq.feature;
      const had = new Set(steps.slice(st).flatMap((s) => s.features));
      if (ok !== 'done') step(o, features.slice(mark).map((f) => f.id as string).filter((id) => !had.has(id)), op, steps.slice(st));
      return true;
    }
    features.length = mark; steps.length = st; skipped.length = sk; edgeRequests.length = er; faceRequests.length = fr;
    if (op !== 'new') return apart(o, op, deep);
    return hold(o, reason(seen) || `${o.type} is not mapped`);
  }
  const step = (o: Obj, ids: string[], op: Op, from: FcStep[] = []) => { steps.push({ fc: o.name, type: o.type, features: ids, shape: shapeFile(o), body: ctx.B, place: pl12(ctx.M), ...(op === 'new' ? {} : { tool: true }), ...(ids.length ? {} : { from }) }); };
  /** What was said since `seen` that keeps an object from being built (a constraint or an expression that is lost does not). */
  const reason = (seen: number) => [...new Set(ctx.warnings.slice(seen).filter((w) => !/^(constraints|expressions|geometry|compound|edgeApprox|drawnFromShape|fixedPlane|fixedProfile|outsideCurves|pickedEdges|reference)$/.test(w.code)).map((w) => w.message))].join('; ');
  /** The name of the file an assembly tool copied a part from (its program and that file are all that make it). */
  const cameFrom = (o: Obj): string => (/Python$/.test(o.type) ? /[^/\\]+$/.exec(first(o.props.get('sourceFile'))?.getAttribute('value') ?? '')?.[0] ?? '' : '');
  /** The object cannot be rebuilt: its stored shape stands in for it. */
  function hold(o: Obj, why: string): boolean {
    const given = (/^(Part|PartDesign)::Feature$/.test(o.type) || !!cameFrom(o)) && !!shapeFile(o); // its shape is all the file has of it: nothing is left out
    if (!given) skipped.push(o.name);
    if (!shapeFile(o)) return false;
    steps.push({ fc: o.name, type: o.type, features: [], shape: shapeFile(o), body: ctx.B, place: pl12(ctx.M), held: why, ...(given ? { given } : {}) });
    return true;
  }
  /** Make `o` as a body of its own and combine it with the body being built. */
  function apart(o: Obj, op: Op, deep: number): boolean {
    const B = ctx.B, T = deps.label(`${labelOf(o)} (tool)`);
    ctx.B = T; beside++; tool = o;
    const ok = make(o, 'new', deep + 1);
    ctx.B = B; beside--;
    if (!ok) return false;
    const id = nextId();
    features.push({ type: 'combine', id, name: labelOf(o), op: op === 'cut' || op === 'intersect' ? op : 'union', target: { body: '' }, tools: [{ body: '' }] });
    ctx.bodyOf.set(`${id}.tool`, T);
    steps.push({ fc: o.name, type: 'combine', features: [id], body: B, tool: true });
    return true;
  }

  /** true: the features made are the step of `o`; 'done': the steps are recorded already. */
  function build(o: Obj, op: Op, deep: number): boolean | 'done' {
    const k = kindOf(o), P = placement(o);
    if (k === 'Part::Compound' && op === 'new' && !deep) return group(o) && 'done';
    if (k === 'PartDesign::Body') return bodyOf(o, deep);
    if (k === 'PartDesign::FeatureBase') { // a copy of a body
      const s = objs.get(pLink(o, 'BaseFeature'));
      if (!s) { warn(o.name, 'clone', 'the object it copies is not in the file'); return false; }
      ctx.M = mulPl(mulPl(ctx.M, P), invPl(placement(s)));
      return make(s, op, deep + 1);
    }
    if (k === 'PartDesign::Feature') { if (plain(o, op)) return true; warn(o.name, 'unsupportedFeature', 'it is a solid without a history'); return false; }
    if (k.startsWith('PartDesign::')) return chain(o, op, deep);
    if (k === 'Part::Extrusion') return within(o, () => extrusion(o, op));
    if (k === 'Part::Revolution') return within(o, () => revolution(o, op));
    if (k === 'Part::Loft') return within(o, () => loft(o, op));
    if (k === 'Part::Sweep') return within(o, () => sweep(o, op));
    if (LEAF.test(k)) return primitive(o, k.slice(6), op);
    if (k === 'Part::Mirroring') {
      const s = objs.get(pLink(o, 'Source')), R = mirrorPl(pVec(o, 'Base') ?? [0, 0, 0], pVec(o, 'Normal') ?? [0, 0, 1]);
      if (!s || !R) return false;
      ctx.M = mulPl(mulPl(ctx.M, P), R);
      return make(s, op, deep + 1);
    }
    if (k === 'Clone') {
      const s = sourceOfClone(o), sc = pVec(o, o.type === 'App::Link' ? 'ScaleVector' : 'Scale');
      if (pNum(o, 'ElementCount') > 0) { warn(o.name, 'clone', 'a row of links to one object is not mapped'); return false; }
      if (!s || pLinks(o, 'Objects').length > 1) { warn(o.name, 'clone', s ? 'a copy of several objects is not mapped' : 'the object it copies is not in the file'); return false; }
      if (sc && Math.max(...sc.map((v) => Math.abs(v - 1))) > 1e-9) { warn(o.name, 'cloneScale', 'a scaled copy is not mapped'); return false; }
      ctx.M = pBool(o, 'LinkTransform') ? mulPl(ctx.M, P) : mulPl(mulPl(ctx.M, P), invPl(placement(s)));
      return make(s, op, deep + 1);
    }
    if (k === 'Array') return array(o, op, deep);
    if (k === 'TubeFeature') return within(o, () => tube(o, op));
    if (/^(Arch)?Pipe$/.test(k) && within(o, () => pipe(o, op))) return true;
    if (/^(Elbow|Ubolt)$/.test(k) && within(o, () => bend(o, op))) return true;
    if (k === 'PathArray') { const t = shiftsOf(ctx, o), b = objs.get(pLink(o, 'Base')); if (b && t) return copies(o, b, t, op, deep); }
    const M0 = ctx.M, M = (ctx.M = mulPl(M0, P));
    if (k === 'FeatureConnect') return connect(o, M, op, deep);
    if (BOOL.test(k)) {
      const list = parts(o), rest: Op = k === 'Part::Cut' ? 'cut' : k.endsWith('Common') ? 'intersect' : 'add';
      if (!list.length) { warn(o.name, 'unsupportedObject', 'the objects it was made of are not in the file'); return false; }
      if (k === 'Part::Compound' && op === 'new' && list.length > 1) warn(o.name, 'compound', `it groups ${list.length} shapes; they are joined where they touch`);
      return list.every((c, i) => { ctx.M = M; return make(c, op === 'cut' || op === 'add' ? op : i ? rest : 'new', deep + 1); });
    }
    const link = k === 'Part::Thickness' ? pLinkSub(o, 'Faces').obj : k === 'Part::Refine' ? pLink(o, 'Source') : pLink(o, 'Base'), b = objs.get(link);
    if (b && (k === 'Part::Fillet' || k === 'Part::Chamfer')) return make(b, 'new', deep + 1) && partEdges(o, b, k === 'Part::Fillet');
    if (b && k === 'Part::Thickness') return make(b, 'new', deep + 1) && thickness(o, b);
    if (b && k === 'Part::Refine') return make(b, op, deep + 1);
    if (/Python$/.test(o.type)) { ctx.M = M0; const w = wrapped(o); if (w) return rewrap(o, w, op, deep); if (plain(o, op)) return true; }
    if (cameFrom(o)) { warn(o.name, 'unsupportedObject', `it is a copy of a part of another file (${cameFrom(o)}); its history is in that file`); return false; }
    warn(o.name, 'unsupportedObject', k === 'Part::Feature' ? 'it is a shape without a history (an imported or simplified solid)' : `${/Python$/.test(o.type) ? `the scripted object "${k}"` : k} is not mapped`);
    return false;
  }

  /** Part::Fillet and Part::Chamfer: every edge by its number, with a size at each end. */
  function partEdges(o: Obj, base: Obj, round: boolean): boolean {
    const file = first(o.props.get('Edges'))?.getAttribute('file') ?? '', raw = file ? ctx.bin(file) : undefined, bf = shapeFile(base), text = bf ? ctx.brp(bf) : undefined;
    if (!raw || raw.length < 4 || !text) { warn(o.name, 'edgeReferences', 'its edges are not stored in the file'); return false; }
    const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), n = v.getUint32(0, true), all = storedEdges(text), groups = new Map<string, Array<{ i: number; a: number; b: number }>>();
    if (!n || raw.length < 4 + 20 * n) { warn(o.name, 'edgeReferences', 'it names no edges'); return false; }
    for (let q = 0; q < n; q++) {
      const i = v.getInt32(4 + 20 * q, true), a = v.getFloat64(8 + 20 * q, true), b = v.getFloat64(16 + 20 * q, true);
      if (all.length && !all[i - 1]) { warn(o.name, 'edgeReferences', `Edge${i} is out of range in ${bf}`); return false; }
      if (round && Math.abs(a - b) > 1e-9) { warn(o.name, 'edgeReferences', 'a rounding that changes along the edge is not mapped'); return false; }
      const key = round ? 'r' : `${a} ${b}`;
      groups.set(key, [...(groups.get(key) ?? []), { i, a, b }]);
    }
    for (const list of groups.values()) {
      const id = nextId(), { a, b } = list[0];
      features.push({ type: round ? 'fillet' : 'chamfer', id, name: labelOf(o), ...(round ? { radius: a } : Math.abs(a - b) < 1e-9 ? { chamferType: 'equal', distance: a } : { chamferType: 'distanceDistance', distance: a, distance2: b }), edges: [] });
      edgeRequests.push({ feature: id, fc: o.name, names: list.map((e) => `Edge${e.i}`), points: list.map((e) => ptBy(ctx.M, all[e.i - 1]?.at ?? [NaN, NaN, NaN])), shape: bf, place: pl12(ctx.M), ...(list.some((e) => e.a !== a) ? { radii: list.map((e) => e.a) } : {}) });
    }
    return true;
  }

  /** The tube of the Part workbench: two circles, extruded. */
  function tube(o: Obj, op: Op): boolean {
    const circle = (p: string, id: number): [SketchGeo, SketchCons[]] => [{ type: 'Part::GeomCircle', construction: false, a: { CenterX: 0, CenterY: 0, NormalZ: 1, Radius: pNum(o, p) } }, [
      { name: '', type: 1, first: id, firstPos: 3, second: -1, secondPos: 1, third: -2000, thirdPos: 0, value: 0, driving: true },
      { name: p, type: 11, first: id, firstPos: 0, second: -2000, secondPos: 0, third: -2000, thirdPos: 0, value: pNum(o, p), driving: true }]];
    const [a, ka] = circle('OuterRadius', 0), [b, kb] = circle('InnerRadius', 1), h = pNum(o, 'Height');
    if (!(a.a.Radius > 0) || !(h > 0)) return false;
    const s = sketches.draw(ctx.M, b.a.Radius > 0 ? [a, b] : [a], b.a.Radius > 0 ? [...ka, ...kb] : ka, `${labelOf(o)} outline`, o);
    bind(o, 'Height', extrude(s, op, dot([ctx.M.m[2], ctx.M.m[5], ctx.M.m[8]], s.frame.z) > 0 ? 1 : -1, { depth: h }, labelOf(o)), 'depth');
    return true;
  }

  /** A round bar or a tube along a path. */
  function along(o: Obj, op: Op, ring: Ring | null, draw: () => SketchOut | null): boolean {
    const seen = ctx.warnings.length, mark = features.length, no = () => { features.length = mark; ctx.warnings.length = seen; return false; };
    const path = ring && draw(), sec = path && ringSection(ring, startOf(ctx, path));
    if (!sec) return no();
    // the section stands square to the path, wherever that goes
    const at = features.length, s = sketches.draw(sec.W, sec.geo, sec.cons, `${labelOf(o)} section`, o), sk = features[features.length - 1], plane = nextId(), head = { name: labelOf(o), op: opOf(op) };
    features.length = at;
    features.push({ type: 'plane', id: plane, mode: 'normal', path: path!.sketchId }, { ...sk, plane: { kind: 'feature', id: plane } });
    if (!roundCorners(ctx, path!, s, head, draw)) features.push({ type: 'sweep', id: nextId(), ...head, sketch: s.sketchId, path: { kind: 'sketch', id: path!.sketchId } });
    return true;
  }
  /** A pipe of the building workbench: a circle along its wire. */
  const pipe = (o: Obj, op: Op): boolean => { const wire = objs.get(pLink(o, 'Base')); return !!wire && along(o, op, pipeRing(o), () => (wire.type === 'Sketcher::SketchObject' ? sketches.emitSketch(wire, true) : deps.profile(o.name, wire, ''))); };
  /** An elbow or a U-bolt of the piping workbench. */
  const bend = (o: Obj, op: Op): boolean => { const q = bent(kindOf(o), o); return !!q && along(o, op, q.ring, () => sketches.draw(ctx.M, q.geo, q.cons, `${labelOf(o)} path`, o)); };
  /** Copies of an object, moved: a body for each when they stand by themselves. */
  function copies(o: Obj, b: Obj, shifts: V3[], op: Op, deep: number): boolean | 'done' {
    const M = ctx.M, B = ctx.B, st = steps.length;
    if (op !== 'new' || deep) return shifts.every((t, i) => { ctx.M = movedBy(M, t); return make(b, op === 'cut' || op === 'add' ? op : i ? 'add' : 'new', deep + 1); });
    for (const [i, t] of shifts.entries()) for (const c of kindOf(b) === 'Part::Compound' ? parts(b) : [b]) {
      ctx.M = movedBy(M, t);
      if (c !== b) ctx.M = mulPl(ctx.M, placement(b));
      ctx.B = deps.label(`${labelOf(c)}${i ? ` ${i + 1}` : ''}`);
      make(c, 'new');
    }
    ctx.M = M; ctx.B = B;
    if (steps.length === st) return false;
    if (kindOf(b) === 'Part::Compound') steps.push({ fc: b.name, type: b.type, features: [], from: steps.slice(st) });
    steps.push({ fc: o.name, type: o.type, features: [], from: steps.slice(st) });
    return 'done';
  }
  /** Join Connect: hollow objects put together with their insides open to each other. They are put together whole, then all that was cut out of them is cut out. */
  function connect(o: Obj, M: Pl, op: Op, deep: number): boolean {
    const list = hollow(objs, o), one = (c: Obj, at: Pl, how: Op) => { ctx.M = at; return make(c, how, deep + 1); };
    if (!list || op !== 'new') { warn(o.name, 'unsupportedObject', 'hollow objects are joined only when each is one shape cut out of another'); return false; }
    return list.every((c, i) => one(c.base, mulPl(M, placement(c.o)), i ? 'add' : 'new')) && list.every((c) => one(c.tool, mulPl(M, placement(c.o)), 'cut'));
  }

  /** What the shape of an object amounts to, to tell whether two are the same one (the check of the step decides). */
  function sums(list: Obj[], T: Pl): number[] | null {
    const s = [0, 0, 0, 0, 0, 0, 0];
    for (const o of list) {
      const file = shapeFile(o), text = file ? ctx.brp(file) : undefined;
      if (!text) return null;
      for (const e of storedEdges(text)) { const [x, y, z] = ptBy(T, e.at); [1, x, y, z, x * x + y * z, y * y + z * x, z * z + x * y].forEach((v, i) => { s[i] += v; }); }
    }
    return s[0] ? s : null;
  }
  /** The objects a Python object only puts together or places anew (a building part, a piece of equipment, a copy of a wall, a milling tool with its body), and where; null when its shape is one of its own. */
  function wrapped(o: Obj): { list: Obj[]; T: Pl } | null {
    const own = sums([o], IDENT), P = placement(o), shaped = (names: string[]) => names.map((n) => objs.get(n)).filter((c): c is Obj => !!c && !!shapeFile(c));
    if (!own) return null;
    for (const list of [shaped([pLink(o, 'BitBody')]), shaped([pLink(o, 'CloneOf')]), shaped([pLink(o, 'Base')]), shaped(pLinks(o, 'Group'))]) {
      if (!list.length) continue;
      for (const T of [IDENT, P, ...(list.length === 1 ? [mulPl(P, invPl(placement(list[0])))] : [])]) {
        const s = sums(list, T);
        if (s && s[0] === own[0] && s.every((v, i) => Math.abs(v - own[i]) < 1e-6 * s[0] * (1 + Math.abs(own[i] / s[0])))) return { list, T };
      }
    }
    return null;
  }
  function rewrap(o: Obj, { list, T }: { list: Obj[]; T: Pl }, op: Op, deep: number): boolean | 'done' {
    const M = mulPl(ctx.M, T), alone = op === 'new' && !deep;
    if (alone && (list.length > 1 || kindOf(list[0]) === 'Part::Compound')) return group(o, list.length > 1 ? list : parts(list[0]), list.length > 1 ? M : mulPl(M, placement(list[0])), list.length > 1 ? undefined : list[0]) && 'done';
    return list.every((c, i) => { ctx.M = M; return make(c, op === 'cut' || op === 'add' ? op : i ? 'add' : 'new', deep + 1); });
  }

  /** A compound that stands by itself: its shapes are not joined, so each is a body of its own. */
  function group(o: Obj, list = parts(o), P = mulPl(ctx.M, placement(o)), inner?: Obj): boolean {
    const M = ctx.M, B = ctx.B, st = steps.length;
    for (const c of list) { ctx.M = P; ctx.B = deps.label(labelOf(c)); make(c, 'new'); }
    ctx.M = M; ctx.B = B;
    if (steps.length === st) return false;
    if (inner) steps.push({ fc: inner.name, type: inner.type, features: [], from: steps.slice(st) });
    steps.push({ fc: o.name, type: o.type, features: [], from: steps.slice(st) });
    return true;
  }

  /** An object whose program is not in the file, drawn from its stored solid when that is an extruded outline or a turned section (all of it, or nothing). */
  function plain(o: Obj, op: Op): boolean {
    const file = shapeFile(o), text = file ? ctx.brp(file) : undefined;
    return drawPlain(o, op, text ? plainOf(text, col(placement(o).m, 2)) : null);
  }
  /** A script object of a Body: the first solid of it whole, else what it adds (the file keeps that, or it is the difference to the step before). */
  function plainStep(o: Obj, before: string | undefined): boolean {
    if (!before) return plain(o, 'new');
    const file = shapeFile(o), tool = first(o.props.get('AddSubShape'))?.getAttribute('file') ?? '', mine = tool ? ctx.brp(tool) : undefined, was = ctx.brp(before), is = file ? ctx.brp(file) : undefined;
    return drawPlain(o, 'add', (mine && /Additive/.test(o.type) ? plainOf(mine, col(placement(o).m, 2)) : null) ?? (was && is ? addedOf(was, is) : null));
  }
  function drawPlain(o: Obj, op: Op, list: Plain[] | null): boolean {
    const no = () => null;
    if (!list?.length) return false;
    // solids that touch stay solids of their own: a body for each, unless they are put to another body
    const B = ctx.B, own = op === 'new' && list.length > 1, more: string[] = [];
    const draw = (s: Plain, name: string, how: Op): boolean => {
      if (s.kind === 'prism') return [s, ...(s.more ?? [])].every((p, j) => {
        const what = s.more ? `${name} layer ${j + 1}` : name, sk = drawFlat(ctx, sketches, o, `${what} outline`, p.edges, { normal: p.dir, at: p.at }, false, no);
        if (sk) extrude(sk, j && how === 'new' ? 'add' : how, dot(dirBy(ctx.M, p.dir), sk.frame.z) > 0 ? 1 : -1, { depth: p.height }, what);
        return !!sk;
      });
      const sk = drawFlat(ctx, sketches, o, `${name} section`, s.edges, { normal: s.normal, at: s.at }, false, no), ax = sk && sketches.axisLine(sk, ptBy(ctx.M, s.at), unit(dirBy(ctx.M, s.axis))!);
      if (!sk || !ax || (s.then && how !== 'new')) return false; // (cut from a body that is there already the flats would take more away)
      revolve(sk, how, ax, 360, name);
      return (s.then ?? []).every((t, j) => draw(t.shape, `${name} ${t.op === 'cut' ? 'cut' : 'fill'} ${j + 1}`, t.op));
    };
    for (const [i, s] of list.entries()) {
      const name = `${labelOf(o)}${list.length > 1 ? ` ${i + 1}` : ''}`;
      if (own && i) { ctx.B = deps.label(name); more.push(ctx.B); }
      if (!draw(s, name, op)) { ctx.B = B; return false; }
    }
    ctx.B = B;
    if (more.length) ctx.beside.set(B, more);
    warn(o.name, 'drawnFromShape', `the program of this script object is not in the file; it is drawn from ${op === 'add' ? 'what it adds to the stored solid' : 'its stored solid'}, ${list.length > 1 ? `${list.length} solids` : list[0].kind === 'prism' ? (list[0].more ? `${list[0].more.length + 1} outlines on top of each other that are extruded` : 'an outline that is extruded') : `a section that is turned${list[0].then ? ', and what its flats and its socket take away' : ''}`}`);
    return true;
  }

  /** Part::Thickness: the wall is left between the faces taken away and the rest moved by its size. */
  function thickness(o: Obj, base: Obj): boolean {
    const subs = Array.from(o.props.get('Faces')?.querySelectorAll('Sub') ?? []).map((x) => subName(x)).filter((x) => /^Face\d+$/.test(x)), t = pNum(o, 'Value');
    if (!subs.length || !t || pNum(o, 'Mode') !== 0) { warn(o.name, 'thicknessMode', 'only a wall with open faces is mapped'); return false; }
    const faces = planarFaces(o.name, base.name, subs);
    if (!faces) return false;
    const id = nextId();
    const f: Feat = { type: 'shell', id, name: labelOf(o), faces: [], thickness: Math.abs(t), ...(t > 0 ? { outward: true } : {}) };
    features.push(f);
    if (t > 0) bind(o, 'Value', f, 'thickness');
    else ctx.params.push({ path: `${o.name}.Value`, set: (part, v) => { const g = featOf(part, id) as Feat; g.thickness = Math.abs(v); if (v > 0) g.outward = true; else delete g.outward; } });
    faceRequests.push({ feature: id, fc: o.name, before: id, names: subs, faces, apply: (part, ids) => { (featOf(part, id) as Feat).faces = ids; } });
    return true;
  }

  /** An array of a shape that a pattern of features cannot repeat (it has roundings, a wall, bodies put together): the shape is made once and its bodies are copied. */
  function whole(o: Obj, rows: Array<{ n: number; v: V3 }> | null, count: number, M: Pl): boolean {
    const B = ctx.B, from = [B, ...(ctx.beside.get(B) ?? [])], axis = unit(dirBy(M, pVec(o, 'Axis') ?? [0, 0, 1])), at = ptBy(M, pVec(o, 'Center') ?? [0, 0, 0]);
    if ((count - 1) * from.length > 80 || (!rows && (!axis || Math.hypot(...(pVec(o, 'IntervalAxis') ?? [0, 0, 0])) > EPS))) return false;
    const total = pNum(o, 'Angle', 360), turn = (total / (Math.abs(total) >= 360 - 1e-9 ? count : count - 1)) * handOf(M), more = from.slice(1);
    for (let k = 1; k < count; k++) {
      let left = k;
      const move = rows ? { translate: rows.reduce<V3>((s, r) => { const i = left % r.n; left = Math.floor(left / r.n); return s.map((x, q) => x + i * r.v[q]) as V3; }, [0, 0, 0]) } : { rotate: { axis, origin: at, angle: k * turn } };
      for (const L of from) {
        const id = nextId(), label = deps.label(`${labelOf(o)} ${k + 1}`);
        features.push({ type: 'moveBody', id, name: `${labelOf(o)} ${k + 1}`, copy: true, bodies: [], ...move });
        ctx.bodyOf.set(id, label); ctx.bodyOf.set(`${id}.of`, L); more.push(label);
      }
    }
    ctx.beside.set(B, more);
    return true;
  }

  /** Draft Array: rows along up to two directions, or a ring. */
  function array(o: Obj, op: Op, deep: number): boolean {
    let b = objs.get(pLink(o, 'Base'));
    const type = pNum(o, 'ArrayType'), no = (m: string) => { warn(o.name, 'array', m); return false; };
    if (!b) return no('the object it repeats is not in the file');
    if (type > 1) return no('only rows and rings are mapped');
    const M = (ctx.M = mulPl(ctx.M, placement(o))), n = (q: Obj, k: string) => Math.max(1, Math.round(pNum(q, k, 1)));
    const rowsOf = (q: Obj, T: Pl) => ['X', 'Y', 'Z'].map((a) => ({ n: n(q, `Number${a}`), v: dirBy(T, pVec(q, `Interval${a}`) ?? [0, 0, 0]) })).filter((r) => r.n > 1);
    const rows = rowsOf(o, M), inside: Obj[] = [];
    // rows of rows: one pattern in two directions
    while (type === 0 && kindOf(b) === 'Array' && pNum(b, 'ArrayType') === 0 && !inside.includes(b)) {
      const T = mulPl(ctx.M, placement(b)), more = rowsOf(b, T), next = objs.get(pLink(b, 'Base'));
      if (!next || rows.length + more.length > 2) break;
      rows.unshift(...more); inside.unshift(b); ctx.M = T; b = next;
    }
    const count = type === 0 ? rows.reduce((s, r) => s * r.n, 1) : n(o, 'NumberPolar'), mark = features.length, st = steps.length, alone = op === 'new' && (!deep || o === tool);
    if (!make(b, op, deep + 1)) return false;
    for (const q of inside) step(q, [], op, steps.slice(st));
    ctx.M = M;
    if (count < 2) return true;
    const mine = features.slice(mark).filter((f) => f.type !== 'sketch' && f.type !== 'plane'), seeds = mine.map((f) => f.id as string);
    if (!seeds.length || mine.some((f) => !(op === 'new' ? /^(extrude|revolve|loft|sweep|sphere|hole|lpattern|cpattern|mirror)$/ : /^(extrude|revolve|loft|sweep|sphere|hole)$/).test(f.type as string))) return (alone && whole(o, type === 1 ? null : rows, count, M)) || no('an array of a shape with roundings or whole bodies in it is not mapped');
    if (type === 1) {
      const climb = pVec(o, 'IntervalAxis'), axis = unit(dirBy(M, pVec(o, 'Axis') ?? [0, 0, 1])), total = pNum(o, 'Angle', 360), all = Math.abs(total) >= 360 - 1e-9;
      if (!axis || (climb && Math.hypot(...climb) > EPS)) return no('a ring that climbs is not mapped');
      const R = deps.places.axisRefOf(ptBy(M, pVec(o, 'Center') ?? [0, 0, 0]), axis, false), back = total < 0 !== R.sign * handOf(M) < 0;
      features.push({ type: 'cpattern', id: nextId(), name: labelOf(o), seeds, axis: R.ref, count, angle: all ? 360 : Math.abs(total), equal: true, ...(back ? { reverse: true } : {}) });
      return true;
    }
    const dirs = rows.map((r) => ({ d: unit(r.v) as V3, s: Math.hypot(...r.v), n: r.n }));
    if (dirs.length > 2 || dirs.some((r) => !r.d)) return no('an array in three directions, or without a distance, is not mapped');
    const ref = dirs.map((r) => deps.places.axisRefOf([0, 0, 0], r.d, true));
    features.push({ type: 'lpattern', id: nextId(), name: labelOf(o), seeds, dir: ref[0].ref, count: dirs[0].n, spacing: dirs[0].s, reverse: ref[0].sign < 0,
      ...(dirs[1] ? { dir2: ref[1].ref, count2: dirs[1].n, spacing2: dirs[1].s, ...(ref[1].sign < 0 ? { reverse2: true } : {}) } : {}) });
    return true;
  }

  /** The patterns inside a MultiTransform are read with it. */
  const inner = new Set([...objs.values()].flatMap((x) => (x.type === 'PartDesign::MultiTransform' ? pLinks(x, 'Transformations') : [])));
  const designDeps = { ctx, sketches, places: deps.places, edgeRequests, made, profile: deps.profile, primitive };
  /** One PartDesign feature as a step; what cannot be mapped is held by its stored shape. */
  function pdStep(o: Obj): void {
    if (inner.has(o.name)) return;
    if (/ShapeBinder$/.test(o.type)) { // help for sketches, no part of the body
      warn(o.name, 'reference', 'it only shows a shape of another object to the sketches of this body, which keep their places; the link to that object is not imported');
      steps.push({ fc: o.name, type: o.type, features: [], given: true });
      return;
    }
    const off = pBool(o, 'Suppressed') && o.type !== 'PartDesign::Boolean' && /^PartDesign::/.test(o.type);
    if (pBool(o, 'Suppressed') && !off) { warn(o.name, 'suppressed', 'suppressed feature skipped'); return; }
    // (the body goes on from the step before; the check of the finished body tells whether it does)
    if (ctx.empty(shapeFile(o) ?? '')) { warn(o.name, 'failedInFile', 'FreeCAD could not compute it: the file holds no shape for it, and it is left out'); skipped.push(o.name); return; }
    const mark = features.length, er = edgeRequests.length, fr = faceRequests.length, seen = ctx.warnings.length;
    if (o.type === 'PartDesign::Boolean') { // whole bodies put to this one
      const st = steps.length, M = ctx.M, op = (['add', 'cut', 'intersect'] as const)[pNum(o, 'Type')], list = [...pLinks(o, 'Group'), ...pLinks(o, 'Bodies')].map((n) => objs.get(n)).filter(Boolean) as Obj[];
      const done = !!op && list.length > 0 && list.every((c) => { ctx.M = M; return op === 'add' && !features.some((f) => f.op && ctx.bodyOf.get(f.id as string) === ctx.B) ? make(c, 'new', 1) : apart(c, op!, 1); }); // the first one, put to nothing, is the body
      ctx.M = M;
      if (done) step(o, [], 'new', steps.slice(st)); else { features.length = mark; steps.length = st; hold(o, reason(seen) || 'the bodies it combines could not be read'); }
      return;
    }
    let ok = false;
    const script = /^PartDesign::Feature\w*Python$/.test(o.type), last = script ? [...steps].reverse().find((s) => s.body === ctx.B && s.shape && !s.tool) : undefined;
    if (script && plainStep(o, last?.shape)) ok = true;
    else if (!o.type.startsWith('PartDesign::')) warn(o.name, 'objectType', `${o.type} is not a PartDesign feature`);
    else ok = partDesignFeature(designDeps, o);
    if (ok) {
      for (const rq of faceRequests.slice(fr)) if (!rq.before) rq.before = (features[mark]?.id as string) ?? rq.feature;
      const mine = features.slice(mark);
      if (off) for (const f of mine) if (f.type !== 'sketch' && f.type !== 'plane') f.suppressed = true; // switched off in the file, and here
      const main = [...mine].reverse().find((f) => f.type !== 'sketch' && f.type !== 'plane');
      for (const x of o.type === 'PartDesign::MultiTransform' ? pLinks(o, 'Transformations') : []) steps.push({ fc: x, type: objs.get(x)!.type, features: [], body: ctx.B, tool: true, from: [{ fc: x, type: '', features: mine.filter((f) => f.of === x).map((f) => f.id as string), tool: true }] });
      for (const f of mine) delete f.of;
      if (main) { main.name ??= labelOf(o); made.set(o.name, mine.filter((f) => f.type !== 'sketch' && f.type !== 'plane').map((f) => f.id as string)); }
      step(o, mine.map((f) => f.id as string), 'new');
      return;
    }
    features.length = mark; edgeRequests.length = er; faceRequests.length = fr;
    if (off) { warn(o.name, 'suppressed', `it is suppressed in the file and left out: ${reason(seen) || 'it cannot be rebuilt'}`); return; }
    let why = reason(seen);
    if (!ctx.warnings.some((w) => w.object === o.name)) {
      const sk = objs.get(pLinkSub(o, 'Profile').obj || pLink(o, 'Sketch')), at = sk ? ctx.warnings.filter((w) => w.object === sk.name).map((w) => `${w.code}: ${w.message}`).join('; ') : '';
      why = at ? `its sketch ${sk!.name} cannot be built (${at})` : why || 'no reason was recorded';
      warn(o.name, 'notImported', why);
    }
    hold(o, why);
  }

  function chain(o: Obj, op: Op, deep: number): boolean | 'done' {
    if (op !== 'new') return partDesignFeature(designDeps, o);
    const { base, list } = chainOf(o);
    if (base && !make(base, 'new', deep + 1)) return false;
    for (const f of list) pdStep(f);
    return 'done';
  }

  function bodyOf(b: Obj, deep: number): boolean | 'done' {
    const st = steps.length, M = (ctx.M = mulPl(ctx.M, placement(b)));
    const tip = pLink(b, 'Tip'), t = objs.get(tip);
    let group = pLinks(b, 'Group');
    if (!group.length) { // files of 0.14 to 0.16 have no Group: follow the features back from the Tip
      group = t ? chainOf(t).list.map((x) => x.name) : [];
      if (group.length) warn(b.name, 'legacyFormat', 'old file format (no Body Group); features taken from the BaseFeature chain');
    }
    // The Body ends at its Tip: features after it are not part of the result (FreeCAD rolled the Body back)
    const at = group.indexOf(tip);
    if (at >= 0 && at < group.length - 1) {
      const after = group.slice(at + 1).filter((n) => { const x = objs.get(n); return x?.type.startsWith('PartDesign::') && !isDatum(x); });
      if (after.length) warn(b.name, 'afterTip', `the Body Tip is ${tip}; the features after it (${after.join(', ')}) are not imported`);
      group = group.slice(0, at + 1);
    }
    const solid = group.some((n) => { const f = objs.get(n); return !!f && !isDatum(f); });
    if (!solid && !pLink(b, 'BaseFeature') && !/\nSo\s/.test(ctx.brp(shapeFile(b) ?? '') ?? '')) return 'done'; // a body without a solid
    const base = objs.get(pLink(b, 'BaseFeature'));
    if (base) {
      const st0 = steps.length, copy = group.map((n) => objs.get(n)).find((f) => f?.type === 'PartDesign::FeatureBase');
      make(base, 'new', deep + 1); ctx.M = M;
      if (copy) { if (steps.length > st0) step(copy, [], 'new', steps.slice(st0)); else hold(copy, 'the body it copies is not in the file'); }
    }
    else for (const f of group.map((n) => objs.get(n))) if (f?.type === 'PartDesign::FeatureBase') { // a body that begins as a copy of another one
      const s = objs.get(pLink(f, 'BaseFeature')), st0 = steps.length;
      if (s) { ctx.M = mulPl(mulPl(M, placement(f)), invPl(placement(s))); make(s, 'new', deep + 1); ctx.M = M; }
      if (steps.length > st0) step(f, [], 'new', steps.slice(st0)); else hold(f, 'the body it copies is not in the file');
    }
    for (const n of group) {
      const f = objs.get(n);
      if (f && (!isDatum(f) || /ShapeBinder$/.test(f.type)) && f.type !== 'PartDesign::FeatureBase' && (f.type.startsWith('PartDesign::') || (shapeFile(f) && !/2DObject/.test(f.type)))) pdStep(f);
    }
    return steps.length > st ? 'done' : false;
  }

  return { make };
}

/** The object a PartDesign feature stands on when no Body says so: its BaseFeature, the feature it repeats, the shape its edges are on, or what its sketch is attached to. */
export function baseName(objs: Map<string, Obj>, o: Obj): string {
  const sk = objs.get(pLinkSub(o, 'Profile').obj || pLink(o, 'Sketch'));
  return pLink(o, 'BaseFeature') || pLinks(o, 'Originals')[0] || pLinkSub(o, 'Base').obj || (sk ? pLinkSub(sk, 'Support').obj || (sk.props.get('Support')?.querySelector('Link')?.getAttribute('obj') ?? '') : '');
}
