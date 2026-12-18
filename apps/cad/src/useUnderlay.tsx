// All underlay (Image to trace) state, 3D viewport sync, direct drag preview/commit, and tree actions.
import { useEffect, useRef } from 'preact/hooks';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { PartDoc } from '@ck/part-model';
import { rayPlaneUv, type UnderlayShape } from '@kit/viewport';
import { app, controller, platform, store } from './appContext';
import { bytesToBase64Async } from './meshes/meshDoc';
import { t } from './i18n';
import type { Calibration } from './UnderlayPanel';
import {
  MAX_UNDERLAY_BYTES, UNDERLAY_ACCEPT, UNDERLAY_KEY, calibrated, mimeOfName, newUnderlay,
  readImage, shapeOf, underlayById, underlayFor, underlayFrameOf, underlaysOf, withUnderlay, withoutUnderlay,
  type StdUnderlayPlane, type Underlay,
} from './underlay';

export interface UnderlayActions {
  open(id: string): void;
  toggleShown(id: string): void;
  replace(id: string): Promise<void>;
  remove(id: string): void;
  addOnPlane(plane: StdUnderlayPlane): Promise<void>;
}

export interface UseUnderlayDeps {
  doc: PartDoc | null;
  sketching: { id: string; name: string; plane?: string } | null;
  sketchToolId: string | null;
  sketchToolRef: { current: string | null };
  toolTolRef: { current: number };
  calibRef: { current: Calibration | null };
  setCalibState: Dispatch<StateUpdater<Calibration | null>>;
  underlayOpen: string | null;
  setUnderlayOpen: Dispatch<StateUpdater<string | null>>;
  underlayMoveRef: { current: ((id: string, x: number, y: number, commit: boolean) => void) | null };
  redraw: Dispatch<StateUpdater<number>>;
}

export function useUnderlay(d: UseUnderlayDeps) {
  const { doc, sketching, sketchToolId, sketchToolRef, toolTolRef, calibRef, setCalibState, underlayOpen, setUnderlayOpen, underlayMoveRef, redraw } = d;
  const dragPreviewRef = useRef<{ id: string; x: number; y: number } | null>(null);

  const all = underlaysOf(doc);
  const ulNow: Underlay | null = underlayById(all, underlayOpen) ?? (sketching ? underlayFor(all, sketching.id) : null);

  const writeUnderlays = (list: Underlay[]): void => {
    controller.setUndoableExtra(UNDERLAY_KEY, list.length ? list : null);
    redraw((n) => n + 1);
  };

  const changeUnderlay = (patch: Partial<Underlay>): void => {
    if (!ulNow) return;
    writeUnderlays(withUnderlay(underlaysOf(controller.document()), { ...ulNow, ...patch }));
  };

  const setCalib = (c: Calibration | null, at?: { x: number; y: number }): void => {
    calibRef.current = c; setCalibState(c);
    app.viewport?.setSketchTool(!!c || !!sketchToolRef.current);
    const r = Math.max((toolTolRef.current || 1) * 0.7, 0.3);
    const shapes: import('@kit/viewport').SketchPreviewShape[] = [];
    if (c && c.step !== 'a') {
      shapes.push({ kind: 'circle', c: c.a, r });
      const b = c.step === 'dist' ? c.b : at;
      if (b) { shapes.push({ kind: 'line', a: c.a, b }); if (c.step === 'dist') shapes.push({ kind: 'circle', c: c.b, r }); }
    }
    app.viewport?.setSketchPreview(shapes);
  };

  const addUnderlay = async (target?: { sketch?: string; replaceId?: string }): Promise<void> => {
    const existing = target?.replaceId ? underlayById(underlaysOf(controller.document()), target.replaceId) : null;
    const sketchId = existing?.sketch ?? target?.sketch ?? sketching?.id ?? 'front';
    const f = await platform.openFile({ accept: UNDERLAY_ACCEPT });
    if (!f) return;
    const mime = mimeOfName(f.name);
    if (!mime) { store.notify(t('ul.badType', { name: f.name }), 'warn'); return; }
    if (!f.bytes) { store.notify(t('ul.unreadable', { name: f.name, reason: 'no data' }), 'error'); return; }
    if (f.bytes.byteLength > MAX_UNDERLAY_BYTES) { store.notify(t('ul.tooBig', { name: f.name, mb: (f.bytes.byteLength / 1048576).toFixed(1), max: MAX_UNDERLAY_BYTES / 1048576 }), 'warn'); return; }
    let size: { pxW: number; pxH: number };
    try { size = await readImage(f.bytes, mime); } catch (e) { store.notify(t('ul.unreadable', { name: f.name, reason: (e as Error).message }), 'error'); return; }
    const data = await bytesToBase64Async(f.bytes);
    const rec = existing
      ? { ...existing, name: f.name, mime, data, pxW: size.pxW, pxH: size.pxH }
      : newUnderlay(sketchId, f.name, mime, data, size.pxW, size.pxH, 'u' + Date.now().toString(36));
    writeUnderlays(withUnderlay(underlaysOf(controller.document()), rec));
    setCalib(null);
    setUnderlayOpen(rec.id);
    store.notify(t('ul.added', { name: f.name }));
  };

  const underlayTile = (): void => {
    if (sketching) {
      const cur = underlayFor(underlaysOf(controller.document()), sketching.id);
      if (cur) setUnderlayOpen(underlayOpen === cur.id ? null : cur.id);
      else void addUnderlay({ sketch: sketching.id });
      return;
    }
    const list = underlaysOf(controller.document());
    if (list.length) setUnderlayOpen(underlayOpen ? null : list[0].id);
    else void addUnderlay({ sketch: 'front' });
  };

  const calibrateApply = (mm: number): void => {
    const c = calibRef.current;
    if (ulNow && c && c.step === 'dist') {
      const k = calibrated(ulNow, c.a, c.b, mm);
      if (k) { changeUnderlay({ w: k.w, x: k.x, y: k.y }); store.notify(t('ul.calibrated', { mm: String(Math.round(mm * 1000) / 1000) })); }
    }
    setCalib(null);
  };

  const buildShapes = (preview: { id: string; x: number; y: number } | null): UnderlayShape[] => {
    const list = underlaysOf(controller.document());
    const out: UnderlayShape[] = [];
    for (const raw of list) {
      if (!raw.visible) continue;
      const inOwnSketch = !!sketching && raw.sketch === sketching.id;
      if (!inOwnSketch && raw.showIn3d === false) continue;
      const u = preview && preview.id === raw.id ? { ...raw, x: preview.x, y: preview.y } : raw;
      const frame = underlayFrameOf(u, sketching?.id ?? null, controller.sketchFrame(), (id) => controller.sketchFrameOf(id));
      const sh = shapeOf(u, frame);
      if (sh) out.push(sh);
    }
    return out;
  };

  underlayMoveRef.current = (id, x, y, commit) => {
    if (!commit) {
      dragPreviewRef.current = { id, x, y };
      app.viewport?.setUnderlays(buildShapes(dragPreviewRef.current));
      return;
    }
    dragPreviewRef.current = null;
    const list = underlaysOf(controller.document());
    const target = underlayById(list, id);
    if (!target) return;
    writeUnderlays(withUnderlay(list, { ...target, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }));
  };

  const ulKey = all.map((u) => [u.id, u.sketch, u.w, u.x, u.y, u.rot, u.opacity, u.visible, u.showIn3d !== false, u.data.length].join('|')).join(';');
  const featKey = (doc?.features ?? []).map((f) => f.id).join(',');
  useEffect(() => {
    app.viewport?.setUnderlays(buildShapes(dragPreviewRef.current));
  }, [app.viewport, sketching?.id, ulKey, featKey]);

  const canDrag = !!(ulNow && underlayOpen === ulNow.id && ulNow.visible && !ulNow.locked && !calibRef.current && !sketchToolId);
  useEffect(() => {
    app.viewport?.setDraggableUnderlay(canDrag && ulNow ? ulNow.id : null);
  }, [app.viewport, canDrag, ulNow?.id]);

  // 2-point calibration directly in 3D / Ortho view (when not calibrating inside the image's own open sketch)
  const calStep = calibRef.current?.step ?? null;
  const calIn3d = !!(ulNow && calStep && calStep !== 'dist' && (!sketching || ulNow.sketch !== sketching.id));
  useEffect(() => {
    const vp = app.viewport;
    if (!vp || !calIn3d || !ulNow) return;
    const frame = underlayFrameOf(ulNow, sketching?.id ?? null, controller.sketchFrame(), (id) => controller.sketchFrameOf(id));
    if (!frame) return;
    vp.setPlacementHook({
      move: () => {},
      tap: (cx, cy) => {
        const ray = vp.rayAt(cx, cy);
        if (!ray) return;
        const uv = rayPlaneUv(frame, ray.o, ray.d);
        if (!uv) return;
        const p = { x: uv[0], y: uv[1] };
        const cur = calibRef.current;
        if (!cur) return;
        if (cur.step === 'a') setCalib({ step: 'b', a: p });
        else if (cur.step === 'b' && Math.hypot(p.x - cur.a.x, p.y - cur.a.y) > 1e-3) setCalib({ step: 'dist', a: cur.a, b: p });
      },
    });
    return () => { vp.setPlacementHook(null); };
  }, [app.viewport, calIn3d, calStep, ulNow?.id, sketching?.id]);

  useEffect(() => {
    if (underlayOpen && !underlayById(all, underlayOpen)) {
      setUnderlayOpen(null);
      if (calibRef.current) setCalib(null);
    }
  }, [underlayOpen, ulKey]);

  const actions: UnderlayActions = {
    open: (id) => { setCalib(null); setUnderlayOpen(id); },
    toggleShown: (id) => {
      const list = underlaysOf(controller.document());
      const u = underlayById(list, id);
      if (u) writeUnderlays(withUnderlay(list, { ...u, visible: !u.visible }));
    },
    replace: (id) => addUnderlay({ replaceId: id }),
    remove: (id) => {
      writeUnderlays(withoutUnderlay(underlaysOf(controller.document()), id));
      if (underlayOpen === id) { setCalib(null); setUnderlayOpen(null); }
      store.notify(t('ul.removed'));
    },
    addOnPlane: (plane) => addUnderlay({ sketch: plane }),
  };

  return { ulNow, writeUnderlays, changeUnderlay, setCalib, addUnderlay, underlayTile, calibrateApply, underlayActions: actions };
}
