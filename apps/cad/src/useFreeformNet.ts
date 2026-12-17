// The Freeform editor shows the net of its face with the feature's edits applied; dragging a point writes (or adds to) an edit in the draft.
import { useEffect, useRef } from 'preact/hooks';
import type { CageHit } from '@kit/viewport';
import { cageOfNet, isRefusal, pointsOfHit, type FreeformSettings, type NetData, type NetRefusal, type V3 } from './netEdit';
import { addDragEdit, type FfEdit } from './freeformDrag';
import type { NetViewport } from './useNetEdit';

export interface FreeformNetHost { faceNet(face: string, settings?: FreeformSettings): Promise<NetData | NetRefusal | null> }
export interface FreeformNetDeps {
  host: FreeformNetHost;
  vp: () => NetViewport | null;
  /** the feature being edited, with the draft on it; null when no Freeform editor is open */
  eff: Record<string, unknown> | null;
  /** write fields into the draft (the edits) */
  patch(p: Record<string, unknown>): void;
  /** told why there is no net (a refusal code), or null when there is one */
  report?(why: string | null): void;
}
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.round(v) : d);

export function useFreeformNet(d: FreeformNetDeps): void {
  const face = d.eff && Array.isArray(d.eff.faces) && d.eff.faces.length === 1 && typeof d.eff.faces[0] === 'string' ? (d.eff.faces[0] as string) : null;
  const s: FreeformSettings = { degreeU: num(d.eff?.degreeU, 3), degreeV: num(d.eff?.degreeV, 3), spansU: num(d.eff?.spansU, 2), spansV: num(d.eff?.spansV, 2) };
  const settingsKey = JSON.stringify(s);
  const edits = (Array.isArray(d.eff?.edits) ? d.eff!.edits : []) as FfEdit[];
  const editsKey = JSON.stringify(edits);
  const live = useRef(d); live.current = d;
  useEffect(() => {
    const v = d.vp();
    if (!face || !v) { d.report?.(null); return; }
    let gone = false, sel: number[] = [];
    const draw = (net: NetData): void => {
      if (gone) return;
      live.current.report?.(null);
      const install = (): void => { if (!gone) v.setCage(cageOfNet(net, sel), sink, 'point'); };
      const sink = {
        pick: (hit: CageHit, additive: boolean) => { const ids = pointsOfHit(hit); sel = additive ? [...new Set([...sel, ...ids])] : ids; install(); },
        miss: (additive: boolean) => { if (!additive && sel.length) { sel = []; install(); } },
        drag: {
          move: () => {},
          end: async (ids: number[], delta: V3) => { live.current.patch({ edits: addDragEdit(net, JSON.parse(editsKey) as FfEdit[], ids, delta) }); },
          cancel: () => {},
        },
      };
      install();
    };
    // the edit just written is applied by the preview a moment later: read the net once that has had time to run
    const h = setTimeout(() => {
      void d.host.faceNet(face, s).then((r) => {
        if (gone) return;
        if (!r || isRefusal(r) || !r.freeform) { live.current.report?.(r && isRefusal(r) ? r.error : 'noNet'); return; }
        draw(r);
      });
    }, 350);
    return () => { gone = true; clearTimeout(h); v.setCage(null, null); };
  }, [face, settingsKey, editsKey]);
}
