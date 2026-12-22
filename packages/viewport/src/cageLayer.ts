// The drawn and clickable side of a subdivision cage: an overlay scene rendered after the model with no depth test (the cage is always
// visible through the shaded surface), edges in a quiet colour, creases in another, points as squares of constant size on screen, the
// selection highlighted. A press on a point, edge or face (by the mode) is taken here and handed to the sink; a press on nothing goes on
// to the orbit controls. The picking maths is in cage.ts.
import * as THREE from 'three';
import { boxPickCage, centreOf, edgesOf, isPicked, pickCage, pointsOfSelection, rayOnAxis, rayOnPlane, sameEdge, selectionAfter, type CageEdge, type CageHit, type CageMode, type CageShape, type ScreenBox, type Vec3 } from './cage';

export interface CageSink {
  /** a press on the cage: what is under the pointer, and whether the selection is to be added to */
  pick(hit: CageHit, additive: boolean): void;
  /** a press that hit nothing of the cage (the selection may be cleared) */
  miss?(additive: boolean): void;
  /** a box dragged over the cage (Box select mode, or Shift+drag from empty space): what is inside it in the pick mode; `additive` adds to the selection */
  box?(sel: { points: number[]; edges: CageEdge[]; faces: number[] }, additive: boolean): void;
  /** a second press on the same point, edge or face within the double-click time (an edge: pick its loop); without it the press is an ordinary one */
  double?(hit: CageHit, additive: boolean): void;
  /** dragging the selection (or what was pressed) with the mouse: `move` while the pointer travels (a live preview), `end` once on release (the edit; its promise settles when the edit is done), `cancel` on Escape */
  drag?: { move(ids: number[], delta: Vec3): void; end(ids: number[], delta: Vec3): void | Promise<void>; cancel(): void };
}

interface DragState { ids: number[]; c: Vec3; n: Vec3; start: Vec3; x0: number; y0: number; moved: boolean; delta: Vec3; axis: 0 | 1 | 2 | null; last: [number, number]; ended: boolean }

const COLOURS = { edge: '#7aa7ff', crease: '#ff9f1c', point: '#d9e6ff', selected: '#ffd400', hover: '#ffffff', face: '#7aa7ff' };

export class CageLayer {
  readonly scene = new THREE.Scene();
  private shape: CageShape | null = null;
  private sink: CageSink | null = null;
  private lastPress: { hit: CageHit; at: number } | null = null;
  private mode: CageMode = 'point';
  /** Box select mode is on: a press on empty space starts the box, which the viewport draws */
  boxMode = false;
  private hover: CageHit | null = null;
  private objs: THREE.Object3D[] = [];
  private drag: DragState | null = null;

  constructor(
    private readonly dom: HTMLCanvasElement,
    private readonly project: (p: Vec3) => [number, number] | null,
    private readonly invalidate: () => void,
    private readonly ray: (x: number, y: number) => { origin: Vec3; dir: Vec3 } = () => ({ origin: [0, 0, 0], dir: [0, 0, 1] }),
  ) {
    // before the orbit controls' own listeners, in the capture phase: a press on the cage is the cage's
    dom.addEventListener('pointerdown', this.onDown, true);
    dom.addEventListener('pointermove', this.onMove, true);
  }

  get active(): boolean { return this.shape !== null; }
  dispose(): void {
    this.dom.removeEventListener('pointerdown', this.onDown, true);
    this.dom.removeEventListener('pointermove', this.onMove, true);
    this.clear();
  }

  set(shape: CageShape | null, sink: CageSink | null, mode: CageMode = 'point'): void {
    this.shape = shape; this.sink = sink; this.mode = mode;
    if (this.drag?.ended) this.drag = null;   // the edit came back as the new cage: no offset on top of it
    if (!shape) this.hover = null;
    this.rebuild();
  }

  private clear(): void {
    for (const o of this.objs) {
      this.scene.remove(o);
      (o as THREE.Mesh).geometry?.dispose();
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m?.dispose();
    }
    this.objs = [];
  }

  /** The shape as drawn: while a drag is under way the moved points are where the pointer has taken them. */
  private view(): CageShape | null {
    const s = this.shape, d = this.drag;
    if (!s || !d || !d.moved) return s;
    const pts = s.points.map((p) => p.slice() as Vec3);
    for (const i of d.ids) if (pts[i]) { pts[i][0] += d.delta[0]; pts[i][1] += d.delta[1]; pts[i][2] += d.delta[2]; }
    return { ...s, points: pts };
  }

  private rebuild(): void {
    this.clear();
    const s = this.view();
    if (!s) { this.invalidate(); return; }
    const sel = s.selected ?? {};
    const lineMat = (c: string, width = 1) => new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.9, linewidth: width });
    const seg = (pairs: Array<[number, number]>, c: string): void => {
      if (!pairs.length) return;
      const pos: number[] = [];
      for (const [a, b] of pairs) pos.push(...s.points[a], ...s.points[b]);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const l = new THREE.LineSegments(g, lineMat(c));
      l.renderOrder = 990; l.frustumCulled = false;
      this.scene.add(l); this.objs.push(l);
    };
    const edges = edgesOf(s.faces);
    const isCrease = (e: [number, number]) => (s.creases ?? []).some((c) => sameEdge([c[0], c[1]], e));
    const isSel = (e: [number, number]) => (sel.edges ?? []).some((x) => sameEdge(x, e));
    const hov = this.hover?.kind === 'edge' ? this.hover.edge : null;
    seg(edges.filter((e) => !isCrease(e) && !isSel(e) && !(hov && sameEdge(hov, e))), COLOURS.edge);
    seg(edges.filter((e) => isCrease(e) && !isSel(e) && !(hov && sameEdge(hov, e))), COLOURS.crease);
    seg(edges.filter((e) => isSel(e)), COLOURS.selected);
    if (hov) seg([hov], COLOURS.hover);
    // points: one Points object per colour so the squares keep a constant size on screen
    const dots = (ids: number[], c: string, size: number): void => {
      if (!ids.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(ids.flatMap((i) => s.points[i]), 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ color: c, size, sizeAttenuation: false, depthTest: false, transparent: true }));
      p.renderOrder = 995; p.frustumCulled = false;
      this.scene.add(p); this.objs.push(p);
    };
    const all = s.points.map((_, i) => i);
    const selPts = new Set(sel.points ?? []);
    const hp = this.hover?.kind === 'point' ? this.hover.index : -1;
    dots(all.filter((i) => !selPts.has(i) && i !== hp), COLOURS.point, 7);
    dots([...selPts], COLOURS.selected, 10);
    if (hp >= 0 && !selPts.has(hp)) dots([hp], COLOURS.hover, 10);
    // faces: a dot at each centre when picking faces; the selected ones larger
    if (this.mode === 'face') {
      const c = (i: number): number[] => { const f = s.faces[i]; const o = [0, 0, 0]; for (const k of f) for (let d = 0; d < 3; d++) o[d] += s.points[k][d] / f.length; return o; };
      const fsel = new Set(sel.faces ?? []);
      const hf = this.hover?.kind === 'face' ? this.hover.index : -1;
      const g = (ids: number[], col: string, size: number): void => {
        if (!ids.length) return;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(ids.flatMap(c), 3));
        const p = new THREE.Points(geo, new THREE.PointsMaterial({ color: col, size, sizeAttenuation: false, depthTest: false, transparent: true }));
        p.renderOrder = 996; p.frustumCulled = false;
        this.scene.add(p); this.objs.push(p);
      };
      g(s.faces.map((_, i) => i).filter((i) => !fsel.has(i) && i !== hf), COLOURS.face, 9);
      g([...fsel], COLOURS.selected, 13);
      if (hf >= 0 && !fsel.has(hf)) g([hf], COLOURS.hover, 13);
    }
    this.invalidate();
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (!this.objs.length) return;
    const prev = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, camera);
    renderer.autoClear = prev;
  }

  private at(e: PointerEvent): CageHit | null {
    return this.shape ? pickCage(this.shape, this.project, e.clientX, e.clientY, this.mode) : null;
  }
  private onDown = (e: PointerEvent): void => {
    if (!this.shape || !this.sink || e.button !== 0 || e.altKey) return;
    const hit = this.at(e);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!hit && this.boxMode) return;   // the box starts here (the viewport's), and keeps what is picked until it is done
    if (hit) {
      e.stopPropagation(); e.preventDefault();
      const now = performance.now(), last = this.lastPress;
      this.lastPress = { hit, at: now };
      if (this.sink.double && last && now - last.at < 450 && sameHit(last.hit, hit)) { this.lastPress = null; this.sink.double(hit, additive); return; }
      const sel = this.shape.selected ?? {};
      const keep = !additive && isPicked(sel, hit);   // pressing something already picked drags the whole selection
      const next = keep ? sel : selectionAfter(sel, hit, additive);
      if (!keep) this.sink.pick(hit, additive);
      const ids = pointsOfSelection(this.shape, next);
      if (this.sink.drag && ids.length && !additive) this.startDrag(e, ids);
    } else { this.lastPress = null; this.sink.miss?.(additive); }
  };

  /** A screen box (client pixels) over the cage: the sink gets what is inside it. */
  boxSelect(box: ScreenBox, additive: boolean): void {
    if (!this.shape || !this.sink?.box) return;
    this.sink.box(boxPickCage(this.shape, this.project, box, this.mode, box.x1 < box.x0), additive);
  }

  private startDrag(e: PointerEvent, ids: number[]): void {
    const c = centreOf(this.shape!, ids);
    if (!c) return;
    const r = this.ray(e.clientX, e.clientY);
    const start = rayOnPlane(r, c, r.dir);
    if (!start) return;
    this.drag = { ids, c, n: r.dir, start, x0: e.clientX, y0: e.clientY, moved: false, delta: [0, 0, 0], axis: null, last: [e.clientX, e.clientY], ended: false };
    window.addEventListener('pointermove', this.dragMove, true);
    window.addEventListener('pointerup', this.dragUp, true);
    window.addEventListener('keydown', this.dragKey, true);
  }
  private stopDrag(): void {
    window.removeEventListener('pointermove', this.dragMove, true);
    window.removeEventListener('pointerup', this.dragUp, true);
    window.removeEventListener('keydown', this.dragKey, true);
  }
  /** The move of the pointer at (x, y): in the view plane through the selection, or along one axis when X, Y or Z is held. */
  private deltaAt(d: DragState, x: number, y: number): Vec3 {
    const r = this.ray(x, y);
    if (d.axis !== null) {
      const a: Vec3 = [0, 0, 0]; a[d.axis] = 1;
      const t = rayOnAxis(r, d.c, a);
      if (t === null) return d.delta;
      const out: Vec3 = [0, 0, 0]; out[d.axis] = t;
      return out;
    }
    const p = rayOnPlane(r, d.c, d.n);
    return p ? [p[0] - d.start[0], p[1] - d.start[1], p[2] - d.start[2]] : d.delta;
  }
  private update(d: DragState): void {
    d.delta = this.deltaAt(d, d.last[0], d.last[1]);
    this.rebuild();
    this.sink?.drag?.move(d.ids, d.delta);
  }
  private dragMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || d.ended) return;
    d.last = [e.clientX, e.clientY];
    if (!d.moved) { if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return; d.moved = true; }
    e.stopPropagation(); e.preventDefault();
    this.update(d);
  };
  private dragUp = (e: PointerEvent): void => {
    const d = this.drag;
    this.stopDrag();
    if (!d || d.ended) return;
    if (!d.moved) { this.drag = null; return; }
    e.stopPropagation(); e.preventDefault();
    d.ended = true;
    const done = () => { if (this.drag === d) { this.drag = null; this.rebuild(); } };
    void Promise.resolve(this.sink?.drag?.end(d.ids, d.delta)).then(done, done);
  };
  private dragKey = (e: KeyboardEvent): void => {
    const d = this.drag;
    if (!d || d.ended) return;
    if (e.key === 'Escape') { e.stopPropagation(); this.stopDrag(); this.drag = null; this.sink?.drag?.cancel(); this.rebuild(); return; }
    const ax = { x: 0, y: 1, z: 2 }[e.key.toLowerCase() as 'x'] as 0 | 1 | 2 | undefined;
    if (ax === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation(); e.preventDefault();
    d.axis = d.axis === ax ? null : ax;   // the same key again lets go of the axis
    if (d.moved) this.update(d);
  };
  private onMove = (e: PointerEvent): void => {
    if (!this.shape || e.buttons) return;
    const h = this.at(e);
    const same = (a: CageHit | null, b: CageHit | null) => JSON.stringify(a) === JSON.stringify(b);
    if (same(h, this.hover)) return;
    this.hover = h;
    this.rebuild();
  };
}

const sameHit = (a: CageHit, b: CageHit): boolean =>
  a.kind === 'edge' ? b.kind === 'edge' && sameEdge(a.edge, b.edge) : b.kind === a.kind && a.index === (b as { index: number }).index;
