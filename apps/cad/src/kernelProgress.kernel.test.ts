// A real regen through the wrapped kernel reports feature counts to the progress line (needs a wasm with env.ck_host; skipped on an older one). Needs CK_WASM.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import type { PartDoc } from '@ck/part-model';
import { withKernelProgress, type KernelProgressEvent } from './kernelProgress';
import { progress, startProgress } from './regenProfile';

afterEach(() => { progress.value = null; });
const sample = JSON.parse(readFileSync(`${process.cwd()}/apps/cad/public/samples/motor-outrunner-5010.ckpart`, 'utf8')) as PartDoc;

describe.skipIf(!process.env.CK_WASM)('kernel progress through the wrapper', () => {
  it('a long regen reports i of n, ending at n, and the line shows a count', async () => {
    const raw = await createWorkerKernel(process.env.CK_WASM);
    try {
      const k = withKernelProgress(raw as never) as unknown as { request(msg: Record<string, unknown>, o?: { onProgress?: (p: KernelProgressEvent) => void }): Promise<{ ok?: boolean }> };
      const events: KernelProgressEvent[] = [];
      const h = startProgress(sample.features.length, 'kernel', 0, undefined, undefined, true);
      const counts: number[] = [];
      const r = await k.request({ type: 'regen', tag: 'prog', part: sample, opts: { noView: true } }, { onProgress: (p) => { events.push(p); counts.push(progress.value?.done ?? -1); } });
      h.end();
      expect(r.ok).toBe(true);
      const has = readFileSync(process.env.CK_WASM!).includes('ck_host');   // a wasm without the import never reports
      if (!has) { expect(events).toHaveLength(0); return; }
      expect(events.length).toBeGreaterThan(1);
      expect(events[0]!.n).toBe(sample.features.length);
      expect(events.at(-1)!.i).toBe(events.at(-1)!.n);
      expect(events.every((e, j) => j === 0 || e.i >= events[j - 1]!.i)).toBe(true);
      expect(Math.max(...counts)).toBeGreaterThan(0);
    } finally { raw.close(); }
  }, 120000);
});
