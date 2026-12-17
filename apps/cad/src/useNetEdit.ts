import { useEffect, useRef } from 'preact/hooks';
import { isNetGrid, netMesh, netRange, type CageHit, type CageMode, type CageShape, type NetGridData } from '@kit/viewport';
import { DRAG_GRID, REST_GRID, cageOfNet, isRefusal, keepAsFreeformOps, movedNet, pointsOfHit, refusalText, whyText, type FreeformSettings, type NetData, type NetRefusal, type V3 } from './netEdit';
import { EMPTY_NET, type NetStore } from './netState';

export interface NetHost {
  revision: number;
  faceNet(face: string, settings?: FreeformSettings): Promise<NetData | NetRefusal | null>;
  /** add the Freeform feature the dragged net stands for as one edit (true when it was added) */
  keepAsFreeform?(ops: Array<{ op: 'add'; feature: Record<string, unknown> }>): Promise<boolean>;
  netCurvature(net: NetData, grid: [number, number]): Promise<NetGridData | NetRefusal | null>;
}
/** The two things of the viewport the command draws with (the cage layer and the preview mesh the cage drag already uses). */
export interface NetViewport {
  setCage(shape: CageShape | null, sink: unknown, mode?: CageMode): void;
  setCagePreview(m: { positions: ArrayLike<number>; normals: ArrayLike<number>; indices: ArrayLike<number>; colors?: ArrayLike<number>; legend?: import('@kit/viewport').Legend } | null): void;
}

/**
 * Shows the control net of the picked face while the command is on: the points are the cage layer's, the surface is the kernel's exact curvature
 * of the net (17 x 17 samples on every step of a drag, 33 x 33 once the point is let go). A drag only moves the picture; the part is not changed.
 */
export function useNetEdit(host: NetHost, store: NetStore, face: string | null, vp: () => NetViewport | null, mode: 'gaussian' | 'mean', blocked: boolean): void {
  const seq = useRef(0);
  const on = store.on.value, tick = store.reset.value, cfg = store.settings.value;
  useEffect(() => {
    const mine = ++seq.current;
    const stale = (): boolean => mine !== seq.current;
    const v = vp();
    if (!on || blocked || !v) { if (store.view.value !== EMPTY_NET) store.view.value = EMPTY_NET; return; }
    if (!face) { store.view.value = EMPTY_NET; return; }
    store.view.value = { state: 'busy' };
    let cur: NetData | null = null;
    let orig: NetData | null = null;
    let sel: number[] = [];
    let range = 0;
    let rest: ReturnType<typeof netMesh> | null = null;
    let dragSeq = 0;
    const live = { busy: false, pending: null as null | { ids: number[]; delta: V3; drag: number } };

    const show = (g: NetGridData, fixed: boolean, moved: boolean, dragging: boolean): void => {
      const m = netMesh(g, mode, fixed && range > 0 ? range : undefined);
      if (!fixed) rest = m;
      v.setCagePreview(m);
      store.view.value = { ...store.view.value, state: 'ok', gaps: m.gaps, moved, dragging };
    };
    const pump = (): void => {
      const job = live.pending;
      if (!job || live.busy || stale() || !cur) return;
      live.pending = null; live.busy = true;
      const n = movedNet(cur, job.ids, job.delta);
      void host.netCurvature(n, DRAG_GRID).then((r) => {
        if (stale() || job.drag !== dragSeq) return;
        if (isNetGrid(r)) show(r, true, true, true);
        else if (isRefusal(r)) store.view.value = { ...store.view.value, text: refusalText(r) };
      }).finally(() => { live.busy = false; pump(); });
    };
    const sink = {
      pick: (hit: CageHit, additive: boolean) => { const ids = pointsOfHit(hit); sel = additive ? [...new Set([...sel, ...ids])] : ids; install(); },
      miss: (additive: boolean) => { if (!additive && sel.length) { sel = []; install(); } },
      drag: {
        move: (ids: number[], delta: V3) => { live.pending = { ids, delta, drag: dragSeq }; pump(); },
        end: async (ids: number[], delta: V3) => {
          dragSeq++; live.pending = null;
          if (stale() || !cur) return;
          cur = movedNet(cur, ids, delta);
          offerKeep();
          const r = await host.netCurvature(cur, REST_GRID);
          if (stale()) return;
          if (isNetGrid(r)) show(r, false, true, false);
          else if (isRefusal(r)) store.view.value = { ...store.view.value, text: refusalText(r), dragging: false, moved: true };
        },
        cancel: () => { dragSeq++; live.pending = null; if (rest) v.setCagePreview(rest); store.view.value = { ...store.view.value, dragging: false }; },
      },
    };
    const install = (): void => { if (cur && !stale()) v.setCage(cageOfNet(cur, sel), sink, 'point'); };
    /** "Keep as Freeform": offered for a Freeform net with a moved point */
    const offerKeep = (): void => {
      const ops = orig && cur ? keepAsFreeformOps(orig, cur) : null;
      store.keeper.value = ops && host.keepAsFreeform ? async () => (stale() ? false : host.keepAsFreeform!(ops)) : null;
    };

    void host.faceNet(face, cfg).then(async (r) => {
      if (stale()) return;
      if (!r) { store.view.value = { state: 'refused', text: refusalText({ error: 'surfaceNetFailed' }) }; return; }
      if (isRefusal(r)) { store.view.value = { state: 'refused', text: refusalText(r) }; return; }
      cur = r; orig = r; store.keeper.value = null;
      const g = await host.netCurvature(r, REST_GRID);
      if (stale()) return;
      store.view.value = { state: 'ok', size: r.size, degree: r.degree, fitDeviation: r.exact ? null : (r.maxDeviation ?? 0), moved: false, ...(r.freeform ? { freeform: r.freeform, ringHeld: true } : {}), ...(r.freeformRefusal ? { ownWhy: whyText(r.freeformRefusal) } : {}) };
      if (isNetGrid(g)) { range = netRange(g, mode); show(g, false, false, false); }
      else if (isRefusal(g)) store.view.value = { ...store.view.value, text: refusalText(g) };
      install();
    });
    return () => {
      seq.current++;   // anything still on its way is dropped
      store.keeper.value = null;
      v.setCage(null, null);
      v.setCagePreview(null);
    };
  }, [on, face, mode, blocked, host.revision, tick, cfg]);
}
