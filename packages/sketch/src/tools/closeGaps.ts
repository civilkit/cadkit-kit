/**
 * Close gaps: make an almost closed sketch closed.
 *
 *  - Near loose ends (within `CLOSE_GAP_TOLERANCE`) are joined: the second end moves onto the first and a coincident constraint holds them
 *    (the same step "Join loose ends" in the Extrude panel takes, `closeGaps`).
 *  - A chain that still has two loose ends is closed with one line between them. Click on the chain (or on one of its ends) to close that
 *    chain; a click on empty space does it for the only open chain, and when several are open it asks for a pick.
 * The pointer shows what a click would do (the gap, as a line); after a click the hint says how many ends were joined and chains closed.
 */
import { closeGaps, findGaps } from '../gaps';
import { sketchOpenChains, type SketchChain } from '../shapes';
import type { SketchDraft } from '../types';
import { addLine, pointOf } from './builders';
import type { PreviewShape, Tool, ToolOutput } from './types';

/** Loose ends closer than this are joined without a new line (mm). The Extrude panel's "Join loose ends" uses the same value. */
export const CLOSE_GAP_TOLERANCE = 0.5;

type State = Record<string, never>;

const chainsOf = (d: SketchDraft): SketchChain[] => sketchOpenChains(d as never).filter((c) => c.ends);
const line = (d: SketchDraft, a: string, b: string): PreviewShape => ({ kind: 'line', a: pointOf(d, a), b: pointOf(d, b) });

/** What a click would change: the near pairs (joined) and the chains that would be closed with a line. */
function plan(d: SketchDraft, pickedEntity?: string, pickedPoint?: string): { pairs: ReturnType<typeof findGaps>['pairs']; close: SketchChain[]; open: number } {
  const pairs = findGaps(d, CLOSE_GAP_TOLERANCE).pairs;
  const after = pairs.length ? closeGaps(d, CLOSE_GAP_TOLERANCE).draft : d;
  const chains = chainsOf(after);
  const hit = chains.filter((c) => (pickedEntity && c.entityIds.includes(pickedEntity)) || (pickedPoint && c.ends!.includes(pickedPoint)));
  // the picked point of the old draft may have been merged into another: fall back to the only chain
  const close = hit.length ? hit : chains.length === 1 ? chains : [];
  return { pairs, close, open: chains.length };
}

const out = (draft: SketchDraft, hint: string, preview: PreviewShape[] = [], hintArgs?: Record<string, number>): ToolOutput<State> =>
  ({ state: {}, draft, preview, fields: [], hint, ...(hintArgs ? { hintArgs } : {}) });

export const closeGapsTool: Tool<State> = {
  id: 'close-gaps',
  start: () => ({}),
  step(_s, ev, draft) {
    if (ev.type === 'move') {
      const p = plan(draft, ev.snap?.entityId, ev.snap?.pointId);
      const shapes = [...p.pairs.map((q) => line(draft, q.a.pointId, q.b.pointId)), ...p.close.map((c) => line(draft, c.ends![0], c.ends![1]))];
      return out(draft, shapes.length ? 'app.sketch.hint.closeGaps' : 'app.sketch.hint.noGaps', shapes);
    }
    if (ev.type !== 'click' && !(ev.type === 'key' && ev.key === 'Enter')) return out(draft, 'app.sketch.hint.closeGaps');
    const snap = ev.type === 'click' ? ev.snap : undefined;
    const p = plan(draft, snap?.entityId, snap?.pointId);
    let d = p.pairs.length ? closeGaps(draft, CLOSE_GAP_TOLERANCE).draft : draft;
    // the chains are read again on the joined draft, so the end points are the ones that survive
    const joined = chainsOf(d);
    const want = new Set(p.close.map((c) => c.entityIds[0]));
    let closed = 0;
    for (const c of joined) {
      if (!c.entityIds.some((id) => want.has(id)) && !(joined.length === 1 && p.close.length)) continue;
      d = addLine(d, c.ends![0], c.ends![1]).draft;
      closed++;
    }
    if (!p.pairs.length && !closed) return out(draft, p.open > 1 ? 'app.sketch.hint.pickGap' : 'app.sketch.hint.noGaps');
    const left = chainsOf(d).length;
    return out(d, left ? 'app.sketch.hint.closedSome' : 'app.sketch.hint.closedGaps', [], { joined: p.pairs.length, closed, left });
  },
};
