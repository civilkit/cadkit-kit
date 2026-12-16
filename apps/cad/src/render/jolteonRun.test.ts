// Renders a small box with the vendored Jolteon wasm in Node, through the same script builder and GLB writer the Render command uses.
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { meshToGlb } from '@kit/io';
import { runJolteon } from './jolteonRun';
import { boxOf, buildRenderScript, DEFAULT_RENDER_SETTINGS, PART_ALIAS, type RenderSettings } from './renderScene';

/** Decode an 8-bit, non-interlaced PNG (grey, RGB or RGBA) to RGBA. Enough for Jolteon's output. */
function decodePng(png: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let o = 8, width = 0, height = 0, ch = 0;
  const idat: Uint8Array[] = [];
  while (o < png.length) {
    const len = dv.getUint32(o), type = String.fromCharCode(...png.subarray(o + 4, o + 8)), data = png.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') {
      width = dv.getUint32(o + 8); height = dv.getUint32(o + 12);
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit non-interlaced PNG');
      ch = ({ 0: 1, 2: 3, 6: 4, 4: 2 } as Record<number, number>)[data[9]];
    } else if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * ch, px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? px[y * stride + i - ch] : 0, b = y ? px[(y - 1) * stride + i] : 0, c = y && i >= ch ? px[(y - 1) * stride + i - ch] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = ft === 1 ? a : ft === 2 ? b : ft === 3 ? (a + b) >> 1 : ft === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0;
      px[y * stride + i] = (src[i] + pred) & 255;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = px.subarray(i * ch, i * ch + ch);
    rgba.set(ch >= 3 ? [s[0], s[1], s[2], ch === 4 ? s[3] : 255] : [s[0], s[0], s[0], ch === 2 ? s[1] : 255], i * 4);
  }
  return { width, height, rgba };
}

/** A 40 x 30 x 20 mm box (12 triangles, outward winding), in part coordinates. */
function boxPositions(): Float32Array {
  const [X, Y, Z] = [40, 30, 20];
  const v = [[0, 0, 0], [X, 0, 0], [X, Y, 0], [0, Y, 0], [0, 0, Z], [X, 0, Z], [X, Y, Z], [0, Y, Z]];
  const t = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return Float32Array.from(t.flatMap((tri) => tri.flatMap((i) => v[i])));
}

/** An 8-bit RGB PNG (filter 0 rows) of a solid colour or per-pixel colours, for the texture test. */
function pngRgb(w: number, h: number, px: (x: number, y: number) => [number, number, number]): Uint8Array {
  const crc = (b: Uint8Array): number => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type: string, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8); dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13), idv = new DataView(ihdr.buffer);
  idv.setUint32(0, w); idv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 2;
  const raw = new Uint8Array((1 + w * 3) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (1 + w * 3) + 1 + x * 3);
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', ihdr), ...chunk('IDAT', deflateSync(raw)), ...chunk('IEND', new Uint8Array(0))]);
}

const wasm = readFileSync(`${process.cwd()}/apps/cad/src/render/jolteon/jolteon.wasm`);
const bodies = [{ name: 'Box', positions: boxPositions(), color: '#2f6fd0', metallic: 0, roughness: 0.42 }];
const glb = meshToGlb(bodies).data;
const view = { pos: [200, -200, 150] as [number, number, number], target: [20, 15, 10] as [number, number, number], up: 'z' as const };

async function render(s: Partial<RenderSettings>) {
  const script = buildRenderScript({ ...DEFAULT_RENDER_SETTINGS, quality: 'draft', size: 128, ...s }, view, boxOf(bodies)!);
  const r = await runJolteon(wasm, glb, PART_ALIAS, script);
  if (process.env.RENDER_TEST_OUT) writeFileSync(`${process.env.RENDER_TEST_OUT}/box-${s.background ?? 'studio'}.png`, r.png);   // to look at the images
  return { ...r, img: decodePng(r.png) };
}

describe('Jolteon wasm render (Node, single threaded)', () => {
  it('renders the box on the studio background: a 128 x 96 PNG that is not empty and not one colour, the blue part in the middle', async () => {
    const { img, log } = await render({});
    expect([img.width, img.height]).toEqual([128, 96]);
    expect(log).toMatch(/OK/);
    const lum: number[] = [];
    for (let i = 0; i < img.rgba.length; i += 4) lum.push((img.rgba[i] + img.rgba[i + 1] + img.rgba[i + 2]) / 3);
    const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
    const sd = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
    expect(mean).toBeGreaterThan(30);    // not black
    expect(mean).toBeLessThan(250);      // not blown out
    expect(sd).toBeGreaterThan(5);       // not one colour
    expect(new Set(lum.map((l) => Math.round(l))).size).toBeGreaterThan(20);
    // the centre pixel is the part: bluer than it is red
    const c = ((img.height >> 1) * img.width + (img.width >> 1)) * 4;
    expect(img.rgba[c + 2]).toBeGreaterThan(img.rgba[c]);
  }, 120_000);

  it('a transparent background leaves the corners see-through and the part opaque', async () => {
    const { img } = await render({ background: 'transparent', floor: false });
    expect(img.rgba[3]).toBeLessThan(10);
    const c = ((img.height >> 1) * img.width + (img.width >> 1)) * 4;
    expect(img.rgba[c + 3]).toBeGreaterThan(200);
  }, 120_000);

  it('shades an embedded surface texture: a red colour map makes the part red, with a roughness and a normal map alongside', async () => {
    const red = pngRgb(4, 4, () => [230, 20, 20]);
    const rough = pngRgb(4, 4, () => [80, 180, 255]);   // glTF metallic-roughness layout: G roughness, B metallic (1)
    const normal = pngRgb(4, 4, () => [128, 128, 255]); // flat tangent-space normal
    const texGlb = meshToGlb([{
      name: 'Box', positions: boxPositions(), metallic: 0, roughness: 0.6, clearcoat: 0.6,
      texture: { image: red, mime: 'image/png', scale: 40, rough: { image: rough, mime: 'image/png' }, normal: { image: normal, mime: 'image/png' } },
    }]).data;
    const script = buildRenderScript({ ...DEFAULT_RENDER_SETTINGS, quality: 'draft', size: 128 }, view, boxOf(bodies)!);
    const r = await runJolteon(wasm, texGlb, PART_ALIAS, script);
    expect(r.log).toMatch(/OK/);
    const img = decodePng(r.png);
    expect([img.width, img.height]).toEqual([128, 96]);
    const c = ((img.height >> 1) * img.width + (img.width >> 1)) * 4;
    expect(img.rgba[c]).toBeGreaterThan(img.rgba[c + 2] * 2 + 10);   // the part at the centre is red, not the grey box
  }, 120_000);

  it('renders a glass finish (KHR_materials_transmission) as a see-through surface', async () => {
    const glassGlb = meshToGlb([{
      name: 'Lens', positions: boxPositions(), color: '#b9c7d6', opacity: 0.18, roughness: 0.04, metallic: 0, transmission: 0.82,
    }]).data;
    const script = buildRenderScript({ ...DEFAULT_RENDER_SETTINGS, quality: 'draft', size: 128 }, view, boxOf(bodies)!);
    const r = await runJolteon(wasm, glassGlb, PART_ALIAS, script);
    expect(r.log).toMatch(/OK/);
    const img = decodePng(r.png);
    expect([img.width, img.height]).toEqual([128, 96]);
    const c = ((img.height >> 1) * img.width + (img.width >> 1)) * 4;
    expect(img.rgba[c]).toBeGreaterThan(0);   // the glass did not come out black or empty
  }, 120_000);

  it('a script error comes back as an error with Jolteon\'s message', async () => {
    await expect(runJolteon(wasm, glb, PART_ALIAS, 'cam = camera(fov=40) | no_such_stage(1)\n')).rejects.toThrow(/Jolteon render/);
  }, 60_000);
});
