// Joining the PNGs the tile workers return into the whole picture, on a 2D canvas (OffscreenCanvas, else a DOM canvas).
// Where the browser has no image decoding or canvas (a test), the helpers return null and the dialog renders the whole frame in one worker.

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

/** True when PNGs can be decoded and drawn here: the tiled pool (joining tiles) needs it. */
export function canComposePng(): boolean {
  return typeof createImageBitmap === 'function' && (typeof OffscreenCanvas !== 'undefined' || typeof document !== 'undefined');
}

function makeCanvas(width: number, height: number): AnyCanvas | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = width; c.height = height; return c; }
  return null;
}

async function canvasPng(canvas: AnyCanvas): Promise<Uint8Array | null> {
  const blob = 'convertToBlob' in canvas
    ? await canvas.convertToBlob({ type: 'image/png' })
    : await new Promise<Blob | null>((resolve) => (canvas as HTMLCanvasElement).toBlob(resolve, 'image/png'));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

async function drawPng(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, png: Uint8Array, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): Promise<boolean> {
  const bitmap = await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }));
  try {
    ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
    return true;
  } finally {
    bitmap.close?.();
  }
}

/** One tile's PNG to join: the picture is `width` x `height` and its nominal part is the rectangle (x0,y0)-(x1,y1) of the whole frame;
 *  `margin` pixels of the picture round that rectangle are the overlap that kept the denoiser honest and are cropped off here. */
export interface TilePng { png: Uint8Array; x0: number; y0: number; x1: number; y1: number; margin: number; width: number; height: number }

/** Join the tiles' PNGs into the whole frame of width x height. Null when PNGs cannot be decoded or drawn here. */
export async function stitchTiles(tiles: readonly TilePng[], width: number, height: number): Promise<Uint8Array | null> {
  if (!canComposePng()) return null;
  try {
    const canvas = makeCanvas(width, height);
    if (!canvas) return null;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    for (const t of tiles) {
      const w = t.x1 - t.x0, h = t.y1 - t.y0;
      const drawn = await drawPng(ctx, t.png, t.margin, t.margin, w, h, t.x0, t.y0, w, h);
      if (!drawn) return null;
    }
    return await canvasPng(canvas);
  } catch {
    return null;
  }
}
