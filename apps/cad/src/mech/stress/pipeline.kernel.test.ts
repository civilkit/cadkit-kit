// The sample's lower arm end to end: kernel tessellation, the mechanism solver's forces on that body, the stress solver wasm.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { sampleDoc, sampleSetup } from '../sample';
import { readRun, staticsRequest } from '../suspension';
import { nearestFace, weld } from './request';

describe.skipIf(!process.env.CK_WASM)('stress of the sample lower arm', () => {
  it('meshes, balances and solves under the statics forces', async () => {
    const s = await Session.open(sampleDoc());
    try {
      const m = await s.mesh(), solid = weld(m as never, (f) => f.includes('F4'));
      expect(solid.triangles.length).toBeGreaterThan(50);
      const { corner, load } = sampleSetup();
      const frame = readRun(await s.mbdRun(staticsRequest(corner, load) as never))!.frames[0]!;
      const forces = (frame as unknown as { forces: Array<{ body: number; at: [number, number, number]; force: [number, number, number]; moment: [number, number, number] }> }).forces.filter((f) => f.body === 1);
      expect(forces.length).toBe(3);
      const wasm = await WebAssembly.instantiate(readFileSync('apps/cad/public/fea/tetra_fem.wasm'), {});
      const x = wasm.instance.exports as unknown as { memory: WebAssembly.Memory; alloc(n: number): number; analyse(p: number, n: number): number; result_len(): number };
      const request = { mesh: { points: solid.points, triangles: solid.triangles, faceIds: solid.faceIds }, material: { youngsModulus: 200000, poissonsRatio: 0.3, yieldStrength: 250 }, options: { maxSize: 14 }, balanced: true,
        loads: forces.map((f) => ({ face: nearestFace(solid, f.at), force: f.force, at: f.at, moment: f.moment })) };
      const body = new TextEncoder().encode(JSON.stringify(request)), p = x.alloc(body.length);
      new Uint8Array(x.memory.buffer, p, body.length).set(body);
      const r = x.analyse(p, body.length);
      const res = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, r, x.result_len())));
      expect(res.error).toBeUndefined();
      expect(res.ok).toBe(true);
      console.log(JSON.stringify(Object.fromEntries(Object.entries(res).filter(([, v]) => typeof v !== 'object'))), Object.keys(res).join(), JSON.stringify(res.warnings), JSON.stringify(res.peak ?? res.maxVonMises));
    } finally { await s.close(); }
  }, 120000);
});

// no kernel needed: a unit block and the solver wasm the app ships
describe('the shipped stress solver', () => {
  it('takes loads that cancel on one face (a couple) as balanced, not as a net imbalance', async () => {
    const points = [0, 1].flatMap((z) => [[0, 0, z * 10], [40, 0, z * 10], [40, 40, z * 10], [0, 40, z * 10]]);
    const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const triangles = quads.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]), faceIds = quads.flatMap((_, i) => [i, i]);
    const wasm = await WebAssembly.instantiate(readFileSync('apps/cad/public/fea/tetra_fem.wasm'), {});
    const x = wasm.instance.exports as unknown as { memory: WebAssembly.Memory; alloc(n: number): number; analyse(p: number, n: number): number; result_len(): number };
    const load = (at: number[], force: number[]) => ({ face: 1, at, force, moment: [0, 0, 0] });
    const body = new TextEncoder().encode(JSON.stringify({ mesh: { points, triangles, faceIds }, material: { youngsModulus: 200000, poissonsRatio: 0.3, yieldStrength: 250 }, options: { maxSize: 6 }, balanced: true,
      loads: [load([10, 20, 10], [500, 0, 0]), load([30, 20, 10], [-500, 0, 0])] }));
    const p = x.alloc(body.length);
    new Uint8Array(x.memory.buffer, p, body.length).set(body);
    const r = x.analyse(p, body.length);
    const res = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, r, x.result_len())));
    expect(res.error).toBeUndefined();
    expect(res.ok).toBe(true);
  }, 120000);
});
