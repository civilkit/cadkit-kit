// Pulling a flat face with the pointer, whichever program it happens in: which face is ready to be pulled, the arrow on it, the plans that
// say what the pull means, and the drag itself. The app and the try-out page give it a viewport, kernels and a way to commit.
import { PullDrag, type DragView } from './drag';
import { FrameMeter } from './meter';
import { planeOf } from './probe';
import type { ReplyBody } from './mesh';
import type { FrameChange, FrameSource, LiveFrame, PartJson, PlanResult, PullPlan, Vec3 } from './types';

/** The part of the viewport a pull uses (`@kit/viewport`'s Viewport has it all). */
export interface PullViewport {
  setHandles(specs: PullHandle[] | null, sink: PullSink | null, onShape?: ((face: string) => boolean) | null): void;
  updateHandle(id: string, patch: Partial<PullHandle>): void;
  handleDragging(): boolean;
  /** The pointer rests on a handle: the arrow is not taken away under it. */
  handleHovered?(): boolean;
  worldPerPixel(p: number[]): number;
  live: { begin(face: string | null): boolean; apply(c: FrameChange, sure?: boolean): number; /** Draw it now, not at the next refresh. */ draw?(): void; /** Get ready for the first press. */ warm?(): void; /** Light these faces softly: they move along. */ glow?(faces: string[]): void; /** The pulled face alone, this far from where the part has it. */ ghost?(by: Vec3 | null): void; end(): void };
}
export interface PullHandle {
  id: string; kind: 'arrow'; origin: Vec3; axis: Vec3; base?: number; scale?: number; unit?: 'mm' | 'deg'; sizePx?: number; color?: string; label?: string; grabFace?: boolean; hitPx?: number; noTyping?: boolean;
}
export interface PullSink {
  onStart(id: string): void; onDrag(id: string, q: number, vec: Vec3): void; onCommit(id: string, q: number, vec: Vec3): void; onCancel(id: string): void;
  format(id: string, q: number): string; onClick?(id: string): void;
}

export interface NumberNow { quiet?: boolean; travel?: boolean; feature: string; field: string; name: string; from: number; to: number; unit: string }
export interface PullState {
  face: string;
  /** `looking`: the plans are being worked out. `ready`: waiting for a pull. `fixed`: nothing moves it (`reason`). `saving`: the new part is being built in full. */
  phase: 'looking' | 'ready' | 'fixed' | 'pulling' | 'saving';
  reason?: string;
  plans: PullPlan[];
  chosen: number;
  d: number;
  numbers: NumberNow[];
  /** The pull is at the end of what the part allows. */
  atEnd?: boolean;
  /** The first meaning does not go this way, and whether another one does is not known yet: no number is said, only the face goes along. */
  unsure?: boolean;
  /** Why it goes no further that way, in a few words, when that is known. */
  end?: string;
  /** All equal shapes could not go on past `d`, so the pull went over to only this one. */
  alone?: { d: number; count?: number; what?: string };
  /** How the picture on screen stands (LiveFrame.kind). */
  picture: LiveFrame['kind'];
  err: number;
}

/** A finished pull that could have gone the other way: all equal shapes, or only the one under the hand. */
export interface PullDone { face: string; d: number; /** The part before the pull. */ before: PartJson; /** All of them, only this one. */ pair: PullPlan[]; chosen: number; /** Changing over to the other choice. */ busy: boolean }

/** The two plans that change all equal shapes or only one, in that order; null when a pull has no such choice. */
export function pairOf(plans: PullPlan[]): [PullPlan, PullPlan] | null {
  const all = plans.find((p) => p.scope === 'matching'), one = plans.find((p) => p.scope === 'one' && (!all?.pair || p.id === all.pair));
  return all && one ? [all, one] : null;
}

export interface PullHost {
  viewport(): PullViewport | null;
  part(): PartJson;
  body(): ReplyBody | null;
  /** The meanings of a pull on this face; from now on it goes before all other work. */
  plan(face: string): Promise<PlanResult>;
  /** Work these faces out while nothing else happens, the likeliest first. */
  ahead?(faces: string[]): void;
  source(plan: PullPlan, body: ReplyBody, size: number): FrameSource;
  /** This plan may be needed next. */
  warm?(plan: PullPlan): void;
  /** Make the edit: one undo step. Resolves once the full build of it is on screen; `false` when it could not be made. */
  commit(plan: PullPlan, d: number, last: LiveFrame | null): Promise<void | boolean>;
  /** It could not be built where the hand let go: make the edit at `d`, the last place that was seen to work, and say so. Without this nothing is changed then. */
  shorter?(plan: PullPlan, d: number): Promise<void | boolean>;
  /** Take the last edit back and make this one instead: still one undo step. False when it could not be made, and the first stays. */
  instead?(plan: PullPlan, d: number, before: PartJson): Promise<boolean>;
  /** The finished pull whose choice can still be changed; null when there is none. */
  sayDone?(x: PullDone | null): void;
  /** Everything the page shows about the pull; null when no face is ready. */
  say(s: PullState | null): void;
  /** Pressing the face itself pulls it (else only the arrow does). */
  grabFace?(): boolean;
  /** Touch sized targets. */
  coarse?(): boolean;
  /** The pull is over or was put back. */
  ended?(meter: FrameMeter): void;
  onFrame?: DragView['onFrame'];
  words: { looking: string; /** Said on a face that is not flat (empty: nothing). */ notFlat?: string };
}

export const HANDLE = 'pull';
/** So long the part may stay behind the hand before the face goes ahead alone. */
const GHOST_MS = 50;
const HOVER_MS = 110, LEAVE_MS = 700;
/** So far past the end, and for so long, before all equal shapes give way to only one. The end is still being looked for in the first moments. */
const PAST_PX = 12, PAST_MS = 450;
/** Let go where the first meaning does not go, and so long, ms, the end it stops at is still looked for before the pull is saved. */
const SETTLE_MS = 3000;

/** A tidy step for a number under the pointer: the finest round step that is still about a pixel. */
export function tidyStep(worldPerPixel: number): number {
  for (const s of [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10]) if (s >= worldPerPixel * 0.9) return s;
  return 10;
}

/** The number the handle reports: where it starts, and how much it changes per mm of travel. */
export function scaleOf(plan: PullPlan): { base: number; scale: number } {
  const n = plan.numbers[0];
  if (!n) return { base: 0, scale: 1 };
  const e = Math.min(1, Math.max(1e-3, (plan.range[1] - plan.range[0]) / 100)), up = plan.range[1] > e ? e : -e, k = (n.at(up) - n.from) / up;
  return { base: n.from, scale: Math.abs(k) > 1e-9 ? k : 1 };
}
/** The travels a hand can stop at up to `reach` to both sides, the nearest first: whole steps of the number. At most `most`; where there are more, every second one, or third. */
export function stopsOf(plan: PullPlan, perPixel: number, reach: number, most = 40): number[] {
  const { base, scale } = scaleOf(plan), step = tidyStep(perPixel * Math.abs(scale)), lo = Math.max(-reach, plan.range[0]), hi = Math.min(reach, plan.range[1]), a = (base + lo * scale) / step, b = (base + hi * scale) / step;
  const from = Math.ceil(Math.min(a, b)), to = Math.floor(Math.max(a, b)), every = Math.max(1, Math.ceil((to - from + 1) / most)), out: number[] = [];
  for (let m = Math.ceil(from / every) * every; m <= to; m += every) { const d = (m * step - base) / scale; if (Math.abs(d) > 1e-9) out.push(d); }
  return out.sort((p, q) => Math.abs(p) - Math.abs(q));
}

/** Numbers as people write them: at most two decimals, no trailing zeros. */
export const tidy = (v: number): string => String(Math.round(v * 100) / 100);

/** "Width 100 → 132 mm"; without a number in the history how far the face went: "Width +3 mm" */
export const pullText = (n: NumberNow): string => (n.travel ? `${n.name}${Math.abs(n.to) < 5e-3 ? '' : ` ${n.to > 0 ? '+' : '\u2212'}${tidy(Math.abs(n.to))} ${n.unit}`}` : Math.abs(n.to - n.from) < 5e-3 ? `${n.name} ${tidy(n.from)}${n.unit ? ' ' + n.unit : ''}` : `${n.name} ${tidy(n.from)} \u2192 ${tidy(n.to)}${n.unit ? ' ' + n.unit : ''}`);

/** A point on the face to put the arrow at: its middle when that is on the face, else the middle of its largest triangle. */
export function anchorOf(body: ReplyBody, face: string): Vec3 | null {
  const data = (v: unknown) => ('data' in (v as object) ? (v as { data: ArrayLike<number> }).data : v as ArrayLike<number>);
  const i = body.faces.findIndex((f) => f.id === face), n = body.faces[i]?.normal, tf = data(body.mesh.triFace), p = data(body.mesh.positions);
  if (i < 0 || !n) return null;
  let area = 0, best = 0, big: Vec3 | null = null;
  const c: Vec3 = [0, 0, 0], tris: number[] = [];
  for (let t = 0; t < tf.length; t++) {
    if (tf[t] !== i) continue;
    const k = t * 9, u = [p[k + 3] - p[k], p[k + 4] - p[k + 1], p[k + 5] - p[k + 2]], v = [p[k + 6] - p[k], p[k + 7] - p[k + 1], p[k + 8] - p[k + 2]];
    const a = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    const m: Vec3 = [(p[k] + p[k + 3] + p[k + 6]) / 3, (p[k + 1] + p[k + 4] + p[k + 7]) / 3, (p[k + 2] + p[k + 5] + p[k + 8]) / 3];
    area += a; tris.push(k);
    for (let j = 0; j < 3; j++) c[j] += m[j] * a;
    if (a > best) { best = a; big = m; }
  }
  if (!area || !big) return null;
  for (let j = 0; j < 3; j++) c[j] /= area;
  const drop = Math.abs(n[0]) > Math.abs(n[1]) && Math.abs(n[0]) > Math.abs(n[2]) ? 0 : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2, x = (drop + 1) % 3, y = (drop + 2) % 3;
  const side = (ax: number, ay: number, bx: number, by: number) => (bx - ax) * (c[y] - ay) - (by - ay) * (c[x] - ax);
  const on = tris.some((k) => {
    const s = [side(p[k + x], p[k + y], p[k + 3 + x], p[k + 3 + y]), side(p[k + 3 + x], p[k + 3 + y], p[k + 6 + x], p[k + 6 + y]), side(p[k + 6 + x], p[k + 6 + y], p[k + x], p[k + y])];
    return s.every((v) => v >= 0) || s.every((v) => v <= 0);
  });
  return on ? c : big;
}

export class FacePull {
  private st: PullState | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pinned = false;
  private src: FrameSource | null = null;
  private drag: PullDrag | null = null;
  private axis: Vec3 = [0, 0, 1];
  private anchor: Vec3 = [0, 0, 0];
  private last: LiveFrame | null = null;
  private epoch = 0;
  private held = false;
  /** Where the pointer is, as travel along the face's normal. */
  private raw = 0;
  /** The meaning was picked by hand: it stays, whatever it allows. */
  private picked = false;
  /** Meanings that turned out not to go the way the hand goes (`id+` outwards, `id-` inwards). */
  private stuck = new Set<string>();
  /** Let go before there was a plan: the pull is finished at that place as soon as there is one. */
  private letGo = false;
  /** The pressed face is lit up in the live buffers already. */
  private lit = false;
  private finished: PullDone | null = null;
  readonly meter = new FrameMeter();

  constructor(private readonly host: PullHost) {}

  get state(): PullState | null { return this.st; }
  get pulling(): boolean { return this.held || this.st?.phase === 'saving'; }

  /** The pointer is over this face (null: over nothing). */
  hover(face: string | null): void {
    if (this.pulling || this.pinned) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (face === (this.st?.face ?? null)) return;
    const go = (): void => {
      this.timer = null;
      if (this.pulling) return;
      if (this.st && this.host.viewport()?.handleHovered?.()) this.timer = setTimeout(go, HOVER_MS); else void this.arm(face);
    };
    this.timer = setTimeout(go, face ? HOVER_MS : LEAVE_MS);
  }
  /** A press on the part (viewport.setPressGuard). A flat face takes hold at once, whether or not its plan is ready: `hold`. `block`: it cannot be
   *  pulled now (nothing moves it, or the last pull is still being built), but the view does not turn under the hand either. */
  press(face: string | null): 'hold' | 'block' | null {
    const body = this.host.body(), vp = this.host.viewport();
    if (!face || !vp || !body || !planeOf(body, face)) return null;
    if (this.pulling) return 'block';
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.st?.face !== face) { this.pinned = false; void this.arm(face); }
    if (this.st?.phase === 'fixed') return 'block';
    this.light();
    return 'hold';
  }
  /** The press ended without a drag. */
  pressDone(): void { if (!this.held) this.unlight(); }
  private light(): void { if (!this.lit && this.st) this.lit = this.host.viewport()?.live.begin(this.st.face) ?? false; }
  private unlight(): void { if (this.lit) { this.lit = false; this.host.viewport()?.live.end(); } }

  /** Get ready for a press: these faces first. */
  prepare(faces: string[]): void { this.host.viewport()?.live.warm?.(); this.host.ahead?.(faces); }

  /** A click or tap on a face keeps the arrow on it; on nothing takes it away. */
  pin(face: string | null): void {
    if (this.pulling) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.pinned = face !== null;
    if (face !== this.st?.face) void this.arm(face);
  }

  /** The part changed (an edit, undo, another part): forget everything worked out for the old one. `others`: other handles have taken the arrow's place and stay. */
  reset(others = false): void {
    this.epoch++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null; this.letGo = false; this.waits = null; this.known = true;
    this.stopDrag(); this.unlight();
    this.held = false; this.pinned = false;
    this.set(null);
    if (!others) this.host.viewport()?.setHandles(null, null);
  }

  private set(s: PullState | null): void {
    this.st = s;
    // every face that would move is lit softly while the pull is only offered; once it moves it shows for itself
    this.host.viewport()?.live.glow?.(s?.phase === 'ready' ? s.plans[s.chosen]?.moves ?? [] : []);
    this.host.say(s);
  }

  private async arm(face: string | null): Promise<void> {
    const vp = this.host.viewport(), body = this.host.body(), my = ++this.epoch;
    this.src?.close(); this.src = null;
    this.unlight();
    const at = face && body ? planeOf(body, face) : null;
    if (!vp || !face || !body || !at) {
      vp?.setHandles(null, null);
      this.set(face && body ? { face, phase: 'fixed', reason: this.host.words.notFlat ?? 'This face is not flat. Only flat faces can be pulled for now.', plans: [], chosen: 0, d: 0, numbers: [], picture: 'built', err: 0 } : null);
      return;
    }
    this.axis = at.n as Vec3;
    this.anchor = anchorOf(body, face) ?? [0, 0, 0];
    this.set({ face, phase: 'looking', plans: [], chosen: 0, d: 0, numbers: [], picture: 'built', err: 0 });
    this.handle();
    let r: PlanResult;
    try { r = await this.host.plan(face); } catch (e) { r = { movable: false, reason: String((e as Error).message ?? e) }; }
    if (my !== this.epoch || !this.st) return;
    if (!r.movable) {
      this.held = false; this.letGo = false;
      this.unlight();
      this.set({ ...this.st, phase: 'fixed', reason: r.reason });
      vp.setHandles(null, null);
      return;
    }
    this.st = { ...this.st, plans: r.plans, phase: this.held ? 'pulling' : 'ready' };
    this.picked = false;
    // the rest is asked for now: a pull that is let go where the first does not go has to wait for it
    this.known = !r.more;
    this.comparing = r.more ? r.more().then((plans) => { if (my === this.epoch) this.compared(plans); }, () => { if (my === this.epoch) this.compared([]); }) : Promise.resolve();
    await this.take(0);
    if (my !== this.epoch) return;
    // the other meanings are worked out while the first is already in the hand
    if (r.pair) void r.pair().then((p) => { const s = this.st; if (p && my === this.epoch && s && s.phase !== 'saving' && !s.plans.some((q) => q.id === p.id)) this.set({ ...s, plans: [s.plans[0], p, ...s.plans.slice(1)], chosen: s.chosen ? s.chosen + 1 : 0 }); }, () => { /* no other choice */ });
    if (this.letGo) { this.letGo = false; void this.release(); }
  }
  /** All meanings are known, and when that was asked for. */
  private known = true;
  private comparing: Promise<void> = Promise.resolve();

  /** All meanings are known, best first. The first one stays: it was ranked before anything was built. The one in the hand stays too. */
  private compared(plans: PullPlan[]): void {
    this.known = true;
    const s = this.st, now = this.plan;
    if (!s || !now || s.phase === 'saving') return;
    const first = s.plans[0], old = (p: PullPlan) => s.plans.find((q) => q.id === p.id) ?? p, list = plans.map(old).filter((p) => p !== first);
    list.unshift(first);
    if (!list.includes(now)) list.push(now);
    this.set({ ...s, plans: list, chosen: list.indexOf(now) });
    void this.second();
    if (this.held) this.follow();                 // the one in the hand may be stuck, and now there are others
  }

  /** Take one of the other meanings of the pull (Tab, or a tap on its label); works during the pull too. */
  async choose(i: number): Promise<void> { this.picked = true; if (this.st?.alone) this.st = { ...this.st, alone: undefined }; await this.take(i); }
  private async take(i: number): Promise<void> {
    const s = this.st, vp = this.host.viewport(), body = this.host.body();
    if (!s || !vp || !body || !s.plans.length || s.phase === 'saving') return;
    const my = this.epoch, chosen = ((i % s.plans.length) + s.plans.length) % s.plans.length, plan = s.plans[chosen];
    if (this.drag) this.stopDrag();
    this.src?.close(); this.src = null;   // its limits belong to the meaning that was left
    this.set({ ...s, chosen, unsure: undefined, numbers: this.numbersAt(plan, s.d) });
    await Promise.resolve();                 // a second change in the same breath replaces this one
    if (my !== this.epoch || this.st?.plans[this.st.chosen] !== plan || this.st.phase === 'saving' || this.src) return;
    this.src = this.host.source(plan, body, Math.hypot(...body.box.max.map((v, k) => v - body.box.min[k])));
    if (this.held) { vp.updateHandle(HANDLE, this.scale(plan)); this.begin(); this.drag?.move(this.st.d); this.follow(); } else this.handle();
  }
  next(step = 1): void { if (this.st) void this.choose(this.st.chosen + step); }

  private numbersAt(plan: PullPlan | undefined, d: number): NumberNow[] { return plan ? plan.numbers.map((n) => ({ feature: n.feature, field: n.field, name: n.name, from: n.from, to: n.at(d), unit: n.unit, ...(n.quiet ? { quiet: true } : {}), ...(n.travel ? { travel: true } : {}) })) : []; }
  private get plan(): PullPlan | undefined { return this.st?.plans[this.st.chosen]; }

  /** The handle reports the owning number itself, so typing digits sets it. */
  private scale(plan: PullPlan | undefined): { base: number; scale: number; unit?: 'mm' | 'deg'; noTyping: boolean } {
    const n = plan?.numbers[0];
    if (!n) return { base: 0, scale: 1, noTyping: !plan };
    return { ...scaleOf(plan!), unit: n.unit === 'deg' ? 'deg' : 'mm', noTyping: false };
  }

  private handle(): void {
    const vp = this.host.viewport(), s = this.st;
    if (!vp || !s || this.held) return;
    const grab = this.host.grabFace?.() ?? false, face = s.face;
    vp.setHandles([{ id: HANDLE, kind: 'arrow', origin: this.anchor, axis: this.axis, sizePx: 54, ...this.scale(this.plan), color: s.phase === 'looking' ? '#8a94a3' : '#0b74dc', label: this.plan?.label, grabFace: grab, hitPx: this.host.coarse?.() ? 24 : 10 }],
      { onStart: () => this.start(), onDrag: (_i, _q, vec) => this.move(vec), onCommit: (_i, _q, vec) => { this.move(vec); void this.release(); }, onCancel: () => this.putBack(), onClick: () => { this.putBack(); this.pinned = true; }, format: () => this.text() },
      grab ? (f) => f === face : null);
  }

  private text(): string {
    const s = this.st;
    if (!s) return '';
    if (!s.numbers.length) return this.host.words.looking;
    return s.numbers.filter((n) => !n.quiet).slice(0, 2).map(pullText).join(', ');
  }

  /** How much of the part one pixel is at the face; the view stands still during a pull. */
  private perPixel = 0;
  private start(): void {
    this.perPixel = this.host.viewport()?.worldPerPixel(this.anchor) ?? 0;
    this.held = true; this.at = 0; this.good = 0; this.seen = 0; this.raw = 0; this.stuck.clear(); this.letGo = false; this.waits = null;
    this.forget();
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.meter.reset();
    if (this.st?.plans.length) { this.set({ ...this.st, phase: 'pulling' }); this.begin(); } else this.light();
  }

  /** Put the drawn body in its live buffers and start asking for frames. */
  private begin(): void {
    const vp = this.host.viewport();
    if (!vp || !this.src || !this.st) return;
    this.src.hold?.(true);
    if (this.lit) this.lit = false; else vp.live.begin(this.st.face);
    this.last = null; this.at = 0; this.good = 0;                    // the live buffers hold the part as it is
    if (this.st.picture !== 'built') this.set({ ...this.st, picture: 'built', err: 0 });
    this.drag = new PullDrag(this.src, {
      show: (c, sure, d) => { vp.live.apply(c, sure); this.at = d; if (sure) this.good = d; this.seen = performance.now(); this.ghost(); vp.live.draw?.(); },
      onFrame: (f, ms) => { this.follow(); this.ghost(); if (f.kind !== 'none') this.last = f; if (this.st && (f.kind !== this.st.picture || f.err !== this.st.err)) this.set({ ...this.st, picture: f.kind, err: f.err }); this.host.onFrame?.(f, ms); },
    }, this.meter);
  }
  /** Where the picture on screen has the face, and when it was drawn. */
  private at = 0;
  private seen = 0;
  /** The last place that was shown as it really is. */
  private good = 0;
  /** From the first movement something is under the hand: until the part itself has caught up, the pulled face alone goes ahead of it. */
  private ghost(): void {
    const s = this.st, live = this.host.viewport()?.live;
    if (!s || !live?.ghost) return;
    const by = (s.unsure ? this.raw : s.d) - this.at, late = performance.now() - this.seen > GHOST_MS;
    live.ghost(this.held && late && Math.abs(by) > 1e-6 ? [this.axis[0] * by, this.axis[1] * by, this.axis[2] * by] : null);
  }
  private stopDrag(): void { this.drag?.stop(); this.drag = null; this.host.viewport()?.live.end(); }

  private move(vec: Vec3): void {
    this.raw = vec[0] * this.axis[0] + vec[1] * this.axis[1] + vec[2] * this.axis[2];
    this.follow();
  }
  /** Take the number that belongs to the pointer, inside what the part allows as far as is known now. */
  private follow(): void {
    const s = this.st, plan = this.plan, raw = this.raw;
    if (!s) return;
    let d = raw, atEnd = false;
    if (plan) {
      // whole steps of the number itself, not of the distance; a typed number is left as typed
      const { base, scale } = this.scale(plan), step = tidyStep(this.perPixel * Math.abs(scale)), q = base + raw * scale;
      const snapped = Math.abs(q * 100 - Math.round(q * 100)) < 1e-6 ? q : Math.round(q / step) * step;
      const [lo, hi] = this.src?.limits() ?? plan.range;
      const asked = (snapped - base) / scale;
      d = Math.min(hi, Math.max(lo, asked));
      atEnd = d !== asked;
    }
    const unsure = !!plan && atEnd && !this.known && !this.picked && this.stands(d, raw);
    if (d !== s.d || atEnd !== !!s.atEnd || unsure !== !!s.unsure) {
      this.set({ ...s, d, atEnd, unsure: unsure || undefined, end: atEnd && !unsure ? this.src?.wall?.(raw) : undefined, numbers: unsure ? [] : this.numbersAt(plan, d) });
      this.drag?.move(d);
      this.ghost();
    }
    if (plan && atEnd) this.another(plan, d, raw);
    this.stop(plan && atEnd && Math.abs(raw - d) > this.perPixel * PAST_PX ? plan : undefined);
  }
  private stopped: ReturnType<typeof setTimeout> | null = null;
  /** All equal shapes together are at the last place that can be built, and the hand is well past it and stays there: only this one goes on, and the page says so. */
  private stop(plan: PullPlan | undefined): void {
    const [lo, hi] = this.src?.limits() ?? [0, 0], broke = !!plan && (this.raw > 0 ? hi < plan.range[1] - 1e-6 : lo > plan.range[0] + 1e-6);
    if (!plan || plan.scope !== 'matching' || this.picked || !this.held || !broke) { if (this.stopped) clearTimeout(this.stopped); this.stopped = null; return; }
    this.stopped ??= setTimeout(() => {
      const s = this.st, one = s ? pairOf(s.plans)?.[1] : null;
      this.stopped = null;
      if (!s || !one || (this.raw > 0 ? one.range[1] - s.d : s.d - one.range[0]) < this.perPixel * PAST_PX || !this.held || this.picked || this.plan !== plan || !s.atEnd) return;
      const alone = { d: s.d, count: plan.count, what: plan.what };
      void this.take(s.plans.indexOf(one)).then(() => { if (this.held && this.st) { this.set({ ...this.st, alone }); this.follow(); } });
    }, PAST_MS);
  }
  /** So little counts as not moving at all, mm. */
  private get little(): number { const b = this.host.body()?.box; return b ? Math.hypot(...b.max.map((v, k) => v - b.min[k])) * 0.01 : 0; }
  /** The hand is well on its way and the part stays where it was. */
  private stands(d: number, raw: number): boolean { return Math.abs(d) <= this.little && Math.abs(raw) >= this.little * 2; }
  /** This meaning cannot go the way the hand goes at all: take the next one that may. */
  private another(plan: PullPlan, d: number, raw: number): void {
    const s = this.st, { little } = this, way = raw > 0 ? '+' : '-';
    // not before all are known: the next in the list would only be the next one found
    if (!s || this.picked || !this.held || !this.src || !this.known || !this.stands(d, raw)) return;
    // while the end is still looked for, nobody knows whether it goes that way
    if ((raw > 0 ? plan.range[1] : -plan.range[0]) > little && this.src.ended && !this.src.ended(raw > 0 ? 1 : -1)) return;
    this.stuck.add(plan.id + way);
    // never from all equal shapes to only one, or back: that is for the person to say
    let i = this.other(s.plans, plan, raw > 0 ? 1 : -1, little);
    // none of them goes that way: one that goes at least a little stays and says why it goes no further, else it is the first that says so
    if (i < 0 && s.chosen && Math.abs(d) < this.perPixel && !this.stuck.has(way)) { this.stuck.add(way); i = 0; }
    if (i >= 0) this.turning = this.take(i).then(() => { if (this.held) this.follow(); });
  }

  private other(plans: PullPlan[], plan: PullPlan, way: 1 | -1, little: number): number {
    return plans.findIndex((p) => p !== plan && (p.scope === 'matching') === (plan.scope === 'matching') && !this.stuck.has(p.id + (way > 0 ? '+' : '-')) && (way > 0 ? p.range[1] : -p.range[0]) > little);
  }
  /** The first meaning goes one way only: the one that takes over the other way is got ready too. */
  private async second(): Promise<void> {
    const src = this.src, plan = this.plan, my = this.epoch, ways = (await src?.shut?.()) ?? [], s = this.st;
    if (!plan || !s || my !== this.epoch || src !== this.src || this.held) return;
    for (const w of ways) { const p = s.plans[this.other(s.plans, plan, w, 0)]; if (p) this.host.warm?.(p); }
  }

  /** Another meaning is just being taken. */
  private turning: Promise<void> = Promise.resolve();
  private waits: object | null = null;
  /** Let go past the end of the first meaning: which one it is, and where that ends, has to be known before anything is saved. */
  private async settle(): Promise<void> {
    const me = (this.waits = {}), on = () => this.waits === me && this.letGo;
    await this.comparing;
    for (const t0 = performance.now(); on(); ) {
      const src = this.src, end = src?.ended?.(this.raw > 0 ? 1 : -1) ?? true;
      this.follow();
      await this.turning;
      const s = this.st;
      if (!s?.atEnd || !this.stands(s.d, this.raw) || (end && src === this.src) || performance.now() - t0 > SETTLE_MS) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    if (!on()) return;
    this.letGo = false; this.waits = null;
    void this.release(true);
  }

  private async release(settled = false): Promise<void> {
    this.follow();
    const s = this.st, plan = this.plan;
    // no plan yet: the hand is done, the pull is not
    if (s?.phase === 'looking' && Math.abs(this.raw) > 1e-9) { this.letGo = true; this.set({ ...s }); return; }
    if (s?.atEnd && plan && !settled && !this.picked && (!this.known || this.stands(s.d, this.raw))) { this.letGo = true; this.set({ ...s }); void this.settle(); return; }
    this.held = false;
    if (!s || !plan || Math.abs(s.d) < 1e-9) { this.putBack(); return; }
    this.drag?.stop(); this.drag = null;
    this.set({ ...s, phase: 'saving' });
    this.src?.close(); this.src = null;
    this.host.ended?.(this.meter);
    const before = this.host.part(), pair = this.host.instead && plan.scope ? pairOf(s.plans) : null;
    let good = false, d = s.d;
    try {
      good = (await this.host.commit(plan, d, this.last)) !== false;
      // let go past the end, before that was known: it stays at the last place that was seen to work, at a whole step of the number
      const back = good || !this.host.shorter ? 0 : this.inside(plan, this.good);
      if (Math.abs(back) > 1e-9 && Math.abs(back) < Math.abs(d)) { d = back; good = (await this.host.shorter!(plan, d)) !== false; }
    } finally { this.host.viewport()?.live.end(); this.reset(); }
    if (good && pair) this.tell({ face: s.face, d, before, pair, chosen: pair.indexOf(plan), busy: false });
  }

  /** The whole step of the number nearest to `d` that is no further from the start. */
  private inside(plan: PullPlan, d: number): number {
    const { base, scale } = this.scale(plan), step = tidyStep(this.perPixel * Math.abs(scale)), up = d * scale > 0;
    const q = up ? Math.floor((base + d * scale) / step + 1e-6) * step : Math.ceil((base + d * scale) / step - 1e-6) * step, x = (q - base) / scale;
    return x * d > 0 ? x : 0;
  }

  private tell(x: PullDone | null): void { this.finished = x; this.host.sayDone?.(x); }
  get done(): PullDone | null { return this.finished; }
  /** The finished pull can no longer be changed over: another one starts, or the part was changed in some other way. */
  forget(): void { if (this.finished) this.tell(null); }
  /** After letting go: the same pull with the other choice, all equal shapes or only this one. */
  async instead(chosen: number): Promise<void> {
    const x = this.finished, plan = x?.pair[chosen];
    if (!x || !plan || x.busy || chosen === x.chosen || this.pulling || !this.host.instead) return;
    const d = Math.min(plan.range[1], Math.max(plan.range[0], x.d));
    this.tell({ ...x, busy: true });
    let good = false;
    try { good = await this.host.instead(plan, d, x.before); } finally { this.reset(); this.tell({ ...x, chosen: good ? chosen : x.chosen, busy: false }); }
  }

  /** Esc after the hand let go and before the plan was there. True when there was something to call off. */
  callOff(): boolean { if (!this.letGo) return false; this.putBack(); return true; }
  /** Let go already, still waiting for the plan, or for all of them. */
  get waiting(): boolean { return this.letGo; }

  /** Esc, or a press that did not move: everything as it was. */
  putBack(): void {
    const s = this.st;
    this.held = false; this.letGo = false; this.waits = null;
    this.stopDrag(); this.unlight();
    this.host.ended?.(this.meter);
    if (!s || !s.plans.length) return;
    this.src?.hold?.(false);
    this.set({ ...s, d: 0, alone: undefined, unsure: undefined, atEnd: false, phase: 'ready', numbers: this.numbersAt(this.plan, 0), picture: 'built', err: 0 });
    this.src?.rewind();
  }
}
