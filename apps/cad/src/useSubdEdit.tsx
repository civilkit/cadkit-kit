// Edit SubD mode: while a subdivision feature is selected in the history tree, the viewport draws its control cage and the card (SubdPanel) edits it.
// Every edit replaces the cage / creases / corners / level of the feature as one undo step (edit.ts); main.tsx only calls this and switches the
// contextual handles off while `active`.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { EditOp } from '@ck/session';
import type { CageHit, CageMode, Viewport } from '@kit/viewport';
import type { Controller } from './controller';
import { SubdPanel, type PanelReport, type PanelToolsProps, type SubdDisplay } from './subd/SubdPanel';
import { t } from './i18n';
import { subdCmdApi, type SubdCmd } from './subd/commands';
import { subd as subdMaths } from '@ck/part-model';
import { cageProblems, deleteFaceOps, creasedEdges, halfMirrorOps, sideOfSelection, creaseOps, edgeWeight, weightOps, extrudeOps, isPanel, isSubd, levelOps, loopOps, mirrorOps, mirrorProblem, mirrorRebuildOps, mirrorStandsApart, movedData, moveOps, opsFor, rebuildOps, relaxThicknessOps, selectedPoints, shapeOf, thicknessOps, type CageSelection, type SubdFeatureLike } from './subd/edit';
import { sectionOfSketch, type PlaneId, type SketchLike } from './subd/sections';
import { shrinkwrapCage } from './subd/shrinkwrap';
import { EMPTY, boxPicked, count, forMode, growEdges, pick, pickLoop, prune } from './subd/selection';
import { decode as decodeMesh, meshesOf, nearestOnMeshes } from './meshes/meshDoc';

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
  const [display, setDisplay] = useState<SubdDisplay>('both');
  const [sel, setSel] = useState<CageSelection>(EMPTY);
  const [halfMsg, setHalfMsg] = useState<string | null>(null);
  const [delMsg, setDelMsg] = useState<string | null>(null);
  const [step, setStep] = useState('5');
  const [softRadius, setSoftRadius] = useState('0');
  const [slideOnMesh, setSlideOnMesh] = useState(false);
  const [dist, setDist] = useState('10');
  const [wrapOffset, setWrapOffset] = useState('0');
  const [wrapping, setWrapping] = useState(false);
  // body-panel tools (mirror, thickness, the kernel's report, Rebuild from sections)
  const [thick, setThick] = useState('0');
  const [side, setSide] = useState<'back' | 'front'>('back');
  const [mirrorMsg, setMirrorMsg] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [rebuildMsg, setRebuildMsg] = useState<string | null>(null);
  const [report, setReport] = useState<PanelReport | null>(null);
  const [edited, setEdited] = useState(true);
  const [secNotes, setSecNotes] = useState<string[]>([]);
  const [residual, setResidual] = useState<number | null>(null);
  const [planeSel, setPlaneSel] = useState<PlaneId>('xz');
  const ref = useRef({ feature, sel, mode });
  ref.current = { feature, sel, mode };

  // a different feature starts clean; an edit that changed the cage drops what no longer exists
  useEffect(() => { setSel(EMPTY); setArmed(false); setRebuildMsg(null); setMirrorMsg(null); }, [p.selectedId]);
  const fid = feature?.id, fthick = feature?.thickness;
  useEffect(() => { setThick(String(fthick?.t ?? 0)); setSide(fthick?.side ?? 'back'); }, [fid, fthick?.t, fthick?.side]);
  useEffect(() => { const pl = (feature?.symmetry?.plane as { kind?: string; id?: string } | undefined); setPlaneSel(pl?.kind === 'std' && (pl.id === 'xz' || pl.id === 'yz' || pl.id === 'xy' || pl.id === 'front') ? (pl.id === 'front' ? 'xy' : pl.id) : 'xz'); }, [fid, JSON.stringify(feature?.symmetry)]);
  // the kernel's report of this panel, fetched after its fields change (not on every render)
  const panelKey = feature && isPanel(feature) ? JSON.stringify([feature.cage, feature.op, feature.thickness, feature.symmetry, feature.level, feature.creases, feature.corners]) : '';
  useEffect(() => {
    if (!panelKey || !feature) { setReport(null); return; }
    let live = true;
    void p.controller.subdReports().then((rs) => {
      const r = (rs as Array<Record<string, unknown>>).find((x) => x && x.id === feature.id);
      if (!live) return;
      if (!r || typeof r.faces !== 'number') { setReport(null); return; }
      const n = (k: string): number | undefined => (typeof r[k] === 'number' ? (r[k] as number) : undefined);
      setReport({ faces: r.faces as number, exactFaces: n('exactFaces') ?? 0, normalDeviation: n('normalDeviation'), thicknessMin: n('thicknessMin'), thicknessMax: n('thicknessMax'), thickness: feature.thickness?.t, fromSections: feature.source?.kind === 'sections' });
    });
    return () => { live = false; };
  }, [panelKey]);
  // the thickness is committed once typing stops
  useEffect(() => {
    if (!feature || !isPanel(feature)) return;
    const v = Number(thick.replace(',', '.'));
    if (!Number.isFinite(v) || v < 0) return;
    const cur = feature.thickness?.t ?? 0;
    if (Math.abs(v - cur) < 1e-9 && (side === (feature.thickness?.side ?? 'back') || v === 0)) return;
    const h = setTimeout(() => { void p.commitInPlace(thicknessOps(feature, v, side)); }, 700);
    return () => clearTimeout(h);
  }, [thick, side]);
  /** which section sketch can no longer be used and why (a sentence), or null when they all can */
  const sectionsGone = (f: SubdFeatureLike): string | null => {
    const doc = p.controller.document();
    for (const s of f.source?.sections ?? []) {
      const sk = (doc?.features ?? []).find((x) => x.id === s.sketch) as (SketchLike & { name?: string }) | undefined;
      if (!sk) return `The section sketch ${s.sketch} is no longer in the part, so the cage cannot be rebuilt.`;
      const r = sectionOfSketch(sk, sk.type === 'sketch3d' ? null : p.controller.sketchFrameOf(s.sketch));
      if ('why' in r) return `The section sketch ${sk.name || s.sketch} ${r.why}, so the cage cannot be rebuilt.`;
    }
    return null;
  };
  const sectionLines = (f: SubdFeatureLike): Array<Array<[number, number, number]>> | null => {
    const doc = p.controller.document();
    const lines: Array<Array<[number, number, number]>> = [];
    for (const s of f.source?.sections ?? []) {
      const sk = (doc?.features ?? []).find((x) => x.id === s.sketch) as never as SketchLike | undefined;
      const r = sk ? sectionOfSketch(sk, sk.type === 'sketch3d' ? null : p.controller.sketchFrameOf(s.sketch)) : null;
      if (!r || !('line' in r)) return null;
      lines.push(r.line);
    }
    return lines;
  };
  useEffect(() => {
    setArmed(false);
    if (!feature || feature.source?.kind !== 'sections') return;
    const lines = sectionLines(feature);
    try { const r = lines ? rebuildOps(feature, lines) : null; setEdited(r ? r.edited : true); setSecNotes(r ? r.warnings : []); setResidual(r && !r.edited ? r.residual : null); } catch { setEdited(true); setSecNotes([]); setResidual(null); }
  }, [panelKey]);
  useEffect(() => { if (feature?.cage) setSel((s) => prune(s, feature.cage!.points.length, feature.cage!.faces.length)); }, [feature]);

  const visibleMeshes = useMemo(() => { void p.controller.revision; return meshesOf(p.controller.document()).filter((m) => m.visible); }, [p.controller.revision]);
  const moveOptsRef = useRef<{ softRadius: number; slide: boolean; meshes: typeof visibleMeshes }>({ softRadius: 0, slide: false, meshes: [] });
  moveOptsRef.current = { softRadius: Math.max(0, Number(softRadius.replace(',', '.')) || 0), slide: slideOnMesh && visibleMeshes.length > 0, meshes: visibleMeshes };
  const curMoveOpts = () => {
    const o = moveOptsRef.current;
    return {
      ...(o.softRadius > 0 ? { softRadius: o.softRadius } : {}),
      ...(o.slide ? { snapFn: (pt: [number, number, number]) => nearestOnMeshes(o.meshes, pt)?.pos ?? null } : {}),
    };
  };
  useEffect(() => {
    if (slideOnMesh && visibleMeshes.length) for (const m of visibleMeshes) void decodeMesh(m).prepare();
  }, [slideOnMesh, visibleMeshes]);

  useEffect(() => {
    const vp = p.viewport();
    if (!vp || !active || !feature) return;
    // dragging: the cage follows the pointer and the solid is redrawn from `subdMesh` (latest wins); on release the edit is one move of the feature
    const live = { on: true, busy: false, pending: null as null | { ids: number[]; delta: [number, number, number] } };
    const pump = (): void => {
      const job = live.pending;
      if (!job || live.busy || !live.on) return;
      live.pending = null; live.busy = true;
      const d = movedData(feature, job.ids, job.delta, curMoveOpts());
      const faces = d.cage.faces.length;
      void p.controller.subdMesh({ ...d, ...(feature.symmetry ? { symmetry: feature.symmetry } : {}) }, faces > 2000 ? 1 : faces > 300 ? 2 : 3).then((m) => { if (m && live.on) vp.setCagePreview(m); }).finally(() => { live.busy = false; pump(); });
    };
    const sink = {
      pick: (hit: CageHit, additive: boolean) => setSel((s) => pick(s, hit, additive)),
      // a double-click on an edge picks its whole loop (as in Blender and Rhino)
      double: (hit: CageHit, additive: boolean) => { if (hit.kind === 'edge') setSel((s) => pickLoop(additive ? s : EMPTY, feature.cage?.faces ?? [], hit.edge)); else setSel((s) => pick(s, hit, additive)); },
      miss: (additive: boolean) => setSel((s) => pick(s, null, additive)),
      box: (picked: { points: number[]; edges: [number, number][]; faces: number[] }, additive: boolean) => setSel((s) => boxPicked(s, picked, additive)),
      drag: {
        move: (ids: number[], delta: [number, number, number]) => { live.pending = { ids, delta }; pump(); },
        end: async (ids: number[], delta: [number, number, number]) => {
          live.on = false;
          try { await p.commitInPlace(opsFor(feature.id, movedData(feature, ids, delta, curMoveOpts()))); } finally { vp.setCagePreview(null); }
        },
        cancel: () => { live.on = false; vp.setCagePreview(null); },
      },
    };
    if (display === 'skin') {
      vp.setCage(null, null);
      vp.setCageHideModel?.(false);
    } else {
      vp.setCage(shapeOf(feature, sel), sink, mode);
      vp.setCageHideModel?.(display === 'cage');
    }
    return () => { vp.setCage(null, null); vp.setCagePreview(null); vp.setCageHideModel?.(false); };
  }, [active, feature, sel, mode, display]);

  const edit = (ops: EditOp[] | null) => { if (ops) void p.commitInPlace(ops); };
  const num = (s: string): number => { const v = Number(s.replace(',', '.')); return Number.isFinite(v) ? v : 0; };
  const f = feature;
  const panelTools = (g: SubdFeatureLike): PanelToolsProps => {
    const mirrorOn = !!g.symmetry;
    return {
      mirror: mirrorOn, plane: planeSel, mirrorApart: mirrorOn && mirrorStandsApart(g), mirrorProblem: mirrorMsg ?? (mirrorOn ? mirrorProblem(g) : null),
      // an unedited panel is made again from its sections for the new setting (so it is not taken for a hand edit afterwards); an edited one keeps its cage
      onMirror: (on) => {
        setMirrorMsg(null);
        const lines = !edited ? sectionLines(g) : null;
        if (lines) { const r = mirrorRebuildOps(g, on, planeSel, lines); if (r.problem) { setMirrorMsg(r.problem); return; } if (r.ops) { edit(r.ops); return; } }
        if (!on) { edit(mirrorOps(g, false)); return; }
        const why = mirrorProblem(g, planeSel); if (why) { setMirrorMsg(why); return; }
        edit(mirrorOps(g, true, planeSel));
      },
      onPlane: (pl) => {
        setPlaneSel(pl); setMirrorMsg(null);
        if (!g.symmetry) return;
        const lines = !edited ? sectionLines(g) : null;
        if (lines) { const r = mirrorRebuildOps(g, true, pl, lines); if (r.problem) { setMirrorMsg(r.problem); return; } if (r.ops) { edit(r.ops); return; } }
        const why = mirrorProblem(g, pl); if (why) { setMirrorMsg(why); return; }
        edit(mirrorOps(g, true, pl));
      },
      thickness: thick, onThickness: setThick, side, onSide: setSide,
      onRelaxThickness: () => { const v = Math.max(0, num(thick)); if (v > 0) edit(relaxThicknessOps(g, v, side)); },
      canRebuild: g.source?.kind === 'sections', sectionNotes: edited ? [] : secNotes, residual,
      edited, armed, rebuildProblem: rebuildMsg,
      onRebuild: () => {
        setRebuildMsg(null);
        const lines = sectionLines(g);
        if (!lines) { setRebuildMsg(sectionsGone(g) ?? t('subd.panel.sectionsGone')); return; }
        if (edited && !armed) { setArmed(true); setTimeout(() => setArmed(false), 6000); return; }
        try { const r = rebuildOps(g, lines); setArmed(false); if (r) edit(r.ops); } catch (e) { setRebuildMsg((e as Error).message); }
      },
      report,
    };
  };
  const runShrinkwrap = (g: SubdFeatureLike): void => {
    if (!g.cage || !visibleMeshes.length || wrapping) return;
    setWrapping(true);
    const off = num(wrapOffset);
    const pl = (g.symmetry?.plane as { kind?: string; id?: string } | undefined);
    const mirrorPlane = pl?.kind === 'std' && (pl.id === 'xz' || pl.id === 'yz' || pl.id === 'xy' || pl.id === 'front') ? (pl.id === 'front' ? 'xy' : pl.id) : null;
    void (async () => {
      try {
        for (const m of visibleMeshes) await decodeMesh(m).prepare();
        const pts = shrinkwrapCage(g.cage!.points as [number, number, number][], g.cage!.faces, (pt) => nearestOnMeshes(visibleMeshes, pt), { offsetMm: off, mirrorPlane });
        await p.commitInPlace(opsFor(g.id, { cage: { points: pts, faces: g.cage!.faces }, creases: g.creases ?? [], corners: g.corners ?? [] }));
      } finally { setWrapping(false); }
    })();
  };
  // one set of handlers for the card and for the commands (subd/commands.ts)
  const faces = f?.cage?.faces ?? [];
  const doDelete = (): void => {
    if (!f) return;
    const refs = subdMaths.subdFaceRefs((p.controller.document()?.features ?? []) as unknown[], f.id);
    const r = deleteFaceOps(f, sel.faces ?? [], refs);
    setDelMsg(r.problem);
    if (r.ops) { setSel(EMPTY); edit(r.ops); }
  };
  const doHalf = (): void => { if (!f) return; const r = halfMirrorOps(f, planeSel, sideOfSelection(f, sel, planeSel)); setHalfMsg(r.problem); if (r.ops) { setSel(EMPTY); edit(r.ops); } };
  const doCreased = (): void => { if (!f) return; setMode('edge'); setSel({ ...EMPTY, edges: creasedEdges(f) }); };
  const cmdWhy = (c: SubdCmd): string | null => {
    const edges = sel.edges?.length ?? 0, fs = sel.faces?.length ?? 0;
    switch (c) {
      case 'select-loop': case 'select-ring': case 'crease': case 'uncrease': return edges ? null : t('subd.cmd.needEdges');
      case 'select-creased': return f && creasedEdges(f).length ? null : t('subd.cmd.noCreases');
      case 'insert-loop': return edges === 1 ? null : t('subd.cmd.needOneEdge');
      case 'extrude': return !fs ? t('subd.cmd.needFaces') : num(dist) === 0 ? t('subd.cmd.needDist') : null;
      case 'delete-faces': return fs ? null : t('subd.cmd.needFaces');
      case 'mirror-half': return f && !f.symmetry && !f.thickness && f.source?.kind !== 'sections' ? null : t('subd.half.alreadyPanel');
    }
  };
  const cmdRun = (c: SubdCmd): void => {
    if (!f || cmdWhy(c)) return;
    switch (c) {
      case 'select-loop': setSel((s) => growEdges(s, faces, 'loop')); break;
      case 'select-ring': setSel((s) => growEdges(s, faces, 'ring')); break;
      case 'select-creased': doCreased(); break;
      case 'insert-loop': edit(loopOps(f, sel.edges![0])); break;
      case 'extrude': { const r = extrudeOps(f, sel.faces ?? [], num(dist)); if (r) { setSel({ ...EMPTY, faces: r.faces }); edit(r.ops); } break; }
      case 'crease': edit(creaseOps(f, sel.edges ?? [], undefined)); break;
      case 'uncrease': edit(creaseOps(f, sel.edges ?? [], 0)); break;
      case 'delete-faces': doDelete(); break;
      case 'mirror-half': doHalf(); break;
    }
  };
  const cmdRef = useRef({ why: cmdWhy, run: cmdRun });
  cmdRef.current = { why: cmdWhy, run: cmdRun };
  useEffect(() => {
    // the commands read the newest handlers through the ref; the signal changes only with what they depend on, so the ribbon re-asks
    subdCmdApi.value = active && f ? { why: (c) => cmdRef.current.why(c), run: (c) => cmdRef.current.run(c) } : null;
    return () => { subdCmdApi.value = null; };
  }, [active, f, sel, mode, dist, planeSel]);
  const panel = active && f ? (
    <SubdPanel
      display={display} onDisplay={setDisplay}
      mode={mode} onMode={(m) => { setMode(m); setSel((s) => forMode(s, m)); }}
      selected={count(sel)} onClear={() => setSel(EMPTY)}
      step={step} onStep={setStep}
      softRadius={softRadius} onSoftRadius={setSoftRadius}
      {...(visibleMeshes.length ? { slideOnMesh, onSlideOnMesh: setSlideOnMesh } : {})}
      onMove={(axis, sign) => { const d: [number, number, number] = [0, 0, 0]; d[axis] = sign * num(step); edit(moveOps(f, sel, d, curMoveOpts())); }}
      dist={dist} onDist={setDist}
      canExtrude={!!sel.faces?.length && num(dist) !== 0}
      onExtrude={() => { const r = extrudeOps(f, sel.faces ?? [], num(dist)); if (r) { setSel({ ...EMPTY, faces: r.faces }); edit(r.ops); } }}
      canLoop={(sel.edges?.length ?? 0) === 1} onLoop={() => edit(loopOps(f, sel.edges![0]))}
      canGrow={!!sel.edges?.length} onGrow={(kind) => setSel((s) => growEdges(s, faces, kind))}
      canCreased={creasedEdges(f).length > 0} onCreased={doCreased}
      canDelete={!!sel.faces?.length} onDelete={doDelete} deleteProblem={delMsg}
      canCrease={!!sel.edges?.length} onCrease={(on) => edit(creaseOps(f, sel.edges ?? [], on ? undefined : 0))}
      weight={edgeWeight(f, sel.edges ?? [])} onWeight={(w) => edit(weightOps(f, sel.edges ?? [], w))}
      half={{ plane: planeSel, problem: halfMsg, onPlane: (pl) => { setPlaneSel(pl); setHalfMsg(null); },
        onRun: doHalf }}
      level={f.level ?? 1} onLevel={(n) => edit(levelOps(f, n))}
      shrinkwrap={visibleMeshes.length && f.cage ? { offset: wrapOffset, onOffset: setWrapOffset, onRun: () => runShrinkwrap(f), busy: wrapping } : undefined}
      problems={cageProblems(f)}
      panel={isPanel(f) ? panelTools(f) : undefined}
      onDone={p.onDone}
    />
  ) : null;
  return { active, panel, selectedPoints: f ? selectedPoints(f, sel) : [] };
}
