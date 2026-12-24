// The 3D Sketch panel and tool: pick a drawing mode, click in the view to place points (on the ground or a work plane lifted by a
// height, snapping to model corners, edge ends and middles and other sketch points), or type X / Y / Z. Strokes become line, arc,
// spline and control-vertex-spline entities; points are diamonds that drag in the work plane and have X / Y / Z fields. Create adds one
// `sketch3d` feature (Update replaces it when the panel reopened one); Enter finishes, Escape drops the chain under way, then cancels.
// The geometry rules are in model.ts; the viewport is reached through `Sketch3dHost` so the panel is tested without WebGL.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { ButtonRow, CheckField, EditorSection, ExprInput, Icon, Note, Warn, evalExpr, parseFieldText, useScope, type Scope } from '@kit/ui';
import type { HandleDragSink, HandleSpec } from '@kit/viewport';
import { t } from '../i18n';
import {
  AXES as AXIS_IDS, AXIS_COLOUR, AXIS_NORMAL, MODES, anchorOf, axisOfNormal, dropOrphans, offsetThrough, panelCorners, planeForAxis, entityPolyline, finishStroke, fitDraftToSurface, isSplinePath, movePoint, posOf, removePoint, sketch3dFeature, snapRay, strokeReady, withPoint, withStroke, workPlanes,
  type Draft3, type Mode, type P3, type Snap, type SnapCandidate, type Stroke, type WorkPlane,
} from './model';
import { HelpButton } from '../HelpButton';

/** What the panel needs from the viewport and the document. */
export interface Sketch3dHost {
  rayAt(x: number, y: number): { o: P3; d: P3 } | null;
  worldPerPixel(p: P3): number;
  setPlacement(hook: { move(x: number, y: number): void; tap(x: number, y: number): void; leave?(): void } | null): void;
  setHandles(specs: HandleSpec[] | null, sink: HandleDragSink | null): void;
  dragging(): boolean;
  upAxis(): 'y' | 'z';
  /** model corners, edge ends and middles, and the points of other sketches */
  candidates(): SnapCandidate[];
  /** datum planes of the document */
  planes(): Array<{ id: string; frame: { o: number[]; z: number[] } }>;
  /** the document's reference meshes (an imported STL): a ray's hit on the surface, and a point moved onto the surface (nearest, or along `dir` either way); null/absent without a mesh */
  mesh?(): { hit(ray: { o: P3; d: P3 }): { pos: P3; normal: P3 } | null; project(p: P3, dir?: P3): P3 | null } | null;
}

export interface Sketch3dResult {
  draft: Draft3;
  /** the feature the panel builds (for the caller to put an id on) */
  feature: Record<string, unknown>;
  /** also add a plane normal to the path's start */
  normalPlane: boolean;
}

export interface Sketch3dPanelProps {
  host: Sketch3dHost;
  initial: Draft3;
  /** the feature id the sketch will have (new) or has (edit) */
  featureId: string;
  /** the feature being edited: its other keys are kept */
  base?: Record<string, unknown>;
  edit?: boolean;
  /** a datum plane to start on (the plane selected in the tree) */
  startPlane?: string | null;
  onApply(r: Sketch3dResult): void;
  onCancel(): void;
  hint?: string | null;
}

const MODE_LABEL = (m: Mode): string => {
  switch (m) {
    case 'line': return t('sk3d.mode.line');
    case 'arc': return t('sk3d.mode.arc');
    case 'spline': return t('sk3d.mode.spline');
    case 'cvspline': return t('sk3d.mode.cvspline');
    default: return t('sk3d.mode.point');
  }
};
const MODE_HINT = (m: Mode): string => {
  switch (m) {
    case 'line': return t('sk3d.hint.line');
    case 'arc': return t('sk3d.hint.arc');
    case 'spline': return t('sk3d.hint.spline');
    case 'cvspline': return t('sk3d.hint.cvspline');
    default: return t('sk3d.hint.point');
  }
};
const PLANE_LABEL = (id: string): string => {
  switch (id) {
    case 'ground': return t('sk3d.plane.ground');
    case 'front': return t('sk3d.plane.front');
    case 'top': return t('sk3d.plane.top');
    case 'right': return t('sk3d.plane.right');
    default: return t('sk3d.plane.datum', { id: id.replace(/^plane:/, '') });
  }
};

const MODE_ICON: Record<Mode, string> = { line: 'line', arc: 'arc-three-point', spline: 'spline', cvspline: 'cvspline', point: 'point' };
const SNAP_PX = 12;
/** Pick radius of a point diamond in pixels: at least 12 (the diamond is drawn about 5 px), larger for a finger. */
export const HIT_PX = 14;
export const HIT_PX_TOUCH = 22;
const hitPx = (): number => {
  try { return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? HIT_PX_TOUCH : HIT_PX; } catch { return HIT_PX; }
};
/** The same snap result again (position, kind, id): the cursor state keeps its object so nothing redraws on a pointer move that changed nothing. */
export function sameSnap(a: Snap | null, b: Snap | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.kind === b.kind && a.id === b.id && a.pos[0] === b.pos[0] && a.pos[1] === b.pos[1] && a.pos[2] === b.pos[2];
}
const fmt = (v: number): string => String(Math.round(v * 1000) / 1000);
/** shown in the narrow Points table: two decimals (the full value is the field's tooltip and is kept until the field is edited) */
const fmt2 = (v: number): string => String(Math.round(v * 100) / 100);
const AXES: Array<['x' | 'y' | 'z', string]> = [['x', 'X'], ['y', 'Y'], ['z', 'Z']];
/** A typed coordinate: a number (a comma counts as the point) or an expression / variable, evaluated now; null when it is neither. */
export function coordOf(raw: string, scope: Scope): number | null {
  const q = parseFieldText(raw);
  if (q.kind === 'number') return q.value;
  if (q.kind !== 'expr') return null;
  const r = evalExpr(q.expr, scope.values);
  return r.ok ? r.value : null;
}

interface Snapshot { draft: Draft3; stroke: Stroke | null }

/** The handles for a draft: wire of the curves, a rubber band for the stroke under way, the snap cross, the work plane's square and a draggable diamond per point. Exported for tests. */
export function handleSpecs(o: { hitPx?: number; draft: Draft3; stroke: Stroke | null; cursor: Snap | null; selected: string | null; plane: WorkPlane; offset: number; wpp(p: P3): number; moved?: { id: string; pos: P3 } }): HandleSpec[] {
  const draft = o.moved ? movePoint(o.draft, o.moved.id, o.moved.pos) : o.draft;
  const shown = withStroke(draft, o.stroke);
  const segs: P3[] = [];
  const pushLine = (pl: P3[], into: P3[]): void => { for (let i = 1; i < pl.length; i++) into.push(pl[i - 1], pl[i]); };
  for (const e of shown.entities) if (e.construction !== true) pushLine(entityPolyline(shown, e), segs);
  const specs: HandleSpec[] = [];
  const centre: P3 = [o.plane.o[0] + o.plane.n[0] * o.offset, o.plane.o[1] + o.plane.n[1] * o.offset, o.plane.o[2] + o.plane.n[2] * o.offset];
  // the work plane: three glass panels (red X, green Y, blue Z) standing at the last point, the one the next point lands on drawn stronger; a slanted datum plane keeps its single square
  // the panels are a fixed size on screen (about 34 px, a few cursors wide) at any zoom; the plane square of a slanted datum plane keeps its world size
  let reach = 50;
  for (const p of draft.points) reach = Math.max(reach, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
  const S = reach * 1.2;
  const PANEL_HALF_PX = 17;
  const axis = axisOfNormal(o.plane.n);
  if (axis) {
    const at = anchorOf(draft) ?? centre;
    for (const a of AXIS_IDS) {
      const c = panelCorners([0, 0, 0], AXIS_NORMAL[a], PANEL_HALF_PX);
      const edge: P3[] = [c[0], c[1], c[1], c[2], c[2], c[3], c[3], c[0]];
      specs.push({ id: 'sk3d:panel:' + a, kind: 'wire', origin: at, axis: AXIS_NORMAL[a], lines: edge, fill: c, screen: true, fillOpacity: a === axis ? 0.5 : 0.25, color: AXIS_COLOUR[a], label: t('sk3d.axis.' + a) });
    }
  } else {
    const u = o.plane.u, v: P3 = [o.plane.n[1] * u[2] - o.plane.n[2] * u[1], o.plane.n[2] * u[0] - o.plane.n[0] * u[2], o.plane.n[0] * u[1] - o.plane.n[1] * u[0]];
    const corner = (a: number, b: number): P3 => [centre[0] + u[0] * a * S + v[0] * b * S, centre[1] + u[1] * a * S + v[1] * b * S, centre[2] + u[2] * a * S + v[2] * b * S];
    const sq: P3[] = [corner(-1, -1), corner(1, -1), corner(1, -1), corner(1, 1), corner(1, 1), corner(-1, 1), corner(-1, 1), corner(-1, -1), corner(-1, 0), corner(1, 0), corner(0, -1), corner(0, 1)];
    specs.push({ id: 'sk3d:plane', kind: 'wire', origin: centre, axis: o.plane.n, lines: sq, color: '#7b8aa6' });
  }
  if (segs.length) specs.push({ id: 'sk3d:wire', kind: 'wire', origin: [0, 0, 0], axis: [0, 0, 1], lines: segs, color: '#ff8a1f' });
  if (o.stroke && o.cursor && !o.moved) {
    // the stroke as it would be with the cursor as its next point
    const tmp = withPoint(draft, o.cursor.pos);
    const ids = o.cursor.kind === 'draft' && o.cursor.id ? [...o.stroke.ids, o.cursor.id] : [...o.stroke.ids, tmp.id];
    const withCursor = withStroke(tmp.draft, { ...o.stroke, ids });
    const rub: P3[] = [];
    const known = new Set(shown.entities.map((e) => e.id));
    const before = o.stroke.ids.length;
    for (const e of withCursor.entities) if (!known.has(e.id) || e.type === 'spline' || e.type === 'cvspline') pushLine(entityPolyline(withCursor, e), rub);
    if (!rub.length && before) {
      const last = shown.points.find((p) => p.id === o.stroke!.ids[before - 1]);
      if (last) rub.push(posOf(last), o.cursor.pos);
    }
    if (rub.length) specs.push({ id: 'sk3d:rubber', kind: 'wire', origin: [0, 0, 0], axis: [0, 0, 1], lines: rub, color: '#9ec5ff' });
  }
  if (o.cursor && !o.moved) {
    const k = 7 * o.wpp(o.cursor.pos), c = o.cursor.pos;
    const cross: P3[] = [[c[0] - k, c[1], c[2]], [c[0] + k, c[1], c[2]], [c[0], c[1] - k, c[2]], [c[0], c[1] + k, c[2]], [c[0], c[1], c[2] - k], [c[0], c[1], c[2] + k]];
    specs.push({ id: 'sk3d:snap', kind: 'wire', origin: c, axis: [0, 0, 1], lines: cross, color: o.cursor.kind === 'plane' ? '#ffd23f' : '#2fe0a0' });
  }
  for (const p of draft.points) {
    specs.push({
      id: 'p:' + p.id, kind: 'cube', look: 'diamond', drag: 'plane', origin: posOf(p), axis: o.plane.n, u: o.plane.u, sizePx: 4.5, hitPx: o.hitPx ?? HIT_PX,
      color: p.id === o.selected ? '#ff4d4d' : '#ffb000', label: p.id, ...(o.moved?.id === p.id ? { follow: true } : {}),
    });
  }
  return specs;
}

export function Sketch3dPanel(p: Sketch3dPanelProps): JSX.Element {
  const { host } = p;
  const pr = useRef(p);
  pr.current = p;
  const [draft, setDraftState] = useState<Draft3>(p.initial);
  const [stroke, setStrokeState] = useState<Stroke | null>(null);
  const [mode, setMode] = useState<Mode>('spline');
  const [degree, setDegree] = useState(3);
  const planes = useMemo(() => workPlanes(host.upAxis(), host.planes()), [host]);
  const [planeId, setPlaneId] = useState<string>(p.startPlane && planes.some((w) => w.id === 'plane:' + p.startPlane) ? 'plane:' + p.startPlane : 'ground');
  const [offset, setOffset] = useState(0);
  const [snapOn, setSnapOn] = useState(true);
  const mesh = host.mesh?.() ?? null;
  const [onMesh, setOnMesh] = useState(true);
  const [fitAlong, setFitAlong] = useState<'nearest' | 'normal'>('nearest');
  const [fitNote, setFitNote] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [typed, setTyped] = useState<{ x: string; y: string; z: string }>({ x: '0', y: '0', z: '0' });
  const [withPlane, setWithPlane] = useState(!p.edit);
  const [cursor, setCursor] = useState<Snap | null>(null);
  const scope = useScope();
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const typedRef = useRef(typed);
  typedRef.current = typed;

  // the current values for the handlers the viewport calls later
  const live = useRef({ draft, stroke, mode, degree, planeId, offset, snapOn, selected, withPlane, onMesh });
  live.current = { draft, stroke, mode, degree, planeId, offset, snapOn, selected, withPlane, onMesh };
  const history = useRef<Snapshot[]>([]);
  const plane = (): WorkPlane => planes.find((w) => w.id === live.current.planeId) ?? planes[0];
  /** The panel stands at the last point: once the draft has one, the plane the next point lands on passes through it (the typed height only places the first point). */
  const offsetNow = (): number => { const a = anchorOf(live.current.draft); return a ? offsetThrough(plane(), a) : live.current.offset; };

  const setState = (d: Draft3, s: Stroke | null, keepHistory = false): void => {
    if (!keepHistory) history.current.push({ draft: live.current.draft, stroke: live.current.stroke });
    if (history.current.length > 200) history.current.shift();
    live.current = { ...live.current, draft: d, stroke: s };
    setDraftState(d);
    setStrokeState(s);
  };
  /** Pick the red, green or blue panel: the next point lands on it. */
  const chooseAxis = (a: 'x' | 'y' | 'z'): void => {
    const w = planeForAxis(planes, a);
    if (!w) return;
    live.current = { ...live.current, planeId: w.id };
    setPlaneId(w.id);
  };
  const undo = (): void => {
    const prev = history.current.pop();
    if (!prev) return;
    live.current = { ...live.current, draft: prev.draft, stroke: prev.stroke };
    setDraftState(prev.draft);
    setStrokeState(prev.stroke);
  };

  /** End the chain under way: its entity is made when it has the points for one. */
  const endStroke = (): void => {
    const { draft: d, stroke: s } = live.current;
    if (!s) return;
    setState(strokeReady(s) ? finishStroke(d, s) : dropOrphans(d, [], new Set(s.ids)), null);
  };
  const dropStroke = (): void => {
    const { draft: d, stroke: s } = live.current;
    if (s) setState(dropOrphans(d, [], new Set(s.ids)), null);
  };

  /** One click (or one typed point): a new point at `pos`, or an existing one when the click snapped to it. */
  const place = (pos: P3, reuse?: string): void => {
    const { draft: d0, stroke: s0, mode: m, degree: deg } = live.current;
    if (live.current.selected) { live.current = { ...live.current, selected: null }; setSelected(null); }   // drawing on: Backspace then removes the chain's last point
    let d = d0, id = reuse ?? '';
    if (!reuse) { const w = withPoint(d, pos); d = w.draft; id = w.id; }
    if (m === 'point') {
      if (reuse && d.entities.some((e) => e.type === 'point' && e.p === reuse)) return;
      setState(finishStroke(d, { mode: 'point', ids: [id], degree: deg }), null);
      return;
    }
    const last = s0?.ids[s0.ids.length - 1];
    if (s0 && last === id) { setState(d, s0, true); endStroke(); return; }   // the last point again ends the chain
    const ids = [...(s0?.ids ?? []), id];
    const s: Stroke = { mode: m, ids, degree: deg };
    const closes = ids.length >= 3 && ids[0] === id && (m === 'line' || m === 'spline' || m === 'cvspline');
    if (m === 'arc' && ids.length === 3) setState(finishStroke(d, s), null);
    else if (closes) setState(finishStroke(d, s), null);
    else setState(d, s);
  };

  const candidates = (): SnapCandidate[] => {
    const own: SnapCandidate[] = live.current.draft.points.map((q) => ({ p: posOf(q), kind: 'draft', id: q.id }));
    return live.current.snapOn ? [...own, ...host.candidates()] : own;
  };
  const snapAt = (x: number, y: number): Snap | null => {
    const ray = host.rayAt(x, y);
    if (!ray) return null;
    const m = live.current.onMesh ? host.mesh?.() ?? null : null;
    return snapRay(ray, candidates(), (q) => host.worldPerPixel(q), SNAP_PX, plane(), offsetNow(), m ? (r) => m.hit(r) : undefined);
  };

  /** Lay the curves of the draft on the mesh surface (see fitDraftToSurface). */
  const fit = (): void => {
    const m = host.mesh?.();
    if (!m) return;
    const s = live.current.stroke;
    const base = s ? (strokeReady(s) ? finishStroke(live.current.draft, s) : dropOrphans(live.current.draft, [], new Set(s.ids))) : live.current.draft;
    const dir = fitAlong === 'normal' ? plane().n : undefined;
    const r = fitDraftToSurface(base, { project: (q) => m.project(q, dir) });
    setFitNote(r.fitted ? t('sk3d.fitted', { n: r.fitted }) : t('sk3d.fitNone'));
    if (r.fitted) setState(r.draft, null);
  };

  // pointer: move shows the snap, a click places
  const pending = useRef<{ x: number; y: number } | null>(null);
  const frame = useRef(0);
  useEffect(() => {
    host.setPlacement({
      move: (x, y) => {
        pending.current = { x, y };
        if (frame.current) return;
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          const at = pending.current;
          if (at && !host.dragging()) { const next = snapAt(at.x, at.y); setCursor((prev) => (sameSnap(prev, next) ? prev : next)); }
        });
      },
      tap: (x, y) => {
        const s = snapAt(x, y);
        if (!s) return;
        place(s.pos, s.kind === 'draft' ? s.id : undefined);
        setCursor(null);
      },
      leave: () => setCursor(null),
    });
    return () => { host.setPlacement(null); if (frame.current) cancelAnimationFrame(frame.current); };
  }, [host, planes]);

  // the overlay: redrawn after every change except while a point is being dragged (the drag draws itself)
  const sinkRef = useRef<HandleDragSink | null>(null);
  const dragPos = useRef<P3 | null>(null);
  if (!sinkRef.current) {
    const specsWith = (moved?: { id: string; pos: P3 }): HandleSpec[] => {
      const l = live.current;
      return handleSpecs({ draft: l.draft, stroke: l.stroke, cursor: null, selected: l.selected, plane: plane(), offset: offsetNow(), wpp: (q) => host.worldPerPixel(q), hitPx: hitPx(), ...(moved ? { moved } : {}) });
    };
    const pid = (id: string): string => id.replace(/^p:/, '');
    sinkRef.current = {
      onStart: (id) => { live.current = { ...live.current, selected: pid(id) }; },
      onDrag: () => {},
      live: (id, _q, vec) => {
        const pt = live.current.draft.points.find((q) => q.id === pid(id));
        if (!pt) return null;
        const pos: P3 = [pt.x + vec[0], pt.y + vec[1], pt.z + vec[2]];
        dragPos.current = pos;
        return specsWith({ id: pid(id), pos });
      },
      onCommit: (id, _q, vec) => {
        const pt = live.current.draft.points.find((q) => q.id === pid(id));
        dragPos.current = null;
        setSelected(pid(id));
        if (pt && (vec[0] || vec[1] || vec[2])) setState(movePoint(live.current.draft, pt.id, [pt.x + vec[0], pt.y + vec[1], pt.z + vec[2]]), live.current.stroke);
      },
      onCancel: () => { dragPos.current = null; },
      // a click on a diamond: with a chain under way (or Shift in a line, arc or spline mode) it is a click on that existing point, so the chain continues
      // from, closes on or ends at it; otherwise it selects the point (row highlighted, Backspace / Delete removes it)
      onClick: (id, mods) => {
        const pt = live.current.draft.points.find((q) => q.id === pid(id));
        if (!pt) return;
        const { stroke: s, mode: m } = live.current;
        if (m !== 'point' && (s || mods.shift)) { place(posOf(pt), pt.id); setCursor(null); }
        else { live.current = { ...live.current, selected: pt.id }; setSelected(pt.id); }
      },
      format: () => (dragPos.current ? dragPos.current.map(fmt).join(', ') : ''),
      step: () => 1,
    };
  }
  useEffect(() => {
    host.setHandles(handleSpecs({ draft, stroke, cursor, selected, plane: plane(), offset: offsetNow(), wpp: (q) => host.worldPerPixel(q), hitPx: hitPx() }), sinkRef.current);
  }, [draft, stroke, cursor, selected, planeId, offset, host]);
  useEffect(() => () => host.setHandles(null, null), [host]);

  const shown = useMemo(() => withStroke(draft, stroke), [draft, stroke]);
  const feature = useMemo(() => sketch3dFeature(p.featureId, shown, p.base), [shown, p.featureId, p.base]);
  const curves = shown.entities.filter((e) => e.type !== 'point').length;
  const asPath = isSplinePath(feature as never);
  const blocked = !shown.entities.length;

  const apply = (): void => {
    const s = live.current.stroke;
    const d = s ? (strokeReady(s) ? finishStroke(live.current.draft, s) : dropOrphans(live.current.draft, [], new Set(s.ids))) : live.current.draft;
    if (!d.entities.length) return;
    const f = sketch3dFeature(pr.current.featureId, d, pr.current.base);
    pr.current.onApply({ draft: d, feature: f, normalPlane: live.current.withPlane && isSplinePath(f as never) });
  };

  const addTyped = (): void => {
    const ty = typedRef.current;
    const v = [ty.x, ty.y, ty.z].map((s) => coordOf(s, scopeRef.current));
    if (v.some((n) => n === null)) return;
    place(v as P3);
  };
  const setCoord = (id: string, axis: 'x' | 'y' | 'z', raw: string): void => {
    const n = coordOf(raw, scopeRef.current);
    const pt = live.current.draft.points.find((q) => q.id === id);
    if (!pt || n === null) return;
    setState(movePoint(live.current.draft, id, [axis === 'x' ? n : pt.x, axis === 'y' ? n : pt.y, axis === 'z' ? n : pt.z]), live.current.stroke);
  };
  const deletePoint = (id: string): void => {
    const { draft: d, stroke: s } = live.current;
    const ns = s ? { ...s, ids: s.ids.filter((x) => x !== id) } : null;
    setState(removePoint(d, id), ns && ns.ids.length ? ns : null);
    if (live.current.selected === id) setSelected(null);
  };

  // keys: Enter finishes, Escape drops the chain then cancels, Backspace removes the last point of the chain or the selected point, Ctrl+Z undoes a step of the tool
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); undo(); return; }
      if (!mod && !e.altKey && !e.shiftKey && !typing && el?.tagName !== 'BUTTON' && (e.key === 'x' || e.key === 'y' || e.key === 'z')) { e.preventDefault(); e.stopPropagation(); chooseAxis(e.key); return; }
      if (e.key === 'Enter') {
        if (el?.tagName === 'BUTTON') return;
        if (typing) { if (el!.closest('[data-sk3d-add]')) { e.preventDefault(); e.stopPropagation(); addTyped(); } return; }
        e.preventDefault(); e.stopPropagation(); apply(); return;
      }
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (live.current.stroke) dropStroke(); else pr.current.onCancel();
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && !typing) {
        const { stroke: s, selected: sel } = live.current;
        const target = sel ?? s?.ids[s.ids.length - 1];
        if (target) { e.preventDefault(); e.stopPropagation(); deletePoint(target); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const changeMode = (m: Mode): void => {
    if (live.current.stroke) endStroke();
    setMode(m);
    live.current = { ...live.current, mode: m };
  };


  const where = `${PLANE_LABEL(planeId)}${offset ? `, ${fmt(offset)} mm` : ''}${snapOn ? '' : ', ' + t('sk3d.noSnap')}`;
  const cell = (v: string, label: string, axis: string, on: (raw: string) => void, extra: Record<string, unknown> = {}): JSX.Element => (
    <input type="text" inputMode="decimal" class="sk3d-cell" value={v} aria-label={label} data-axis={axis} spellcheck={false} autocomplete="off" {...extra}
      onChange={(e) => on((e.currentTarget as HTMLInputElement).value)} />
  );
  return (
    <section class="fedit panel-card prop-wizard sk3d-panel" tabIndex={0} data-testid="sk3d-panel" data-panel="sk3d-panel" aria-label={t(p.edit ? 'sk3d.titleEdit' : 'sk3d.title')}>
      <div class="fedit-head">
        <Icon name="add-sketch3d" size={22} class="fedit-icon" />
        <div class="fedit-title">{t(p.edit ? 'sk3d.titleEdit' : 'sk3d.title')}</div>
        <HelpButton topic="sketch3d" />
        <button type="button" class={'fedit-confirm' + (blocked ? ' blocked' : '')} data-testid="sk3d-apply" disabled={blocked} aria-disabled={blocked}
          title={blocked ? t('sk3d.blocked') : t(p.edit ? 'sk3d.update' : 'sk3d.create')} aria-label={t(p.edit ? 'sk3d.update' : 'sk3d.create')} onClick={apply}><Icon name="check" size={20} /></button>
        <button type="button" class="fedit-cancel" data-testid="sk3d-cancel" onClick={p.onCancel} title={t('ui.cancel', undefined, 'Cancel')} aria-label={t('ui.cancel', undefined, 'Cancel')}><Icon name="close" size={20} /></button>
      </div>
      <div class="sk3d-body">
        <div class="fedit-sec wiz-mode" data-sec="draw">
          <div class="fedit-sec-fields">
            <div class="sk3d-modes" role="group" aria-label={t('sk3d.mode')} data-path="mode">
              {MODES.map((m) => (
                <button key={m} type="button" class={'fedit-seg-btn sk3d-mode' + (mode === m ? ' on' : '')} data-mode={m} aria-pressed={mode === m} title={MODE_LABEL(m)} onClick={() => changeMode(m)}>
                  <Icon name={MODE_ICON[m]} size={20} />
                  <span>{MODE_LABEL(m)}</span>
                </button>
              ))}
            </div>
            <div class="fedit-note sk3d-hint" data-testid="sk3d-hint">{MODE_HINT(mode)}</div>
            {mode === 'cvspline' ? (
              <label class="fedit-fld" data-path="degree">
                <span class="fedit-fld-label">{t('sk3d.degree')}</span>
                <span class="fedit-num"><ExprInput value={degree} label={t('sk3d.degree')} integer plain min={1} max={9}
                  onValue={(v) => { const n = Math.round(Number(v)); if (n >= 1 && n <= 9) { setDegree(n); live.current = { ...live.current, degree: n }; } }} /></span>
              </label>
            ) : null}
            {stroke ? (
              <ButtonRow>
                <button type="button" class="btn" data-testid="sk3d-end" onClick={endStroke}>{t('sk3d.endChain')}</button>
                <button type="button" class="btn ghost" data-testid="sk3d-undo" onClick={() => { const s = live.current.stroke; if (s) deletePoint(s.ids[s.ids.length - 1]); }}>{t('sk3d.undoPoint')}</button>
              </ButtonRow>
            ) : null}
          </div>
        </div>

        <div data-sec="where">
          <EditorSection id="sk3d.where" title={t('sk3d.sec.where')} summary={where} help={t('sk3d.help.where')}>
            <div class="fedit-fld seg" data-path="axis">
              <span class="fedit-fld-label">{t('sk3d.axisShort')}</span>
              <span class="fedit-seg sk3d-axes" role="radiogroup" aria-label={t('sk3d.axis')}>
                {AXIS_IDS.map((a) => (
                  <button key={a} type="button" role="radio" class={'fedit-seg-btn sk3d-pchip ' + a + (axisOfNormal(plane().n) === a ? ' on' : '')} aria-checked={axisOfNormal(plane().n) === a} data-axis={a} title={t('sk3d.axis.tip.' + a)} onClick={() => chooseAxis(a)}>{a.toUpperCase()}</button>
                ))}
              </span>
            </div>
            <label class="fedit-fld" data-path="plane">
              <span class="fedit-fld-label">{t('sk3d.plane')}</span>
              <select value={planeId} aria-label={t('sk3d.plane')} onChange={(e) => setPlaneId((e.currentTarget as HTMLSelectElement).value)}>
                {planes.map((w) => <option key={w.id} value={w.id}>{PLANE_LABEL(w.id)}</option>)}
              </select>
            </label>
            <label class="fedit-fld" data-path="offset" title={t('sk3d.offsetTip')}>
              <span class="fedit-fld-label">{t('sk3d.offset')}</span>
              <span class="fedit-num"><ExprInput value={offset} unit="mm" label={t('sk3d.offset')} onValue={(v) => { const n = typeof v === 'number' ? v : coordOf(v, scope); if (n !== null && Number.isFinite(n)) setOffset(n); }} /></span>
            </label>
            <CheckField name="snap" label={t('sk3d.snap')} value={snapOn} onChange={setSnapOn} />
          </EditorSection>
        </div>

        {mesh ? (
          <div data-sec="mesh">
            <EditorSection id="sk3d.mesh" title={t('sk3d.sec.mesh')} summary={onMesh ? t('sk3d.onMeshShort') : ''} help={t('sk3d.fitHint')}>
              <CheckField name="onMesh" label={t('sk3d.onMesh')} value={onMesh} onChange={setOnMesh} />
              <label class="fedit-fld" data-path="fit">
                <span class="fedit-fld-label">{t('sk3d.fit')}</span>
                <select value={fitAlong} aria-label={t('sk3d.fitHow')} onChange={(e) => setFitAlong((e.currentTarget as HTMLSelectElement).value as 'nearest' | 'normal')}>
                  <option value="nearest">{t('sk3d.fit.nearest')}</option>
                  <option value="normal">{t('sk3d.fit.normal')}</option>
                </select>
              </label>
              <ButtonRow end>
                <button type="button" class="btn" data-testid="sk3d-fit" disabled={blocked} title={blocked ? t('sk3d.blocked') : undefined} onClick={fit}>{t('sk3d.fitGo')}</button>
              </ButtonRow>
              <div class="fedit-note" data-testid="sk3d-fit-note">{fitNote ?? t('sk3d.fitShort')}</div>
            </EditorSection>
          </div>
        ) : null}

        <div data-sec="coords" data-sk3d-add data-path="add">
          <EditorSection id="sk3d.coords" title={t('sk3d.sec.coords')} help={t('sk3d.help.coords')}>
            <div class="sk3d-xyz">
              {AXES.map(([k, label]) => (
                <label key={k} class="sk3d-axis"><span class="fedit-fld-label">{label} <span class="sk3d-unitlbl">mm</span></span>
                  {cell(typed[k], label, k, () => {}, { onInput: (e: Event) => setTyped({ ...typedRef.current, [k]: (e.currentTarget as HTMLInputElement).value }) })}</label>
              ))}
              <button type="button" class="btn" data-testid="sk3d-add" onClick={addTyped}>{t('sk3d.add')}</button>
            </div>
          </EditorSection>
        </div>

        <div class="sk3d-points" data-sec="points" data-path="points">
          <EditorSection id="sk3d.points" title={t('sk3d.points', { n: draft.points.length })} summary={t('sk3d.status', { points: shown.points.length, curves })} help={t('sk3d.keys')}>
            {draft.points.length ? (
              <div class="sk3d-list" data-testid="sk3d-points">
                <div class="sk3d-pt sk3d-pt-head" aria-hidden="true"><span /><span>X</span><span>Y</span><span>Z</span><span /></div>
                {draft.points.map((q) => (
                  <div key={q.id} class={'sk3d-pt' + (q.id === selected ? ' sel' : '')} data-point={q.id} onClick={() => setSelected(q.id)}>
                    <span class="sk3d-id">{q.id}</span>
                    {AXES.map(([k, label]) => <span key={k}>{cell(fmt2(q[k]), `${q.id} ${label}`, k, (raw) => setCoord(q.id, k, raw), { title: fmt(q[k]), onFocus: () => setSelected(q.id) })}</span>)}
                    <button type="button" class="sk3d-del" data-act="delete" title={t('sk3d.delete', { id: q.id })} aria-label={t('sk3d.delete', { id: q.id })} onClick={(e) => { e.stopPropagation(); deletePoint(q.id); }}><Icon name="trash" size={15} /></button>
                  </div>
                ))}
              </div>
            ) : <div class="fedit-note" data-testid="sk3d-empty">{t('sk3d.empty')}</div>}
            <div class="fedit-note" data-testid="sk3d-status">{t('sk3d.status', { points: shown.points.length, curves })}</div>
          </EditorSection>
        </div>

        {asPath ? (
          <div data-sec="path">
            <EditorSection id="sk3d.path" title={t('sk3d.sec.path')} help={t('sk3d.pathNote')}>
              <span data-testid="sk3d-path-note"><CheckField name="withPlane" label={t('sk3d.pathPlane')} value={withPlane} onChange={setWithPlane} /></span>
            </EditorSection>
          </div>
        ) : null}
        {p.hint ? <div data-testid="sk3d-fail"><Warn error>{p.hint}</Warn></div> : null}
      </div>
    </section>
  );
}
