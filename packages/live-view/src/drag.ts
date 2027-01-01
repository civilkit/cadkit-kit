// One pull from press to release: keeps asking a frame source for the picture that belongs to the pointer, once per screen refresh, and
// hands what changed to the viewport. A picture that is not proven is not shown as if it were: the last proven one stays for a moment, and
// if nothing better comes the part is drawn lighter.
import { FrameMeter } from './meter';
import type { FrameChange, FrameSource, LiveFrame } from './types';

export interface DragView {
  /** Copy the change to the card; `sure` false draws the part lighter. */
  show(change: FrameChange, sure: boolean, d: number): void;
  /** After every shown frame. */
  onFrame?(f: LiveFrame, ms: number): void;
  /** Screen refresh; tests pass their own. */
  raf?: (fn: (t: number) => void) => number;
  cancelRaf?: (id: number) => void;
}

/** How long the last proven picture may stand still before the lighter one is shown. */
export const HOLD_MS = 120;

export class PullDrag {
  private d = 0;
  private asked: number | null = null;     // when the pointer moved to a place not shown yet
  private shownD: number | null = 0;
  private flight = false;
  private better = false;
  private id = 0;
  private live = true;
  private guessSince: number | null = null;
  /** How the picture on screen stands. */
  state: LiveFrame['kind'] = 'built';
  constructor(private readonly src: FrameSource, private readonly view: DragView, readonly meter = new FrameMeter()) {
    src.onBetter = () => { this.better = true; };
    this.loop();
  }
  private raf(fn: (t: number) => void): number { return (this.view.raf ?? requestAnimationFrame)(fn); }
  private loop(): void { this.id = this.raf((t) => { if (!this.live) return; this.meter.refresh(t); this.tick(); this.loop(); }); }

  move(d: number): void {
    if (d === this.d) return;
    this.d = d;
    this.src.aim(d);
  }
  /** Whether what is on screen is the proven picture of where the pointer is. */
  get settled(): boolean { return this.shownD === this.d && (this.state === 'built' || this.state === 'between'); }

  private tick(): void {
    if (this.flight) return;
    // a proven picture stays as it is when new samples come: drawing it again would only add easy frames to the count
    if (this.shownD === this.d && (!this.better || this.settled)) { if (this.settled) this.meter.pause(); return; }
    const now = performance.now();
    this.asked ??= now;
    this.better = false;
    const guess = this.guessSince !== null && now - this.guessSince >= HOLD_MS;
    const d = this.d, r = this.src.frame(d, guess);
    if (r instanceof Promise) { this.flight = true; void r.then((f) => { this.flight = false; if (this.live) this.take(d, f); }, () => { this.flight = false; }); } else this.take(d, r);
  }

  private take(d: number, f: LiveFrame): void {
    const now = performance.now(), sure = f.kind === 'built' || f.kind === 'between';
    if (!sure) {
      this.guessSince ??= now;
      this.better = true;                                                   // ask again at the next refresh
      if (f.kind !== 'near' && (f.kind === 'none' || !f.change)) {         // the last proven picture stays, and after a moment the page is told so
        if (this.state !== 'none' && this.state !== 'near' && now - this.guessSince >= HOLD_MS) { this.state = 'none'; this.view.onFrame?.(f, now - (this.asked ?? now)); }
        return;
      }
    } else this.guessSince = null;
    if (f.kind === 'near') {                        // a real build beside the hand's place: worth seeing, but the picture asked for is still owed, so nothing is counted
      if (f.change) this.view.show(f.change, true, f.d);
      this.better = true; this.shownD = null; this.state = 'near';
      this.view.onFrame?.(f, now - (this.asked ?? now));
      return;
    }
    if (f.change) this.view.show(f.change, sure, f.d);
    this.state = f.kind;
    this.shownD = d;
    if (sure) { const ms = performance.now() - (this.asked ?? now); this.asked = null; this.meter.shown(ms); this.view.onFrame?.(f, ms); } else this.view.onFrame?.(f, now - (this.asked ?? now));
  }

  stop(): void { this.live = false; (this.view.cancelRaf ?? cancelAnimationFrame)(this.id); this.src.onBetter = null; this.meter.pause(); }
}
