// PartDesign features: each case turns one FreeCAD feature into features of ours in the body being built (ctx.B), in the place ctx.M gives.
import { type Obj, type V3, add3, col, dirBy, dot, handOf, labelOf, pBool, pLink, pLinkSub, pSubs, pLinks, pNum, pVec, ptBy, pl12, placement, shapeFile, subName, unit } from './fcdoc';
import { brepFaces } from './brep';
import { outlineOf } from './outline';
import { type Ctx, type Feat, storedEdges } from './ctx';
import type { FcImport } from './import';
import type { SketchOut, SketchTools } from './fcsketch';
import type { Places } from './places';
import { bodyHelix } from './helix';
import { slanted } from './slanted';
import { sweepAlong } from './spine';

export interface PartDesignDeps {
  ctx: Ctx; sketches: SketchTools; places: Places; edgeRequests: FcImport['edgeRequests'];
  /** FreeCAD feature name -> our solid features that make it */
  made: Map<string, string[]>;
  /** the profile of a feature: a sketch, or the outline of another flat object or face */
  profile(who: string, o: Obj | undefined, sub: string): SketchOut | null;
  primitive(o: Obj, kind: string, op: 'add' | 'cut'): boolean;
}

/** One PartDesign feature; false (with a warning) when it cannot be mapped. */
export function partDesignFeature(deps: PartDesignDeps, o: Obj, /** what a pattern repeats, when it is one of several in a MultiTransform */ seeds?: string[]): boolean {
  const { ctx, sketches, places, edgeRequests, made, profile, primitive } = deps;
  const { objs, warn, features, nextId, bind, params, faceRequests, featOf, planarFaces, usedExpr, P } = ctx;
  const { emitCentres } = sketches;
  const { axisOf, axisRefOf, mirrorPlane, planeAt } = places;
  const t = o.type, fname = o.name;
  const sk = objs.get(pLinkSub(o, 'Profile').obj || pLink(o, 'Sketch'));

  /** The revolve axis as an entity of the sketch, or null (warned). */
  function axisEntity(feat: Obj, prof: Obj | undefined, s: SketchOut): string | null {
    const link = pLinkSub(feat, 'ReferenceAxis');
    if (prof && link.obj === prof.name && /^Axis\d+$/.test(link.sub)) {
      const li = s.constructionLines[Number(link.sub.slice(4))];
      if (li !== undefined && s.entityOfGeo[li]) return s.entityOfGeo[li];
    }
    // an axis of another kind (an edge, say): FreeCAD writes the line it came to
    const at = pVec(feat, 'Base'), dir = pVec(feat, 'Axis'), line = axisOf(link) ?? (link.obj && at && dir && unit(dir) ? { at: ptBy(ctx.M, at), dir: unit(dirBy(ctx.M, dir))! } : null), id = line && sketches.axisLine(s, line.at, line.dir);
    if (!id) warn(feat.name, 'axisUnsupported', `revolve axis ${link.obj}.${link.sub} is not an axis or line lying in the sketch plane`);
    return id;
  }

  /** The features a pattern repeats have to be in the tree. */
  function seedsMade(): boolean {
    if (seeds) return true;
    const gone = pLinks(o, 'Originals').filter((n) => !made.has(n));
    if (gone.length) warn(fname, 'pattern', `${gone.join(', ')}, which it repeats, could not be rebuilt`);
    return !gone.length;
  }
  /** `Whole shape`: all of the body so far is repeated. */
  const whole = !seeds && !!o.props.get('TransformMode') && pNum(o, 'TransformMode') === 1 && !pLinks(o, 'Originals').length;
  const soFar = () => features.filter((f) => ctx.bodyOf.get(f.id as string) === ctx.B && /^(extrude|revolve|sweep|loft|sphere|hole|lpattern|cpattern)$/.test(f.type as string)).map((f) => f.id as string);
  switch (t) {
    case 'PartDesign::Pad': case 'PartDesign::Pocket': {
      const cut = t === 'PartDesign::Pocket';
      const type = pNum(o, 'Type');
      const side = pNum(o, 'SideType', 0); // FreeCAD 1.0: 0 one side, 1 two sides, 2 symmetric (older files use Midplane)
      const mid = side === 2 || pBool(o, 'Midplane');
      const reversed = pBool(o, 'Reversed');
      const taper = pNum(o, 'TaperAngle');
      const custom = pBool(o, 'UseCustomVector') && pVec(o, 'Direction'), n0 = sk && unit(dirBy(ctx.M, col(placement(sk).m, 2))), u0 = custom && unit(dirBy(ctx.M, custom));
      if (custom && (!u0 || !n0)) { warn(fname, 'customVector', 'custom extrusion direction not mapped'); return false; }
      if (u0 && n0 && Math.abs(dot(u0, n0)) < 1 - 1e-9) {
        // slanted: a loft from the profile to its copy at the other end
        const rise = dot(u0, n0), per = (pBool(o, 'AlongSketchNormal') ? 1 / Math.abs(rise) : 1) * (reversed ? -1 : 1) * (cut ? -1 : 1);
        if ((type !== 0 && type !== 4) || taper || Math.abs(rise) < 1e-6) { warn(fname, 'customVector', 'a slanted extrusion is mapped only with a length'); return false; }
        const len = pNum(o, 'Length'), len2 = type === 4 || side === 1 ? pNum(o, 'Length2') : 0;
        return slanted(ctx, () => profile(fname, sk, pSubs(o, 'Profile')), u0, (mid ? -len / 2 : -len2) * per, (mid ? len / 2 : len) * per, cut ? 'cut' : 'add');
      }
      const back = type === 4 || (side === 1 && type === 0) ? pNum(o, 'Length2') : 0, M0 = ctx.M, nz = sk && dirBy(M0, col(placement(sk).m, 2));
      if (back < 0 && nz) { ctx.away = add3([0, 0, 0], nz, -back * (reversed ? -1 : 1) * (cut ? -1 : 1)); ctx.M = { ...M0, p: add3(M0.p, ctx.away) }; } // it begins away from its sketch: the sketch is moved there
      const s = profile(fname, sk, pSubs(o, 'Profile'));
      ctx.M = M0; ctx.away = undefined;
      if (!s) return false;
      const base: Feat = { type: 'extrude', op: cut ? 'cut' : 'add', sketch: s.sketchId };
      // an axis to extrude along: it has to be square to the sketch (its own normal is the usual one), and may run the other way
      const along = pLinkSub(o, 'ReferenceAxis'), ax = along.obj ? axisOf(along) : null, way = ax && !custom ? dot(ax.dir, s.frame.n) : u0 && n0 ? dot(u0, n0) : 1;
      if ((along.obj && !ax) || Math.abs(Math.abs(way) - 1) > 1e-9) { warn(fname, 'customVector', `extrusion along ${along.obj}.${along.sub}, which is not square to the sketch, is not mapped`); return false; }
      let flip = (reversed !== !s.frame.flipSame) !== way < 0;
      let L = pNum(o, 'Length');
      if (L < 0) { L = -L; flip = !flip; } // a negative length runs the other way
      const push = (extra: Feat) => { const id = nextId(); const f = { ...base, id, ...extra }; features.push(f); return f; };
      const tapered = taper !== 0 ? { draft: Math.abs(taper), ...(taper > 0 ? { draftOut: true } : {}) } : {}; // FreeCAD: a positive angle grows the profile along the extrusion
      if (taper !== 0 && !(type === 0 && side !== 1 && !mid)) { warn(fname, 'taper', 'a taper is mapped only for a one-sided blind length'); return false; }
      const lengthPositive = pNum(o, 'Length') > 0;
      if (type === 0 && side !== 1) {
        const f = mid ? push({ end: 'mid', depth: L }) : push({ end: 'blind', depth: L, ...tapered, ...(flip ? { flip: true } : {}) });
        if (lengthPositive) bind(o, 'Length', f, 'depth');
        if (taper !== 0) bind(o, 'TaperAngle', f, 'draft', (ff, v) => { ff.draft = Math.abs(v); if (v > 0) ff.draftOut = true; else delete ff.draftOut; });
      } else if (cut && type === 1) {
        const f = push({ end: mid ? 'throughBoth' : 'through', ...(flip ? { flip: true } : {}) });
        if (!mid) ctx.other.set(f.id as string, [{ ...f, end: 'upToNext' }]); // some old files mean the first face by the same number
      } else if (type === 4 || (side === 1 && type === 0)) { // two lengths: one extrude each way
        const L2 = pNum(o, 'Length2');
        if (L2 < 0) { if (Math.abs(L + L2) < 1e-6) return false; push({ end: 'blind', depth: Math.abs(L + L2), ...(flip !== L + L2 < 0 ? { flip: true } : {}) }); return true; }
        const f1 = push({ end: 'blind', depth: L, ...(flip ? { flip: true } : {}) });
        if (lengthPositive) bind(o, 'Length', f1, 'depth');
        if (L2 > 0) bind(o, 'Length2', push({ end: 'blind', depth: L2, ...(!flip ? { flip: true } : {}) }), 'depth');
      } else if (!mid && side !== 1 && type >= 1 && type <= 3) {
        // up to a face: also written as the length that reaches it, which is taken when the face cannot be used (verify.ts)
        const sign = (flip ? -1 : 1) * (cut ? -1 : 1), z = s.frame.z, off = pNum(o, 'Offset');
        const reach = (at: V3, n: V3) => (Math.abs(Math.abs(dot(n, z)) - 1) < 1e-6 ? dot(add3(at, s.frame.o, -1), z) * sign : NaN);
        const blind = (d: number): Feat => ({ ...base, end: 'blind', depth: Math.abs(d), ...(flip !== d < 0 ? { flip: true } : {}) }); // a face behind the sketch: FreeCAD turns round
        const also = (f: Feat, lengths: number[]) => { ctx.other.set(f.id as string, [...new Set(lengths.filter((d) => Math.abs(d) > 1e-6).map((d) => Math.round(d * 1e7) / 1e7))].map(blind)); };
        const link = pLinkSub(o, 'UpToFace');
        if (type === 3) {
          const face = /^Face\d+$/.test(link.sub), plane = face ? null : mirrorPlane(link), faces = face ? planarFaces(fname, link.obj, [link.sub]) : null;
          if (!plane && !faces) { if (!face) warn(fname, 'endCondition', `up to face needs a flat face or a plane (${link.obj || 'none'}.${link.sub || '-'})`); return false; }
          const d = plane ? reach(plane.at, plane.n) : reach(faces![0].at, faces![0].normal);
          if (plane || off !== 0) {
            if (!(Math.abs(d + off) > 1e-6)) { warn(fname, 'endCondition', 'the plane it runs to is that of its sketch'); return false; }
            also(push({ ...blind(d + off) }), [d - off]);
          } else {
            const f = push({ end: 'upToFace', endRef: { kind: 'face', id: '' }, ...(flip ? { flip: true } : {}) });
            faceRequests.push({ feature: f.id as string, fc: fname, before: '', names: [link.sub], faces: faces!, apply: (part, ids) => { (featOf(part, f.id as string) as Feat).endRef = { kind: 'face', id: ids[0] }; } });
            also(f, [d]);
          }
        } else {
          // up to the first (2) or the last (1) face: the length is that of a flat face the result has ahead of the sketch
          const text = ctx.brp(shapeFile(o) ?? '');
          let ahead: number[] = [];
          try { ahead = text ? brepFaces(text).filter((q) => q.normal).map((q) => reach(ptBy(ctx.M, q.at), dirBy(ctx.M, q.normal!))).filter((d) => d > 1e-6).sort((p, q) => p - q) : []; } catch { /* only another way to say it */ }
          if (type === 2) also(push({ end: 'upToNext', ...(flip ? { flip: true } : {}) }), ahead.slice(0, 60));
          else if (ahead.length) also(push(blind(ahead[ahead.length - 1])), ahead.reverse().slice(1, 6));
          else { warn(fname, 'endCondition', `${t.slice(12)} up to the last face is not mapped`); return false; }
        }
      } else { warn(fname, 'endCondition', `${t.slice(12)} end type ${type} (${type === 5 ? 'up to shape' : type === 1 ? 'up to last' : 'up to face / first / last'}) is not mapped`); return false; }
      return true;
    }
    case 'PartDesign::Revolution': case 'PartDesign::Groove': {
      if (!sk) { warn(fname, 'noProfile', 'no sketch profile'); return false; }
      const s = profile(fname, sk, pSubs(o, 'Profile'));
      if (!s) return false;
      const axis = axisEntity(o, sk, s);
      if (!axis) return false;
      const angle = pNum(o, 'Angle', 360);
      if (pNum(o, 'Type') !== 0) { warn(fname, 'endCondition', 'revolve to face / two angles not mapped'); return false; }
      const id = nextId();
      const groove = t === 'PartDesign::Groove';
      const mid = pBool(o, 'Midplane') || pNum(o, 'SideType') === 2;
      // FreeCAD turns a Revolution with the right-hand rule about the axis; a Groove the other way round (as a Pocket cuts against the sketch normal)
      const flip = (pBool(o, 'Reversed') !== !s.frame.flipSame) !== groove;
      const rf: Feat = { type: 'revolve', id, op: groove ? 'cut' : 'add', sketch: s.sketchId, axis, angle, ...(mid && angle < 360 ? { end: 'mid' } : {}), ...(angle < 360 && !mid && flip ? { flip: true } : {}) };
      features.push(rf);
      bind(o, 'Angle', rf, 'angle');
     
      return true;
    }
    case 'PartDesign::Mirrored': {
      if (!seedsMade()) return false;
      const orig = seeds ?? pLinks(o, 'Originals').flatMap((n) => made.get(n) ?? []);
      const link = pLinkSub(o, 'MirrorPlane'), at = mirrorPlane(link);
      if (at && whole) { features.push({ type: 'mirror', plane: planeAt(at.at, at.n), body: true, id: nextId() }); return true; }
      if (!at || !orig.length) { warn(fname, 'mirror', `mirror plane ${link.obj}.${link.sub} (only origin planes, datum planes, planar faces and sketch axes are mapped) or originals not mapped`); return false; }
      const planeRef = planeAt(at.at, at.n);
      const id = nextId();
      features.push({ type: 'mirror', id, seeds: orig, plane: planeRef, body: false });
     
      return true;
    }
    case 'PartDesign::LinearPattern': case 'PartDesign::PolarPattern': {
      if (!seedsMade()) return false;
      const orig = seeds ?? (whole ? soFar() : pLinks(o, 'Originals').flatMap((n) => made.get(n) ?? []));
      const linear = t === 'PartDesign::LinearPattern';
      const link = pLinkSub(o, linear ? 'Direction' : 'Axis'), line = axisOf(link);
      if (!orig.length || !line) { warn(fname, 'pattern', `pattern direction ${link.obj}.${link.sub} (only origin axes, sketch axes and datum lines are mapped) or originals not mapped`); return false; }
      const L = axisRefOf(line.at, line.dir, linear);
      const more = linear && pNum(o, 'Occurrences2', 1) > 1, line2 = more ? axisOf(pLinkSub(o, 'Direction2')) : null; // (FreeCAD 1.1: rows and columns)
      if (more && !line2) { warn(fname, 'pattern', `the second pattern direction ${pLinkSub(o, 'Direction2').obj || 'none'}.${pLinkSub(o, 'Direction2').sub || '-'} is not an axis or a line`); return false; }
      const id = nextId();
      const rev = pBool(o, 'Reversed') !== (L.sign * (linear ? 1 : handOf(ctx.M)) < 0);
      const count = pNum(o, 'Occurrences', 2);
      const mode = pNum(o, 'Mode');
      const axisRef = L.ref;
      let pf: Feat;
      if (linear) {
        const spacing = mode === 0 ? pNum(o, 'Length') / Math.max(1, count - 1) : pNum(o, 'Offset');
        pf = { type: 'lpattern', id, seeds: orig, dir: axisRef, count, spacing, reverse: rev };
      } else if (mode === 0) {
        pf = { type: 'cpattern', id, seeds: orig, axis: axisRef, count, angle: pNum(o, 'Angle', 360), equal: true, ...(rev ? { reverse: true } : {}) };
      } else { // offset mode: the angle between neighbours
        pf = { type: 'cpattern', id, seeds: orig, axis: axisRef, count, angle: pNum(o, 'Offset'), equal: false, ...(rev ? { reverse: true } : {}) };
      }
      features.push(pf);
      if (line2) {
        const L2 = axisRefOf(line2.at, line2.dir, true), len = pNum(o, 'Mode2') === 0 ? 'Length2' : 'Offset2', n = pNum(o, 'Occurrences2'), step = (f: Feat, k: number, l: number) => { f.spacing2 = len === 'Length2' ? l / Math.max(1, k - 1) : l; };
        Object.assign(pf, { dir2: L2.ref, count2: n, ...(pBool(o, 'Reversed2') !== L2.sign < 0 ? { reverse2: true } : {}) });
        step(pf, n, pNum(o, len));
        const now = { n, l: pNum(o, len) }, vary = (p: string, k: 'n' | 'l') => params.push({ path: `${fname}.${p}`, set: (part, v) => { now[k] = v; const f = featOf(part, id) as Feat | undefined; if (f) { f.count2 = now.n; step(f, now.n, now.l); } } });
        vary('Occurrences2', 'n'); vary(len, 'l');
      }
      // parameters: the count, and the one of length / offset / angle that the mode uses (the spacing is derived from them)
      const st = { n: count, len: pNum(o, 'Length'), off: pNum(o, 'Offset'), ang: pNum(o, 'Angle', 360) };
      const respace = (f: Feat) => {
        f.count = st.n;
        if (linear) f.spacing = mode === 0 ? st.len / Math.max(1, st.n - 1) : st.off;
        else f.angle = mode === 0 ? st.ang : st.off;
      };
      // expressions: the kernel text of a property (bound expression, else its number)
      const txt = (prop: string, stored: number) => { usedExpr.add(`${o.name}.${prop}`); const b = P!.hasExpr(o, prop) ? P!.bound(o, prop, stored) : null; return { b: !!b, e: b ? b.expr : String(stored) }; };
      const nT = txt('Occurrences', count);
      const sT = linear ? (mode === 0 ? txt('Length', st.len) : txt('Offset', st.off)) : (mode === 0 ? txt('Angle', st.ang) : txt('Offset', st.off));
      if (nT.b) pf.count = '=' + nT.e;
      if (linear) {
        if (nT.b || sT.b) pf.spacing = mode === 0 ? `=(${sT.e})/max(1, (${nT.e})-1)` : '=' + sT.e;
      } else if (sT.b) pf.angle = '=' + sT.e;
      const reg = (prop: string, apply: (v: number) => void) => {
        params.push({ path: `${o.name}.${prop}`, set: (part, v) => { apply(v); const f = featOf(part, id); if (f) respace(f); } });
      };
      reg('Occurrences', (v) => { st.n = v; });
      if (linear) reg(mode === 0 ? 'Length' : 'Offset', (v) => { if (mode === 0) st.len = v; else st.off = v; });
      else reg(mode === 0 ? 'Angle' : 'Offset', (v) => { if (mode === 0) st.ang = v; else st.off = v; });
     
      return true;
    }
    case 'PartDesign::Fillet': case 'PartDesign::Chamfer': {
      const { obj } = pLinkSub(o, 'Base');
      const allEdges = pBool(o, 'UseAllEdges');
      let names = Array.from(o.props.get('Base')?.querySelectorAll('Sub') ?? []).map((x) => subName(x)).filter((n) => /^(Edge|Face)\d+$/.test(n)); // a face stands for the edges around it
      const baseFile = objs.get(obj) ? shapeFile(objs.get(obj)!) : undefined;
      const text = baseFile && ctx.brp ? ctx.brp(baseFile) : undefined;
      if (!allEdges && !names.length) { warn(fname, 'edgeReferences', `${t.slice(12)} has no edge names (sub-elements: ${Array.from(o.props.get('Base')?.querySelectorAll('Sub') ?? []).map((x) => x.getAttribute('value')).join(', ') || 'none'})`); return false; }
      if (!text) { warn(fname, 'edgeReferences', `${t.slice(12)} refers to ${allEdges ? 'all edges' : names.join(', ')} of ${obj}; resolving them needs its cached BRep (${baseFile ?? 'no shape file'})`); return false; }
      const all = storedEdges(text);
      if (allEdges && !all.length) { warn(fname, 'edgeReferences', 'its base is stored in a way that cannot be read'); return false; }
      if (allEdges) names = all.map((_, i) => `Edge${i + 1}`);
      const pts = names.map((n) => (n.startsWith('Edge') ? all[Number(n.slice(4)) - 1] : undefined));
      if (all.length && pts.some((e, i) => !e && names[i].startsWith('Edge'))) { warn(fname, 'edgeReferences', `edge name out of range in ${baseFile}`); return false; }
      if (pts.some((e) => e?.approx)) warn(fname, 'edgeApprox', 'some edges are free-form curves; their point is the vertex midpoint, which may not lie on the edge');
      const id = nextId();
      if (t === 'PartDesign::Fillet') { const ff: Feat = { type: 'fillet', id, radius: pNum(o, 'Radius'), edges: [] }; features.push(ff); bind(o, 'Radius', ff, 'radius'); }
      else {
        const ct = pNum(o, 'ChamferType');
        const flip = pBool(o, 'FlipDirection');
        const cf: Feat = { type: 'chamfer', id, edges: [] };
        if (ct === 0) Object.assign(cf, { chamferType: 'equal', distance: pNum(o, 'Size') });
        else if (ct === 1) Object.assign(cf, { chamferType: 'distanceDistance', distance: pNum(o, 'Size'), distance2: pNum(o, 'Size2'), ...(!flip ? { flip: true } : {}) }); // (the kernel's first distance lies on the other face)
        else if (ct === 2) Object.assign(cf, { chamferType: 'angleDistance', distance: pNum(o, 'Size'), angle: pNum(o, 'Angle'), ...(flip ? { flip: true } : {}) });
        else { warn(fname, 'chamferType', `chamfer type ${ct} is not mapped`); return false; }
        features.push(cf);
        bind(o, 'Size', cf, 'distance');
        if (ct === 1) bind(o, 'Size2', cf, 'distance2');
        if (ct === 2) bind(o, 'Angle', cf, 'angle');
      }
      edgeRequests.push({ feature: id, fc: fname, names, points: pts.map((e) => ptBy(ctx.M, e?.at ?? [NaN, NaN, NaN])), shape: baseFile, place: pl12(ctx.M) });
     
      return true;
    }
    case 'PartDesign::Hole': {
      if (!sk) { warn(fname, 'noProfile', 'no sketch profile'); return false; }
      const cut = pNum(o, 'HoleCutType'); // 0 none, 1 counterbore, 2 countersink, 3 counterdrill
      const depthType = pNum(o, 'DepthType'); // 0 dimension, 1 through all
      const angled = pNum(o, 'DrillPoint') === 1, tipAngle = pNum(o, 'DrillPointAngle', 118);
      if (cut === 3) { warn(fname, 'holeCut', 'counterdrill holes are not mapped'); return false; }
      if (pBool(o, 'Tapered')) { warn(fname, 'holeTapered', 'tapered holes are not mapped'); return false; }
      if (pBool(o, 'ModelThread')) { warn(fname, 'holeThread', 'modelled threads are not mapped'); return false; }
      if (depthType > 1) { warn(fname, 'endCondition', `hole depth type ${depthType} (up to first) is not mapped`); return false; }
      if (angled && depthType === 0 && Math.abs(tipAngle - 118) > 1e-6) { warn(fname, 'holeDrillPoint', `a drill point of ${tipAngle} degrees is not mapped (the kernel's is 118)`); return false; }
      const d = pNum(o, 'Diameter');
      const r = d / 2;
      let depth = pNum(o, 'Depth');
      if (angled && depthType === 0 && pBool(o, 'DrillForDepth')) depth -= r / Math.tan(tipAngle * Math.PI / 360); // the depth includes the cone
      const drawn = sk.type === 'Sketcher::SketchObject', hs = drawn ? emitCentres(sk) : outlineOf(ctx, sketches, fname, sk, pSubs(o, 'Profile'), true);
      if (!hs) return false;
      // FreeCAD drills against the sketch normal (into the material); Reversed drills along it. Ours drills against ITS normal unless flipped.
      const flip = pBool(o, 'Reversed') !== !hs.frame.flipSame;
      const id = nextId();
      const hf: Feat = {
        type: 'hole', id, sketch: hs.sketchId, kind: cut === 1 ? 'cbore' : cut === 2 ? 'countersink' : 'simple', diameter: d,
        ...(depthType === 1 ? { end: 'through' } : { end: 'blind', depth, ...(angled ? { tip: true } : {}) }),
        ...(cut === 1 ? { cboreDiameter: pNum(o, 'HoleCutDiameter'), cboreDepth: pNum(o, 'HoleCutDepth') } : {}),
        ...(cut === 2 ? { cskDiameter: pNum(o, 'HoleCutDiameter'), cskAngle: pNum(o, 'HoleCutCountersinkAngle', 90) } : {}),
        ...(flip ? { flip: true } : {}),
      };
      features.push(hf);
      if (!drawn) ctx.other.set(id, [{ ...hf, flip: !flip }]); // (edges alone do not say which side is out)
      bind(o, 'Diameter', hf, 'diameter');
      if (depthType === 0 && !(angled && pBool(o, 'DrillForDepth'))) bind(o, 'Depth', hf, 'depth');
      if (cut === 1) { bind(o, 'HoleCutDiameter', hf, 'cboreDiameter'); bind(o, 'HoleCutDepth', hf, 'cboreDepth'); }
      if (cut === 2) { bind(o, 'HoleCutDiameter', hf, 'cskDiameter'); bind(o, 'HoleCutCountersinkAngle', hf, 'cskAngle'); }
      if (pBool(o, 'Threaded')) warn(fname, 'holeThread', 'the cosmetic thread is not imported; the hole has the tapped diameter FreeCAD stored');
     
      return true;
    }
    case 'PartDesign::Thickness': {
      const { obj } = pLinkSub(o, 'Base');
      const subs = Array.from(o.props.get('Base')?.querySelectorAll('Sub') ?? []).map((x) => subName(x)).filter((n) => /^Face\d+$/.test(n));
      if (!subs.length) { warn(fname, 'faceReferences', 'Thickness without faces to remove is not mapped'); return false; }
      if (pNum(o, 'Mode') !== 0) { warn(fname, 'thicknessMode', 'only Mode Skin is mapped'); return false; }
      const faces = planarFaces(fname, obj, subs);
      if (!faces) return false;
      const id = nextId();
      if (!pBool(o, 'Reversed') && pNum(o, 'Join') === 0) { warn(fname, 'thicknessJoin', 'an outward thickness with rounded (Arc) corners is not mapped; the kernel makes sharp corners'); return false; }
      const th: Feat = { type: 'shell', id, faces: [], thickness: pNum(o, 'Value'), ...(pBool(o, 'Reversed') ? {} : { outward: true }) }; // FreeCAD: Reversed grows the wall inward
      features.push(th);
      bind(o, 'Value', th, 'thickness');
      faceRequests.push({ feature: id, fc: fname, before: '', names: subs, faces, apply: (part, ids) => { (featOf(part, id) as Feat).faces = ids; } });
     
      return true;
    }
    case 'PartDesign::Draft': {
      const { obj, sub: neutralSub } = pLinkSub(o, 'NeutralPlane');
      const { obj: bobj } = pLinkSub(o, 'Base');
      const subs = Array.from(o.props.get('Base')?.querySelectorAll('Sub') ?? []).map((x) => subName(x)).filter((n) => /^Face\d+$/.test(n));
      if (!subs.length || !/^Face\d+$/.test(neutralSub)) { warn(fname, 'faceReferences', `Draft needs faces and a neutral plane that is a face (neutral: ${obj}.${neutralSub || '-'})`); return false; }
      if (pLinkSub(o, 'PullDirection').obj) { warn(fname, 'draftPull', 'a pull direction is not mapped'); return false; }
      const faces = planarFaces(fname, bobj, subs);
      const neutral = planarFaces(fname, obj, [neutralSub]);
      if (!faces || !neutral) return false;
      const id = nextId();
      const df: Feat = { type: 'draft', id, neutral: { kind: 'face', id: '' }, faces: [], angle: pNum(o, 'Angle'), ...(pBool(o, 'Reversed') ? { flip: true } : {}) };
      features.push(df);
      bind(o, 'Angle', df, 'angle');
      faceRequests.push({ feature: id, fc: fname, before: '', names: [...subs, neutralSub], faces: [...faces, ...neutral], apply: (part, ids) => { const f = featOf(part, id) as Feat; f.faces = ids.slice(0, -1); f.neutral = { kind: 'face', id: ids[ids.length - 1] }; } });
     
      return true;
    }
    case 'PartDesign::AdditiveBox': case 'PartDesign::SubtractiveBox': case 'PartDesign::AdditiveCylinder': case 'PartDesign::SubtractiveCylinder':
    case 'PartDesign::AdditiveSphere': case 'PartDesign::SubtractiveSphere': case 'PartDesign::AdditiveCone': case 'PartDesign::SubtractiveCone':
    case 'PartDesign::AdditiveTorus': case 'PartDesign::SubtractiveTorus': case 'PartDesign::AdditivePrism': case 'PartDesign::SubtractivePrism':
    case 'PartDesign::AdditiveWedge': case 'PartDesign::SubtractiveWedge': case 'PartDesign::AdditiveEllipsoid': case 'PartDesign::SubtractiveEllipsoid':
      return primitive(o, t.replace(/^PartDesign::(Additive|Subtractive)/, ''), t.startsWith('PartDesign::Subtractive') ? 'cut' : 'add');
    case 'PartDesign::MultiTransform': { // patterns of patterns: each repeats what the one before it made
      if (!seedsMade()) return false;
      let from = pLinks(o, 'Originals').flatMap((n) => made.get(n) ?? []);
      const list = pLinks(o, 'Transformations').map((n) => objs.get(n)).filter(Boolean) as Obj[];
      if (!list.length || !from.length) { warn(fname, 'pattern', 'it has nothing to repeat'); return false; }
      for (const x of list) {
        if (!/^PartDesign::(Mirrored|LinearPattern|PolarPattern)$/.test(x.type)) { warn(fname, 'pattern', `${x.type.slice(12)} in a MultiTransform is not mapped`); return false; }
        const n = ctx.warnings.length;
        if (!partDesignFeature(deps, x, from)) { for (const w of ctx.warnings.slice(n)) if (w.object === x.name) w.object = fname; return false; }
        const f = features[features.length - 1];
        f.of = x.name; // read again, and taken away, where the steps are written
        ctx.other.set(f.id as string, [{ ...f, seeds: from.slice(-1) }]);
        from = [...from, f.id as string]; // a pattern repeats the copies of an earlier one, so what that one copied is named too
      }
      return true;
    }
    case 'PartDesign::AdditiveLoft': case 'PartDesign::SubtractiveLoft': case 'PartDesign::AdditivePipe': case 'PartDesign::SubtractivePipe': {
      const op = t.startsWith('PartDesign::Sub') ? 'cut' : 'add', isLoft = t.endsWith('Loft');
      const names = Array.from(o.props.get('Sections')?.querySelectorAll('Link') ?? []).map((l) => l.getAttribute('obj') ?? l.getAttribute('value') ?? '').filter(Boolean);
      const s = profile(fname, sk, pSubs(o, 'Profile'));
      if (!s) return false;
      if (isLoft) {
        const all = [s];
        for (const n of names) { const p = profile(fname, objs.get(n), ''); if (!p) return false; all.push(p); }
        if (all.length < 2 || pBool(o, 'Closed')) { warn(fname, 'loft', 'a closed loft, or one with a single section, is not mapped'); return false; }
        const add = (list: SketchOut[]) => features.push({ type: 'loft', id: nextId(), op, sketches: list.map((x) => x.sketchId) });
        if (!pBool(o, 'Ruled') || all.length === 2) add(all); else for (let i = 1; i < all.length; i++) add([all[i - 1], all[i]]);
        return true;
      }
      const sp = objs.get(pLinkSub(o, 'Spine').obj);
      if (!sp || !sk) { warn(fname, 'sweep', 'it has no path or no section'); return false; }
      const why = sweepAlong(ctx, sketches, fname, { op }, sp, Array.from(o.props.get('Spine')?.querySelectorAll('Sub') ?? []).map((x) => subName(x)), [sk, ...names.map((n) => objs.get(n)!).filter(Boolean)], profile, pSubs(o, 'Profile'));
      if (why) { warn(fname, 'sweep', why); return false; }
      return true;
    }
    case 'PartDesign::AdditiveHelix': case 'PartDesign::SubtractiveHelix': {
      const s = profile(fname, sk, pSubs(o, 'Profile'));
      if (!s) return false;
      const { points } = features.find((f) => f.id === s.sketchId) as unknown as { points: Array<{ x: number; y: number }> }, xs = points.map((p) => p.x), ys = points.map((p) => p.y), half = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
      const { o: O, u, v } = s.frame, h = bodyHelix(ctx, sketches, o, add3(add3(O, u, half(xs)), v, half(ys)), labelOf(o));
      if ('why' in h) { warn(fname, 'sweep', h.why); return false; }
      features.push({ type: 'sweep', id: nextId(), op: t === 'PartDesign::SubtractiveHelix' ? 'cut' : 'add', sketch: s.sketchId, path: { kind: 'curve', id: h.id } });
      return true;
    }
    case 'PartDesign::Boolean': case 'PartDesign::SubShapeBinder': case 'PartDesign::Scaled': case 'PartDesign::FeatureBase': 
      warn(fname, 'unsupportedFeature', `${t} is not mapped yet`);
      return false;
    default:
      warn(fname, 'unsupportedFeature', `${t} is not mapped`);
      return false;
  }
}
