// The extra kernels a live pull uses: one in the page that only answers with frames, and one or two workers (one core stays free for the picture) that build the part at other places of the pull. They start
// when the first flat face is pointed at, and share one compiled module.
import type { PullKernels } from '@kit/live-view';

let pool: Promise<PullKernels> | null = null;

export function livePool(wasmUrl: string, small: boolean): Promise<PullKernels> {
  return (pool ??= (async () => {
    const { startKernels, loadKernelModule } = await import('@kit/live-view'), { builders } = await import('@kit/live-pull'), { default: PullWorker } = await import('../../../../packages/live-view/src/worker?worker');
    return startKernels(await loadKernelModule(wasmUrl), Array.from({ length: small ? 1 : Math.min(2, builders()) }, () => new PullWorker()));
  })().catch((e) => { pool = null; throw e; }));
}
export const livePoolStarted = (): boolean => pool !== null;
