import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { stepOfBrep } from './brepStep';

const shape = (name: string) => readFileSync(`${process.cwd()}/packages/fcstd/corpus/shapes/${name}.brp`, 'utf8');
let k: WorkerKernel;
beforeAll(async () => { k = await createWorkerKernel(process.env.CK_WASM!, { timeoutMs: 60000 }); });
afterAll(async () => { await k.close(); });

describe('stored solids written as STEP', () => {
  const PI = Math.PI, round = (z: number) => 29 * z - z ** 3 / 3 + 2 * (z * Math.sqrt(25 - z * z) + 25 * Math.asin(z / 5));
  // the volume of each by its formula, or as the program that made it measures it, or (NaN) as the kernel reads the stored shape
  const all: Array<[string, number, number]> = [
    ['written_hollow', 8000 - (4 / 3) * PI * 125, 7],
    // the integral of pi (2 + sqrt(25 - z z))^2 from -2 to 3
    ['written_apple', PI * (round(3) - round(-2)), 3],
    ['written_bowl', PI * 4 * 8 * 8, 2],
    ['drawn_nut', NaN, 13], ['pipe_bend', NaN, 3], ['written_ring', 9808.307886, 0], ['written_closed', NaN, 3],
  ];
  for (const [name, volume, faces] of all) it(name, async () => {
    const text = shape(name), step = stepOfBrep(text, 'a')!;
    const got = (await k.request({ type: 'importStep', tag: 'x', name: 'a', data: step })).result as { import: { parts: Array<{ outcome: string }> }; body: { faces: unknown[] } };
    expect(got.import.parts.map((p) => p.outcome)).toEqual(['solid']);
    const m = (await k.request({ type: 'massProps', tag: 'x' })).result as { volume: number };
    await k.request({ type: 'importBrep', tag: 'y', name: 'a', data: text });
    const want = Number.isNaN(volume) ? ((await k.request({ type: 'massProps', tag: 'y' })).result as { volume: number }).volume : volume;
    expect(Math.abs(m.volume / want - 1)).toBeLessThan(1e-6);
    if (faces) expect(got.body.faces.length).toBe(faces);
  }, 60000);
  it('says nothing about what it does not know', () => {
    expect(stepOfBrep('no shape', 'a')).toBeNull();
    expect(stepOfBrep(shape('drawn_nut').replace('\n1  1 0 0 6.28318530717959\n', '\n'), 'a')).toBeNull(); // an edge without its curve in space
  });
});
