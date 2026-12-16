// Procedural wood grain for the renderers' GLBs. The viewport draws the grain in its fragment shader from the body's own
// coordinates (packages/viewport/src/lookshader.ts: growth rings around the grain axis, soft wobble, fine streaks along it),
// which a GLB cannot carry. So the preview bakes the same recipe into a tileable image: WOOD_RINGS_PER_TILE rings across the
// texture's v, streaks along its u (the grain axis; the GLB's UV projection puts u along the grain axis, see MeshTexture.grainAxis),
// and the material's base colour and the look's tone, contrast and ring spacing give its colours.
import type { MeshTexture } from '@kit/io';
import type { ProceduralLook } from '@kit/viewport';

/** Growth rings in one texture tile across v: 16 rings of `scale` mm make a tile `scale * 16` mm wide. */
export const WOOD_RINGS_PER_TILE = 16;
/** The viewport's defaults for a wood look (packages/viewport/src/styles.ts setLook, SurfaceControls GRAIN_DEFAULTS). */
export const WOOD_DEFAULTS = { scale: 4, contrast: 0.5, tone: '#3a2616' } as const;
/** Pixels of the baked image per side: 384 / 16 = 24 px per ring and 384 / 48 = 8 px per streak cell. */
export const WOOD_IMAGE_SIZE = 384;

const hex = (c: string | undefined): [number, number, number] => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((c ?? '').trim());
  if (!m) return [204, 204, 204];
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const fract = (x: number): number => x - Math.floor(x);
const sstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Deterministic hash of one noise lattice corner, 0..1. */
function hash2(i: number, j: number, seed: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
/** Value noise on a cx × cy periodic lattice across the unit tile (the GLSL lnoise of the shader, made to tile). */
function vnoise(u: number, v: number, cx: number, cy: number, seed: number): number {
  const x = u * cx, y = v * cy, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const h = (i: number, j: number) => hash2(((i % cx) + cx) % cx, ((j % cy) + cy) % cy, seed);
  const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

/** RGBA pixels (size × size, row-major) of the wood image: the shader's recipe over a tile — v across the rings, u along the grain. */
export function woodPixels(baseColor: string, look: ProceduralLook, size = WOOD_IMAGE_SIZE): Uint8ClampedArray<ArrayBuffer> {
  const base = hex(baseColor), tone = hex(look.tone ?? WOOD_DEFAULTS.tone);
  const contrast = Math.min(1, Math.max(0, look.contrast ?? WOOD_DEFAULTS.contrast));
  const out = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    const v = (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      // ring = fract(r / scale + wobble * 1.8), wobble a slow noise (about 5.6 features per tile = 0.35 / scale in the shader)
      const wobble = vnoise(u, v, 5, 5, 7);
      const ring = fract(v * WOOD_RINGS_PER_TILE + wobble * 1.8);
      const band = sstep(0, 0.6, ring) * (1 - sstep(0.6, 1, ring));
      // streaks: fine across the grain (3 to a ring = 48 cells per tile), long along it (about 2 cells per tile = 0.06 / scale)
      const streak = vnoise(u, v, 2, 48, 23);
      const t = Math.min(1, Math.max(0, band * 0.62 + streak * 0.38));
      const k = t * contrast;
      const o = (py * size + px) * 4;
      out[o] = Math.round(base[0] + (tone[0] - base[0]) * k);
      out[o + 1] = Math.round(base[1] + (tone[1] - base[1]) * k);
      out[o + 2] = Math.round(base[2] + (tone[2] - base[2]) * k);
      out[o + 3] = 255;
    }
  }
  return out;
}

/** The pixels as a PNG; undefined where the browser cannot encode images (no canvas, as in the Node tests). */
async function encodePng(pixels: Uint8ClampedArray<ArrayBuffer>, size: number): Promise<{ image: Uint8Array; mime: string } | undefined> {
  try {
    if (typeof ImageData === 'undefined') return undefined;
    const off = typeof OffscreenCanvas !== 'undefined';
    const cv = off ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
    const ctx = cv.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
    if (!ctx) return undefined;
    ctx.putImageData(new ImageData(pixels, size, size), 0, 0);
    const blob = off
      ? await (cv as OffscreenCanvas).convertToBlob({ type: 'image/png' })
      : await new Promise<Blob | null>((res) => (cv as HTMLCanvasElement).toBlob(res, 'image/png'));
    if (!blob) return undefined;
    return { image: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || 'image/png' };
  } catch { return undefined; }
}

/** The baked wood texture for a body: base colour, the look's tone / contrast / ring spacing, and the grain axis (unset: the
 *  model's longest side, which the caller resolves). Undefined when the image cannot be encoded. */
export async function woodTexture(baseColor: string, look: ProceduralLook, axis?: 'x' | 'y' | 'z'): Promise<MeshTexture | undefined> {
  const enc = await encodePng(woodPixels(baseColor, look), WOOD_IMAGE_SIZE);
  if (!enc) return undefined;
  const scale = Math.min(50, Math.max(0.5, look.scale ?? WOOD_DEFAULTS.scale));
  return { ...enc, scale: scale * WOOD_RINGS_PER_TILE, ...(axis ? { grainAxis: axis } : {}) };
}

/** The side the grain runs along when the look names none: the longest side (the viewport uses its geometry's bounding box). */
export function longestAxis(bodies: readonly { positions: ArrayLike<number> }[]): 'x' | 'y' | 'z' {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const b of bodies) {
    const p = b.positions;
    for (let i = 0; i + 2 < p.length; i += 3) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  }
  const ex = hi.map((h, k) => h - lo[k]);
  if (!(ex[0] > 0 || ex[1] > 0 || ex[2] > 0)) return 'x';
  return ex[0] >= ex[1] && ex[0] >= ex[2] ? 'x' : ex[1] >= ex[2] ? 'y' : 'z';
}
