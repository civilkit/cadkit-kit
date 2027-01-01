// FreeCAD sketches as our sketches: the plane they lie on, their curves, and their constraints and dimensions.
import { type Obj, type Pl, type SketchCons, type SketchGeo, type V3, EPS, FC_KIND, STD, add3, axisLetter, col, cross, dot, isIdentity, labelOf, mulPl, objectLinks, pNum, placement, readSketch } from './fcdoc';
import { NEAR, rewrite, supportOf, turnUsers } from './attach';
import type { Ctx, Feat } from './ctx';
import { type Nurbs, ellipseArc, piece, polesOf, rangeOf } from './nurbs';

/** Where a FreeCAD frame lies in the part: the plane our sketch is on, its axes in space, and the map from FreeCAD's sketch coordinates to ours. */
export interface Frame {
  plane: Feat;
  o: V3; u: V3; v: V3; z: V3;
  to2(x: number, y: number): [number, number];
  /** FreeCAD's sketch normal in the part, and whether it is along our plane's */
  n: V3; flipSame: boolean;
  /** the map to our coordinates turns the plane over */
  mirrored: boolean;
  /** a quarter turn: FreeCAD's horizontal is our vertical */
  swap: boolean;
  /** our standard plane, when it is one (moved along its normal or not) */
  std?: string;
  /** the attachment offset it was lifted by, when an expression gives it */
  offset?: { expr: string; stored: number };
}
export interface SketchOut { sketchId: string; frame: Frame; entityOfGeo: string[]; constructionLines: number[] }
type Row = Record<string, unknown>;

const tidy = (v: number) => { const r = Math.round(v * 1e8) / 1e8; return Math.abs(v - r) < 1e-12 * Math.max(1, Math.abs(v)) + 1e-14 ? r + 0 : v; };
const DIMS = [6, 7, 8, 9, 11, 18];

export function sketchTools(ctx: Ctx) {
  const { objs, features, warn, nextId } = ctx;
  const done = new Map<string, SketchOut>();

  /** The plane for a frame placed by `W`. `sk` names the sketch whose attachment offset may be bound by an expression. */
  function framing(W: Pl, sk?: Obj): Frame {
    const u = col(W.m, 0), v = col(W.m, 1), n = col(W.m, 2);
    const ax = axisLetter(n);
    if (!ax || !axisLetter(u)) { // a plane of its own, with FreeCAD's origin and axes: the sketch keeps its coordinates
      const id = nextId(), z = cross(u, v);
      features.push({ type: 'plane', id, mode: 'frame', origin: W.p.map(tidy), xDir: u.map(tidy), yDir: v.map(tidy) });
      return { plane: { kind: 'feature', id }, o: W.p, u, v, z, to2: (x, y) => [x, y], n, flipSame: dot(n, z) > 0, mirrored: false, swap: false };
    }
    const std = ax.axis === 'z' ? 'front' : ax.axis === 'y' ? 'top' : 'right';
    const S = STD[std];
    const offset = dot(W.p, S.n);
    const to2 = (x: number, y: number): [number, number] => { const q = add3(add3(W.p, u, x), v, y); return [tidy(dot(q, S.u)), tidy(dot(q, S.v))]; };
    const det = dot(u, S.u) * dot(v, S.v) - dot(v, S.u) * dot(u, S.v);
    let plane: Feat = { kind: 'std', id: std }, lifted: Frame['offset'];
    if (Math.abs(offset) > EPS) {
      const pid = nextId();
      // a sketch lifted off its plane by an attachment offset that is bound by an expression keeps the expression
      let off: number | string = tidy(offset);
      const offKey = 'AttachmentOffset.Base.z';
      if (sk && ctx.P.hasExpr(sk, offKey)) {
        ctx.usedExpr.add(`${sk.name}.${offKey}`);
        const stored = placement(sk, 'AttachmentOffset').p[2], sgn = dot(n, S.n) > 0 ? 1 : -1;
        const b = Math.abs(offset - stored * sgn) < 1e-9 ? ctx.P.bound(sk, offKey, stored) : null;
        if (b) { off = sgn > 0 ? '=' + b.expr : `=-(${b.expr})`; lifted = { expr: b.expr, stored }; }
        else warn(sk.name, 'expressions', `${offKey} is bound by an expression that cannot drive the plane offset; the number is kept`);
      }
      features.push({ type: 'plane', id: pid, mode: 'offset', base: { kind: 'std', id: std }, offset: off });
      plane = { kind: 'feature', id: pid };
    }
    return { plane, o: [S.n[0] * offset, S.n[1] * offset, S.n[2] * offset], u: S.u, v: S.v, z: S.n, to2, n, flipSame: dot(n, S.n) > 0, mirrored: det < 0, swap: Math.abs(dot(u, S.u)) < 0.5, std, ...(lifted ? { offset: lifted } : {}) };
  }

  /**
   * A sketch attached to a face follows the face when the part changes: once the kernel can name the face, the sketch is put on it
   * (`plane: {kind: 'face'}`, or a plane at its distance from it) and its points are written in the kernel's frame for that plane. The
   * features that read the sketch turn their direction when the kernel's normal is the opposite of the standard plane's.
   */
  function attachToFace(sk: Obj, fr: Frame, sketchId: string) {
    const sup = supportOf(objs, sk), stays = (why: string) => { ctx.warnings.push({ object: sk.name, code: 'fixedPlane', message: `it stands on a fixed plane and does not follow a change of size below it: ${why}`, feature: sketchId }); };
    if ('fixed' in sup) return;
    if ('why' in sup) return stays(sup.why);
    const seen = ctx.warnings.length, faces = ctx.planarFaces(sk.name, sup.obj, [sup.sub]);
    if (!faces) { const w = ctx.warnings.splice(seen); return stays(w[0]?.message ?? `${sup.sub} of ${sup.obj} is not known`); }
    const off = ctx.away; // the face stays where it is when the sketch is moved
    if (off) for (const f of faces) { f.at = add3(f.at, off, -1); f.rim = f.rim.map((p) => add3(p, off, -1)); }
    const n = faces[0].normal, up = dot(n, fr.z), lift = dot(add3(fr.o, faces[0].at, -1), n);
    const leans = Math.abs(up) < 1 - 1e-9;
    if (!leans && Math.abs(lift - (off ? dot(off, n) : 0)) > NEAR && !fr.offset && isIdentity(placement(sk, 'AttachmentOffset')) && objectLinks(sk, 'AttachmentSupport', 'Support')[0].obj === sup.obj) return stays(`${sup.sub} of ${sup.obj} lies ${tidy(lift).toFixed(3)} mm off it in the file`);
    let planeId = fr.plane.kind === 'feature' ? (fr.plane.id as string) : '';
    if (!leans && Math.abs(lift) > NEAR && !planeId) { // it needs a plane above the face
      const at = features.findIndex((f) => f.id === sketchId);
      planeId = nextId();
      features.splice(at, 0, { type: 'plane', id: planeId, mode: 'offset', base: { ...fr.plane }, offset: 0 });
      fr.plane = features[at + 1].plane = { kind: 'feature', id: planeId };
    }
    ctx.faceRequests.push({
      feature: sketchId, fc: sk.name, before: '', names: [sup.sub], faces, needFrame: true, optional: true,
      stand: { sketch: sketchId, obj: sup.obj, sub: sup.sub, fr, normal: n, at: faces[0].at, rim: faces[0].rim, plane: planeId },
      apply: (part, ids, frames) => {
        const f = frames?.[0], s = ctx.featOf(part, sketchId) as Parameters<typeof rewrite>[0] | undefined;
        if (!f || !s || leans) return false;
        const z = f.z as V3, L = dot(z, n) < 0 ? -lift : lift, to = { o: add3(f.o as V3, z, L), x: f.x as V3, y: f.y as V3, z };
        if (Math.abs(dot(z, n)) < 1 - 1e-6 || Math.abs(dot(add3(f.o as V3, faces[0].at, -1), n)) > NEAR || !rewrite(s, fr, to)) return false;
        const own = part.features.findIndex((x) => x.id === planeId), base = { kind: 'face', id: ids[0] };
        if (Math.abs(lift) > NEAR) { // the expression of its distance stays when it is the whole distance
          const old = part.features[own], e = typeof old.offset === 'string' && fr.offset && Math.abs(Math.abs(fr.offset.stored) - Math.abs(lift)) < 1e-9 ? fr.offset : null;
          for (const k of Object.keys(old)) if (!/^(type|id|name)$/.test(k)) delete old[k];
          Object.assign(old, { mode: 'offset', base, offset: e ? (e.stored * L > 0 ? `=${e.expr}` : `=-(${e.expr})`) : tidy(L) });
          s.plane = { kind: 'feature', id: planeId };
        } else {
          s.plane = base;
          if (own >= 0 && !part.features.some((x) => x.id !== sketchId && x.id !== planeId && JSON.stringify(x).includes(`"${planeId}"`))) part.features.splice(own, 1);
        }
        if ((dot(fr.n, z) > 0) !== fr.flipSame) turnUsers(part.features, sketchId);
        return true;
      },
    });
  }

  /** A sketch holding only points (the centres of the circles and arcs and the points of a FreeCAD sketch), for Hole. */
  function emitCentres(sk: Obj): SketchOut | null {
    const res = centresAt(sk.name, framing(mulPl(ctx.M, placement(sk)), sk), readSketch(sk).geo, labelOf(sk));
    if (res) attachToFace(sk, res.frame, res.sketchId);
    return res;
  }
  /** The same for curves given in the frame `fr`. */
  function centresAt(who: string, fr: Frame, geo: SketchGeo[], name: string): SketchOut | null {
    const points: Row[] = [{ id: 'O', x: 0, y: 0, fixed: true }];
    const entities: Row[] = [];
    geo.forEach((g, i) => {
      if (g.construction) return;
      const A = g.a;
      const at = g.type === 'Part::GeomCircle' || g.type === 'Part::GeomArcOfCircle' ? fr.to2(A.CenterX, A.CenterY) : g.type === 'Part::GeomPoint' ? fr.to2(A.X, A.Y) : null;
      if (!at) return;
      points.push({ id: `p${i + 1}`, x: at[0], y: at[1] });
      entities.push({ type: 'point', id: `e${i + 1}`, p: `p${i + 1}` });
    });
    if (!entities.length) { warn(who, 'holeCentres', 'the sketch has no circle, arc or point to put a hole at'); return null; }
    const id = nextId();
    features.push({ type: 'sketch', id, name, plane: fr.plane, points, entities, constraints: [] });
    return { sketchId: id, frame: fr, entityOfGeo: [], constructionLines: [] };
  }

  /** The curves of a sketch as points and entities; `entityOfGeo[i]` is '' for a curve that has no equivalent. */
  function emitCurves(sk: Obj, geo: SketchGeo[], fr: Frame, cons: SketchCons[] = []) {
    const { to2, mirrored } = fr;
    const points: Row[] = [{ id: 'O', x: 0, y: 0, fixed: true }];
    const entities: Row[] = [];
    const entityOfGeo: string[] = [];
    const pointOf = new Map<string, string>(); // "geo:pos" -> point id
    const endpoints: Array<{ id: string; x: number; y: number }> = [];
    let pn = 0, dropped = 0;
    const addPoint = (key: string, x: number, y: number, merge: boolean) => {
      if (merge) { const hit = endpoints.find((p) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6); if (hit) { pointOf.set(key, hit.id); return hit.id; } }
      const id = `p${++pn}`;
      points.push({ id, x, y }); pointOf.set(key, id);
      if (merge) endpoints.push({ id, x, y });
      return id;
    };
    // the circles and knots FreeCAD shows a B-spline by are its control points here
    const helper = new Map<number, SketchCons>(cons.filter((k) => k.type === 15 && geo[k.first]?.construction && geo[k.second]?.type === 'Part::GeomBSplineCurve').map((k) => [k.first, k]));
    /** An open control-point spline; one that ends where it begins is drawn as two. */
    const spline = (i: number, eid: string, c0: Nurbs, c: Row) => {
      const [a, b] = rangeOf(c0), n = piece(c0, a, b), all = polesOf(n).at.map((q) => to2(q[0], q[1])), end = all.length - 1;
      const shut = Math.hypot(all[0][0] - all[end][0], all[0][1] - all[end][1]) < 1e-6 && !c.construction;
      (shut ? [piece(n, a, (a + b) / 2), piece(n, (a + b) / 2, b)] : [n]).forEach((s, half) => {
        const { at, w } = polesOf(s), last = at.length - 1;
        const pts = at.map((q, j) => { const [x, y] = to2(q[0], q[1]); return addPoint(j === 0 && !half ? `${i}:1` : j === last && (half || !shut) ? `${i}:2` : `${i}:p${half ? 'b' : ''}${j}`, x, y, j === 0 || j === last); });
        entities.push({ type: 'cvspline', id: half ? `${eid}b` : eid, pts, degree: s.p, knots: s.k, ...(w ? { weights: w } : {}), ...c });
        if (!shut) for (const [h, k] of helper) if (k.second === i && k.index! >= 0 && pts.length === c0.P.length && geo[h].type === 'Part::GeomCircle') pointOf.set(`${h}:3`, pts[k.index!]);
      });
    };
    geo.forEach((g, i) => {
      const eid = `e${i + 1}`;
      entityOfGeo[i] = helper.has(i) ? '' : eid;
      if (helper.has(i)) return;
      const c = g.construction ? { construction: true } : {};
      const A = g.a;
      if (g.type === 'Part::GeomLineSegment') {
        const [x1, y1] = to2(A.StartX, A.StartY), [x2, y2] = to2(A.EndX, A.EndY);
        entities.push({ type: 'line', id: eid, p1: addPoint(`${i}:1`, x1, y1, true), p2: addPoint(`${i}:2`, x2, y2, true), ...c });
      } else if (g.type === 'Part::GeomCircle') {
        const [cx, cy] = to2(A.CenterX, A.CenterY);
        entities.push({ type: 'circle', id: eid, c: addPoint(`${i}:3`, cx, cy, false), r: A.Radius, ...c });
      } else if (g.type === 'Part::GeomArcOfCircle') {
        const down = A.NormalZ < 0, r = A.Radius, t = A.AngleXU ?? 0; // a reversed normal: the angles run clockwise in the sketch, from the left
        const turned = (w: number) => (down ? Math.PI - t - w : t + w), at = (w: number) => to2(A.CenterX + r * Math.cos(turned(w)), A.CenterY + r * Math.sin(turned(w)));
        const [cx, cy] = to2(A.CenterX, A.CenterY), s = at(A.StartAngle), e = at(A.EndAngle);
        const cp = addPoint(`${i}:3`, cx, cy, false);
        const ps = addPoint(`${i}:1`, s[0], s[1], true), pe = addPoint(`${i}:2`, e[0], e[1], true);
        const turn = mirrored !== down; // ours runs counter-clockwise from p1 to p2
        entities.push({ type: 'arc', id: eid, c: cp, p1: turn ? pe : ps, p2: turn ? ps : pe, ...c });
      } else if (g.type === 'Part::GeomEllipse') {
        const [cx, cy] = to2(A.CenterX, A.CenterY);
        const t = A.NormalZ < 0 ? Math.PI - (A.AngleXU ?? 0) : A.AngleXU ?? 0, [mx, my] = to2(A.CenterX + A.MajorRadius * Math.cos(t), A.CenterY + A.MajorRadius * Math.sin(t));
        entities.push({ type: 'ellipse', id: eid, c: addPoint(`${i}:3`, cx, cy, false), p: addPoint(`${i}:m`, mx, my, false), r: A.MinorRadius, ...c });
      } else if (g.type === 'Part::GeomArcOfEllipse') {
        const s = A.NormalZ < 0 ? -1 : 1, t = s < 0 ? Math.PI - (A.AngleXU ?? 0) : A.AngleXU ?? 0, X = [A.MajorRadius * Math.cos(t), A.MajorRadius * Math.sin(t)], Y = [-s * A.MinorRadius * Math.sin(t), s * A.MinorRadius * Math.cos(t)];
        addPoint(`${i}:3`, ...to2(A.CenterX, A.CenterY), false);
        spline(i, eid, ellipseArc([A.CenterX, A.CenterY], X, Y, A.StartAngle, A.EndAngle), c);
      } else if (g.nurbs) {
        spline(i, eid, g.nurbs, c);
      } else if (g.type === 'Part::GeomPoint') {
        const [x, y] = to2(A.X, A.Y);
        entities.push({ type: 'point', id: eid, p: addPoint(`${i}:1`, x, y, false), ...c });
      } else {
        dropped++; entityOfGeo[i] = '';
        warn(sk.name, 'geometry', `${g.type.replace('Part::Geom', '')} (geometry ${i}) is not mapped`);
      }
    });
    return { points, entities, entityOfGeo, pointOf, dropped, helper };
  }

  /** The constraints of a sketch over the points and entities made for it. */
  function emitConstraints(geo: SketchGeo[], cons: SketchCons[], fr: Frame, g: ReturnType<typeof emitCurves>) {
    const { points, entities, entityOfGeo, pointOf, helper } = g, { to2, mirrored, swap } = fr;
    const out: Row[] = [];
    const skippedKinds = new Map<string, number>();
    const dims: Array<{ c: Row; k: SketchCons; idx: number }> = [];
    let kid = 0, skipped = 0;
    const skip = (k: SketchCons) => { skipped++; const n = FC_KIND[k.type] ?? `type ${k.type}`; skippedKinds.set(n, (skippedKinds.get(n) ?? 0) + 1); };
    // FreeCAD's sketch origin: our own O, or a fixed point where the sketch is moved in its plane
    let origin = '';
    const originPoint = () => {
      if (origin) return origin;
      const [x, y] = to2(0, 0);
      if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return (origin = 'O');
      points.push({ id: 'o0', x, y, fixed: true });
      return (origin = 'o0');
    };
    const ref = (gi: number, pos: number) => (gi === -1 && pos === 1 ? originPoint() : pointOf.get(`${gi}:${pos}`));
    // FreeCAD's own axes (geometry -1 = the sketch's horizontal axis, -2 = the vertical one) as a construction line with both ends fixed on the axis,
    // the same line the sketcher's tools make when an origin axis is picked (and reuse when it is there)
    const axisIds: Record<string, string> = {};
    const axisSign: Record<string, 1 | -1> = {};
    const axisEntity = (gi: number): string | undefined => {
      if (gi !== -1 && gi !== -2) return undefined;
      const o = to2(0, 0), d = to2(gi === -1 ? 1 : 0, gi === -1 ? 0 : 1);
      const key = Math.abs(d[0] - o[0]) >= Math.abs(d[1] - o[1]) ? 'x' : 'y';
      const id = `ax${key}`;
      if (axisIds[key]) return id;
      const reach = Math.max(50, ...points.flatMap((q) => [Math.abs((q.x as number) - o[0]), Math.abs((q.y as number) - o[1])])) * 1.5;
      const ends = [-reach, reach].map((t, i) => { const e = `${id}${i + 1}`; points.push({ id: e, x: key === 'x' ? o[0] + t : o[0], y: key === 'x' ? o[1] : o[1] + t, fixed: true }); return e; });
      entities.push({ type: 'line', id, p1: ends[0], p2: ends[1], construction: true });
      axisSign[id] = (key === 'x' ? d[0] - o[0] : d[1] - o[1]) > 0 ? 1 : -1;
      return (axisIds[key] = id);
    };
    const isLine = (gi: number) => gi === -1 || gi === -2 || geo[gi]?.type === 'Part::GeomLineSegment';
    const isRound = (gi: number) => geo[gi]?.type === 'Part::GeomCircle' || geo[gi]?.type === 'Part::GeomArcOfCircle';
    const lineEnds = (gi: number): [string, string] | null => { const a = pointOf.get(`${gi}:1`), b = pointOf.get(`${gi}:2`); return a && b ? [a, b] : null; };
    const pt = (id: string) => points.find((p) => p.id === id) as { x: number; y: number };
    const free = (gi: number) => geo[gi]?.type === 'Part::GeomArcOfEllipse' || geo[gi]?.type === 'Part::GeomBSplineCurve';
    cons.forEach((k, idx) => {
      if (k.type === 15 && (helper.has(k.first) || helper.has(k.second))) return;
      if ((helper.has(k.first) && !k.firstPos) || (helper.has(k.second) && !k.secondPos)) return; // sizes of the circles around control points
      if ((free(k.first) && !k.firstPos) || (free(k.second) && !k.secondPos) || (free(k.third) && !k.thirdPos)) { skip(k); return; } // about the free curve itself
      if (k.type === 1) { // coincident: the points were merged by position; if not equal in position, keep a constraint
        const a = ref(k.first, k.firstPos), b = ref(k.second, k.secondPos);
        if (a && b && a !== b) out.push({ id: `k${++kid}`, type: 'coincident', refs: [a, b] });
        return;
      }
      const e1 = entityOfGeo[k.first] || axisEntity(k.first), e2 = entityOfGeo[k.second] || axisEntity(k.second);
      const pa = k.firstPos ? ref(k.first, k.firstPos) : undefined, pb = k.secondPos ? ref(k.second, k.secondPos) : undefined;
      const add = (type: string, refs: string[], value?: number, extra: Row = {}) => {
        const dim = DIMS.includes(k.type);
        const c: Row = { id: `k${++kid}`, type, refs, ...(value !== undefined ? { value } : {}), ...extra, ...(dim && !k.driving ? { driven: true } : {}) };
        out.push(c);
        if (dim && k.driving) dims.push({ c, k, idx });
      };
      switch (k.type) {
        case 2: case 3: {
          const kind = (k.type === 2) !== swap ? 'horizontal' : 'vertical';
          if (e1 && k.second === -2000 && isLine(k.first)) add(kind, [e1]);
          else if (pa && pb && pa !== pb) add(kind, [pa, pb]); // two points level or plumb with each other
          else skip(k);
          break;
        }
        case 13: // a point on a line, circle or arc (an origin axis too)
          if (pa && e2 && isLine(k.second)) add('pointOnLine', [pa, e2]);
          else if (pa && e2 && isRound(k.second)) add('pointOnCircle', [pa, e2]);
          else skip(k);
          break;
        case 14: { // two points mirrored about a line, or about a point (that point is the middle between them)
          const about = k.thirdPos === 0 ? entityOfGeo[k.third] || axisEntity(k.third) : undefined, mid = k.thirdPos ? ref(k.third, k.thirdPos) : undefined;
          if (pa && pb && about && isLine(k.third)) add('symmetric', [pa, pb, about]);
          else if (pa && pb && mid && pa !== pb) {
            let line = entities.find((e) => e.type === 'line' && ((e.p1 === pa && e.p2 === pb) || (e.p1 === pb && e.p2 === pa)))?.id as string | undefined;
            if (!line) { line = `m${kid + 1}`; entities.push({ type: 'line', id: line, p1: pa, p2: pb, construction: true }); }
            add('midpoint', [mid, line]);
          } else skip(k);
          break;
        }
        case 4: if (e1 && e2) add('parallel', [e1, e2]); else skip(k); break;
        case 10: { // two lines; or a line square to a circle or an arc, which is a line through its centre
          const round = isRound(k.first) ? e1 : e2, line = isRound(k.first) ? e2 : e1, c = entities.find((e) => e.id === round)?.c as string | undefined;
          if (e1 && e2 && isLine(k.first) && isLine(k.second)) add('perpendicular', [e1, e2]);
          else if (c && line && isRound(k.first) !== isRound(k.second) && isLine(isRound(k.first) ? k.second : k.first)) { if (!['p1', 'p2'].some((q) => entities.find((e) => e.id === line)?.[q] === c)) add('pointOnLine', [c, line]); }
          else skip(k);
          break;
        }
        case 5: if (e1 && e2) add('tangent', isLine(k.second) && !isLine(k.first) ? [e2, e1] : [e1, e2]); else skip(k); break;
        case 12: if (e1 && e2) add('equal', [e1, e2]); else skip(k); break;
        case 9: { // angle between two lines (value in radians): from the first line's direction to the second's, a line read from its end when the position says 2; one line: from the horizontal axis
          const one = k.second === -2000, f = one ? axisEntity(-1) : e1, s = one ? e1 : e2;
          if (!f || !s || !isLine(k.first) || (!one && !isLine(k.second))) { skip(k); break; }
          const s1 = (one ? 1 : k.firstPos === 2 ? -1 : 1) * (axisSign[f] ?? 1), s2 = (one ? (k.firstPos === 2 ? -1 : 1) : k.secondPos === 2 ? -1 : 1) * (axisSign[s] ?? 1);
          const deg = (k.value * 180) / Math.PI;
          add('angle', mirrored ? [s, f] : [f, s], deg, mirrored ? { s1: s2, s2: s1 } : { s1, s2 }); // turned over, the sense of the angle is the other way
          break;
        }
        case 11: if (e1) add('radius', [e1], k.value); else skip(k); break;
        case 18: if (e1) add('diameter', [e1], k.value); else skip(k); break;
        case 6: case 7: case 8: {
          let a = pa, b = pb;
          if (k.type === 6 && pa && !k.secondPos && e2 && isLine(k.second)) { add('pldist', [pa, e2], Math.abs(k.value)); break; } // a point's distance to a line (or an axis)
          if (!k.secondPos && k.first >= 0 && !pa) { const le = lineEnds(k.first); if (le && isLine(k.first)) [a, b] = le; } // length of a line
          else if (pa && !k.secondPos && k.type !== 6 && k.second === -2000) { a = originPoint(); b = pa; } // a point's own X or Y
          if (a && b && a !== b) {
            const A = pt(a), Q = pt(b), across = (k.type === 7) !== swap;
            if (k.type === 6) add('distance', [a, b], Math.abs(k.value));
            else if (across) { const [lo, hi] = A.x <= Q.x ? [a, b] : [b, a]; add('hdist', [lo, hi], Math.abs(k.value)); }
            else { const [lo, hi] = A.y <= Q.y ? [a, b] : [b, a]; add('vdist', [lo, hi], Math.abs(k.value)); }
          } else skip(k);
          break;
        }
        default: skip(k);
      }
    });
    return { out, dims, skipped, skippedKinds };
  }

  /** dimensions: a bound one follows its variable; every other one is an editable parameter `Sketch.Constraints.Name` */
  function bindDims(sk: Obj, sketchId: string, dims: Array<{ c: Row; k: SketchCons; idx: number }>) {
    const { P, params, featOf, setVar } = ctx;
    const consOf = (part: Parameters<typeof featOf>[0], id: unknown) => (featOf(part, sketchId) as { constraints?: Row[] } | undefined)?.constraints?.find((x) => x.id === id);
    for (const { c, k, idx } of dims) {
      const stored = k.type === 9 ? (k.value * 180) / Math.PI : Math.abs(k.value), label = k.name || `[${idx}]`, formula = P.consPath(sk, k.name, idx);
      const vkey = `${sk.name}.Constraints.${label}`;
      /** the size follows an expression; its own value goes with it, so that the kernel leaves the solved sketch as it is until a variable changes */
      const follow = (x: { expr: string; value: number } | null): boolean => {
        const sign = x && [1, -1].find((q) => Math.abs(q * x.value - stored) <= 1e-6 * Math.max(1, stored)); // (a distance to the other side is a negative number in FreeCAD)
        if (!x || !sign) return false;
        c.expr = sign > 0 ? x.expr : `-(${x.expr})`; c.value = sign * x.value;
        return true;
      };
      if (formula) {
        ctx.usedExpr.add(`${sk.name}.${formula}`);
        const vr = k.name ? P.constraintVar(sk, k.name) : null;
        if (!follow(vr ? { expr: vr.name, value: vr.value } : k.name ? null : P.bound(sk, formula, k.type === 9 ? stored : k.value)) && k.name) warn(sk.name, 'expressions', `constraint ${k.name} is bound by an expression that cannot be used; its number ${stored} is kept`);
        params.push({ path: vkey, set: (part, v) => { const cc = consOf(part, c.id); if (cc) cc.expr = String(v); } });
        continue;
      }
      params.push({ path: vkey, set: (part, v) => {
        const vr = P.peek(vkey);
        if (vr) { setVar(part, vr.name, v); return; }
        const cc = consOf(part, c.id);
        if (cc) cc.expr = String(v); // an expression that differs from the constraint's value is what makes the kernel solve the sketch again
      } });
      ctx.finalizers.push(() => { const vr = P.peek(vkey); if (vr) follow({ expr: vr.name, value: vr.value }); });
    }
  }

  /** Emit (once per place) the sketch of a FreeCAD sketch object; null when a profile curve has no equivalent. `own`: one that nothing else uses. */
  function emitSketch(sk: Obj, own = false): SketchOut | null {
    const key = [sk.name, ...ctx.M.m, ...ctx.M.p].join(' ');
    const had = done.get(key);
    if (!own && had && features.some((f) => f.id === had.sketchId)) return had;
    const mark = features.length, frame = framing(mulPl(ctx.M, placement(sk)), sk);
    const { geo, cons } = readSketch(sk);
    const g = emitCurves(sk, geo, frame, cons);
    const lost = geo.filter((q, i) => !g.entityOfGeo[i] && !q.construction);
    if (lost.length) {
      features.length = mark;
      warn(sk.name, 'sketchGeometry', `${lost.length} profile curve(s) of ${lost.map((q) => q.type.replace('Part::Geom', '')).join(', ')} cannot be mapped, so the sketch cannot be built`);
      return null;
    }
    if (geo.some((q) => q.outer)) {
      geo.forEach((q, i) => { if (q.outer) for (const pos of [1, 2, 3]) { const p = g.points.find((x) => x.id === g.pointOf.get(`${i}:${pos}`)); if (p) p.fixed = true; } });
      warn(sk.name, 'outsideCurves', 'some of its curves are taken from other objects; they are drawn where they are in the file and do not follow a change there');
    }
    const k = emitConstraints(geo, cons, frame, g);
    const sketchId = nextId();
    bindDims(sk, sketchId, k.dims);
    if (k.skipped || g.dropped) warn(sk.name, 'constraints', `${k.skipped} constraint(s)${k.skipped ? ' (' + [...k.skippedKinds].map(([n, c]) => `${c} ${n}`).join(', ') + ')' : ''} and ${g.dropped} geometry item(s) not carried; the geometry keeps FreeCAD's solved positions`);
    const constructionLines = geo.map((q, i) => (q.construction && q.type === 'Part::GeomLineSegment' ? i : -1)).filter((i) => i >= 0);
    features.push({ type: 'sketch', id: sketchId, name: labelOf(sk), plane: frame.plane, points: g.points, entities: g.entities, constraints: k.out });
    attachToFace(sk, frame, sketchId);
    const res: SketchOut = { sketchId, frame, entityOfGeo: g.entityOfGeo, constructionLines };
    if (!own) done.set(key, res);
    return res;
  }

  /** A construction line for an axis given in the part (a point and a direction), in the sketch; null when it does not lie in the sketch's plane. */
  function axisLine(s: { sketchId: string; frame: Frame }, at: V3, dir: V3): string | null {
    const { o, u, v, z } = s.frame, d = add3(at, o, -1);
    if (Math.abs(dot(dir, z)) > 1e-6 || Math.abs(dot(d, z)) > 1e-6) return null;
    const f = features.find((x) => x.id === s.sketchId) as { points: Row[]; entities: Row[] };
    const a = [tidy(dot(d, u)), tidy(dot(d, v))], b = [tidy(dot(dir, u)), tidy(dot(dir, v))];
    let k = f.entities.length + 1;
    while (f.entities.some((e) => e.id === `ax${k}`)) k++;
    const id = `ax${k}`, p1 = `${id}a`, p2 = `${id}b`;
    f.points.push({ id: p1, x: a[0], y: a[1], fixed: true }, { id: p2, x: a[0] + b[0] * 10, y: a[1] + b[1] * 10, fixed: true });
    f.entities.push({ type: 'line', id, p1, p2, construction: true });
    return id;
  }

  /**
   * The position of a primitive that follows expressions (`Placement.Base.x`): two distances from the origin of the sketch, and the distance of its
   * plane. Only where the object stands in the part as its own Placement says; a coordinate that is 0 has no distance to carry the expression.
   */
  function follows(o: Obj, W: Pl, fr: Frame, sk: Feat, planeAt: number) {
    const own = placement(o).p, to = [0, 1, 2].map((i) => `Placement.Base.${'xyz'[i]}`), S = fr.std ? STD[fr.std as keyof typeof STD] : null;
    if (!S || !to.some((k) => ctx.P.hasExpr(o, k)) || add3(W.p, own, -1).some((d) => Math.abs(d) > 1e-9)) return;
    const formula = (dir: V3): { expr: string; value: number } | null => { // along `dir`, one of the axes: its distance from the origin, never negative
      const i = dir.findIndex((c) => Math.abs(c) > 0.5), at = own[i] * dir[i];
      if (Math.abs(at) < 1e-9 || !ctx.P.hasExpr(o, to[i])) return null;
      ctx.usedExpr.add(`${o.name}.${to[i]}`);
      const b = ctx.P.bound(o, to[i], own[i]), sign = Math.sign(b?.value ?? 0) || 1;
      return b && { expr: sign > 0 ? b.expr : `-(${b.expr})`, value: sign * b.value };
    };
    const n = formula(S.n), plane = features[planeAt];
    if (n && plane?.type === 'plane' && plane.mode === 'offset') plane.offset = (plane.offset as number) > 0 ? `=${n.expr}` : `=-(${n.expr})`;
    const point = (sk.points as Row[]).find((p) => p.id === 'o0') as { x: number; y: number; fixed?: boolean } | undefined, x = formula(S.u), y = formula(S.v);
    if (!point || (!x && !y)) return;
    delete point.fixed;
    const cons = sk.constraints as Row[], side = (type: string, level: string, v: number, f: typeof x) => {
      const id = `k${cons.length + 1}`;
      cons.push(Math.abs(v) < 1e-9 ? { id, type: level, refs: ['O', 'o0'] } : { id, type, refs: v > 0 ? ['O', 'o0'] : ['o0', 'O'], value: Math.abs(v), ...(f ? { expr: f.expr, value: f.value } : {}) });
    };
    side('hdist', 'vertical', point.x, x); side('vdist', 'horizontal', point.y, y);
  }

  /** A sketch that no FreeCAD sketch stands for (the outline of a primitive), given the way FreeCAD writes one: on the frame `W`, dimensions named after the property of `o` they show. */
  function draw(W: Pl, geo: SketchGeo[], cons: SketchCons[], name: string, o?: Obj, /** nothing but the outline depends on where it stands */ moves = false): SketchOut {
    const planeAt = features.length, frame = framing(W), g = emitCurves({ name, type: '', props: new Map() }, geo, frame), k = emitConstraints(geo, cons, frame, g), sketchId = nextId();
    features.push({ type: 'sketch', id: sketchId, name, plane: frame.plane, points: g.points, entities: g.entities, constraints: k.out });
    if (o && moves) follows(o, W, frame, features[features.length - 1], planeAt);
    const { P, params, usedExpr, featOf, setVar } = ctx;
    if (o) for (const { c, k: { name: prop } } of k.dims) {
      if (!prop) continue;
      const path = `${o.name}.${prop}`, stored = c.value as number;
      usedExpr.add(path);
      if (Math.abs(stored - pNum(o, prop)) > 1e-9 * Math.max(1, stored)) continue; // a value worked out from the property, not the property
      const b = P.hasExpr(o, prop) ? P.bound(o, prop, stored) : null;
      if (b) { c.expr = b.expr; continue; }
      if (P.hasExpr(o, prop)) continue;
      params.push({ path, set: (part, v) => {
        const vr = P.peek(path);
        if (vr) { setVar(part, vr.name, v); return; }
        const cc = (featOf(part, sketchId) as { constraints?: Row[] } | undefined)?.constraints?.find((x) => x.id === c.id);
        if (cc) cc.expr = String(v);
      } });
      ctx.finalizers.push(() => { const vr = P.peek(path); if (vr) c.expr = vr.name; });
    }
    return { sketchId, frame, entityOfGeo: g.entityOfGeo, constructionLines: geo.map((q, i) => (q.construction ? i : -1)).filter((i) => i >= 0) };
  }

  /** Whether the sketch has been put into the tree for the body and place being read. */
  const names = () => [...new Set([...done].filter(([, v]) => features.some((f) => f.id === v.sketchId)).map(([k]) => k.split(' ')[0]))].filter((n) => objs.has(n));
  return { framing, draw, emitSketch, emitCentres, centresAt, axisLine, names, tidy };
}
export type SketchTools = ReturnType<typeof sketchTools>;
