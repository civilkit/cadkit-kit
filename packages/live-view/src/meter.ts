// Counts the frames of a pull. A frame's time runs from the screen refresh at which the pointer was read to the moment the picture for it
// was handed to the graphics card (drawn, not only written to the buffers), waiting for a kernel included. A refresh that came late (the page was busy) is counted apart.
export const FRAME_BUDGET_MS = 16.7;

export interface MeterReading { shown: number; inTime: number; median: number; p90: number; worst: number; late: number; refreshes: number; /** Usual time between two screen refreshes, ms. */ step: number }

const at = (sorted: number[], q: number): number => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0);

export class FrameMeter {
  private times: number[] = [];
  private gaps: number[] = [];
  private last: number | null = null;
  /** The last times, for the little bars (newest last). */
  recent: number[] = [];
  reset(): void { this.times = []; this.gaps = []; this.recent = []; this.last = null; }
  /** A screen refresh while pulling. */
  refresh(now: number): void { if (this.last !== null) this.gaps.push(now - this.last); this.last = now; }
  /** The pull paused or ended: the next refresh starts a new run. */
  pause(): void { this.last = null; }
  shown(ms: number): void { this.times.push(ms); this.recent.push(ms); if (this.recent.length > 60) this.recent.shift(); }
  read(): MeterReading {
    const s = [...this.times].sort((a, b) => a - b), g = [...this.gaps].sort((a, b) => a - b);
    // a refresh is late when it took half as long again as the screen's usual step
    const usual = Math.max(at(g, 0.5), 1000 / 120);
    return {
      shown: s.length, inTime: s.length ? s.filter((x) => x <= FRAME_BUDGET_MS).length / s.length : 1,
      median: at(s, 0.5), p90: at(s, 0.9), worst: s[s.length - 1] ?? 0, late: g.filter((x) => x > usual * 1.5).length, refreshes: g.length, step: at(g, 0.5),
    };
  }
  /** Every frame time so far (tests and the record of a run). */
  all(): { times: number[]; gaps: number[] } { return { times: [...this.times], gaps: [...this.gaps] }; }
}
