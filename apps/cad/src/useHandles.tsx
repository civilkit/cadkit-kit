// Wires the contextual handles and the canvas context menu into the app: builds the handle session for the current
// selection, hands its handles to the viewport, and runs drags through the controller's preview. main.tsx only calls this.
import { stripHandles } from './keepClear';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Command } from '@kit/ui';
import type { EditOp } from '@ck/session';
import type { Store, SelectionMode } from '@kit/store';
import type { PickMode, Viewport } from '@kit/viewport';
import type { Controller } from './controller';
import { planHandles, type PlanCtx } from './handles/plan';
import { HandleRunner } from './handles/runner';
import { ABOUT_MODES, DEFAULT_ABOUT, ownerShape, planSizeBox, shapeSelection, type AboutMode } from './handles/sizeBox';
import { depthArrowKey, type DepthArrowCtx } from './handles/depthArrow';
import { MoveFields } from './handles/MoveFields';
import { scopeOf } from './variables';
import type { ThreadHandleCtx } from './handles/threadHandle';
import type { HolePlaceCtx } from './handles/holePlace';
import type { HandleCommit, HandleSession } from './handles/session';
import { ContextMenu } from './ContextMenu';
import { SNAP_PX } from './catalog/placer';
import { t } from './i18n';
import { whyNot } from './select/selectCommands';
import { gestureHint, menuItems, selectionKind, stripItems, type MenuItem } from './menuModel';
import { SelectionStrip, stripPlace } from './SelectionStrip';
import { mateEditorOpen } from './assembly/state';
import { safeStorage } from '@kit/platform';
import { useLivePull } from './livePull/useLivePull';

export interface HandlesDeps {
  controller: Controller;
  store: Store;
  viewport(): Viewport | null;
  commands: Command[];
  /** The open sketch's own commands (finish, cancel, construction...), for the right-click menu in a sketch; read when the menu opens. */
  sketchCommands?(): Command[];
  /** Add a feature from ops and open the Editor on it (main's createFeature). */
  create(ops: EditOp[]): Promise<void>;
  /** Commit ops that edit an existing feature in place. */
  commitInPlace(ops: EditOp[]): Promise<void>;
  editingId: string | null;
  /** The row selected in the history tree: a shape feature there shows its size box. */
  selectedId?: string | null;
  sketching: boolean;
  enabled: boolean;
  /** The tool strip beside a selection is on (Settings; default on). */
  strip?: boolean;
  /** A sketch region picked at rest: its strip (Extrude / Cut) shows instead of the selection's. */
  restStrip?: { at: { x: number; y: number; box: DOMRect }; items: MenuItem[]; run(id: string): void } | null;
  /** Pulling flat faces with a live picture (livePull/useLivePull.tsx) is on, and its frame counter. */
  livePull?: boolean;
  frameMeter?: boolean;
  wasmUrl?(): string;
  /** The Thread editor is open on this thread: the length handle at its far end (see handles/threadHandle.ts). */
  thread?: ThreadHandleCtx | null;
  /** The Hole editor is open on a hole that sits on a face: the handle that slides it round the surface (see handles/holePlace.ts). */
  holePlace?: HolePlaceCtx | null;
  /** An Extrude / Cut card is open on a blind or mid-plane extrude: the depth arrow (see handles/depthArrow.ts). */
  depthArrow?: DepthArrowCtx | null;
  /** A handle gesture that edits the open editor's draft (the thread length) hands its patch here instead of committing. */
  onDraftPatch?(patch: Record<string, unknown>): void;
  /** After a handle drag was cancelled: show the editor's own draft again (cancelPreview dropped it). */
  restorePreview?(): void;
}

export function useHandles(p: HandlesDeps) {
  const ref = useRef(p);
  ref.current = p;
  const [hint, setHint] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; hint: string | null } | null>(null);
  const runner = useRef<HandleRunner | null>(null);
  // a drag in progress keeps its handle: the preview it causes changes the thread entry and must not rebuild the handle under the pointer
  const dragging = useRef(false);
  const [tick, setTick] = useState(0);
  const [about, setAboutState] = useState<AboutMode>(() => { const v = safeStorage.get('cad.sizeBoxAbout'); return (ABOUT_MODES as string[]).includes(v ?? '') ? (v as AboutMode) : DEFAULT_ABOUT; });
  const aboutRef = useRef(about);
  aboutRef.current = about;
  const setAbout = (m: AboutMode) => { setAboutState(m); safeStorage.set('cad.sizeBoxAbout', m); };
  const [boxOn, setBoxOn] = useState(false);
  const session = useRef<HandleSession | null>(null);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const fieldsFor = useRef<string | undefined>(undefined);
  const nudge = useRef<{ du: number; dv: number; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  if (!runner.current) {
    runner.current = new HandleRunner({
      preview: async (ops) => { const r = await ref.current.controller.preview(ops, 0); return { ok: r.ok, stale: r.stale, hint: r.hint }; },
      cancelPreview: async () => { await ref.current.controller.cancelPreview(); ref.current.restorePreview?.(); },
      busy: (on) => { dragging.current = on; if (!on) setTick((n) => n + 1); },
      commit: async (c) => {
        if (c.refused) { ref.current.store.notify(c.refused, 'warn'); await ref.current.controller.cancelPreview(); return; }
        // A shared sketch used to wait for an answer in a small dialog; a release that was not answered left the old document and the move was lost.
        // The move now applies to every user at once (undo puts it back) and says so.
        if (c.choices) { ref.current.store.notify(`${c.notice ?? ''} - ${t('sizebox.shared.applied')}`, 'warn'); await ref.current.commitInPlace(c.choices[0].ops); return; }
        if (c.notice) ref.current.store.notify(c.notice, 'warn'); if (c.draft) { ref.current.onDraftPatch?.(c.draft); return; } if (c.create) await ref.current.create(c.ops); else await ref.current.commitInPlace(c.ops); },
      hint: setHint,
      activate: (id) => { if (id === 'move' || id === 'anchor') { fieldsFor.current = session.current?.target; setFieldsOpen(true); } },
    });
  }

  const plan = (): HandleSession | null => {
    const { controller, store } = ref.current;
    const c: PlanCtx = {
      doc: controller.document(), selection: store.selection.value, mode: store.mode.value,
      edges: controller.bodyEdges(), mesh: controller.bodyFaces(), box: controller.bodyBox(),
      editingId: ref.current.editingId, sketching: ref.current.sketching, enabled: ref.current.enabled,
      placement: null,   // the kernel has no moveBody yet: the placement gizmo stays off
      thread: ref.current.thread ?? null,
      holePlace: ref.current.holePlace ?? null,
      viewDir: (ref.current.viewport()?.rayAt(window.innerWidth / 2, window.innerHeight / 2)?.d as [number, number, number] | undefined) ?? null,
      depthArrow: ref.current.depthArrow ?? null,
      tipLimit: (id) => controller.tipLimit(id),
    };
    // a shape (extrude / cut / revolve / hole, picked in the tree or by its faces) shows its size box; edges keep the fillet dot
    if (c.enabled && !c.sketching && !c.editingId) {
      const shapeId = shapeSelection(c.doc, c.selection, c.mode, ref.current.selectedId ?? null);
      if (shapeId) {
        const s = planSizeBox({
          doc: c.doc, shapeId, frameOf: (id) => controller.sketchFrameOf(id), bodyBox: c.box, mode: aboutRef.current,
          edges: c.edges, tipLimit: c.tipLimit, snapTol: (p) => SNAP_PX * (ref.current.viewport()?.worldPerPixel(p) ?? 0),
        });
        if (s) return s;
      }
    }
    return planHandles(c);
  };

  // pulling any flat face: only while no other handles are on screen
  const [handled, setHandled] = useState(false);
  const live = useLivePull({ controller: p.controller, store: p.store, viewport: p.viewport, commitInPlace: p.commitInPlace, wasmUrl: p.wasmUrl ?? (() => ''), on: p.livePull === true && !!p.wasmUrl && !p.sketching && !p.editingId && !handled && !mateEditorOpen.value, others: handled, meter: p.frameMeter === true });

  // Re-plan whenever the selection, the pick mode, the document (revision) or the reasons to hide change.
  const sel = p.store.selection.value;
  const th = p.thread;
  const threadKey = th ? [th.id, th.entry.start, th.entry.dir, th.entry.length, th.maxLength].join('|') : '';
  const arrowKey = depthArrowKey(p.depthArrow);
  const placeKey = p.holePlace ? [p.holePlace.id, p.holePlace.face, ...p.holePlace.at].join('|') : '';
  useEffect(() => {
    const vp = p.viewport();
    if (!vp || dragging.current || live.pull.pulling) return;
    const s = plan();
    session.current = s;
    setHandled(!!s);
    setBoxOn(s?.kind === 'size-box');
    if (!s?.target || s.target !== fieldsFor.current) setFieldsOpen(false);     // a replan after a gesture keeps the fields of the same shape open
    const doc = p.controller.document();
    const onShape = s?.kind === 'size-box' && s.target ? (face: string) => ownerShape(doc, face) === s.target : null;
    if (s || !live.pull.state) vp.setHandles(s ? s.specs : null, s ? runner.current!.sink(s) : null, onShape);
  }, [sel, p.store.mode.value, p.controller.revision, p.editingId, p.selectedId, p.sketching, p.enabled, threadKey, arrowKey, placeKey, tick, about]);
  useEffect(() => () => { p.viewport()?.setHandles(null, null); }, []);

  // Keyboard: Tab opens the typed move; arrow keys nudge the shape by the grid step (Shift 10x, Alt 0.1x). A burst of presses is one edit.
  const flushNudge = () => {
    const n = nudge.current;
    nudge.current = null;
    if (!n) return;
    if (n.timer) clearTimeout(n.timer);
    const c = session.current?.move?.to(n.du, n.dv) ?? null;
    void runner.current!.commit(c);
  };
  useEffect(() => {
    const typing = (el: EventTarget | null): boolean => { const e = el as HTMLElement | null; return !!e && (e.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName)); };
    const key = (e: KeyboardEvent) => {
      const s = session.current;
      if (!s?.move || typing(e.target) || (dragging.current && !nudge.current)) return;
      const a = document.activeElement;
      if (a && a !== document.body && a.tagName !== 'CANVAS') return;     // focus is on a button, the tree, a field: the keys are theirs
      if (e.key === 'Escape' && nudge.current) { e.preventDefault(); e.stopPropagation(); if (nudge.current.timer) clearTimeout(nudge.current.timer); nudge.current = null; void runner.current!.cancel(); return; }
      if (e.ctrlKey || e.metaKey) return;
      if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); fieldsFor.current = s.target; setFieldsOpen(true); return; }
      const dir = e.key === 'ArrowRight' ? [1, 0] : e.key === 'ArrowLeft' ? [-1, 0] : e.key === 'ArrowUp' ? [0, 1] : e.key === 'ArrowDown' ? [0, -1] : null;
      if (!dir) return;
      e.preventDefault(); e.stopPropagation();
      const k = s.move.step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
      const n = nudge.current ?? { du: 0, dv: 0, timer: null };
      if (n.timer) clearTimeout(n.timer);
      n.du += dir[0] * k; n.dv += dir[1] * k;
      n.timer = setTimeout(flushNudge, 350);
      nudge.current = n;
      dragging.current = true;
      runner.current!.drag(s.move.to(n.du, n.dv)?.ops ?? null);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  const onContextMenu = (name: string | null, x: number, y: number, mode: PickMode) => {
    const { store, commands } = ref.current;
    if (ref.current.sketching) { setMenu({ x, y, items: menuItems('sketch', [...commands, ...(ref.current.sketchCommands?.() ?? [])], true), hint: null }); return; }
    const mode2: SelectionMode = mode;
    if (name && !store.selection.value.includes(name)) { store.mode.value = mode2; store.select([name]); }
    else if (!name) store.select([]);
    const kind = selectionKind(store.selection.value, store.mode.value);
    const items = menuItems(kind, commands, true, (id) => whyNot(id, store.mode.value, store.selection.value));
    setMenu({ x, y, items, hint: gestureHint(plan()?.kind ?? null) });
  };

  const menuEl = menu ? (
    <ContextMenu x={menu.x} y={menu.y} items={menu.items} hint={menu.hint}
      onClose={() => setMenu(null)}
      onRun={(id) => { setMenu(null); const c = [...ref.current.commands, ...(ref.current.sketchCommands?.() ?? [])].find((x) => x.id === (id === 'move-body' ? 'triball' : id)); if (c && (c.enabled?.() ?? true)) c.run(); }} />
  ) : null;
  const aboutEl = boxOn ? (
    <div class="sizebox-about" role="radiogroup" aria-label={t('sizebox.about')}>
      <span class="sizebox-about-title">{t('sizebox.about')}</span>
      {ABOUT_MODES.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={about === m} class={about === m ? 'on' : ''} title={t(`sizebox.about.${m}.tip`)} onClick={() => setAbout(m)}>{t(`sizebox.about.${m}`)}</button>
      ))}
    </div>
  ) : <>{live.meanings}{live.meter}</>;
  const info = fieldsOpen ? session.current?.move : undefined;
  const fieldsEl = info ? (
    <MoveFields info={info} values={scopeOf(p.controller.document()).values} onClose={() => setFieldsOpen(false)}
      onApply={(du, dv) => { setFieldsOpen(false); void runner.current!.commit(info.to(du, dv)); }}
      onLock={(pt) => { setFieldsOpen(false); void runner.current!.commit(info.lockTo(pt)); }} />
  ) : null;
  const hintEl = hint ? <div class="handle-hint" role="status">{hint}</div> : live.hint;
  // the tool strip beside a selection: placed where the last plain click on the canvas (no drag) let go
  const [pickAt, setPickAt] = useState<{ x: number; y: number; sel: string; box: DOMRect } | null>(null);
  useEffect(() => {
    let down: { x: number; y: number; box: DOMRect } | null = null;
    const onDown = (e: PointerEvent) => { down = e.target instanceof HTMLCanvasElement && e.button === 0 ? { x: e.clientX, y: e.clientY, box: e.target.getBoundingClientRect() } : null; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down = null; return; }   // an orbit or a box drag: no strip there
      const x = e.clientX, y = e.clientY, box = down.box;
      down = null;
      setTimeout(() => setPickAt({ x, y, box, sel: ref.current.store.selection.value.join('|') }), 0);   // after the pick has updated the selection
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerup', onUp, true);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('pointerup', onUp, true); };
  }, []);
  const selNow = p.store.selection.value;
  const stripOn = p.strip === true && !p.sketching && !p.editingId && !menu && !!pickAt && selNow.length > 0 && pickAt.sel === selNow.join('|');
  const strip = stripOn ? stripItems(selectionKind(selNow, p.store.mode.value), p.commands, true, (id) => whyNot(id, p.store.mode.value, selNow)) : [];
  const host = stripOn ? pickAt!.box : null;
  const at = stripOn && host ? stripPlace(pickAt!.x, pickAt!.y, 8 + strip.reduce((n, i) => n + i.label.length * 6.5 + 20, 0), 34, host) : null;
  const rs = p.restStrip && !menu ? p.restStrip : null;
  const rsAt = rs ? stripPlace(rs.at.x, rs.at.y, 8 + rs.items.reduce((n, i) => n + i.label.length * 6.5 + 20, 0), 34, rs.at.box) : null;
  // no part-editing chips while a mate is being made: the clicks are picks for it
  const stripEl = mateEditorOpen.value ? null : rs && rsAt ? <SelectionStrip items={rs.items} left={rsAt.left} top={rsAt.top} onRun={rs.run} /> : at && strip.length ? (
    <SelectionStrip items={strip} left={at.left} top={at.top}
      handles={stripHandles(p.viewport, pickAt!, () => setPickAt(null))}
      onRun={(id) => { const c = ref.current.commands.find((x) => x.id === (id === 'move-body' ? 'triball' : id)); setPickAt(null); if (c && (c.enabled?.() ?? true)) c.run(); }} />
  ) : null;
  return { onContextMenu, menuEl, hintEl, aboutEl, fieldsEl, stripEl, askEl: null };
}
