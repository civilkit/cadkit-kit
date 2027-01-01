// One CAD kernel in a worker of its own, which can be thrown away and started again.
import { createBrowserKernel, type BrowserKernel } from '@ck/kernel-client/browser';
import { openFcstd, type FcResult, type OpenOptions } from '@kit/fcstd';
import type { ViewBody } from '@kit/viewport';
import { meshFromBody } from '@ck/mesh';
import { unmet } from './met';

const WASM = new URL('./ck_wasm.wasm', document.baseURI).href;
/** The kernel keeps what it has built; after this many files it starts afresh, so a long list does not fill the memory. */
const FRESH_AFTER = 20;
export interface Opened { result: FcResult; body: ViewBody | null }
export interface Built { body: ViewBody | null; volume: number; area: number; /** steps that failed, and dimensions of sketches that are not met */ errors: string[] }
type Part = FcResult['part'];
type Reply = { ok?: boolean; trap?: string; error?: unknown; result?: unknown };

/** What the lane needs to make a kernel and to open a file on it (the tests give stand-ins). */
export interface LaneTools { start(): Promise<Pick<BrowserKernel, 'request' | 'close'>>; open: typeof openFcstd }
type Kernel = Awaited<ReturnType<LaneTools['start']>>;
/** One life of the worker. Work that was begun in an earlier life ends with an error; it never goes on in the next one. */
interface Life { kernel: Promise<Kernel>; files: number; sick: boolean }

export class Lane {
  private life: Life | null = null;
  private line: Promise<unknown> = Promise.resolve();
  constructor(private readonly tools: LaneTools = { start: () => createBrowserKernel(WASM), open: openFcstd }) {}

  private now(): Life {
    if (this.life && (this.life.sick || this.life.files >= FRESH_AFTER)) this.restart();
    return (this.life ??= { kernel: this.tools.start(), files: 0, sick: false });
  }
  restart(): void { const l = this.life; this.life = null; this.line = Promise.resolve(); void l?.kernel.then((k) => k.close(), () => undefined); }
  private async ask(life: Life, msg: Record<string, unknown>): Promise<Reply> {
    const k = await life.kernel;
    if (life !== this.life) throw new Error('it was stopped');
    const r = await k.request(msg) as Reply;
    if (life !== this.life) throw new Error('it was stopped');
    if (r.trap) life.sick = true;
    return r;
  }
  /** One thing at a time on a kernel: two imports would write over each other's scratch bodies. */
  private next<T>(job: () => Promise<T>): Promise<T> { const p = this.line.then(job, job); this.line = p.catch(() => undefined); return p; }

  open(file: File, noHistory?: string, onStage?: OpenOptions['onStage']): Promise<Opened> { return this.next(() => this.openNow(file, noHistory, onStage)); }
  private async openNow(file: File, noHistory?: string, onStage?: OpenOptions['onStage']): Promise<Opened> {
    let life = this.now();
    life.files++;
    const bytes = new Uint8Array(await file.arrayBuffer()), name = file.name.replace(/\.fcstd$/i, '');
    const run = async (why?: string) => { const l = life, r = await this.tools.open({ request: (m) => this.ask(l, m) }, bytes, name, { noHistory: why, onStage }); if (l !== this.life) throw new Error('it was stopped'); return r; };
    let result = await run(noHistory);
    if (life.sick && result.kind !== 'full' && !noHistory) { life = this.now(); life.files++; result = await run('the CAD kernel stopped while it rebuilt the history'); }
    return { result, body: result.part.features.length ? (await this.buildNow(result.part)).body : null };
  }

  /** The part in full: its picture, its volume, and what failed: steps, and dimensions of sketches that are not met. */
  build(part: Part): Promise<Built> { return this.next(() => this.buildNow(part)); }
  private async buildNow(part: Part): Promise<Built> {
    const life = this.now(), r = await this.ask(life, { type: 'regen', tag: 'page', part }), res = r.result as { body?: ViewBody & { mesh: never }; errors?: Array<[string, unknown]>; sketches?: unknown } | undefined;
    if (!r.ok || !res?.body) return { body: null, volume: 0, area: 0, errors: ['all'] };
    const m = (await this.ask(life, { type: 'massProps', tag: 'page' })).result as { volume?: number; area?: number } | undefined;
    return { body: { ...res.body, mesh: meshFromBody(res.body as never) }, volume: m?.volume ?? 0, area: m?.area ?? 0, errors: [...(res.errors ?? []).map((e) => e[0]), ...unmet(res.sketches)] };
  }
}
