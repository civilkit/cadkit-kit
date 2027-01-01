// For tests: stands before a kernel and fails when a picture is asked for without its first answer, or in spite of it. The kernel can run for ever
// drawing a broken shape, and in the page nothing could stop it.
import { drawable } from '../../live-pull/src/live';
import type { FrameKernel } from './pullSource';
import type { KernelReply } from './types';

export function twoStep(answer: (msg: Record<string, unknown>, block?: Uint8Array) => KernelReply): FrameKernel & { pictures: number; firsts: number; wrong: string[]; life: number } {
  let last: { path: unknown; s: unknown; v: { proven?: boolean; why?: string | null; kind?: string } | undefined } | null = null;
  const k = {
    pictures: 0, firsts: 0, wrong: [] as string[], life: 0,
    answer(msg: Record<string, unknown>, block?: Uint8Array): KernelReply {
      const first = last;
      last = null;                                   // only the request right after it counts: a new sample can change the frame
      if (msg.type !== 'liveFrame') return answer(msg, block);
      if (msg.mesh === false) { k.firsts++; const r = answer(msg, block); last = { path: msg.path, s: msg.s, v: r.result as never }; return r; }
      k.pictures++;
      if (!first || first.path !== msg.path || first.s !== msg.s) k.wrong.push(`${msg.s}: in one step`);
      else if (!first.v || first.v.kind === 'none' || !drawable(first.v)) k.wrong.push(`${msg.s}: ${first.v?.why}`);
      return answer(msg, block);
    },
  };
  return k;
}
