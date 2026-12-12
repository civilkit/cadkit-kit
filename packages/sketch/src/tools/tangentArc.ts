/**
 * Tangent arc. Click an existing end point (snap.pointId) where exactly one line or arc ends; that shape fixes the
 * direction. Then click the arc's end: the centre lies on the normal to that direction through the start, equally
 * far from both ends. The result is `arc {c, p1, p2}` in the kernel's counter-clockwise direction (the ends swap
 * when the arc bends to the right of the travel direction) plus a `tangent` constraint.
 *
 * Kernel convention (solver.rs `tangent`, confirmed by real-kernel regeneration in `arcs.kernel.test.ts`):
 * constraint `tangent` has refs `[entityId, entityId]` (the two curves, here the existing shape then the new arc)
 * and the shared end point is auto-detected; we also write `at: pointId` to name it. For line + arc it demands
 * (line direction) perpendicular to (shared point - arc centre); for arc + arc, the two centres and the shared
 * point collinear. Coincidence comes from sharing the point id, so no `coincident` is added.
 *
 * Refused with hints: a start that is not the single free end of a line or arc (`app.sketch.hint.tangentStart`), an
 * end straight along the tangent line, which would be an infinite radius (`app.sketch.hint.tangentAligned`), and
 * an end on the start (`app.sketch.hint.degenerate`). After an arc is placed the chain continues from its end,
 * tangent to it; Escape ends the chain.
 */
import type { DraftEntity, SketchDraft } from '../types';
import { addConstraintOf, addPoint, pointOf } from './builders';
import { addArc, addTangent, angleOf, arcPolyline, ccwTangent, dist, ownersAt, sweepCcw } from './builders-arcs';
import type { FieldSpec, Pt, Tool, ToolOutput, ToolSettings } from './types';

export interface TangentArcState {
  from?: { pointId: string; at: Pt; dir: Pt; entityId: string };
  cursor?: Pt;
  /** A typed radius: previewed while typing (`rLive`), fixed on Enter (`rLock`). The arc then ends where the pointer's direction from the centre meets the circle. */
  rLive?: number;
  rLock?: number;
}

/** Unit direction of travel leaving `pointId` along the continuation of `owner`. */
function leaving(draft: SketchDraft, owner: DraftEntity, pointId: string): Pt {
  const p = pointOf(draft, pointId);
  if (owner.type === 'line') {
    const other = pointOf(draft, (owner.p1 === pointId ? owner.p2 : owner.p1) as string);
    const l = dist(other, p);
    return { x: (p.x - other.x) / l, y: (p.y - other.y) / l };
  }
  const t = ccwTangent(pointOf(draft, owner.c as string), p);
  // the arc runs ccw p1 -> p2: leaving past p2 continues ccw, leaving past p1 continues clockwise
  return owner.p2 === pointId ? t : { x: -t.x, y: -t.y };
}

interface Solved { c: Pt; r: number; left: boolean; end: Pt }
/** The tangent arc from `from` toward `e`; with a radius `fixed` it bends to the pointer's side and ends in the pointer's direction from its centre. */
function solve(from: NonNullable<TangentArcState['from']>, e: Pt, fixed?: number): Solved | 'degenerate' | 'aligned' {
  const w = { x: e.x - from.at.x, y: e.y - from.at.y };
  const len = Math.hypot(w.x, w.y);
  if (len < 1e-9) return 'degenerate';
  const n = { x: -from.dir.y, y: from.dir.x };
  const nw = n.x * w.x + n.y * w.y;
  if (Math.abs(nw) / len < 1e-9) return 'aligned';
  if (fixed !== undefined) {
    const sgn = nw > 0 ? 1 : -1;
    const c = { x: from.at.x + n.x * fixed * sgn, y: from.at.y + n.y * fixed * sgn };
    const v = { x: e.x - c.x, y: e.y - c.y };
    const vl = Math.hypot(v.x, v.y);
    if (vl < 1e-9) return 'degenerate';
    const end = { x: c.x + (v.x / vl) * fixed, y: c.y + (v.y / vl) * fixed };
    if (Math.hypot(end.x - from.at.x, end.y - from.at.y) < 1e-9) return 'degenerate';
    return { c, r: fixed, left: sgn > 0, end };
  }
  const t = (len * len) / (2 * nw);
  return { c: { x: from.at.x + n.x * t, y: from.at.y + n.y * t }, r: Math.abs(t), left: t > 0, end: e };
}
const radiusOf = (s: TangentArcState): number | undefined => s.rLock ?? s.rLive;

function view(state: TangentArcState, draft: SketchDraft, settings: ToolSettings, hint?: string): ToolOutput<TangentArcState> {
  const { from, cursor } = state;
  if (!from || !cursor) return { state, draft, preview: [], fields: [], hint };
  const s = solve(from, cursor, radiusOf(state));
  if (s === 'degenerate' || s === 'aligned') return { state, draft, preview: [{ kind: 'line', a: from.at, b: cursor }], fields: [], hint: hint ?? (s === 'aligned' ? 'app.sketch.hint.tangentAligned' : undefined) };
  const [p, q] = s.left ? [from.at, s.end] : [s.end, from.at];
  const a0 = angleOf(s.c, p);
  const fields: FieldSpec[] = settings.onViewValues === 'off' ? [] : [
    { id: 'radius', label: 'app.sketch.field.radius', value: s.r, locked: state.rLock !== undefined, unit: 'length' },
  ];
  return { state, draft, preview: arcPolyline(s.c, s.r, a0, sweepCcw(a0, angleOf(s.c, q))), fields, hint, pending: ['tangent'] };
}

export const tangentArcTool: Tool<TangentArcState> = {
  id: 'arc-tangent',
  start: () => ({}),
  step(state, ev, draft, settings) {
    switch (ev.type) {
      case 'move': return view({ ...state, cursor: ev.snap?.at ?? ev.at }, draft, settings);
      case 'click': {
        const at = ev.snap?.at ?? ev.at;
        const pointId = ev.snap?.pointId;
        if (!state.from) {
          const owners = pointId ? ownersAt(draft, pointId) : [];
          if (!pointId || owners.length !== 1) return view({ ...state, cursor: at }, draft, settings, 'app.sketch.hint.tangentStart');
          const owner = owners[0];
          return view({ cursor: at, from: { pointId, at: pointOf(draft, pointId), dir: leaving(draft, owner, pointId), entityId: owner.id } }, draft, settings);
        }
        return place(state, at, pointId, draft, settings);
      }
      case 'key': {
        if (ev.key !== 'Escape') return view(state, draft, settings);
        if (state.rLock !== undefined || state.rLive !== undefined) return view({ ...state, rLock: undefined, rLive: undefined }, draft, settings);
        return view({}, draft, settings);
      }
      case 'field': {
        if (!state.from || ev.id !== 'radius') return view(state, draft, settings);
        if (ev.value === null || !Number.isFinite(ev.value) || ev.value <= 0) return view({ ...state, rLock: undefined, rLive: undefined }, draft, settings);
        if (!ev.commit) return view({ ...state, rLive: ev.value }, draft, settings);
        const next = { ...state, rLock: ev.value, rLive: undefined };
        // Enter places the arc at the pointer's side and direction, as typing the last value does in the other tools
        return state.cursor ? place(next, state.cursor, undefined, draft, settings) : view(next, draft, settings);
      }
    }
  },
};

function place(state: TangentArcState, at: Pt, pointId: string | undefined, draft: SketchDraft, settings: ToolSettings): ToolOutput<TangentArcState> {
  if (!state.from) return view(state, draft, settings);
  const R = radiusOf(state);
  const s = solve(state.from, at, R);
  if (s === 'degenerate') return view({ ...state, cursor: at }, draft, settings, 'app.sketch.hint.degenerate');
  if (s === 'aligned') return view({ ...state, cursor: at }, draft, settings, 'app.sketch.hint.tangentAligned');
  let d = draft;
  // with a typed radius the end is where the pointer's direction meets the circle, so it never snaps to an existing point
  let eid = R === undefined && pointId && pointId !== state.from.pointId ? pointId : undefined;
  if (!eid) { const p = addPoint(d, s.end); d = p.draft; eid = p.id; }
  const centre = addPoint(d, s.c);
  d = centre.draft;
  const arc = addArc(d, centre.id, s.left ? state.from.pointId : eid, s.left ? eid : state.from.pointId);
  d = addTangent(arc.draft, state.from.entityId, arc.id, state.from.pointId);
  if (state.rLock !== undefined) d = addConstraintOf(d, 'radius', [arc.id], state.rLock);
  const t = ccwTangent(s.c, s.end);
  const dir = s.left ? t : { x: -t.x, y: -t.y };
  return view({ cursor: s.end, from: { pointId: eid, at: s.end, dir, entityId: arc.id } }, d, settings);
}
