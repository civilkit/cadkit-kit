// `mbdRun` is stateless (a whole mechanism in, frames out), so it needs no document: a fresh instance of the kernel answers it.
import { WasmKernel } from '@kit/live-pull';
import type { DynamicsRequest, RunReply } from './dynamics';

export async function solveMbd(wasm: BufferSource, request: DynamicsRequest): Promise<RunReply> {
  const answer = new WasmKernel(await WebAssembly.compile(wasm)).call(request as unknown as Record<string, unknown>);
  if (!answer.ok) throw new Error(answer.error);
  return answer.result as unknown as RunReply;
}
