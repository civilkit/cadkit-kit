import { describe, expect, it } from 'vitest';
import { meshToGlb, parseGlb } from './glb';
import { cube } from './testmesh';

const img = (n: number, fill: number, mime = 'image/png') => ({ image: new Uint8Array(n).fill(fill), mime });

describe('meshToGlb with a surface texture', () => {
  it('embeds the maps (aligned, true lengths) and sets up the material', () => {
    const w = meshToGlb([{
      name: 'Wood', positions: cube(10), color: '#ff0000', metallic: 0.3, opacity: 0.8,
      texture: { ...img(5, 1, 'image/jpeg'), scale: 100, relief: 0.25, rough: img(7, 2), normal: img(6, 3) },
    }]);
    const { json, bin } = parseGlb(w.data);
    expect(json.images).toEqual([
      { mimeType: 'image/jpeg', bufferView: expect.any(Number) },
      { mimeType: 'image/png', bufferView: expect.any(Number) },
      { mimeType: 'image/png', bufferView: expect.any(Number) },
    ]);
    const lens = [5, 7, 6];
    json.images.forEach((im: { mimeType: string; bufferView: number }, i: number) => {
      const v = json.bufferViews[im.bufferView];
      expect(v.target).toBeUndefined();
      expect(v.byteOffset % 4).toBe(0);
      expect(v.byteLength).toBe(lens[i]);
      expect(Array.from(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength))).toEqual(new Array(lens[i]).fill(i + 1));
    });
    expect(json.samplers).toEqual([{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]);
    expect(json.textures).toEqual([{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }, { source: 2, sampler: 0 }]);
    const m = json.materials[0];
    expect(m.pbrMetallicRoughness).toEqual({
      baseColorFactor: [1, 1, 1, 0.8], baseColorTexture: { index: 0 }, metallicFactor: 0.3, metallicRoughnessTexture: { index: 1 }, roughnessFactor: 1,
    });
    expect(m.normalTexture).toEqual({ index: 2, scale: 0.5 });
    expect(m.alphaMode).toBe('BLEND');
    expect(bin.length % 4).toBe(0);
    expect(json.buffers[0].byteLength).toBe(bin.length);
  });

  it('writes a clear coat as KHR_materials_clearcoat (roughness default 0.1) and lists the extension only when one is used', () => {
    const { json } = parseGlb(meshToGlb([
      { name: 'A', positions: cube(10), color: '#ff0000', clearcoat: 0.7, clearcoatRoughness: 0.2 },
      { name: 'B', positions: cube(10), clearcoat: 0.4 },
      { name: 'C', positions: cube(10), clearcoat: 0 },
    ]).data);
    expect(json.extensionsUsed).toEqual(['KHR_materials_clearcoat']);
    expect(json.materials[0].extensions).toEqual({ KHR_materials_clearcoat: { clearcoatFactor: 0.7, clearcoatRoughnessFactor: 0.2 } });
    expect(json.materials[1].extensions).toEqual({ KHR_materials_clearcoat: { clearcoatFactor: 0.4, clearcoatRoughnessFactor: 0.1 } });
    expect(json.materials[2].extensions).toBeUndefined();
    const plain = parseGlb(meshToGlb([{ name: 'C', positions: cube(10) }]).data).json;
    expect(plain.extensionsUsed).toBeUndefined();
    expect(plain.materials[0].extensions).toBeUndefined();
  });

  it('writes a transmissive glass surface as KHR_materials_transmission and lists the extension', () => {
    const { json } = parseGlb(meshToGlb([
      { name: 'Glass', positions: cube(10), color: '#b9c7d6', opacity: 0.18, roughness: 0.04, metallic: 0, transmission: 0.82 },
      { name: 'Solid', positions: cube(10) },
    ]).data);
    expect(json.extensionsUsed).toEqual(['KHR_materials_transmission']);
    expect(json.materials[0].extensions).toEqual({ KHR_materials_transmission: { transmissionFactor: 0.82 } });
    expect(json.materials[0].alphaMode).toBe('BLEND');
    expect(json.materials[1].extensions).toBeUndefined();
  });

  it('a colour map alone replaces the colour and keeps the scalar roughness; no maps at all leaves the GLB as before', () => {
    const { json } = parseGlb(meshToGlb([
      { name: 'A', positions: cube(10), color: '#ff0000', roughness: 0.7, texture: { ...img(4, 0), scale: 200 } },
      { name: 'B', positions: cube(10), color: '#336699' },
    ]).data);
    expect(json.materials[0].pbrMetallicRoughness).toEqual({ baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.7 });
    expect(json.materials[0].normalTexture).toBeUndefined();
    expect(json.materials[1].pbrMetallicRoughness.roughnessFactor).toBe(0.6);
    expect(json.meshes[0].primitives[0].attributes.TEXCOORD_0).toEqual(expect.any(Number));
    expect(json.meshes[1].primitives[0].attributes.TEXCOORD_0).toBeUndefined();
    const plain = parseGlb(meshToGlb([{ name: 'B', positions: cube(10) }]).data).json;
    expect(plain.images).toBeUndefined();
    expect(plain.textures).toBeUndefined();
    expect(plain.samplers).toBeUndefined();
  });

  it('projects each corner on the plane of its own normal, even when its corner normals differ', () => {
    // a triangle in the XY plane (facet normal +Z): its three corner normals point along x, y and z
    const scale = 100;
    const { bodies } = parseGlb(meshToGlb([{
      name: 'T', positions: [0, 0, 0, 10, 0, 0, 0, 10, 0], normals: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      texture: { ...img(4, 0), scale },
    }]).data);
    const b = bodies[0];
    for (let i = 0; i < b.positions.length / 3; i++) {
      const kx = b.positions[i * 3] * 1000, ky = -b.positions[i * 3 + 2] * 1000, kz = b.positions[i * 3 + 1] * 1000;
      const nx = b.normals[i * 3], ny = -b.normals[i * 3 + 2], nz = b.normals[i * 3 + 1];
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      const want = ax >= ay && ax >= az ? [ky / scale, 1 - kz / scale] : ay >= az ? [kx / scale, 1 - kz / scale] : [kx / scale, 1 - ky / scale];
      expect(b.uvs![i * 2]).toBeCloseTo(want[0], 5);
      expect(b.uvs![i * 2 + 1]).toBeCloseTo(want[1], 5);
    }
    expect(b.uvs!.length).toBe(6);
  });

  it('keeps a smooth curved surface seam-free: a shared vertex keeps one position, normal and UV across planes', () => {
    // two triangles sharing the edge (0,0,0)-(10,0,0); the shared corners have the same normals (x+ y diagonal), the outer corners normal y and z
    const scale = 100;
    const n = [1, 1, 0, 1, 1, 0, 0, 1, 0];
    const { bodies } = parseGlb(meshToGlb([{
      name: 'S', positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 0, 10, 0, 0, 0, 0, 10], normals: [...n, ...n.slice(0, 6), 0, 0, 1],
      texture: { ...img(4, 0), scale },
    }]).data);
    const b = bodies[0];
    expect(b.positions.length / 3).toBe(4);   // no split along the shared edge: every vertex is shared
    expect(b.indices[0]).toBe(b.indices[3]);
    expect(b.indices[1]).toBe(b.indices[4]);
    for (let i = 0; i < b.positions.length / 3; i++) {
      const kx = b.positions[i * 3] * 1000, ky = -b.positions[i * 3 + 2] * 1000, kz = b.positions[i * 3 + 1] * 1000;
      const nx = b.normals[i * 3], ny = -b.normals[i * 3 + 2], nz = b.normals[i * 3 + 1];
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      const want = ax >= ay && ax >= az ? [ky / scale, 1 - kz / scale] : ay >= az ? [kx / scale, 1 - kz / scale] : [kx / scale, 1 - ky / scale];
      expect(b.uvs![i * 2]).toBeCloseTo(want[0], 5);
      expect(b.uvs![i * 2 + 1]).toBeCloseTo(want[1], 5);
    }
  });

  it('generates UVs from the kernel position along the dominant normal axis (the viewport triplanar planes, v flipped)', () => {
    const scale = 100;
    const { bodies } = parseGlb(meshToGlb([{ name: 'W', positions: cube(10), texture: { ...img(4, 0), scale } }]).data);
    const b = bodies[0];
    expect(b.uvs!.length).toBe((b.positions.length / 3) * 2);
    for (let i = 0; i < b.positions.length / 3; i++) {
      const kx = b.positions[i * 3] * 1000, ky = -b.positions[i * 3 + 2] * 1000, kz = b.positions[i * 3 + 1] * 1000;
      const nx = b.normals[i * 3], ny = -b.normals[i * 3 + 2], nz = b.normals[i * 3 + 1];
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      const want = ax >= ay && ax >= az ? [ky / scale, 1 - kz / scale] : ay >= az ? [kx / scale, 1 - kz / scale] : [kx / scale, 1 - ky / scale];
      expect(b.uvs![i * 2]).toBeCloseTo(want[0], 4);
      expect(b.uvs![i * 2 + 1]).toBeCloseTo(want[1], 4);
    }
  });

  it('a grain texture (grainAxis) turns the texture u onto the grain axis on the faces that contain it, leaving the other faces as they were', () => {
    const scale = 100;
    for (const g of ['y', 'z'] as const) {
      const { bodies } = parseGlb(meshToGlb([{ name: 'G', positions: cube(10), texture: { ...img(4, 0), scale, grainAxis: g } }]).data);
      const b = bodies[0];
      for (let i = 0; i < b.positions.length / 3; i++) {
        const kx = b.positions[i * 3] * 1000, ky = -b.positions[i * 3 + 2] * 1000, kz = b.positions[i * 3 + 1] * 1000;
        const nx = b.normals[i * 3], ny = -b.normals[i * 3 + 2], nz = b.normals[i * 3 + 1];
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
        const axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
        // faces facing x: plane (y, z); facing y: (x, z); facing z: (x, y). On each, u runs along the grain axis when the face has it.
        const want = axis === 0 ? (g === 'z' ? [kz / scale, 1 - ky / scale] : [ky / scale, 1 - kz / scale])
          : axis === 1 ? (g === 'z' ? [kz / scale, 1 - kx / scale] : [kx / scale, 1 - kz / scale])
            : (g === 'y' ? [ky / scale, 1 - kx / scale] : [kx / scale, 1 - ky / scale]);
        expect(b.uvs![i * 2]).toBeCloseTo(want[0], 4);
        expect(b.uvs![i * 2 + 1]).toBeCloseTo(want[1], 4);
      }
    }
  });
});
