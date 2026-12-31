// The shipped solver wasm, addressed by face name as the panel does it: hand-calculable cases.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyse } from './solver';
import { boxSurface } from './fakeFea';
import type { FeaSetup } from './types';

const solver = () => WebAssembly.instantiate(readFileSync('apps/cad/public/fea/tetra_fem.wasm'), {}).then((w) => w.instance);
// the plate is 10 x 10 x 1 mm, held underneath
const held = (loads: FeaSetup['loads']): FeaSetup => ({ material: { youngsModulus: 200000, poissonsRatio: 0, yieldStrength: 250 }, supports: [{ face: 'bottom' }], loads, maxSize: 2 });

describe('the stress solver by face name', () => {
  it('a force pulling the top face gives force over area', async () => {
    const r = analyse(await solver(), boxSurface(), held([{ face: 'top', force: [0, 0, 1000] }]));
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.maxVonMises.value).toBeCloseTo(10, 1);
    expect(r.yieldSafetyFactor).toBeCloseTo(25, 0);
    expect(r.maxDisplacement.value).toBeCloseTo((10 * 1) / 200000, 7);
    expect(new Set(r.boundaryFaces.map((f) => f.face))).toEqual(new Set(['bottom', 'top', 'left', 'right', 'front', 'back']));
  });

  it('a pressure is the same stress, pushing into the face', async () => {
    const r = analyse(await solver(), boxSurface(), held([{ face: 'top', pressure: 10 }]));
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.maxVonMises.value).toBeCloseTo(10, 1);
    expect(r.appliedForce[2]).toBeCloseTo(-1000, 3);
  });

  it('a refusal names the faces', async () => {
    const r = analyse(await solver(), boxSurface(), { ...held([{ face: 'top', force: [0, 0, 1] }]), supports: [] });
    expect(r).toMatchObject({ ok: false, error: { code: 'no_supports' } });
    const u = analyse(await solver(), boxSurface(), held([{ face: 'nope', force: [0, 0, 1] }]));
    expect(u).toMatchObject({ ok: false, error: { code: 'unknown_face', faces: ['nope'] } });
  });

  it('its own weight comes out of the support', async () => {
    const r = analyse(await solver(), boxSurface(), { ...held([]), material: { youngsModulus: 200000, poissonsRatio: 0, density: 7850e-12 }, gravity: [0, 0, -9810] });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.reactions.reduce((n, x) => n + x.force[2], 0)).toBeCloseTo(100 * 7850e-12 * 9810, 6);
  });
});
