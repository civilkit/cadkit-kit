// The switch "Today": the same drag the way CadKit 0.8.64 does it. Every step rebuilds the whole part in one kernel, one rebuild at a time,
// the newest pointer position next, and shows it as a new body.
import type { FrameSource, LiveFrame, LiveKernel, PullPlan, ReplyBody } from '@kit/live-view';

export class TodaySource implements FrameSource {
  onBetter: (() => void) | null = null;
  readonly stats = { builds: 0, failed: 0, buildMs: 0 };
  private closed = false;
  constructor(private readonly kernel: LiveKernel, private readonly plan: PullPlan, private readonly show: (b: ReplyBody) => void) {}
  aim(): void { /* one rebuild at a time, nothing ahead */ }
  limits(): [number, number] { return this.plan.range; }
  rewind(): void { /* nothing kept */ }
  async frame(d: number): Promise<LiveFrame> {
    const t0 = performance.now(), r = await this.kernel.request({ type: 'regen', tag: 'today', part: this.plan.docAt(d) });
    const body = r.ok ? (r.result as { body?: ReplyBody }).body : null;
    this.stats.buildMs = performance.now() - t0;
    if (!body || this.closed) { this.stats.failed++; return { d, kind: 'none', err: Infinity, change: null }; }
    this.stats.builds++;
    this.show(body);
    return { d, kind: 'built', err: 0, change: { faces: [], edges: [] } };
  }
  close(): void { this.closed = true; }
}
