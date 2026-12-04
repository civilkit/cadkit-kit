// Edit SubD mode: while a subdivision feature is selected in the history tree, the viewport draws its control cage and the card (SubdPanel) edits it.
// Every edit replaces the cage / creases / corners / level of the feature as one undo step (edit.ts); main.tsx only calls this and switches the
// contextual handles off while `active`.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { subd } from '@ck/part-model';
import type { EditOp } from '@ck/session';
import type { CageHit, CageMode, Viewport } from '@kit/viewport';
import type { Controller } from './controller';
import { SubdPanel } from './subd/SubdPanel';
import { cageProblems, creaseOps, dataOf, extrudeOps, isSubd, levelOps, loopOps, moveOps, opsFor, selectedPoints, shapeOf, type CageSelection, type SubdFeatureLike } from './subd/edit';
import { EMPTY, count, forMode, pick, prune } from './subd/selection';

export interface SubdEditDeps {
  controller: Controller;
  viewport(): Viewport | null;
  /** The feature picked in the history tree. */
  selectedId: string | null | undefined;
  /** Commit ops that edit an existing feature in place (one undo step). */
  commitInPlace(ops: EditOp[]): Promise<void>;
  /** Another editor or a sketch is open: the cage is not drawn. */
  busy: boolean;
  /** Leave the mode (deselect the feature). */
  onDone(): void;
}

export function useSubdEdit(p: SubdEditDeps) {
  const feature = useMemo(() => {
    void p.controller.revision;
    const f = ((p.controller.document()?.features ?? []) as unknown as SubdFeatureLike[]).find((x) => x.id === p.selectedId);
    return isSubd(f) && !f.suppressed ? f : null;
  }, [p.controller.revision, p.selectedId]);
  const active = !!feature && !p.busy;
  const [mode, setMode] = useState<CageMode>('point');
  const [sel, setSel] = useState<CageSelection>(EMPTY);
  const [step, setStep] = useState('5');
  const [dist, setDist] = useState('10');
  const ref = useRef({ feature, sel, mode });
  ref.current = { feature, sel, mode };

  // a different feature starts clean; an edit that changed the cage drops what no longer exists
  useEffect(() => { setSel(EMPTY); }, [p.selectedId]);
  useEffect(() => { if (feature?.cage) setSel((s) => prune(s, feature.cage!.points.length, feature.cage!.faces.length)); }, [feature]);

  useEffect(() => {
    const vp = p.viewport();
    if (!vp || !active || !feature) return;
    // dragging: the cage follows the pointer and the solid is redrawn from `subdMesh` (latest wins); on release the edit is one move of the feature
    const live = { on: true, busy: false, pending: null as null | { ids: number[]; delta: [number, number, number] } };
    const pump = (): void => {
      const job = live.pending;
      if (!job || live.busy || !live.on) return;
      live.pending = null; live.busy = true;
      const d = subd.movePoints(dataOf(feature), job.ids, job.delta);
      const faces = d.cage.faces.length;
      void p.controller.subdMesh(d, faces > 2000 ? 1 : faces > 300 ? 2 : 3).then((m) => { if (m && live.on) vp.setCagePreview(m); }).finally(() => { live.busy = false; pump(); });
    };
    const sink = {
      pick: (hit: CageHit, additive: boolean) => setSel((s) => pick(s, hit, additive)),
      miss: (additive: boolean) => setSel((s) => pick(s, null, additive)),
      drag: {
        move: (ids: number[], delta: [number, number, number]) => { live.pending = { ids, delta }; pump(); },
        end: async (ids: number[], delta: [number, number, number]) => {
          live.on = false;
          try { await p.commitInPlace(opsFor(feature.id, subd.movePoints(dataOf(feature), ids, delta))); } finally { vp.setCagePreview(null); }
        },
        cancel: () => { live.on = false; vp.setCagePreview(null); },
      },
    };
    vp.setCage(shapeOf(feature, sel), sink, mode);
    return () => { vp.setCage(null, null); vp.setCagePreview(null); };
  }, [active, feature, sel, mode]);

  const edit = (ops: EditOp[] | null) => { if (ops) void p.commitInPlace(ops); };
  const num = (s: string): number => { const v = Number(s.replace(',', '.')); return Number.isFinite(v) ? v : 0; };
  const f = feature;
  const panel = active && f ? (
    <SubdPanel
      mode={mode} onMode={(m) => { setMode(m); setSel((s) => forMode(s, m)); }}
      selected={count(sel)} onClear={() => setSel(EMPTY)}
      step={step} onStep={setStep}
      onMove={(axis, sign) => { const d: [number, number, number] = [0, 0, 0]; d[axis] = sign * num(step); edit(moveOps(f, sel, d)); }}
      dist={dist} onDist={setDist}
      canExtrude={!!sel.faces?.length && num(dist) !== 0}
      onExtrude={() => { const r = extrudeOps(f, sel.faces ?? [], num(dist)); if (r) { setSel({ ...EMPTY, faces: r.faces }); edit(r.ops); } }}
      canLoop={(sel.edges?.length ?? 0) === 1} onLoop={() => edit(loopOps(f, sel.edges![0]))}
      canCrease={!!sel.edges?.length} onCrease={(on) => edit(creaseOps(f, sel.edges ?? [], on ? undefined : 0))}
      level={f.level ?? 1} onLevel={(n) => edit(levelOps(f, n))}
      problems={cageProblems(f)}
      onDone={p.onDone}
    />
  ) : null;
  return { active, panel, selectedPoints: f ? selectedPoints(f, sel) : [] };
}
