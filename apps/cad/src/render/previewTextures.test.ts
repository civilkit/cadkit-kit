import { describe, expect, it } from 'vitest';
import type { MeshBody } from '@kit/io';
import type { SurfaceTexture } from '@kit/viewport';
import { withPartTexture, withPreviewTextures, type PreviewTextureRow } from './previewTextures';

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
