import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { detileAt, detileImage, DETILE_TILES } from './detile';
import { sanitizeTexture } from './bodyview';
import { installLook, makeLookUniforms } from './lookshader';

/** A smooth picture that repeats every tile. */
const src = (u: number, v: number) => Math.sin(2 * Math.PI * u) + 0.5 * Math.sin(2 * Math.PI * (u + 2 * v));
const at = (u: number, v: number) => { const d = detileAt(u, v, DETILE_TILES); return (1 - d.w) * src(u + d.a[0], v + d.a[1]) + d.w * src(u + d.b[0], v + d.b[1]); };

describe('stochastic tiling', () => {
  it('has no jumps anywhere', () => {
    for (let v = 0.05; v < 3; v += 0.37) for (let u = 0; u < 3; u += 0.001) expect(Math.abs(at(u + 0.001, v) - at(u, v))).toBeLessThan(0.1);
  });
  it('breaks the grid: a tile is not the same as its neighbour', () => {
    let apart = 0;
    for (let u = 0; u < 1; u += 0.05) for (let v = 0; v < 1; v += 0.05) apart += Math.abs(at(u, v) - at(u + 1, v));
    expect(apart / 400).toBeGreaterThan(0.2);
  });
  it('still repeats every DETILE_TILES tiles, so a baked block has no seam', () => {
    for (const [u, v] of [[0.1, 0.2], [1.7, 2.4], [2.99, 0.01]]) expect(at(u! + DETILE_TILES, v!)).toBeCloseTo(at(u!, v!), 6);
  });
  it('bakes a block of tiles from one tile image, a plain colour staying that colour', () => {
    const flat = { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(120) };
    const out = detileImage(flat, 30);
    expect([out.width, out.height, out.data.length]).toEqual([30, 30, 3600]);
    expect([...new Set(out.data)]).toEqual([120]);
  });
  it('is a choice on the texture, off unless asked for', () => {
    expect(sanitizeTexture({ source: 'file', id: 'oak', detile: true })).toMatchObject({ detile: true });
    expect(sanitizeTexture({ source: 'file', id: 'oak', detile: 'yes' })).not.toHaveProperty('detile');
  });
  it('is in the viewport shader, behind its own switch', () => {
    const m = new THREE.MeshPhysicalMaterial(), u = makeLookUniforms();
    installLook(m, u);
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: 'void main() {\n}', fragmentShader: 'void main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n}' };
    m.onBeforeCompile(sh as never, null as never);
    expect(sh.fragmentShader).toContain('uTexDetile == 0');
    expect(sh.fragmentShader).toContain('textureGrad');
    expect(u.uTexDetile.value).toBe(0);
  });
});
