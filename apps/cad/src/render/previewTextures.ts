// Surface textures for the GLBs that go to the renderers (the RT preview): a body whose look names a library texture carries its
// maps in the GLB (meshToGlb writes TEXCOORD_0 and embeds the images) so the path tracer shades it as the viewport does.
// The maps are the online library's 1K JPEGs (colour, roughness, OpenGL normal), served from its cache. The roughness map is
// rewritten with a blue channel of 1: glTF reads roughness from green and metallic from blue, and a body's metallic is its own
// scalar factor (MeshTexture.rough).
// A body with the procedural wood grain look (Display > Appearance) carries a wood image baked here (woodTexture.ts) as its
// texture, unless it already has a texture (a texture replaces the grain in the viewport too, as in lookshader.ts).

import type { MeshBody, MeshTexture, TextureImage } from '@kit/io';
import { DETILE_TILES, detileImage, type ProceduralLook, type SurfaceTexture } from '@kit/viewport';
import type { OnlineLibrary } from '../onlineLibrary';
import { isOwnTexture, ownMaps } from '../ownTextures';
import { longestAxis, woodTexture } from './woodTexture';

type Maps = Omit<MeshTexture, 'scale' | 'relief'>;

const bytesOf = async (url: string): Promise<TextureImage> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`texture map answered ${r.status}`);
  const blob = await r.blob();
  return { image: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || 'image/jpeg' };
};

/** The roughness map as a glTF metallic-roughness image: blue set to 255 (white), re-encoded as PNG. Undefined when the browser
 *  cannot decode or encode images here (the roughness then stays the material's factor). */
async function roughnessMap(src: TextureImage): Promise<TextureImage | undefined> {
  try {
    const bmp = await createImageBitmap(new Blob([src.image as unknown as BlobPart], { type: src.mime }));
    const w = bmp.width, h = bmp.height;
    const off = typeof OffscreenCanvas !== 'undefined';
    const cv = off ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = cv.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
    if (!ctx) { bmp.close?.(); return undefined; }
    ctx.drawImage(bmp, 0, 0);
    bmp.close?.();
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) d[i + 2] = 255;
    ctx.putImageData(img, 0, 0);
    const blob = off
      ? await (cv as OffscreenCanvas).convertToBlob({ type: 'image/png' })
      : await new Promise<Blob | null>((res) => (cv as HTMLCanvasElement).toBlob(res, 'image/png'));
    if (!blob) return undefined;
    return { image: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || 'image/png' };
  } catch { return undefined; }
}

const mapsCache = new Map<string, Promise<Maps | null>>();

/** The maps of a Poly Haven texture id (decoded once per id). Null when the asset has no colour map; a failed fetch or an offline
 *  library rejects, and the next call tries again. */
function textureMaps(id: string, lib: Pick<OnlineLibrary, 'maps'>): Promise<Maps | null> {
  // the user's own pictures are read from the open part each time (they change with it), never from the library
  const own = isOwnTexture(id);
  let p = own ? undefined : mapsCache.get(id);
  if (!p) {
    p = (async (): Promise<Maps | null> => {
      const m = own ? ownMaps(id) : await lib.maps(id);
      if (!m) return null;
      const [map, rough, normal] = await Promise.all([
        bytesOf(m.map),
        m.rough ? bytesOf(m.rough).then(roughnessMap, () => undefined) : Promise.resolve(undefined),
        m.normal ? bytesOf(m.normal).catch(() => undefined) : Promise.resolve(undefined),
      ]);
      return { ...map, ...(rough ? { rough } : {}), ...(normal ? { normal } : {}) };
    })();
    p.catch(() => { if (mapsCache.get(id) === p) mapsCache.delete(id); });
    if (!own) mapsCache.set(id, p);
  }
  return p;
}

/** One map as a block of detiled tiles. JPEG for the colour; PNG keeps the roughness and normal values exact. */
async function detileMapImage(src: TextureImage, mime: 'image/jpeg' | 'image/png'): Promise<TextureImage> {
  const SIZE = 2048;
  const bmp = await createImageBitmap(new Blob([src.image as unknown as BlobPart], { type: src.mime }));
  const cv = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close?.();
  const out = detileImage(ctx.getImageData(0, 0, cv.width, cv.height), SIZE);
  cv.width = cv.height = SIZE;
  cv.getContext('2d')!.putImageData(new ImageData(out.data as unknown as Uint8ClampedArray<ArrayBuffer>, SIZE, SIZE), 0, 0);
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, mime, 0.92));
  if (!blob) throw new Error('the detiled map could not be encoded');
  return { image: new Uint8Array(await blob.arrayBuffer()), mime };
}

/** The maps baked as DETILE_TILES x DETILE_TILES tiles (the path tracer cannot run the viewport's shader), all with the same offsets. */
async function bakeDetiled(m: MeshTexture): Promise<MeshTexture> {
  const [map, rough, normal] = await Promise.all([detileMapImage(m, 'image/jpeg'), m.rough && detileMapImage(m.rough, 'image/png'), m.normal && detileMapImage(m.normal, 'image/png')]);
  return { ...m, ...map, scale: m.scale * DETILE_TILES, ...(rough ? { rough } : {}), ...(normal ? { normal } : {}) };
}
const detiledCache = new Map<string, Promise<MeshTexture>>();

/** The look's surface texture as a MeshTexture, or undefined when its maps are not available (library off and not cached, or the
 *  fetch failed): the body is then drawn in its plain colour. */
export async function previewTexture(tx: SurfaceTexture, lib: Pick<OnlineLibrary, 'maps'>, bake: (m: MeshTexture) => Promise<MeshTexture> = bakeDetiled): Promise<MeshTexture | undefined> {
  const m = await textureMaps(tx.id, lib);
  if (!m) return undefined;
  const plain: MeshTexture = { ...m, scale: tx.scale ?? 400, ...(tx.relief !== undefined ? { relief: tx.relief } : {}) };
  if (!tx.detile) return plain;
  const key = `${tx.id}|${plain.scale}|${plain.relief ?? ''}|${plain.image.length}|${plain.rough?.image.length ?? 0}|${plain.normal?.image.length ?? 0}`;   // the sizes: a picture of one's own can change under its id
  let baked = detiledCache.get(key);
  if (!baked) {
    baked = bake(plain);
    detiledCache.set(key, baked);
    baked.catch(() => detiledCache.delete(key));
  }
  return baked;
}

export interface PreviewTextureRow { name: string; hidden: boolean; look: { color?: string; texture?: SurfaceTexture; clearcoat?: number }; wood?: ProceduralLook }

/** The rows with the texture each body is drawn with in the viewport: a body with its own texture or clear coat has its own material
 *  (the part's texture is not on it); every other body takes the part appearance's texture (Display > Appearance, kept in the view
 *  settings, not in the document) — the one the viewport applies to its shared body material. `partTex` undefined: rows unchanged. */
export function withPartTexture<T extends PreviewTextureRow>(rows: readonly T[], partTex: SurfaceTexture | undefined): readonly T[] {
  if (!partTex) return rows;
  return rows.map((r) => (r.look.texture || (r.look.clearcoat ?? 0) > 0 ? r : { ...r, look: { ...r.look, texture: partTex } }) as T);
}

/** The bodies with the surface textures (or baked wood grain) of their looks attached (matched to their rows by name; a name
 *  shared by bodies with different textures is left plain). Bodies whose texture is not available are returned unchanged. */
export async function withPreviewTextures(bodies: readonly MeshBody[], rows: readonly PreviewTextureRow[], lib: Pick<OnlineLibrary, 'maps'>, bakeWood: typeof woodTexture = woodTexture): Promise<MeshBody[]> {
  const byName = new Map<string, SurfaceTexture | 'dup'>();
  type Wood = { color: string; look: ProceduralLook; key: string; axis?: 'x' | 'y' | 'z' };
  const woodByName = new Map<string, Wood | 'dup'>();
  const modelAxis = longestAxis(bodies);
  for (const r of rows) {
    if (r.hidden) continue;
    const tx = r.look.texture;
    if (tx) {
      const prev = byName.get(r.name);
      if (prev !== 'dup') {
        if (prev && (prev.id !== tx.id || prev.scale !== tx.scale || prev.relief !== tx.relief || !prev.detile !== !tx.detile)) byName.set(r.name, 'dup');
        else byName.set(r.name, tx);
      }
    }
    // procedural wood grain: the body's texture, when it has one that loads, wins over it (as in the viewport's shader)
    if (!r.wood) continue;
    const color = r.look.color ?? '#cccccc';
    const axis = r.wood.axis ?? modelAxis;
    const key = `${color}|${axis}|${r.wood.scale ?? ''}|${r.wood.contrast ?? ''}|${r.wood.tone ?? ''}`;
    const prev = woodByName.get(r.name);
    if (prev === 'dup') continue;
    if (prev && prev.key !== key) woodByName.set(r.name, 'dup');
    else woodByName.set(r.name, { color, look: r.wood, key, axis });
  }
  if (!byName.size && !woodByName.size) return [...bodies];
  const texOf = new Map<string, MeshTexture | undefined>(), woodOf = new Map<string, MeshTexture | undefined>();
  await Promise.all([...byName].map(async ([name, tx]) => { if (tx !== 'dup') texOf.set(name, await previewTexture(tx, lib).catch(() => undefined)); }));
  // the grain is baked only where no surface texture loaded: a texture replaces it in the viewport too
  await Promise.all([...woodByName].map(async ([name, w]) => {
    if (w === 'dup' || texOf.get(name)) return;
    const t = await bakeWood(w.color, w.look, w.axis).catch(() => undefined);
    if (t) woodOf.set(name, t);
  }));
  return bodies.map((b) => { const t = texOf.get(b.name) ?? woodOf.get(b.name); return t ? { ...b, texture: t } : b; });
}
