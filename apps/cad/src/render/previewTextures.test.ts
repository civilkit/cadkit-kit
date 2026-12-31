import { describe, expect, it } from 'vitest';
import type { MeshBody, MeshTexture } from '@kit/io';
import type { ProceduralLook, SurfaceTexture } from '@kit/viewport';
import { previewTexture, withPartTexture, withPreviewTextures, type PreviewTextureRow } from './previewTextures';
import type { woodTexture } from './woodTexture';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';   // only ever moved as bytes here
const lib = (maps: Record<string, { map: string; rough?: string; normal?: string } | null>) => ({
  maps: async (id: string) => maps[id] ?? null,
});
const body = (name: string): MeshBody => ({ name, positions: new Float32Array(9) });
const row = (name: string, texture?: SurfaceTexture, hidden = false): PreviewTextureRow => ({ name, hidden, look: texture ? { texture } : {} });

describe('withPreviewTextures', () => {
  it('attaches the look\'s texture by body name, with the default tile size 400 mm', async () => {
    const out = await withPreviewTextures([body('Oak'), body('Bolt')], [
      row('Oak', { source: 'polyhaven', id: 'wood_table_001' }),
      row('Bolt', { source: 'polyhaven', id: 'metal_plate', scale: 150, relief: 0.8 }),
    ], lib({ wood_table_001: { map: PNG }, metal_plate: { map: PNG } }));
    expect(out[0].texture).toMatchObject({ scale: 400, mime: 'image/png' });
    expect(Array.from(out[0].texture!.image.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(out[1].texture).toMatchObject({ scale: 150, relief: 0.8 });
  });

  it('leaves a body plain when its texture is not available (library off and not cached), or shared by names with different textures', async () => {
    const failing = { maps: async () => { throw new Error('online libraries are off'); } };
    const plain = await withPreviewTextures([body('Oak')], [row('Oak', { source: 'polyhaven', id: 'wood_not_cached' })], failing);
    expect(plain[0].texture).toBeUndefined();
    // a failed lookup is not remembered: the next snapshot asks the library again
    const later = await withPreviewTextures([body('Oak')], [row('Oak', { source: 'polyhaven', id: 'wood_not_cached' })], lib({ wood_not_cached: { map: PNG } }));
    expect(later[0].texture).toBeDefined();
    const dup = await withPreviewTextures([body('A'), body('B')], [
      row('A', { source: 'polyhaven', id: 'wood_table_001' }),
      row('A', { source: 'polyhaven', id: 'wood_other' }),
    ], lib({ wood_table_001: { map: PNG }, wood_other: { map: PNG } }));
    expect(dup.map((b) => b.texture)).toEqual([undefined, undefined]);
    const hid = await withPreviewTextures([body('Oak')], [row('Oak', { source: 'polyhaven', id: 'wood_table_001' }, true)], lib({ wood_table_001: { map: PNG } }));
    expect(hid[0].texture).toBeUndefined();
  });

  it('no textured rows: the bodies pass through unchanged', async () => {
    const bodies = [body('Oak')];
    expect(await withPreviewTextures(bodies, [row('Oak')], lib({}))).toEqual(bodies);
  });

  it('bakes procedural wood grain into a texture for bodies with the wood look, along the model\'s longest side or the look\'s axis', async () => {
    const calls: Array<{ color: string; look: ProceduralLook; axis?: string }> = [];
    const fake = (async (color: string, look: ProceduralLook, axis?: 'x' | 'y' | 'z'): Promise<MeshTexture> => {
      calls.push({ color, look, axis });
      return { image: new Uint8Array([137, 80, 78, 71]), mime: 'image/png', scale: (look.scale ?? 4) * 16, ...(axis ? { grainAxis: axis } : {}) };
    }) as typeof woodTexture;
    // a board 200 x 60 x 10 mm: its longest side is x
    const board: MeshBody = { name: 'Board', positions: new Float32Array([0, 0, 0, 200, 0, 0, 0, 60, 10]) };
    const grain: ProceduralLook = { kind: 'wood', scale: 4, contrast: 0.6, tone: '#3a2616' };
    const rowOf = (wood?: ProceduralLook, texture?: SurfaceTexture): PreviewTextureRow => ({ name: 'Board', hidden: false, look: { color: '#e0b030', ...(texture ? { texture } : {}) }, ...(wood ? { wood } : {}) });
    const out = await withPreviewTextures([board, body('Bolt')], [rowOf(grain), row('Bolt')], lib({}), fake);
    expect(calls).toEqual([{ color: '#e0b030', look: grain, axis: 'x' }]);
    expect(out[0].texture).toMatchObject({ mime: 'image/png', scale: 64, grainAxis: 'x' });
    expect(out[1].texture).toBeUndefined();
    // an explicit grain axis wins; the grain off (no wood on the row) or hidden leaves the body plain
    calls.length = 0;
    await withPreviewTextures([board], [rowOf({ ...grain, axis: 'z' })], lib({}), fake);
    await withPreviewTextures([board], [{ ...rowOf(grain), hidden: true }], lib({}), fake);
    await withPreviewTextures([board], [rowOf()], lib({}), fake);
    expect(calls.map((c) => c.axis)).toEqual(['z']);
    // a surface texture that loads replaces the grain; one that does not load leaves the grain showing (as the viewport draws it)
    calls.length = 0;
    const own = await withPreviewTextures([board], [rowOf(grain, { source: 'polyhaven', id: 'oak' })], lib({ oak: { map: PNG } }), fake);
    expect(own[0].texture).toMatchObject({ scale: 400 });
    expect(calls).toEqual([]);
    const failed = await withPreviewTextures([board], [rowOf(grain, { source: 'polyhaven', id: 'nope' })], lib({}), fake);
    expect(failed[0].texture).toMatchObject({ mime: 'image/png', grainAxis: 'x' });
  });
});

describe('withPartTexture', () => {
  it('gives every body without its own texture material the part appearance texture; own textures and clear coats keep their own', () => {
    const partTex: SurfaceTexture = { source: 'polyhaven', id: 'wood_table_001', scale: 60 };
    const own: SurfaceTexture = { source: 'polyhaven', id: 'metal_plate' };
    const rows = [row('Plain'), row('Own', own), { name: 'Coated', hidden: false, look: { clearcoat: 0.5 } }];
    const out = withPartTexture(rows, partTex);
    expect(out[0].look.texture).toEqual(partTex);
    expect(out[1].look.texture).toEqual(own);
    expect(out[2].look.texture).toBeUndefined();
    expect(withPartTexture(rows, undefined)).toBe(rows);
  });
});

describe('a detiled texture for the path tracer', () => {
  it('is baked as a block of three tiles, so one tile keeps its size in millimetres', async () => {
    const baked: string[] = [];
    const bake = async (m: MeshTexture): Promise<MeshTexture> => { baked.push('bake'); return { ...m, scale: m.scale * 3 }; };
    const lib1 = lib({ oak_detiled: { map: PNG } });
    const t = await previewTexture({ source: 'polyhaven', id: 'oak_detiled', scale: 150, detile: true }, lib1, bake);
    expect(t).toMatchObject({ scale: 450 });
    expect(await previewTexture({ source: 'polyhaven', id: 'oak_detiled', scale: 150 }, lib1, bake)).toMatchObject({ scale: 150 });
    expect(baked).toEqual(['bake']);
  });
});
