import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mbdInWorker, type MbdWorker } from './mbdRunner';
import { solveMbd } from './mbdSolve';

const fake = () => {
  const log = { sent: null as unknown, ended: 0 };
  const worker: MbdWorker = { onmessage: null, onerror: null, postMessage: (m) => { log.sent = m; }, terminate: () => { log.ended++; } };
  return { log, worker };
};
const request = { type: 'mbdRun' } as never;

describe('a run in its own worker', () => {
  it('answers with the reply and ends the worker', async () => {
    const { log, worker } = fake();
    const got = mbdInWorker(request, 'https://x.test/k.wasm', undefined, () => worker);
    worker.onmessage!({ data: { ok: true, reply: { frames: [] } } } as never);
    expect(await got).toEqual({ frames: [] });
    expect([log.sent, log.ended]).toEqual([{ url: 'https://x.test/k.wasm', request }, 1]);
  });
  it('gives the reason when the solve fails', async () => {
    const { worker } = fake();
    const got = mbdInWorker(request, 'https://x.test/k.wasm', undefined, () => worker);
    worker.onmessage!({ data: { ok: false, error: 'out of memory' } } as never);
    await expect(got).rejects.toThrow('out of memory');
  });
  it('says the solver could not be started when the worker script is missing', async () => {
    const { worker } = fake();
    const got = mbdInWorker(request, 'https://x.test/k.wasm', undefined, () => worker);
    worker.onerror!({} as ErrorEvent);
    await expect(got).rejects.toThrow('The solver could not be started.');
  });
  it('Cancel ends the worker at once', async () => {
    const { log, worker } = fake(), stop = new AbortController();
    const got = mbdInWorker(request, 'https://x.test/k.wasm', stop.signal, () => worker);
    stop.abort();
    await expect(got).rejects.toThrow(/abort/i);
    expect(log.ended).toBe(1);
  });
});

describe('solving on a kernel of its own', { skip: !process.env.CK_WASM }, () => {
  it('drops a pendulum without any document open', async () => {
    const reply = await solveMbd(readFileSync(process.env.CK_WASM!), {
      type: 'mbdRun', bodies: [{ name: 'a', origin: [100, 0, 0], mass: 1, centre: [100, 0, 0], inertia: [1, 1, 1, 0, 0, 0] }],
      joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'm' }],
      dynamics: { duration: 0.1, output: 1 / 30, gravity: [0, 0, -9806.65], start: 'assembled' },
    });
    expect(reply.frames.length).toBeGreaterThan(2);
    expect(reply.frames.at(-1)!.bodies[0]!.pos[2]).toBeLessThan(-1);
  }, 600000);
});
