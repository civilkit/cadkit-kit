// Pictures between real builds, worked out in plain JavaScript. The kernel builds the part at a few places along the pull; where two
// neighbouring builds have the same faces, edges and triangles, every point in between lies on a line between its two places, and a third
// build in the middle says how far that is from the truth. Nothing here asks the kernel while a frame is being made.
import { deviation, difference, moving, sameLayout, shapeOf, type ReplyBody, type Shape } from './mesh';
import type { FrameChange, FrameSource, LiveFrame, LiveKernel, PullPlan } from './types';

/** A picture within this distance (mm) of a real build counts as the same picture: single-precision numbers of a 200 mm part carry about this much noise. */
export const CLOSE = 5e-5;
/** Within this (mm) it is drawn as sure as well; it is far below a pixel. The number is reported with the frame. */
export const FINE_ENOUGH = 1e-3;

interface Build { d: number; shape: Shape }
interface Span { a: Build; b: Build; err: number; moving: { faces: string[]; edges: string[] } }

/** Does spot-checks for one stretch: the error left when a straight stretch is halved falls to a quarter, so a checked middle bounds both halves. */
export class BuildPath {
  readonly builds: Build[] = [];
  private spans = new Map<string, Span | null>();
  /** Places where the build failed. */
  readonly bad: number[] = [];

  add(d: number, shape: Shape): void {
    if (this.builds.some((b) => b.d === d)) return;
    this.builds.push({ d, shape });
    this.builds.sort((x, y) => x.d - y.d);
  }

  /** The neighbours of d: both the same build when d is a build. */
  around(d: number): [Build | null, Build | null] {
    let lo: Build | null = null, hi: Build | null = null;
    for (const b of this.builds) { if (b.d <= d) lo = b; if (b.d >= d && !hi) hi = b; }
    return [lo, hi];
  }

  /** The widest checked stretch round d, or the neighbours unchecked (`err` Infinity), or null when they do not match. */
  span(d: number): Span | null {
    const [lo, hi] = this.around(d);
    if (!lo || !hi || lo === hi) return null;
    const i = this.builds.indexOf(lo);
    // a stretch of three builds in a row with the middle on the line bounds what is between them
    let best: Span | null = null;
    for (const [a, m, b] of [[i - 1, i, i + 1], [i, i + 1, i + 2]]) {
      if (a < 0 || b >= this.builds.length) continue;
      const s = this.check(this.builds[a], this.builds[m], this.builds[b]);
      if (s && (!best || s.err < best.err)) best = s;
    }
    if (best && best.err <= CLOSE) return best;
    const near = this.pair(lo, hi);
    if (!near) return null;
    // the halves of a checked stretch are a quarter as far off as the whole; never claim less than the noise
    return { ...near, err: best ? Math.max(best.err / 4, CLOSE) : Infinity };
  }

  private pair(a: Build, b: Build): Span | null {
    const key = `${a.d}|${b.d}`;
    let s = this.spans.get(key);
    if (s === undefined) { s = sameLayout(a.shape, b.shape) ? { a, b, err: Infinity, moving: moving(a.shape, b.shape) } : null; this.spans.set(key, s); }
    return s;
  }
  private check(a: Build, m: Build, b: Build): Span | null {
    const key = `${a.d}|${m.d}|${b.d}`;
    let s = this.spans.get(key);
    if (s === undefined) {
      const p = sameLayout(a.shape, m.shape) ? this.pair(a, b) : null;
      s = p ? { ...p, err: deviation(a.shape, b.shape, m.shape, (m.d - a.d) / (b.d - a.d)) } : null;
      this.spans.set(key, s);
    }
    return s;
  }
}

export interface BetweenOptions { size: number; tag?: string; onLog?(s: string): void }

/** A frame source that needs nothing but plain rebuilds: used while the kernel has no `liveFrame`, and for the frames where pairing the points is enough. */
export class BetweenSource implements FrameSource {
  readonly path = new BuildPath();
  readonly stats = { builds: 0, failed: 0, buildMs: 0 };
  onBetter: (() => void) | null = null;
  private busy = new Map<LiveKernel, number>();
  private closed = false;
  private shown: Shape;
  private readonly start: Shape;
  private shownSpan: Span | null = null;
  private want = 0;
  private buf = new Map<string, Float32Array>();

  constructor(private readonly kernels: LiveKernel[], private readonly plan: PullPlan, base: ReplyBody, private readonly o: BetweenOptions) {
    this.start = this.shown = shapeOf(base);
    this.path.add(0, this.shown);
    this.pump();
  }

  aim(d: number): void { this.want = this.clamp(d); this.pump(); }
  private clamp(d: number): number { return Math.min(this.plan.range[1], Math.max(this.plan.range[0], d)); }

  /** The next place worth building: outwards from the start, then round the pointer until the stretch it is in is checked. */
  private next(): number | null {
    const [lo, hi] = this.plan.range, taken = [...this.busy.values()];
    const free = (d: number) => d >= lo && d <= hi && !this.path.bad.includes(d) && !taken.includes(d) && !this.path.builds.some((b) => Math.abs(b.d - d) < 1e-6);
    // 1. round the pointer: both neighbours must exist, then the middle one that proves the stretch, then halve
    const [a, b] = this.path.around(this.want);
    const step = this.o.size * 0.25;
    if (this.want !== 0 && (!a || !b)) {
      // a doubling stride past the pointer keeps far pulls to a few builds
      const sign = this.want > 0 ? 1 : -1;
      let far = step;
      while (far < Math.abs(this.want) * 1.1) far *= 2;
      const d = this.clamp(sign * far);
      if (free(d)) return d;
      if (free(this.want)) return this.want;
    }
    if (a && b && a !== b) {
      const s = this.path.span(this.want);
      if (!s || s.err > CLOSE) { const m = (a.d + b.d) / 2; if (b.d - a.d > this.o.size * 2e-3 && free(m)) return m; if (free(this.want)) return this.want; }
    }
    // 2. before the pointer moves: a stretch on both sides, with its middle
    for (const d of [step, -step, step / 2, -step / 2, step * 2, -step * 2]) { const c = this.clamp(d); if (c !== 0 && free(c)) return c; }
    return null;
  }

  private pump(): void {
    if (this.closed) return;
    for (const k of this.kernels) {
      if (this.busy.has(k)) continue;
      const d = this.next();
      if (d === null) return;
      this.busy.set(k, d);
      void this.build(k, d);
    }
  }

  private async build(k: LiveKernel, d: number): Promise<void> {
    const t0 = performance.now();
    let body: ReplyBody | null = null;
    try {
      const r = await k.request({ type: 'regen', tag: this.o.tag ?? 'pull', part: this.plan.docAt(d) });
      const res = r.ok ? (r.result as { body?: ReplyBody; errors?: unknown[] }) : null;
      if (res?.body && !res.errors?.length) body = res.body;
    } catch { /* counted as failed */ }
    this.busy.delete(k);
    if (this.closed) return;
    this.stats.buildMs = performance.now() - t0;
    if (body) { this.path.add(d, shapeOf(body)); this.stats.builds++; } else { this.path.bad.push(d); this.stats.failed++; }
    this.pump();
    this.onBetter?.();
  }

  frame(d0: number, guess = false): LiveFrame {
    const d = this.clamp(d0);
    this.aim(d);
    const [lo, hi] = this.path.around(d);
    if (lo && lo === hi) return { d, kind: 'built', err: 0, change: this.goTo(lo.shape) };
    const s = this.path.span(d);
    if (s && s.err <= FINE_ENOUGH) return { d, kind: 'between', err: s.err, change: this.blend(s, d) };
    if (s && guess) return { d, kind: 'guess', err: s.err, change: this.blend(s, d) };
    return { d, kind: 'none', err: Infinity, change: null };
  }

  /** The nearest real build to d, for when nothing can be said about d itself. */
  nearest(d: number): LiveFrame {
    const b = this.path.builds.reduce((x, y) => (Math.abs(y.d - d) < Math.abs(x.d - d) ? y : x));
    return { d: b.d, kind: 'built', err: 0, change: this.goTo(b.shape) };
  }

  private goTo(to: Shape): FrameChange { const c = difference(this.shown, to); this.shown = to; this.shownSpan = null; return c; }

  private blend(s: Span, d: number): FrameChange {
    const t = (d - s.a.d) / (s.b.d - s.a.d);
    let c: FrameChange;
    if (this.shownSpan === s) c = { faces: [], edges: [] };
    else {
      // a new stretch: the faces that stand still in it may differ from what is on screen
      const still: Shape = { faces: new Map(s.a.shape.faces), edges: new Map(s.a.shape.edges) };
      for (const n of s.moving.faces) still.faces.delete(n);
      for (const n of s.moving.edges) still.edges.delete(n);
      c = difference({ faces: new Map([...this.shown.faces].filter(([n]) => !s.moving.faces.includes(n))), edges: new Map([...this.shown.edges].filter(([n]) => !s.moving.edges.includes(n))) }, still);
      this.shownSpan = s;
      this.shown = { faces: new Map(s.a.shape.faces), edges: new Map(s.a.shape.edges) };
    }
    for (const name of s.moving.faces) {
      const p = s.a.shape.faces.get(name)!, q = s.b.shape.faces.get(name)!;
      const g = { positions: this.mix('p' + name, p.positions, q.positions, t), normals: this.mix('n' + name, p.normals, q.normals, t) };
      c.faces.push({ name, ...g });
      this.shown.faces.set(name, g);
    }
    for (const name of s.moving.edges) {
      const g = this.mix('e' + name, s.a.shape.edges.get(name)!, s.b.shape.edges.get(name)!, t);
      c.edges.push({ name, segments: g });
      this.shown.edges.set(name, g);
    }
    return c;
  }
  private mix(key: string, a: Float32Array, b: Float32Array, t: number): Float32Array {
    let o = this.buf.get(key);
    if (!o || o.length !== a.length) { o = new Float32Array(a.length); this.buf.set(key, o); }
    for (let i = 0; i < a.length; i++) o[i] = a[i] + (b[i] - a[i]) * t;
    return o;
  }

  limits(): [number, number] { return this.plan.range; }
  rewind(): void { this.shown = this.start; this.shownSpan = null; this.want = 0; }

  close(): void { this.closed = true; this.path.builds.length = 0; this.buf.clear(); }
}
