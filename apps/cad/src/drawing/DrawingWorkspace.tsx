// The Drawings workspace: a sheet shown as SVG in the viewport area, with the view / annotation tools, the sheet and title block
// panel, and PDF / SVG / DXF / print output. The sheet is data (`DrawingDoc`) kept in the part document; the views are projected
// again by the kernel whenever the part changes.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { t } from '../i18n';
import {
  SCALES, SHEET_NAMES, STD_FRAMES, stdFrames, STD_NAMES, emptyDrawing, fmtLength, newId, removeView, sanitizeDrawing, sheetSize, viewScale, fromSheet,
  type DDim, type DrawingDoc, type DView, type V2, type ViewData,
} from './model';
import { autoBalloons, autoDims, centerFeatures, dimFromPicks, pickPolys, pickShape, pickTarget, samePick, type DimPick, type HoleInfo } from './geom';
import { cacheViews, addAux, addDetail, addProjected, addSection, fetchViews, moveView, nudgeClear, sideOfPoint, standardViews, snapView, clampView, withProjection, type DrawingQuery, type Guide } from './layout';
import { dataOf, dimMeasure, placer, refreshDims, renderSheet, toSvg, viewBox, type BomRow, type Prim } from './render';
import { hitAnnotation, textBox } from './hit';
import { drawingHistory } from './history';
import { hitTolMm, isDoubleTap, pinchCam, zoomAbout, type Cam, type Pt } from './gesture';
import { holeInfos } from './kernel';
import { viewFailureText } from './viewError';
import { settleCallouts } from './placement';
import { massText } from '../inspect/mass';
import { printSvg, tablesCsv, toDxf, toPdf } from './output';
import { componentOfName, insertIds } from '../assembly/model';
import { projectedFrame, type ViewFailure } from './model';
import { numberAttrs, Ribbon, textAttrs, type Command, type RibbonLayout } from '@kit/ui';
import './drawing.css';

export interface DrawingHost {
  partName: string; material: string;
  /** which way the part is up on screen: the standard views follow it */
  upAxis: 'y' | 'z';
  /** the `drawing` field of the part document */
  stored: unknown;
  features: Array<Record<string, unknown>>;
  /** changes whenever the part changes: views are projected again */
  revision: string;
  query: DrawingQuery | null;
  hasBody: boolean;
  /** pitch of thread sizes, `standard|size` -> mm */
  pitches(): Promise<Record<string, number>>;
  /** mass of the part in grams, when the material is known */
  mass(): Promise<number | null>;
  /** bill of materials rows for an assembly ([] for a part) */
  bom(): Promise<BomRow[]>;
  onChange(d: DrawingDoc): void;
  save(name: string, data: string | Uint8Array, mime: string): Promise<void>;
  notify(text: string, level?: 'info' | 'warn' | 'error'): void;
  close(): void;
}

type Tool = 'select' | 'dim' | 'proj' | 'section' | 'detail' | 'aux' | 'note' | 'balloon' | 'finish' | 'fcf';

/** The Drawing ribbon's groups (Views, Annotate, Output, Edit), as the Part ribbon groups its tools. Commands a sheet does not have (no
 *  bill of materials: no Auto balloons; no tables: no CSV) are simply left out by the ribbon. */
/** The short name under a ribbon icon, where the full one is too long (the tooltip keeps the full name). */
const caption = (id: string): string | undefined => ({
  'dwg-back': t('drawing.rb.dwg-back'), 'dwg-standard': t('drawing.rb.dwg-standard'), 'dwg-projected': t('drawing.rb.dwg-projected'),
  'dwg-section': t('drawing.rb.dwg-section'), 'dwg-detail': t('drawing.rb.dwg-detail'), 'dwg-aux': t('drawing.rb.dwg-aux'),
  'dwg-auto-dim': t('drawing.rb.dwg-auto-dim'), 'dwg-auto-balloons': t('drawing.rb.dwg-auto-balloons'), 'dwg-finish': t('drawing.rb.dwg-finish'),
  'dwg-fcf': t('drawing.rb.dwg-fcf'), 'dwg-csv': t('drawing.rb.dwg-csv'), 'dwg-fit': t('drawing.rb.dwg-fit'),
} as Record<string, string>)[id];

const DWG_LAYOUT: RibbonLayout = {
  drawing: [
    { id: 'dwgSheet', entries: ['dwg-back', 'dwg-select'], pinned: true },
    { id: 'dwgViews', entries: ['dwg-standard', { slot: 'dwg-add-view', ids: STD_NAMES.map((n) => 'dwg-add-' + n), menu: true, icon: 'dwg-add-view', title: 'drawing.addView' }, 'dwg-projected', 'dwg-section', 'dwg-detail', 'dwg-aux', 'dwg-tidy'] },
    { id: 'dwgAnnotate', entries: ['dwg-dim', 'dwg-auto-dim', 'dwg-note', 'dwg-balloon', 'dwg-auto-balloons', 'dwg-finish', 'dwg-fcf'] },
    { id: 'dwgOutput', entries: ['dwg-pdf', 'dwg-svg', 'dwg-dxf', 'dwg-csv', 'dwg-print'] },
    { id: 'dwgEdit', entries: ['dwg-undo', 'dwg-redo', 'dwg-delete', 'dwg-fit'] },
  ],
};
type Sel = { kind: 'view' | 'dim' | 'note' | 'balloon' | 'title' | 'bom' | 'label' | 'table' | 'center'; id: string; /** center: the view it is on */ view?: string } | null;
const PX = 3.7795;      // css pixels per mm at zoom 1

const stem = (s: string): string => (s || 'drawing').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'drawing';
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const frameSig = (d: DrawingDoc): string => JSON.stringify(d.views.map((v) => [v.id, v.kind, v.x, v.y, v.parent, v.cut, v.side]));

export function DrawingWorkspace(p: { host: DrawingHost }): JSX.Element {
  const { host } = p;
  const [doc, setDoc] = useState<DrawingDoc>(() => sanitizeDrawing(host.stored, host.partName, host.material));
  const docRef = useRef(doc); docRef.current = doc;
  const [data, setData] = useState<Record<string, ViewData | undefined>>({});
  const dataRef = useRef(data); dataRef.current = data;
  const lastFail = useRef('');
  const [sel, setSel] = useState<Sel>(null);
  const selRef = useRef<Sel>(null); selRef.current = sel;
  const selAtDown = useRef<Sel>(null);   // the selection before the first finger of a gesture: a pinch that starts on a view gives it back
  const openPending = useRef(false);
  const [tool, setTool] = useState<Tool>('select');
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(0);
  const [pitches, setPitches] = useState<Record<string, number>>({});
  const [bom, setBom] = useState<BomRow[]>([]);
  const [hover, setHover] = useState<{ view: string; pick: DimPick } | null>(null);
  const [hoverCenter, setHoverCenter] = useState<string | null>(null);
  /** what a click would pick in Select mode (an annotation, else the view under the pointer) */
  const [hoverSel, setHoverSel] = useState<{ kind: string; id: string; view?: string } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [pend, setPend] = useState<{ view: string; picks: DimPick[]; radial: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ kind: string; pts: number[]; r?: number; c?: V2 } | null>(null);
  const [cam, setCam] = useState<{ x: number; y: number; k: number }>({ x: 20, y: 20, k: 1 });
  const camRef = useRef(cam); camRef.current = cam;
  const stage = useRef<HTMLDivElement>(null);
  const sheetEl = useRef<HTMLDivElement>(null);
  const drag = useRef<null | { kind: 'pan'; x: number; y: number; cx: number; cy: number } | { kind: 'item'; sel: NonNullable<Sel>; start: V2; moved: boolean; base: DrawingDoc } | { kind: 'detail'; view: string; c: V2 } | { kind: 'projParent'; view: string } | { kind: 'pinch'; cam: Cam; ids: [number, number]; a0: Pt; b0: Pt }>(null);
  // fingers down on the stage (client px), a tap waiting for its finger to lift, and the last tap (for the double tap)
  const ptrs = useRef(new Map<number, Pt>());
  const tap = useRef<null | { id: number; x: number; y: number; shift: boolean; cam: Cam }>(null);
  const lastTap = useRef<null | { t: number; x: number; y: number }>(null);
  const fitK = useRef(1);
  const projParent = useRef<string | null>(null);
  // Shift as a button: the radius of a circle, a note with a leader, a horizontal cut (a touch screen has no Shift key)
  const [alt, setAlt] = useState(false);
  const altRef = useRef(false); altRef.current = alt;
  const [askStd, setAskStd] = useState(false);   // Standard views over a sheet that already has views: asks first
  const pitchesRef = useRef<Record<string, number>>({});

  // undo / redo of sheet edits (the part has its own history: Ctrl+Z here is the sheet's). Typing in one field is one step.
  const undoStack = useRef<DrawingDoc[]>([]);
  const redoStack = useRef<DrawingDoc[]>([]);
  const lastPush = useRef(0);
  const remember = (before: DrawingDoc, coalesce = false) => {
    const now = Date.now();
    if (!(coalesce && now - lastPush.current < 900)) { undoStack.current.push(before); if (undoStack.current.length > 100) undoStack.current.shift(); }
    lastPush.current = now; redoStack.current = [];
  };
  const commit = (next: DrawingDoc, coalesce = false) => { cacheViews(host.revision, next, dataRef.current); if (next !== docRef.current) remember(docRef.current, coalesce); docRef.current = next; setDoc(next); host.onChange(next); };
  /** A change the part made (mass, regenerated dimensions): saved but not a step of the user's history. */
  const quiet = (next: DrawingDoc) => { docRef.current = next; setDoc(next); host.onChange(next); };
  const undo = () => { const p = undoStack.current.pop(); if (!p) return; redoStack.current.push(docRef.current); docRef.current = p; setDoc(p); host.onChange(p); setSel(null); };
  const redo = () => { const p = redoStack.current.pop(); if (!p) return; undoStack.current.push(docRef.current); docRef.current = p; setDoc(p); host.onChange(p); setSel(null); };
  // the app's Undo / Redo act on this sheet while it is open
  drawingHistory.current = { undo, redo, canUndo: () => undoStack.current.length > 0, canRedo: () => redoStack.current.length > 0 };
  useEffect(() => () => { drawingHistory.current = null; }, []);
  const update = (fn: (d: DrawingDoc) => DrawingDoc, coalesce = false) => commit(fn(docRef.current), coalesce);

  // ---- keep the title block's part-derived fields and the views in step with the part -------------------------------------
  const sig = frameSig(doc);
  useEffect(() => {
    let dead = false;
    (async () => {
      if (!host.query || !host.hasBody || !docRef.current.views.length) { setData({}); return; }
      setBusy(true);
      try {
        const d = await fetchViews(docRef.current, host.query, undefined, { cacheKey: host.revision, onError: (id, f) => { if (!dead) failed(docRef.current, id, f); }, onView: (id, g) => { if (!dead) { dataRef.current = { ...dataRef.current, [id]: g }; setData(dataRef.current); } } });
        if (dead) return;
        setData(d);
        const r = refreshDims(docRef.current, d);
        setLost(r.lost.length);
        if (!same(r.dims, docRef.current.dims)) quiet({ ...docRef.current, dims: r.dims });
      } finally { if (!dead) setBusy(false); }
    })();
    return () => { dead = true; };
  }, [sig, host.revision, host.hasBody]);
  useEffect(() => {
    let dead = false;
    (async () => {
      const pitches = await host.pitches();
      pitchesRef.current = pitches;
      if (!dead) setPitches(pitches);
      const rows = await host.bom();
      if (!dead) setBom(rows);
      const m = await host.mass();
      if (!dead && m !== null) {
        const text = massText(m);
        if (docRef.current.title.mass !== text && (docRef.current.title.mass === '' || /^[\d.]+ (g|kg)$/.test(docRef.current.title.mass))) quiet({ ...docRef.current, title: { ...docRef.current.title, mass: text } });
      }
    })();
    return () => { dead = true; };
  }, [host.revision]);
  // the part's name / material fill the title block while the user has not typed their own
  useEffect(() => {
    const d = docRef.current;
    const patch: Partial<DrawingDoc['title']> = {};
    if (!d.title.title) patch.title = host.partName;
    if (!d.title.material) patch.material = host.material;
    if (Object.keys(patch).length) quiet({ ...d, title: { ...d.title, ...patch } });
  }, [host.partName, host.material]);

  // ---- rendering ----------------------------------------------------------------------------------------------------------
  const size = sheetSize(doc.sheet);
  const holes: HoleInfo[] = useMemo(() => holeInfos(host.features as never, (std, size) => pitches[`${std}|${size}`] ?? null), [host.revision, pitches]);
  const calloutOf = useMemo(() => (f: string) => holes.find((h) => h.feature === f)?.text ?? null, [holes]);
  const prims: Prim[] = useMemo(() => renderSheet({ doc, data, callout: calloutOf, bom }), [doc, data, calloutOf, bom]);
  const svg = useMemo(() => toSvg(prims, size, { interactive: true, selected: sel?.id ?? null }), [prims, sel?.id, doc.sheet.size, doc.sheet.orientation]);

  const fit = () => {
    const el = stage.current; if (!el || !el.clientWidth) return;
    const k = Math.min((el.clientWidth - 40) / (size[0] * PX), (el.clientHeight - 40) / (size[1] * PX));
    fitK.current = k;
    setCam({ k, x: (el.clientWidth - size[0] * PX * k) / 2, y: (el.clientHeight - size[1] * PX * k) / 2 });
  };
  useEffect(() => { fit(); }, [doc.sheet.size, doc.sheet.orientation]);
  const userCam = useRef(false);
  useEffect(() => {
    const el = stage.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (!userCam.current) fit(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc.sheet.size, doc.sheet.orientation]);

  const mm = (e: { clientX: number; clientY: number }): V2 => {
    const r = sheetEl.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * size[0], ((e.clientY - r.top) / r.height) * size[1]];
  };
  const viewAt = (pt: V2): DView | null => {
    const d = docRef.current;
    let best: { v: DView; area: number } | null = null;
    for (const v of d.views) {
      const g = dataOf({ doc: d, data: dataRef.current }, v);
      if (!g) continue;
      const b = viewBox(d, v, g);
      const m = 3;
      if (pt[0] >= b.x0 - m && pt[0] <= b.x1 + m && pt[1] >= b.y0 - m && pt[1] <= b.y1 + m) {
        const area = (b.x1 - b.x0) * (b.y1 - b.y0);
        if (!best || area < best.area) best = { v, area };
      }
    }
    return best?.v ?? null;
  };
  const toView = (v: DView, pt: V2): V2 => {
    const g = dataOf({ doc: docRef.current, data: dataRef.current }, v)!;
    if (v.kind === 'detail' && v.circle) { const s = viewScale(docRef.current, v); return [v.circle.c[0] + (pt[0] - v.pos[0]) / s, v.circle.c[1] - (pt[1] - v.pos[1]) / s]; }
    return fromSheet(v, g, viewScale(docRef.current, v), pt[0], pt[1]);
  };

  // ---- actions ------------------------------------------------------------------------------------------------------------
  const note = (key: string, level: 'info' | 'warn' | 'error' = 'info', params?: Record<string, string | number>) => host.notify(t(key, params), level);
  /** Tell the user why a view is missing (once per reason, not at every refresh) instead of leaving a silent gap. */
  const failed = (d: DrawingDoc, id: string, f: ViewFailure) => {
    const text = viewFailureText(f, d.views.find((v) => v.id === id)?.kind, t);
    if (lastFail.current === text) return;
    lastFail.current = text; host.notify(text, 'error');
  };
  const needQuery = (): DrawingQuery | null => { if (!host.query || !host.hasBody) { note('drawing.msg.nothing', 'warn'); return null; } return host.query; };

  const holesNow = (): HoleInfo[] => holeInfos(host.features as never, (std, size) => pitchesRef.current[`${std}|${size}`] ?? null);
  const calloutText = (f: string): string | null => holesNow().find((h) => h.feature === f)?.text ?? null;
  const doStandard = async () => {
    const q = needQuery(); if (!q) return;
    setBusy(true);
    try {
      const r = await standardViews(docRef.current, q, undefined, bom.length ? bom.length * 6 + 12 : 0, undefined, p.host.upAxis);
      setData(r.data); dataRef.current = r.data;
      let next = r.doc;
      const dims: DDim[] = next.views.filter((v) => v.kind !== 'std' || v.label === 'Front').flatMap((v) => (r.data[v.id] ? autoDims(r.data[v.id]!, v, holesNow()) : []));
      next = settleCallouts({ ...next, dims }, r.data, calloutText);
      commit(next);
      setSel(null);
    } finally { setBusy(false); }
  };
  const addStdView = async (name: string) => {
    const q = needQuery(); if (!q) return;
    const fr = stdFrames(p.host.upAxis)[name]!;
    const d = docRef.current;
    const v: DView = { id: newId('V', d.views.map((x) => x.id)), kind: 'std', label: fr.label, x: fr.x, y: fr.y, pos: [size[0] / 2, size[1] / 2 - 20], scale: null, hidden: true, tangent: false, centerlines: true, showLabel: true };
    const d2 = { ...d, views: [...d.views, v] };
    const nd = await fetchViews(d2, q, [v.id]);
    if (!nd[v.id]) return;
    const all = { ...dataRef.current, ...nd };
    v.pos = nudgeClear(d2, all, v, [1, 0.3]);
    setData(all); dataRef.current = all;
    commit(d2); setSel({ kind: 'view', id: v.id });
  };
  const doAutoDim = () => {
    const d = docRef.current;
    const targets = sel?.kind === 'view' ? d.views.filter((v) => v.id === sel.id) : d.views.filter((v) => v.kind !== 'detail' && v.label !== 'Isometric');
    if (!targets.length) { note('drawing.msg.noViews', 'warn'); return; }
    const ids = new Set(targets.map((v) => v.id));
    const fresh = targets.flatMap((v) => (dataRef.current[v.id] ? autoDims(dataRef.current[v.id]!, v, holesNow()) : []));
    commit(settleCallouts({ ...d, dims: [...d.dims.filter((x) => !ids.has(x.view)), ...fresh] }, dataRef.current, calloutText));
  };
  /** Tidy: untied views go back to their alignment, views that sit on each other are pushed apart, callouts are placed again. */
  const doTidy = () => {
    const d0 = docRef.current;
    if (!d0.views.length) { note('drawing.msg.noViews', 'warn'); return; }
    let d: DrawingDoc = { ...d0, views: d0.views.map((v) => (v.free ? { ...v, free: undefined } : v)) };
    for (const v of d.views) if (v.parent && v.side && v.kind !== 'detail') d = moveView(d, dataRef.current, v.id, d.views.find((x) => x.id === v.id)!.pos);
    for (const v of d.views) {
      if (v.parent) continue;
      const cur = d.views.find((x) => x.id === v.id)!;
      const [sw, sh] = sheetSize(d.sheet);
      const dir: V2 = [cur.pos[0] - sw / 2 || 1, cur.pos[1] - sh / 2];
      const to = clampView(d, dataRef.current, v.id, nudgeClear(d, dataRef.current, cur, dir));
      d = moveView(d, dataRef.current, v.id, to);
    }
    commit(settleCallouts(d, dataRef.current, calloutText));
  };
  const doAutoBalloons = () => {
    const d = docRef.current;
    const v = (sel?.kind === 'view' ? d.views.find((x) => x.id === sel.id) : undefined) ?? d.views.find((x) => x.label === 'Front') ?? d.views[0];
    const g = v && dataRef.current[v.id];
    if (!v || !g) { note('drawing.msg.noViews', 'warn'); return; }
    const ins = insertIds({ features: host.features as never });
    const found = autoBalloons(g, v, bom.map((b) => ({ no: b.no, components: b.components ?? [] })), (f) => componentOfName(f, ins));
    const P = placer(d, v, g);
    const balloons = found.map((f, i) => { const a = P(f.at[0], f.at[1]); return { id: `B${i + 1}`, view: v.id, at: f.at, pos: [a[0] + f.dir[0] * 20, a[1] - f.dir[1] * 20] as V2, n: f.no }; });
    commit({ ...d, balloons: [...d.balloons.filter((x) => x.view !== v.id), ...balloons] });
  };
  const deleteSel = () => {
    if (!sel) return;
    update((d) => {
      if (sel.kind === 'view') return removeView(d, sel.id);
      if (sel.kind === 'dim') return { ...d, dims: d.dims.filter((x) => x.id !== sel.id) };
      if (sel.kind === 'note') return { ...d, notes: d.notes.filter((x) => x.id !== sel.id) };
      if (sel.kind === 'balloon') return { ...d, balloons: d.balloons.filter((x) => x.id !== sel.id) };
      if (sel.kind === 'table') return { ...d, tables: (d.tables ?? []).filter((x) => x.id !== sel.id) };
      if (sel.kind === 'bom') return { ...d, bom: { ...d.bom, show: false } };
      // a centre line belongs to its view (switch them off in the view's properties)
      return d;
    });
    setSel(null);
  };
  const files = {
    pdf: async () => { await host.save(`${stem(doc.title.title || host.partName)}.pdf`, toPdf(prims, size), 'application/pdf'); },
    svg: async () => { await host.save(`${stem(doc.title.title || host.partName)}.svg`, toSvg(prims, size), 'image/svg+xml'); },
    dxf: async () => { await host.save(`${stem(doc.title.title || host.partName)}.dxf`, toDxf(prims, size), 'image/vnd.dxf'); },
    csv: async () => { await host.save(`${stem(doc.title.title || host.partName)} tables.csv`, tablesCsv(doc.tables ?? []), 'text/csv'); },
    print: async () => { printSvg(toSvg(prims, size), size); },
  };
  const out = (k: keyof typeof files) => async () => { if (!doc.views.length) { note('drawing.msg.noViews', 'warn'); return; } try { await files[k](); } catch (e) { host.notify((e as Error).message, 'error'); } };

  // ---- pointer ------------------------------------------------------------------------------------------------------------
  const ptrType = useRef('mouse');
  const tol = () => hitTolMm(ptrType.current, size, camRef.current.k, PX);
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const el = stage.current!.getBoundingClientRect();
    const c = camRef.current;
    const f = Math.exp(-e.deltaY * 0.0015);
    const k = Math.min(20, Math.max(0.1, c.k * f));
    const mx = e.clientX - el.left, my = e.clientY - el.top;
    userCam.current = true;
    setCam({ k, x: mx - ((mx - c.x) / c.k) * k, y: my - ((my - c.y) / c.k) * k });
  };
  useEffect(() => { const el = stage.current; if (!el) return; el.addEventListener('wheel', onWheel, { passive: false }); return () => el.removeEventListener('wheel', onWheel); }, []);

  const pickDown = async (e: { clientX: number; clientY: number; button: number; shiftKey: boolean; pointerId: number; currentTarget: EventTarget | null }) => {
    if (e.button === 1 || e.button === 2) { drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, cx: camRef.current.x, cy: camRef.current.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); return; }
    const pt = mm(e);
    const d = docRef.current;
    const hit = hitAnnotation(prims, pt, tol());
    const v = viewAt(pt);
    if (tool === 'select') {
      const target: Sel = hit ? { kind: hit.kind, id: hit.id, ...(hit.view ? { view: hit.view } : {}) } : v ? { kind: 'view', id: v.id } : null;
      setSel(target);
      // a centre line is selected on its own, but dragging it still moves its view
      const dragSel: Sel = target?.kind === 'center' ? { kind: 'view', id: target.view ?? v?.id ?? '' } : target;
      if (target && dragSel) { drag.current = { kind: 'item', sel: dragSel, start: pt, moved: false, base: d }; }
      else drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, cx: camRef.current.x, cy: camRef.current.y };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (tool === 'dim') {
      if (!v) { if (pend) finishDim(); return; }
      const g = dataOf({ doc: d, data: dataRef.current }, v)!;
      const hitE = pickTarget(g, v, toView(v, pt), tol() / viewScale(d, v), viewScale(d, v));
      if (!hitE) { if (pend) finishDim(); else note('drawing.msg.noEdge', 'warn'); return; }
      if (!pickShape(g, v, hitE.pick)) { note('drawing.msg.cantDim', 'warn'); return; }
      const cur = pend && pend.view === v.id ? pend : { view: v.id, picks: [] as DimPick[], radial: e.shiftKey || altRef.current };
      const picks = [...cur.picks, hitE.pick];
      if (picks.length >= 2) { setPend(null); addDim(v, picks, cur.radial); } else setPend({ ...cur, picks });
      return;
    }
    if (!v && tool !== 'note' && tool !== 'finish' && tool !== 'fcf' && !(tool === 'proj' && projParent.current)) return;
    if (tool === 'note' || tool === 'finish' || tool === 'fcf') {
      const id = newId('N', d.notes.map((x) => x.id));
      const lead = (e.shiftKey || altRef.current || tool === 'finish') && v ? pt : undefined;
      const style = tool === 'note' ? undefined : tool;
      const text = tool === 'finish' ? 'Ra 1.6' : tool === 'fcf' ? 'POS|0.1|A' : 'NOTE';
      commit({ ...d, notes: [...d.notes, { id, text, ...(style ? { style } : {}), pos: lead ? [pt[0] + (tool === 'finish' ? 14 : 20), pt[1] - (tool === 'finish' ? 10 : 14)] : pt, ...(lead ? { leader: lead, view: v!.id } : {}) }] });
      setSel({ kind: 'note', id }); setTool('select');
    } else if (tool === 'balloon' && v) {
      const id = newId('B', d.balloons.map((x) => x.id));
      const n = Math.max(0, ...d.balloons.map((x) => x.n)) + 1;
      commit({ ...d, balloons: [...d.balloons, { id, view: v.id, at: toView(v, pt), pos: [pt[0] + 16, pt[1] - 16], n }] });
      setSel({ kind: 'balloon', id });
    } else if (tool === 'section' && v) {
      const q = needQuery(); if (!q) return;
      const horiz = e.shiftKey || altRef.current;
      const vp = toView(v, pt);
      setBusy(true);
      try {
        const why: { f?: ViewFailure } = {};
        const r = await addSection(d, q, dataRef.current, v.id, horiz ? 'h' : 'v', horiz ? vp[1] : vp[0], (_id, f) => { why.f = f; });
        if (!r) { if (why.f) host.notify(viewFailureText(why.f, 'section', t), 'error'); else note('drawing.msg.sectionMisses', 'warn'); return; }
        lastFail.current = '';
        const all = { ...dataRef.current, ...r.data };
        setData(all); dataRef.current = all;
        commit(r.doc); setSel({ kind: 'view', id: r.view.id }); setGhost(null); setTool('select');
      } finally { setBusy(false); }
    } else if (tool === 'detail' && v) {
      drag.current = { kind: 'detail', view: v.id, c: toView(v, pt) };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else if (tool === 'proj') {
      if (!projParent.current) { if (!v) return; projParent.current = v.id; setSel({ kind: 'view', id: v.id }); return; }
      const par = d.views.find((x) => x.id === projParent.current)!;
      const g = dataRef.current[par.id]!;
      const side = sideOfPoint(viewBox(d, par, g), pt);
      const q = needQuery(); if (!q) return;
      projParent.current = null;
      const r = await addProjected(d, q, par.id, side, pt, (_id, f) => host.notify(viewFailureText(f, 'proj', t), 'error'));
      if (!r) return;
      const all = { ...dataRef.current, ...r.data };
      setData(all); dataRef.current = all;
      commit(moveView(r.doc, all, r.view.id, pt)); setSel({ kind: 'view', id: r.view.id }); setGhost(null); setTool('select');
    } else if (tool === 'aux' && v) {
      const g = dataOf({ doc: d, data: dataRef.current }, v)!;
      const hitE = pickTarget(g, { ...v, centerlines: false }, toView(v, pt), tol() / viewScale(d, v));
      const sh = hitE && pickShape(g, v, hitE.pick);
      if (!sh || sh.kind !== 'line') { note('drawing.msg.noEdge', 'warn'); return; }
      const q = needQuery(); if (!q) return;
      const r = await addAux(d, q, dataRef.current, v.id, Math.atan2(sh.b[1] - sh.a[1], sh.b[0] - sh.a[0]), (_id, f) => host.notify(viewFailureText(f, 'aux', t), 'error'));
      if (!r) return;
      const all = { ...dataRef.current, ...r.data };
      setData(all); dataRef.current = all;
      commit(r.doc); setSel({ kind: 'view', id: r.view.id }); setTool('select');
    }
  };

  /** Stage-relative position of a client point. */
  const rel = (x: number, y: number): Pt => { const r = stage.current!.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };
  const zoomBy = (f: number) => { const el = stage.current; if (!el) return; userCam.current = true; setCam(zoomAbout(camRef.current, f, el.clientWidth / 2, el.clientHeight / 2)); };
  /** Tools that act on a tap: with a finger they wait for the finger to lift, so a second finger (a pinch) or a drag (a pan) does not place anything. */
  const TAP_TOOLS = new Set(['dim', 'note', 'finish', 'fcf', 'balloon', 'section', 'proj', 'aux']);
  const onDown = (e: PointerEvent) => {
    ptrType.current = e.pointerType || 'mouse';
    if (ptrs.current.size === 0) selAtDown.current = selRef.current;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size >= 2) {
      // a second finger: whatever the first one started (a view drag, a detail circle, a pending tap) is cancelled and the two fingers zoom and pan
      const dr = drag.current;
      if (dr?.kind === 'item' && dr.moved) { docRef.current = dr.base; setDoc(dr.base); }
      tap.current = null; setGhost(null);
      if (e.pointerType === 'touch' && dr?.kind !== 'pinch') setSel(selAtDown.current);   // the first finger of a pinch may have picked what is under it: a pinch never selects
      const ids = [...ptrs.current.keys()].slice(0, 2) as [number, number];
      if (dr?.kind !== 'pinch') { drag.current = { kind: 'pinch', cam: camRef.current, ids, a0: rel(ptrs.current.get(ids[0])!.x, ptrs.current.get(ids[0])!.y), b0: rel(ptrs.current.get(ids[1])!.x, ptrs.current.get(ids[1])!.y) }; userCam.current = true; }
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (e.pointerType === 'touch') {
      const now = { t: Date.now(), x: e.clientX, y: e.clientY };
      const double = tool === 'select' && isDoubleTap(lastTap.current, now);
      lastTap.current = now;
      if (double) {
        // a double tap on bare stage or bare sheet: zoom in there, or back to the whole sheet when already zoomed
        const pt = mm(e);
        if (!hitAnnotation(prims, pt, tol()) && !viewAt(pt)) {
          lastTap.current = null;
          if (camRef.current.k > fitK.current * 1.5) { userCam.current = false; fit(); }
          else { const q = rel(e.clientX, e.clientY); userCam.current = true; setCam(zoomAbout(camRef.current, 2.5, q.x, q.y)); }
          return;
        }
      }
      if (TAP_TOOLS.has(tool)) {
        tap.current = { id: e.pointerId, x: e.clientX, y: e.clientY, shift: e.shiftKey, cam: camRef.current };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }
    void pickDown(e);
  };

  const addDim = (v: DView, picks: DimPick[], radial: boolean) => {
    const g = dataOf({ doc: docRef.current, data: dataRef.current }, v)!;
    const nd = dimFromPicks(g, v.id, picks, { radial, v, scale: viewScale(docRef.current, v), others: docRef.current.dims.filter((x) => x.view === v.id) });
    if (!nd) { note('drawing.msg.cantDim', 'warn'); return; }
    // a circle that belongs to a hole or thread feature gets the callout text
    const e0 = typeof picks[0] === 'number' ? g.edges[picks[0]] : undefined;
    const hole = picks.length === 1 && nd.r !== undefined && e0 ? holesNow().find((h) => h.faces.some((f) => e0.faces.some((x) => x === f || x.startsWith(f + '.') || x.startsWith(f + '~')))) : undefined;
    const dim = hole && !radial ? { ...nd, kind: 'callout' as const, feature: hole.feature } : nd;
    update((d) => ({ ...d, dims: [...d.dims, dim] }));
    setSel({ kind: 'dim', id: dim.id });
  };
  const finishDim = () => {
    const d = docRef.current;
    if (pend && pend.picks.length) { const v = d.views.find((x) => x.id === pend.view); if (v) addDim(v, pend.picks, pend.radial); }
    setPend(null);
  };

  const onMove = (e: PointerEvent) => {
    if (ptrs.current.has(e.pointerId)) ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const tp = tap.current;
    if (tp && tp.id === e.pointerId) {
      // a finger that has travelled is a pan, not a tap
      if (Math.hypot(e.clientX - tp.x, e.clientY - tp.y) < 8) return;
      tap.current = null;
      drag.current = { kind: 'pan', x: tp.x, y: tp.y, cx: tp.cam.x, cy: tp.cam.y };
    }
    const dr = drag.current;
    if (dr?.kind === 'pinch') {
      const a = ptrs.current.get(dr.ids[0]), b = ptrs.current.get(dr.ids[1]);
      if (a && b) setCam(pinchCam(dr.cam, dr.a0, dr.b0, rel(a.x, a.y), rel(b.x, b.y)));
      return;
    }
    if (dr?.kind === 'pan') { setCam({ ...camRef.current, x: dr.cx + e.clientX - dr.x, y: dr.cy + e.clientY - dr.y }); return; }
    const pt = mm(e);
    const d = docRef.current;
    if (dr?.kind === 'item') {
      if (!dr.moved && Math.hypot(pt[0] - dr.start[0], pt[1] - dr.start[1]) < 1) return;
      dr.moved = true;
      const dx = pt[0] - dr.start[0], dy = pt[1] - dr.start[1];
      const b = dr.base, s = dr.sel;
      if (s.kind === 'view') {
        let v = b.views.find((x) => x.id === s.id)!;
        let base = b;
        // Shift on a view that is tied to its parent unties it: it moves freely and stays where it is put (Align to parent ties it again)
        if (e.shiftKey && v.parent && v.side && !v.free) { base = { ...b, views: b.views.map((x) => (x.id === s.id ? { ...x, free: true } : x)) }; v = base.views.find((x) => x.id === s.id)!; }
        let want: V2 = [v.pos[0] + dx, v.pos[1] + dy];
        const free = !v.parent || !v.side || v.free || v.kind === 'detail';
        const sn = e.altKey ? { pos: want, guides: [] as Guide[] } : snapView(base, dataRef.current, s.id, want, 8 / (PX * camRef.current.k));
        if (free) want = clampView(base, dataRef.current, s.id, sn.pos);
        const next = moveView(base, dataRef.current, s.id, want);
        setGuides(free ? sn.guides : []);
        docRef.current = next; setDoc(next);
      } else if (s.kind === 'note') { const next = { ...b, notes: b.notes.map((n) => (n.id === s.id ? { ...n, pos: [n.pos[0] + dx, n.pos[1] + dy] as V2 } : n)) }; docRef.current = next; setDoc(next); }
      else if (s.kind === 'balloon') { const next = { ...b, balloons: b.balloons.map((n) => (n.id === s.id ? { ...n, pos: [n.pos[0] + dx, n.pos[1] + dy] as V2 } : n)) }; docRef.current = next; setDoc(next); }
      else if (s.kind === 'table') { const next = { ...b, tables: (b.tables ?? []).map((n) => (n.id === s.id ? { ...n, x: n.x + dx, y: n.y + dy } : n)) }; docRef.current = next; setDoc(next); }
      else if (s.kind === 'dim') { const next = { ...b, dims: b.dims.map((x) => (x.id === s.id ? dragDim(x, b, dataRef.current, pt) : x)) }; docRef.current = next; setDoc(next); }
      return;
    }
    if (dr?.kind === 'detail') {
      const v = d.views.find((x) => x.id === dr.view)!;
      const q = toView(v, pt);
      setGhost({ kind: 'circle', pts: [], c: dr.c, r: Math.hypot(q[0] - dr.c[0], q[1] - dr.c[1]) });
      return;
    }
    if (tool === 'dim' || tool === 'aux') {
      const v = viewAt(pt);
      const g = v && dataOf({ doc: d, data: dataRef.current }, v);
      const h = v && g ? pickTarget(g, tool === 'aux' ? { ...v, centerlines: false } : v, toView(v, pt), tol() / viewScale(d, v), viewScale(d, v)) : null;
      setHover((o) => (h && v ? (o && samePick(o.pick, h.pick) && o.view === v.id ? o : { view: v.id, pick: h.pick }) : o ? null : o));
      return;
    }
    if (tool === 'select' && !dr) {
      const h = hitAnnotation(prims, pt, tol());
      const id = h?.kind === 'center' ? h.id : null;
      setHoverCenter((o) => (o === id ? o : id));
      const hv = h ? null : viewAt(pt);
      const nh = h ? { kind: h.kind, id: h.id, ...(h.view ? { view: h.view } : {}) } : hv ? { kind: 'view', id: hv.id } : null;
      setHoverSel((o) => (o?.id === nh?.id && o?.kind === nh?.kind ? o : nh));
      return;
    }
    if (tool === 'section') {
      const v = viewAt(pt);
      if (!v) { setGhost(null); return; }
      const g = dataOf({ doc: d, data: dataRef.current }, v)!;
      const a = e.shiftKey ? [viewBox(d, v, g).x0 - 6, pt[1], viewBox(d, v, g).x1 + 6, pt[1]] : [pt[0], viewBox(d, v, g).y0 - 6, pt[0], viewBox(d, v, g).y1 + 6];
      setGhost({ kind: 'line', pts: a });
    } else if (tool === 'proj' && projParent.current) {
      const par = d.views.find((x) => x.id === projParent.current)!;
      const g = dataRef.current[par.id]!;
      const b = viewBox(d, par, g);
      const side = sideOfPoint(b, pt);
      const pts = side === 'right' ? [b.x1 + 2, (b.y0 + b.y1) / 2, b.x1 + 18, (b.y0 + b.y1) / 2] : side === 'left' ? [b.x0 - 2, (b.y0 + b.y1) / 2, b.x0 - 18, (b.y0 + b.y1) / 2] : side === 'up' ? [(b.x0 + b.x1) / 2, b.y0 - 2, (b.x0 + b.x1) / 2, b.y0 - 18] : [(b.x0 + b.x1) / 2, b.y1 + 2, (b.x0 + b.x1) / 2, b.y1 + 18];
      setGhost({ kind: 'line', pts });
    } else if (ghost) setGhost(null);
  };
  const onUp = async (e: PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (openPending.current && ptrs.current.size === 0) { openPending.current = false; setTimeout(() => { if (selRef.current) setPropsOpen(true); }, 350); }
    const tp = tap.current;
    if (tp && tp.id === e.pointerId) { tap.current = null; await pickDown({ clientX: tp.x, clientY: tp.y, button: 0, shiftKey: tp.shift, pointerId: e.pointerId, currentTarget: e.currentTarget }); return; }
    const dr = drag.current;
    if (dr?.kind === 'pinch') { if (ptrs.current.size < 2) drag.current = null; return; }
    drag.current = null;
    if (!dr) return;
    if (dr.kind === 'item') { setGuides([]); if (dr.moved) { remember(dr.base); host.onChange(docRef.current); } return; }
    if (dr.kind === 'detail') {
      const pt = mm(e);
      const v = docRef.current.views.find((x) => x.id === dr.view)!;
      const q = toView(v, pt);
      let r = Math.hypot(q[0] - dr.c[0], q[1] - dr.c[1]);
      const g = dataOf({ doc: docRef.current, data: dataRef.current }, v)!;
      if (r < 0.5) r = Math.min(g.max[0] - g.min[0], g.max[1] - g.min[1]) * 0.15;
      const res = addDetail(docRef.current, v.id, dr.c, r, undefined, dataRef.current);
      setGhost(null);
      if (res) { commit(res.doc); setSel({ kind: 'view', id: res.view.id }); setTool('select'); }
    }
  };
  const onCancel = (e: PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (tap.current?.id === e.pointerId) tap.current = null;
    const dr = drag.current;
    if (dr?.kind === 'item' && dr.moved) { docRef.current = dr.base; setDoc(dr.base); }
    setGuides([]);
    if (dr && (dr.kind !== 'pinch' || ptrs.current.size < 2)) drag.current = null;
    setGhost(null);
  };
  const onDbl = () => { if (sel) { const el = document.querySelector<HTMLInputElement>('.dwg-props [data-focus]'); el?.focus(); el?.select?.(); } };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement | null;
      if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
      if (e.key === 'Escape') { setPend(null); projParent.current = null; setGhost(null); if (tool !== 'select') setTool('select'); else setSel(null); }
      else if (e.key === 'Enter' && pend) finishDim();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); deleteSel(); }
      else if (e.key === 'd' || e.key === 'D') setTool('dim');
    };
    const mod = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tg = e.target as HTMLElement | null;
      if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') { e.preventDefault(); e.stopPropagation(); if (k === 'y' || e.shiftKey) redo(); else undo(); }
    };
    addEventListener('keydown', key);
    addEventListener('keydown', mod, true);
    return () => { removeEventListener('keydown', key); removeEventListener('keydown', mod, true); };
  });

  // ---- panels -------------------------------------------------------------------------------------------------------------
  const selView = sel?.kind === 'view' ? doc.views.find((v) => v.id === sel.id) : undefined;
  const selDim = sel?.kind === 'dim' ? doc.dims.find((v) => v.id === sel.id) : undefined;
  const selNote = sel?.kind === 'note' ? doc.notes.find((v) => v.id === sel.id) : undefined;
  const selBal = sel?.kind === 'balloon' ? doc.balloons.find((v) => v.id === sel.id) : undefined;
  const selCenter = (() => {
    if (sel?.kind !== 'center') return undefined;
    const v = doc.views.find((x) => x.id === sel.view); const g = v && dataOf({ doc, data }, v);
    return v && g ? centerFeatures(g, v, viewScale(doc, v)).find((f) => f.id === sel.id) : undefined;
  })();
  // the panel puts what is selected first: Sheet and Title block fold away while something is selected, and the panel scrolls to the top so the editor is in sight
  const hasSelBlock = !!(selView || selDim || selNote || selBal || selCenter);
  const selBlock = useRef<HTMLDivElement>(null);
  // narrow screens: the panel is a drawer under the sheet, shut until something is selected (or the handle is tapped)
  const [propsOpen, setPropsOpen] = useState(false);
  // the drawer opens when the finger is lifted, not under it: it moves the layout, and the tap's click would land on the handle and shut it again
  useEffect(() => { if (hasSelBlock && ptrs.current.size > 0) openPending.current = true; else setPropsOpen(hasSelBlock); }, [hasSelBlock, sel?.id]);
  const propsEl = useRef<HTMLDivElement>(null);
  useEffect(() => { if (hasSelBlock && propsEl.current) propsEl.current.scrollTop = 0; }, [sel?.kind, sel?.id]);
  // a field that takes the focus (the soft keyboard is about to cover the lower half of the screen) is scrolled to the middle of the panel
  const keepFieldVisible = (e: Event) => {
    const el = e.target as HTMLElement | null;
    if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    setTimeout(() => el.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 300);
  };
  const setView = (id: string, patch: Partial<DView>) => update((d) => ({ ...d, views: d.views.map((v) => (v.id === id ? { ...v, ...patch } : v)) }));
  const hv = hoverSel && tool === 'select' ? doc.views.find((v) => v.id === hoverSel.id) : undefined;
  const selectHint = !doc.views.length || tool !== 'select' ? '' : !hoverSel ? t('drawing.status.hint.select')
    : hoverSel.kind === 'view' ? (hv?.parent && hv.side && !hv.free && hv.kind !== 'detail' ? t('drawing.status.hint.viewAligned', { parent: doc.views.find((v) => v.id === hv.parent)?.label ?? '' }) : t('drawing.status.hint.view'))
    : hoverSel.kind === 'title' || hoverSel.kind === 'bom' ? t('drawing.status.hint.block') : t('drawing.status.hint.item');
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const hint = tool === 'dim' ? (pend?.picks.length ? t('drawing.status.hint.pickDimNext') : t(coarse ? 'drawing.status.hint.pickDimTouch' : 'drawing.status.hint.pickDim')) : tool === 'proj' ? t('drawing.status.hint.projected') : tool === 'section' ? t('drawing.status.hint.section') : tool === 'detail' ? t('drawing.status.hint.detail') : tool === 'aux' ? t('drawing.status.hint.aux') : tool === 'note' ? t('drawing.status.hint.note') : tool === 'balloon' ? t('drawing.status.hint.balloon') : tool === 'finish' ? t('drawing.finish.tip') : tool === 'fcf' ? t('drawing.fcf.tip') : selectHint;
  useEffect(() => { setAlt(false); }, [tool]);
  const cancelTool = () => { setPend(null); projParent.current = null; setGhost(null); setAlt(false); setTool('select'); };
  const altLabel = tool === 'dim' ? t('drawing.chip.radius') : tool === 'section' ? t('drawing.chip.horizontal') : tool === 'note' ? t('drawing.chip.leader') : null;

  // the Drawing ribbon: the same buttons, groups and overflow as the Part ribbon (icons with names; a narrow window drops the names, then folds groups away)
  const why = (ok: boolean, key: string) => (ok ? undefined : t(key));
  const pickTool = (id: Tool) => { projParent.current = null; setPend(null); setGhost(null); setTool(id); };
  const toolCmd = (id: string, tl: Tool, label: string, tip: string, icon: string): Command => ({ id, tab: 'drawing', group: '', label, tip, icon, pressed: () => tool === tl, run: () => pickTool(tl) });
  const act = (id: string, label: string, icon: string, run: () => void, o: { tip?: string; keys?: string; ok?: boolean; why?: string } = {}): Command => ({
    id, tab: 'drawing', group: '', label, icon, run, ...(o.tip ? { tip: o.tip } : {}), ...(o.keys ? { keys: o.keys } : {}),
    ...(o.ok === undefined ? {} : { enabled: () => !!o.ok, why: () => (o.ok ? undefined : o.why) }),
  });
  const hasViews = doc.views.length > 0;
  const noBody = why(host.hasBody, 'drawing.why.noBody'), noViews = why(hasViews, 'drawing.why.noViews');
  const ribbon: Command[] = [
    act('dwg-back', t('drawing.back'), 'feature-part', host.close),
    toolCmd('dwg-select', 'select', t('drawing.select'), t('drawing.select.tip'), 'select'),
    act('dwg-standard', t('drawing.standard'), 'dwg-standard', () => { if (docRef.current.views.length) setAskStd(true); else void doStandard(); }, { tip: t('drawing.standard.tip'), ok: host.hasBody, why: noBody }),
    ...STD_NAMES.map((n) => act('dwg-add-' + n, STD_FRAMES[n].label, 'view-' + n, () => void addStdView(n), { ok: host.hasBody, why: noBody })),
    toolCmd('dwg-projected', 'proj', t('drawing.projected'), t('drawing.projected.tip'), 'dwg-projected'),
    toolCmd('dwg-section', 'section', t('drawing.section'), t('drawing.section.tip'), 'section-view'),
    toolCmd('dwg-detail', 'detail', t('drawing.detail'), t('drawing.detail.tip'), 'dwg-detail'),
    toolCmd('dwg-aux', 'aux', t('drawing.aux'), t('drawing.aux.tip'), 'dwg-aux'),
    act('dwg-tidy', t('drawing.tidy'), 'dwg-tidy', doTidy, { tip: t('drawing.tidy.tip'), ok: hasViews, why: noViews }),
    toolCmd('dwg-dim', 'dim', t('drawing.dimension'), t('drawing.dimension.tip'), 'dimension'),
    act('dwg-auto-dim', t('drawing.autoDim'), 'dwg-auto-dim', doAutoDim, { tip: t('drawing.autoDim.tip'), ok: hasViews, why: noViews }),
    toolCmd('dwg-note', 'note', t('drawing.note'), t('drawing.note.tip'), 'dwg-note'),
    toolCmd('dwg-balloon', 'balloon', t('drawing.balloon'), t('drawing.balloon.tip'), 'dwg-balloon'),
    ...(bom.length ? [act('dwg-auto-balloons', t('drawing.autoBalloons'), 'dwg-auto-balloons', doAutoBalloons, { tip: t('drawing.autoBalloons.tip'), ok: hasViews, why: noViews })] : []),
    toolCmd('dwg-finish', 'finish', t('drawing.finish'), t('drawing.finish.tip'), 'dwg-finish'),
    toolCmd('dwg-fcf', 'fcf', t('drawing.fcf'), t('drawing.fcf.tip'), 'dwg-fcf'),
    act('dwg-pdf', t('drawing.exportPdf'), 'dwg-pdf', out('pdf'), { tip: t('drawing.exportPdf.tip'), ok: hasViews, why: noViews }),
    act('dwg-svg', t('drawing.exportSvg'), 'dwg-svg', out('svg'), { tip: t('drawing.exportSvg.tip'), ok: hasViews, why: noViews }),
    act('dwg-dxf', t('drawing.exportDxf'), 'dwg-dxf', out('dxf'), { tip: t('drawing.exportDxf.tip'), ok: hasViews, why: noViews }),
    ...(doc.tables?.length ? [act('dwg-csv', t('drawing.exportCsv'), 'dwg-csv', () => void files.csv().catch((e) => host.notify((e as Error).message, 'error')), { tip: t('drawing.exportCsv.tip') })] : []),
    act('dwg-print', t('drawing.print'), 'dwg-print', out('print'), { tip: t('drawing.print.tip'), ok: hasViews, why: noViews }),
    act('dwg-undo', t('drawing.undo'), 'undo', undo, { keys: 'Ctrl+Z' }),
    act('dwg-redo', t('drawing.redo'), 'redo', redo, { keys: 'Ctrl+Y' }),
    act('dwg-delete', t('drawing.delete'), 'trash', deleteSel, { ok: !!sel, why: t('drawing.why.noSel') }),
    act('dwg-fit', t('drawing.fit'), 'fit', () => { userCam.current = false; fit(); }),
  ];

  return (
    <div id="dwg" role="region" aria-label={t('drawing.title')}>
      <div class="dwg-ribbon">
        <Ribbon commands={ribbon} activeTab="drawing" onTab={() => {}} onlyTab="drawing" labels="icons-and-text" layout={DWG_LAYOUT} caption={(c) => caption(c.id) ?? c.label} />
      </div>
      <div class="dwg-stage" ref={stage} onPointerDown={onDown as never} onPointerMove={onMove as never} onPointerUp={onUp as never} onPointerCancel={onCancel as never} onDblClick={onDbl} onPointerLeave={() => setHoverSel(null)} onContextMenu={(e) => e.preventDefault()} data-tool={tool} data-hover={tool === 'select' && hoverSel ? (hoverSel.kind === 'view' ? 'view' : 'item') : ''}>
        <div class="dwg-sheet" ref={sheetEl} style={{ width: size[0] * PX + 'px', height: size[1] * PX + 'px', transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.k})` }} dangerouslySetInnerHTML={{ __html: svg }} />
        <svg class="dwg-over" style={{ width: size[0] * PX + 'px', height: size[1] * PX + 'px', transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.k})` }} viewBox={`0 0 ${size[0]} ${size[1]}`}>
          {ghost && ghost.kind === 'line' ? <polyline points={ghost.pts.join(' ')} fill="none" stroke="#0b74dc" stroke-width="0.5" stroke-dasharray="3 1.5" /> : null}
          {ghost && ghost.kind === 'circle' && ghost.c ? (() => { const v = doc.views.find((x) => x.id === (drag.current as { view?: string } | null)?.view); const g = v && dataOf({ doc, data }, v); if (!v || !g) return null; const P = placer(doc, v, g)(ghost.c![0], ghost.c![1]); return <circle cx={P[0]} cy={P[1]} r={(ghost.r ?? 0) * viewScale(doc, v)} fill="#0b74dc22" stroke="#0b74dc" stroke-width="0.4" />; })() : null}
          {[...(pend ? pend.picks.map((pick) => ({ view: pend.view, pick, w: 0.9 })) : []), ...(hover && (tool === 'dim' || tool === 'aux') ? [{ view: hover.view, pick: hover.pick, w: 0.6 }] : [])].map((h, i) => {
            const v = doc.views.find((x) => x.id === h.view); const g = v && dataOf({ doc, data }, v);
            if (!v || !g) return null;
            const P = placer(doc, v, g);
            return <g key={i}>{pickPolys(g, v, h.pick, viewScale(doc, v)).map((l, j) => <polyline key={j} points={l.map((q) => P(q[0], q[1]).join(',')).join(' ')} fill="none" stroke="#0b74dc" stroke-width={h.w} />)}</g>;
          })}
          {tool === 'select' && hoverSel && hoverSel.id !== sel?.id && hoverSel.kind !== 'center' ? (() => {
            if (hoverSel.kind === 'view') {
              const v = doc.views.find((x) => x.id === hoverSel.id); const g = v && dataOf({ doc, data }, v);
              if (!v || !g) return null;
              const b = viewBox(doc, v, g);
              return <rect x={b.x0 - 2} y={b.y0 - 2} width={b.x1 - b.x0 + 4} height={b.y1 - b.y0 + 4} fill="#0b74dc10" stroke="#0b74dc" stroke-width="0.35" stroke-dasharray="2 1.2" />;
            }
            return <g>{prims.filter((q) => q.tag?.id === hoverSel.id && q.tag.kind === hoverSel.kind).map((q, i) => {
              if (q.t === 'poly') return <polyline key={'hs' + i} points={q.pts.join(' ')} fill="none" stroke="#0b74dc" stroke-width="0.7" />;
              if (q.t === 'text') { const b = textBox(q); return <rect key={'hs' + i} x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} rx="0.8" fill="#0b74dc18" stroke="#0b74dc" stroke-width="0.35" />; }
              return null;
            })}</g>;
          })() : null}
          {guides.map((gd, i) => (gd.axis === 'x' ? <line key={'g' + i} x1={gd.at} x2={gd.at} y1={0} y2={size[1]} stroke="#e0338a" stroke-width="0.25" stroke-dasharray="3 1.5" /> : <line key={'g' + i} y1={gd.at} y2={gd.at} x1={0} x2={size[0]} stroke="#e0338a" stroke-width="0.25" stroke-dasharray="3 1.5" />))}
          {tool === 'select' && hoverCenter ? prims.filter((q) => q.tag?.id === hoverCenter && q.t === 'poly').map((q, i) => <polyline key={'hc' + i} points={(q as Extract<Prim, { t: 'poly' }>).pts.join(' ')} fill="none" stroke="#0b74dc" stroke-width="0.6" />) : null}
        </svg>
        {!doc.views.length && !busy ? <div class="dwg-empty">{host.hasBody ? <><span>{t('drawing.empty')}</span> <button type="button" class="dwg-btn" style={{ pointerEvents: 'auto' }} onClick={() => void doStandard()}>{t('drawing.addStandard')}</button></> : t('drawing.noPart')}</div> : null}
        <div class="dwg-status">{busy ? t('drawing.status.loading') : lost ? t('drawing.status.lost', { count: lost }) : hint}</div>
        {askStd || tool !== 'select' || pend ? (
          <div class="dwg-chips" role="toolbar" aria-label={t('drawing.chip.label')} onPointerDown={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}>
            {askStd ? <>
              <span class="dwg-chip-q">{t('drawing.chip.replaceAsk')}</span>
              <button class="dwg-btn" onClick={() => { setAskStd(false); void doStandard(); }}>{t('drawing.chip.replace')}</button>
              <button class="dwg-btn" onClick={() => setAskStd(false)}>{t('drawing.chip.keep')}</button>
            </> : <>
              {pend ? <button class="dwg-btn on" onClick={finishDim}>{t('drawing.chip.done')}</button> : null}
              {altLabel ? <button class="dwg-btn" aria-pressed={alt} onClick={() => setAlt(!alt)}>{altLabel}</button> : null}
              <button class="dwg-btn" onClick={cancelTool}>{tool === 'select' ? t('drawing.chip.cancelDim') : t('drawing.chip.cancel')}</button>
            </>}
          </div>
        ) : null}
        <div class="dwg-zoom" onPointerDown={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}>
          <button class="dwg-btn" aria-label={t('drawing.zoomOut')} title={t('drawing.zoomOut')} onClick={() => zoomBy(1 / 1.5)}>{'\u2212'}</button>
          <button class="dwg-btn" aria-label={t('drawing.zoomIn')} title={t('drawing.zoomIn')} onClick={() => zoomBy(1.5)}>+</button>
          <button class="dwg-btn" aria-label={t('drawing.fit')} title={t('drawing.fit')} onClick={() => { userCam.current = false; fit(); }}>{'\u25A3'}</button>
        </div>
      </div>
      <div class="dwg-props" ref={propsEl} onFocusIn={keepFieldVisible} data-open={propsOpen ? 'true' : 'false'}>
        <button class="dwg-props-handle" aria-expanded={propsOpen} onClick={() => setPropsOpen(!propsOpen)}>{selView ? `${t('drawing.kind.' + selView.kind)}: ${selView.label}` : selDim ? t('drawing.dim') : selNote ? t('drawing.note') : selBal ? t('drawing.balloon') : selCenter ? t('drawing.center.mark') : t('drawing.panel')}<span aria-hidden="true">{propsOpen ? '\u25BE' : '\u25B4'}</span></button>
        <div class="dwg-sel-block" ref={selBlock}>
        {selView ? (
          <>
            <h4>{t('drawing.kind.' + selView.kind)}: {selView.label}</h4>
            <label>{t('drawing.view.label')}<input {...textAttrs} data-focus type="text" value={selView.label} onInput={(e) => update((d) => ({ ...d, views: d.views.map((v) => (v.id === selView.id ? { ...v, label: (e.target as HTMLInputElement).value } : v)) }), true)} /></label>
            <label>{t('drawing.view.scale')}<select value={selView.scale ?? ''} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; update((d) => moveAfterScale(d, selView.id, v || null)); }}><option value="">{t('drawing.view.sheetScale')} ({doc.sheet.scale})</option>{SCALES.map((n) => <option key={n}>{n}</option>)}</select></label>
            <label class="chk"><input type="checkbox" checked={selView.hidden} onChange={(e) => setView(selView.id, { hidden: (e.target as HTMLInputElement).checked })} />{t('drawing.view.hidden')}</label>
            <label class="chk"><input type="checkbox" checked={selView.tangent} onChange={(e) => setView(selView.id, { tangent: (e.target as HTMLInputElement).checked })} />{t('drawing.view.tangent')}</label>
            <label class="chk"><input type="checkbox" checked={selView.centerlines} onChange={(e) => setView(selView.id, { centerlines: (e.target as HTMLInputElement).checked })} />{t('drawing.view.centerlines')}</label>
            <label class="chk"><input type="checkbox" checked={selView.showLabel} onChange={(e) => setView(selView.id, { showLabel: (e.target as HTMLInputElement).checked })} />{t('drawing.view.label')}</label>
            {selView.parent && selView.side && selView.kind !== 'detail' ? <>
              <div class="dwg-hint">{selView.free ? t('drawing.view.freeInfo') : t('drawing.view.tiedInfo', { parent: doc.views.find((v) => v.id === selView.parent)?.label ?? '' })}</div>
              {selView.free
                ? <button class="dwg-btn" onClick={() => update((d) => moveView({ ...d, views: d.views.map((v) => (v.id === selView.id ? { ...v, free: undefined } : v)) }, dataRef.current, selView.id, selView.pos))}>{t('drawing.view.align')}</button>
                : <button class="dwg-btn" onClick={() => setView(selView.id, { free: true })}>{t('drawing.view.untie')}</button>}
            </> : null}
          </>
        ) : null}
        {selDim ? (
          <>
            <h4>{t('drawing.dim')}</h4>
            <label>{t('drawing.dim.text')}<input {...textAttrs} data-focus type="text" value={selDim.text ?? ''} placeholder={dimMeasure(selDim, doc, { doc, data, callout: calloutOf })} onInput={(e) => update((d) => ({ ...d, dims: d.dims.map((x) => (x.id === selDim.id ? { ...x, text: (e.target as HTMLInputElement).value || undefined } : x)) }), true)} /></label>
            {selDim.r !== undefined && selDim.kind !== 'callout' ? <button class="dwg-btn" onClick={() => update((d) => ({ ...d, dims: d.dims.map((x) => (x.id === selDim.id ? { ...x, kind: x.kind === 'radial' ? 'diameter' : 'radial' } : x)) }))}>{selDim.kind === 'radial' ? t('drawing.dim.diameter') : t('drawing.dim.radial')}</button> : null}
          </>
        ) : null}
        {selNote ? (
          <>
            <h4>{t('drawing.note')}</h4>
            <label>{selNote.style === 'fcf' ? t('drawing.fcf.text') : selNote.style === 'finish' ? t('drawing.finish.text') : t('drawing.note.text')}<textarea data-focus rows={selNote.style ? 1 : 3} value={selNote.text} onInput={(e) => update((d) => ({ ...d, notes: d.notes.map((x) => (x.id === selNote.id ? { ...x, text: (e.target as HTMLTextAreaElement).value } : x)) }), true)} /></label>
          </>
        ) : null}
        {selCenter ? (
          <>
            <h4>{selCenter.kind === 'axis' ? t('drawing.center.line') : t('drawing.center.mark')}</h4>
            <div class="dwg-hint">{selCenter.kind === 'axis'
              ? t('drawing.center.lineInfo', { len: fmtLength(Math.hypot(selCenter.q[0] - selCenter.p[0], selCenter.q[1] - selCenter.p[1]), doc.sheet.units) })
              : t('drawing.center.markInfo', { dia: fmtLength(selCenter.r * 2, doc.sheet.units) })}</div>
            <div class="dwg-hint">{t('drawing.center.dimHint')}</div>
          </>
        ) : null}
        {selBal ? (
          <>
            <h4>{t('drawing.balloon')}</h4>
            <label>{t('drawing.balloon.number')}<input {...numberAttrs('integer')} data-focus type="number" min={1} value={selBal.n} onInput={(e) => update((d) => ({ ...d, balloons: d.balloons.map((x) => (x.id === selBal.id ? { ...x, n: Math.max(1, Math.round(Number((e.target as HTMLInputElement).value) || 1)) } : x)) }))} /></label>
          </>
        ) : null}
        </div>
        <details class="dwg-fold" key={hasSelBlock ? 'closed' : 'open'} open={!hasSelBlock}>
          <summary>{t('drawing.sheetAndTitle')}</summary>
          <h4>{t('drawing.sheet')}</h4>
          <label>{t('drawing.sheet.size')}<select value={doc.sheet.size} onChange={(e) => update((d) => ({ ...d, sheet: { ...d.sheet, size: (e.target as HTMLSelectElement).value } }))}>{SHEET_NAMES.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>{t('drawing.sheet.orientation')}<select value={doc.sheet.orientation} onChange={(e) => update((d) => ({ ...d, sheet: { ...d.sheet, orientation: (e.target as HTMLSelectElement).value as 'landscape' | 'portrait' } }))}><option value="landscape">{t('drawing.sheet.landscape')}</option><option value="portrait">{t('drawing.sheet.portrait')}</option></select></label>
          <label>{t('drawing.sheet.scale')}<select value={doc.sheet.scale} onChange={(e) => update((d) => ({ ...d, sheet: { ...d.sheet, scale: (e.target as HTMLSelectElement).value } }))}>{(SCALES.includes(doc.sheet.scale) ? SCALES : [doc.sheet.scale, ...SCALES]).map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>{t('drawing.sheet.units')}<select value={doc.sheet.units} onChange={(e) => update((d) => ({ ...d, sheet: { ...d.sheet, units: (e.target as HTMLSelectElement).value as 'mm' | 'in' } }))}><option>mm</option><option>in</option></select></label>
          <label>{t('drawing.sheet.projection')}<select value={doc.sheet.projection} onChange={(e) => update((d) => withProjection(d, (e.target as HTMLSelectElement).value as 'third' | 'first'))}><option value="third">{t('drawing.sheet.third')}</option><option value="first">{t('drawing.sheet.first')}</option></select></label>
          <label class="chk"><input type="checkbox" checked={doc.sheet.grid ?? false} onChange={(e) => update((d) => ({ ...d, sheet: { ...d.sheet, grid: (e.target as HTMLInputElement).checked } }))} />{t('drawing.sheet.grid')}</label>
          <h4>{t('drawing.titleBlock')}</h4>
          {(['title', 'partNo', 'material', 'author', 'date', 'revision', 'mass', 'company'] as const).map((k) => (
            <label key={k}>{t('drawing.field.' + k)}<input {...textAttrs} data-field={k} type="text" value={doc.title[k]} onInput={(e) => update((d) => ({ ...d, title: { ...d.title, [k]: (e.target as HTMLInputElement).value } }), true)} /></label>
          ))}

          {sel?.kind === 'title' ? <div class="dwg-hint">{t('drawing.titleBlock')}</div> : null}
        </details>
        {bom.length ? (
          <>
            <h4>{t('drawing.bom')}</h4>
            <label class="chk"><input type="checkbox" checked={doc.bom.show} onChange={(e) => update((d) => ({ ...d, bom: { ...d.bom, show: (e.target as HTMLInputElement).checked } }))} />{t('drawing.bom.show')}</label>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Change a view's scale; its centre stays where it is and aligned dependants follow. */
function moveAfterScale(d: DrawingDoc, id: string, scale: string | null): DrawingDoc {
  return { ...d, views: d.views.map((v) => (v.id === id ? { ...v, scale } : v)) };
}

/** Drag a dimension: its offset follows the pointer (along the normal of the dimension line; for round ones, the leader angle and length). */
function dragDim(x: DDim, d: DrawingDoc, data: Record<string, ViewData | undefined>, pt: V2): DDim {
  const v = d.views.find((q) => q.id === x.view);
  const g = v && dataOf({ doc: d, data }, v);
  if (!v || !g) return x;
  const P = placer(d, v, g);
  const s = viewScale(d, v);
  if (x.r !== undefined) {
    const C = P(x.a[0], x.a[1]);
    const ang = Math.atan2(-(pt[1] - C[1]), pt[0] - C[0]);
    return { ...x, angle: ang, offset: Math.max(6, Math.hypot(pt[0] - C[0], pt[1] - C[1]) - x.r * s) };
  }
  if (x.kind === 'linear' && x.b) {
    const A = P(x.a[0], x.a[1]), B = P(x.b[0], x.b[1]);
    if (x.orient === 'h') return { ...x, offset: pt[1] - (pt[1] >= Math.max(A[1], B[1]) ? Math.max(A[1], B[1]) : Math.min(A[1], B[1])) };
    if (x.orient === 'v') return { ...x, offset: pt[0] - (pt[0] >= Math.max(A[0], B[0]) ? Math.max(A[0], B[0]) : Math.min(A[0], B[0])) };
    const t: V2 = [B[0] - A[0], B[1] - A[1]]; const L = Math.hypot(...t) || 1;
    const n: V2 = [-t[1] / L, t[0] / L];
    return { ...x, offset: (pt[0] - A[0]) * n[0] + (pt[1] - A[1]) * n[1] };
  }
  if (x.kind === 'angular') { const V = P(x.a[0], x.a[1]); return { ...x, offset: Math.max(4, Math.hypot(pt[0] - V[0], pt[1] - V[1]) - 6) }; }
  return x;
}
void fmtLength; void emptyDrawing; void projectedFrame;
