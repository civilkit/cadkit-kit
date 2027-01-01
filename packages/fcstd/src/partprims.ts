// The solid features the Part workbench objects become, and its primitives: a box, a cylinder ... as the outline a person would draw and the
// extrusion or revolution of it, in the frame the object's Placement gives.
import { type Obj, type Pl, type SketchCons, type SketchGeo, EPS, dirBy, dot, handOf, labelOf, mulPl, pNum, placement } from './fcdoc';
import type { Ctx, Feat } from './ctx';
import type { SketchOut, SketchTools } from './fcsketch';

export type Op = 'new' | 'add' | 'cut' | 'intersect';
export const opOf = (op: Op) => (op === 'new' ? 'add' : op);

export function primitiveTools(ctx: Ctx, sketches: SketchTools) {
  const { warn, features, nextId, bind } = ctx, { draw } = sketches;
  const line = (a: [number, number], b: [number, number], construction = false): SketchGeo => ({ type: 'Part::GeomLineSegment', construction, a: { StartX: a[0], StartY: a[1], EndX: b[0], EndY: b[1] } });
  const circle = (x: number, y: number, r: number): SketchGeo => ({ type: 'Part::GeomCircle', construction: false, a: { CenterX: x, CenterY: y, Radius: r } });
  const arc = (x: number, y: number, r: number, a: number, b: number): SketchGeo => ({ type: 'Part::GeomArcOfCircle', construction: false, a: { CenterX: x, CenterY: y, Radius: r, StartAngle: (a * Math.PI) / 180, EndAngle: (b * Math.PI) / 180, NormalZ: 1 } });
  const con = (type: number, f: [number, number], s: [number, number] = [-2000, 0], value = 0, name = ''): SketchCons => ({ name, type, first: f[0], firstPos: f[1], second: s[0], secondPos: s[1], third: -2000, thirdPos: 0, value, driving: true });
  const loop = (pts: Array<[number, number]>) => {
    const p = pts.filter((q, i) => { const r = pts[(i + 1) % pts.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-9; });
    return p.map((q, i) => line(q, p[(i + 1) % p.length]));
  };
  /** the frame whose sketch plane is the local XZ plane (sketch up = local Z) */
  const XZ: Pl = { p: [0, 0, 0], m: [1, 0, 0, 0, 0, -1, 0, 1, 0] };

  /** An extrusion along `dir` (+1: with our sketch plane's normal). */
  function extrude(s: SketchOut, op: Op, dir: number, extra: Feat, name: string): Feat {
    const against = op === 'cut' || op === 'intersect'; // ours cut against the normal
    const f: Feat = { type: 'extrude', id: nextId(), name, op: opOf(op), sketch: s.sketchId, end: 'blind', ...extra, ...(extra.end !== 'mid' && dir > 0 === against ? { flip: true } : {}) };
    features.push(f);
    return f;
  }
  function revolve(s: SketchOut, op: Op, axis: string, angle: number, name: string, extra: Feat = {}): Feat {
    const full = Math.abs(angle) >= 360 - 1e-9, back = angle < 0 !== handOf(ctx.M) < 0;
    const f: Feat = { type: 'revolve', id: nextId(), name, op: opOf(op), sketch: s.sketchId, axis, angle: full ? 360 : Math.abs(angle), ...(full ? {} : extra), ...(!full && back && extra.end !== 'mid' ? { flip: true } : {}) };
    features.push(f);
    return f;
  }

  /** A primitive in its own frame, placed by its Placement. */
  function primitive(o: Obj, kind: string, op: Op): boolean {
    const W = mulPl(ctx.M, placement(o)), name = labelOf(o), n = (k: string, d = 0) => pNum(o, k, d);
    const up = (s: SketchOut) => (dot(dirBy(W, [0, 0, 1]), s.frame.z) > 0 ? 1 : -1);
    const no = (code: string, msg: string) => { warn(o.name, code, msg); return false; };
    if ((kind === 'Cylinder' || kind === 'Prism') && (n('FirstAngle') || n('SecondAngle'))) return no('primitiveAngle', `a slanted ${kind.toLowerCase()} is not mapped`);
    /** the outline in the local XZ plane turned about local Z */
    const turned = (geo: SketchGeo[], cons: SketchCons[], turn: string) => {
      const s = draw(mulPl(W, XZ), geo, cons, `${name} outline`, o), ax = sketches.axisLine(s, W.p, dirBy(W, [0, 0, 1]));
      if (!ax) return no('primitive', 'its axis does not lie in the outline');
      bind(o, turn, revolve(s, op, ax, n(turn, 360), name), 'angle');
      return true;
    };
    /** a section between the axis and a slanted side: the dimensions a person would give it */
    const section = (a: number, b: number, h: number, bottom: string, top: string) => {
      const geo = loop([[0, 0], [a, 0], [b, h], [0, h]]), axis = geo.length - 1, up = a ? 2 : 1;
      if (geo.length < 3) return no('primitive', 'it has no radius');
      return turned(geo, [con(1, [axis, 2], [-1, 1]), con(3, [axis, 0]), con(8, [axis, 2], [axis, 1], h, 'Height'),
        ...(a ? [con(2, [0, 0]), con(7, [0, 1], [0, 2], a, bottom)] : []), ...(b ? [con(2, [up, 0]), top ? con(7, [up, 2], [up, 1], b, top) : con(3, [1, 0])] : [])], 'Angle');
    };
    switch (kind) {
      case 'Box': {
        const L = n('Length'), D = n('Width');
        const s = draw(W, loop([[0, 0], [L, 0], [L, D], [0, D]]), [con(1, [0, 1], [-1, 1]), con(2, [0, 0]), con(3, [1, 0]), con(2, [2, 0]), con(3, [3, 0]), con(7, [0, 1], [0, 2], L, 'Length'), con(8, [0, 1], [3, 1], D, 'Width')], `${name} outline`, o, true);
        bind(o, 'Height', extrude(s, op, up(s), { depth: n('Height') }, name), 'depth');
        return true;
      }
      case 'Cylinder': {
        const r = n('Radius');
        if (n('Angle', 360) < 360 - 1e-9) return section(r, r, n('Height'), 'Radius', ''); // a part of a turn
        const s = draw(W, [circle(0, 0, r)], [con(1, [0, 3], [-1, 1]), con(11, [0, 0], undefined, r, 'Radius')], `${name} outline`, o, true);
        bind(o, 'Height', extrude(s, op, up(s), { depth: n('Height') }, name), 'depth');
        return true;
      }
      case 'Prism': {
        const k = Math.round(n('Polygon', 3)), R = n('Circumradius');
        if (k < 3) return no('primitive', 'a prism needs at least 3 sides');
        const s = draw(W, loop(Array.from({ length: k }, (_, i) => [R * Math.cos((2 * Math.PI * i) / k), R * Math.sin((2 * Math.PI * i) / k)] as [number, number])), [], `${name} outline`, o);
        bind(o, 'Height', extrude(s, op, up(s), { depth: n('Height') }, name), 'depth');
        return true;
      }
      case 'Sphere': {
        const r = n('Radius'), a = n('Angle1', -90), b = n('Angle2', 90), c = n('Angle3', 360), rad = Math.PI / 180;
        if (a === -90 && b === 90 && c === 360) {
          const f: Feat = { type: 'sphere', id: nextId(), name, op: opOf(op), center: [...W.p], radius: r };
          features.push(f); bind(o, 'Radius', f, 'radius');
          return true;
        }
        const p: [number, number] = [r * Math.cos(a * rad), r * Math.sin(a * rad)], q: [number, number] = [r * Math.cos(b * rad), r * Math.sin(b * rad)];
        const pts: Array<[number, number]> = [q, [0, q[1]], [0, p[1]], p];
        return turned([arc(0, 0, r, a, b), ...[0, 1, 2].filter((i) => Math.hypot(pts[i][0] - pts[i + 1][0], pts[i][1] - pts[i + 1][1]) > 1e-9).map((i) => line(pts[i], pts[i + 1]))], [], 'Angle3');
      }
      case 'Cone': return section(n('Radius1'), n('Radius2'), n('Height'), 'Radius1', 'Radius2');
      case 'Torus': {
        if (n('Angle1', -180) !== -180 || n('Angle2', 180) !== 180) return no('primitiveAngle', 'a partial torus tube is not mapped');
        return turned([circle(n('Radius1'), 0, n('Radius2'))], [con(7, [-1, 1], [0, 3], n('Radius1'), 'Radius1'), con(8, [-1, 1], [0, 3], 0), con(11, [0, 0], undefined, n('Radius2'), 'Radius2')], 'Angle3');
      }
      case 'Wedge': { // two rectangles square to local Y
        const at = (y: number): Pl => mulPl(W, { p: [0, y, 0], m: XZ.m });
        const r1 = [n('Xmin'), n('Xmax', 10), n('Zmin'), n('Zmax', 10)], r2 = [n('X2min', 2), n('X2max', 8), n('Z2min', 2), n('Z2max', 8)];
        const box = (r: number[]) => loop([[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]]);
        if ([r1, r2].some((r) => Math.abs(r[1] - r[0]) < EPS || Math.abs(r[3] - r[2]) < EPS)) return no('primitive', 'a wedge that runs to an edge or a point is not mapped');
        const s1 = draw(at(n('Ymin')), box(r1), [], `${name} start`), s2 = draw(at(n('Ymax', 10)), box(r2), [], `${name} end`);
        features.push({ type: 'loft', id: nextId(), name, op: opOf(op), sketches: [s1.sketchId, s2.sketchId] });
        return true;
      }
      default: return no('unsupportedObject', `${kind} is not mapped`);
    }
  }
  return { primitive, extrude, revolve };
}
