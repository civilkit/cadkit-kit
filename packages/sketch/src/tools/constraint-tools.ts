/**
 * Constraint tools that act on picks: horizontal, vertical, coincident, equal, parallel, perpendicular, collinear,
 * midpoint, tangent, symmetric, fix, concentric. Each is the same small state machine (`makeConstraintTool`):
 * click what the constraint needs, in any order the kind allows, and ONE constraint is appended; the tool then
 * waits for the next set of picks. A click that does not fit the kind is ignored with `app.sketch.hint.pick.invalid`.
 * A constraint that would add nothing (already there, implied, or contradicting) is refused with a hint:
 * `app.sketch.hint.constraint.exists | redundant | conflict`, and nothing is added.
 *
 * The `refs` of every constraint are in CONSTRAINTS.md. Appending a constraint does not move the geometry; the
 * kernel only re-solves a sketch when asked (see CONSTRAINTS.md "Solving"), and `reportStatus` reads the result.
 *
 * `fromSelection` runs a tool on picks that already exist (the current selection), without clicks.
 */
import type { SketchDraft } from '../types';
import {
  appendSpec, blockers, pickOf, refusal, refusalHint, resolve, HINT,
  type ConstraintKind, type Pick,
} from './constraints';
import { entityShape } from '../select';
import { withoutConstraint } from '../replace';
import { AXIS_KEYS, axisLine, axisPick, axisShape, pruneAxes } from './axisLine';
import type { PreviewShape, Tool, ToolOutput, ToolSettings } from './types';

export interface ConstraintToolState {
  /** What has been picked so far for the next constraint. */
  picks: Pick[];
  /** Origin-axis lines this tool added for a click on a dotted axis; they go again unless a constraint ends up using them. */
  axisMade?: string[];
}

export interface ConstraintTool extends Tool<ConstraintToolState> {
  kind: ConstraintKind;
  /** Apply the tool to an existing selection (ordered picks). */
  fromSelection(picks: readonly Pick[], draft: SketchDraft, settings: ToolSettings): ToolOutput<ConstraintToolState>;
}

const prompt = (kind: ConstraintKind, picked: number) => `app.sketch.hint.${kind}.${picked === 0 ? 'pick' : 'more'}`;

const pickShape = (draft: SketchDraft, p: Pick): PreviewShape[] => {
  if (p.kind !== 'point') return entityShape(draft, p.id) as PreviewShape[];
  const q = draft.points.find((r) => r.id === p.id);
  return q ? [{ kind: 'circle', c: { x: q.x, y: q.y }, r: 0.5 }] : [];
};
/** The picks made so far are drawn highlighted: that also lets keys (the symmetric tool's X / Y axis) reach the tool, which the app only routes to a tool with something on show. */
const view = (state: ConstraintToolState, draft: SketchDraft, hint: string): ToolOutput<ConstraintToolState> =>
  ({ state, draft, preview: state.picks.flatMap((p) => pickShape(draft, p)), fields: [], hint });

/** Feed one more pick to the tool; shared by clicks and `fromSelection`. */
function accept(kind: ConstraintKind, state: ConstraintToolState, draft: SketchDraft, pick: Pick, swap = false): ToolOutput<ConstraintToolState> {
  const picks = [...state.picks, pick];
  const r = resolve(kind, draft, picks);
  if ('hint' in r) return view(state, draft, r.hint);
  if ('more' in r) return view({ picks }, draft, prompt(kind, picks.length));
  const why = refusal(draft, r.spec);
  if (why === 'conflict') {
    // it contradicts a constraint that is there: offer to swap that one for this (Shift while picking does it at once)
    const old = blockers(draft, r.spec).map((id) => draft.constraints.find((c) => c.id === id)!)[0];
    if (old) {
      const replaced = appendSpec(withoutConstraint(draft, old.id), r.spec);
      if (swap) return view({ picks: [] }, replaced, 'app.sketch.hint.constraint.replaced');
      return { ...view({ picks: [] }, draft, refusalHint(why)), replace: { draft: replaced, remove: old.id, type: old.type } };
    }
  }
  if (why) return view({ picks: [] }, draft, refusalHint(why));
  return view({ picks: [] }, appendSpec(draft, r.spec), prompt(kind, 0));
}

export function makeConstraintTool(kind: ConstraintKind): ConstraintTool {
  /** Origin axes are pickable (a click on the dotted line): the fixed construction line on it is added for the pick and taken out again unless a constraint uses it. */
  const withAxes = (inner: Tool<ConstraintToolState>['step']): Tool<ConstraintToolState>['step'] => (state, ev0, draft0, settings, env) => {
    let ev = ev0, draft = draft0, added: string | undefined;
    if (ev0.type === 'click' && ev0.snap?.axisName) {
      const ap = axisPick(draft0, ev0.snap);
      if (ap) { draft = ap.draft; added = ap.made; ev = { ...ev0, snap: { kind: 'grid', at: ev0.snap.at, entityId: ap.pick.id } }; }
    }
    const raw = inner(state, ev, draft, settings, env);
    const made = [...(state.axisMade ?? []), ...(added && raw.draft !== draft0 ? [added] : [])];
    const kept = made.length ? pruneAxes(raw.draft, made, raw.state.picks) : raw.draft;
    const left = made.filter((id) => kept.entities.some((e) => e.id === id) && !kept.constraints.some((c) => c.refs?.includes(id)));
    const hover = ev0.type === 'move' && ev0.snap?.axisName ? [axisShape(kept, ev0.snap.axisName)] : [];
    return { ...raw, draft: kept, state: left.length || state.axisMade ? { ...raw.state, axisMade: left } : raw.state, preview: hover.length ? [...raw.preview, ...hover] : raw.preview };
  };
  return {
    id: kind,
    kind,
    start: () => ({ picks: [] }),
    step: withAxes((state, ev, draft) => {
      switch (ev.type) {
        case 'click': {
          const pick = pickOf(draft, ev.snap);
          if (!pick) return view(state, draft, HINT.none);
          return accept(kind, state, draft, pick, !!ev.mods?.shift);
        }
        case 'key': {
          // Symmetric: after the two points (or circle centres), X / Y takes the origin axis as the mirror line
          const ax = kind === 'symmetric' ? AXIS_KEYS[ev.key.toLowerCase()] : undefined;
          if (ax && state.picks.length === 2 && state.picks.every((p) => p.kind !== 'line')) {
            const made = axisLine(draft, ax);
            const out = accept(kind, state, made.draft, { kind: 'line', id: made.id });
            return out.draft.constraints.length > made.draft.constraints.length ? out : view(out.state, draft, out.hint ?? prompt(kind, 0));   // refused: the axis line is not kept
          }
          return ev.key === 'Escape' ? view({ picks: [] }, draft, prompt(kind, 0)) : view(state, draft, prompt(kind, state.picks.length));
        }
        default: // move, field: nothing to preview or type
          return view(state, draft, prompt(kind, state.picks.length));
      }
    }),
    fromSelection(picks, draft) {
      let out = view({ picks: [] }, draft, prompt(kind, 0));
      for (const pick of picks) out = accept(kind, out.state, out.draft, pick);
      return out;
    },
  };
}

export const horizontalTool = makeConstraintTool('horizontal');
export const verticalTool = makeConstraintTool('vertical');
export const coincidentTool = makeConstraintTool('coincident');
export const equalTool = makeConstraintTool('equal');
export const parallelTool = makeConstraintTool('parallel');
export const perpendicularTool = makeConstraintTool('perpendicular');
export const collinearTool = makeConstraintTool('collinear');
export const midpointTool = makeConstraintTool('midpoint');
export const tangentTool = makeConstraintTool('tangent');
export const symmetricTool = makeConstraintTool('symmetric');
export const fixTool = makeConstraintTool('fix');
export const concentricTool = makeConstraintTool('concentric');
