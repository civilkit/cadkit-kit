// Stochastic tiling: hides the grid a repeated picture shows. The plane is cut into patches by slow noise; each patch reads the picture at
// its own offset, and neighbouring patches cross-fade (Inigo Quilez's "texture repetition" method 3). Offsets only: a grain keeps its
// direction. The viewport does it in the look shader (DETILE_GLSL); the path tracer cannot run a shader of ours, so it gets a baked block
// of DETILE_TILES x DETILE_TILES tiles made the same way, which itself repeats without a seam.

export const DETILE_TILES = 3;

const fract = (x: number): number => x - Math.floor(x);
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Value noise with one cell per tile, repeating every `period` cells. */
function noise(u: number, v: number, period: number): number {
  const i = Math.floor(u), j = Math.floor(v), fu = smooth(0, 1, u - i), fv = smooth(0, 1, v - j);
  const at = (x: number, y: number): number => fract(Math.sin((((x % period) + period) % period) * 127.1 + (((y % period) + period) % period) * 311.7) * 43758.5453);
  const top = at(i, j) * (1 - fu) + at(i + 1, j) * fu, bottom = at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu;
  return top * (1 - fv) + bottom * fv;
}

/** At tile coordinates (u, v): the two offsets to read the picture at and how far to blend from the first to the second. */
export function detileAt(u: number, v: number, period: number): { a: [number, number]; b: [number, number]; w: number } {
  const k = noise(u, v, period) * 8, i = Math.floor(k);
  const off = (n: number): [number, number] => [Math.sin(3 * n), Math.sin(7 * n)];
  return { a: off(i), b: off(i + 1), w: smooth(0.2, 0.8, k - i) };
}

export interface Pixels { width: number; height: number; data: Uint8ClampedArray }

/** A `size` square block of DETILE_TILES tiles of `src`, detiled. */
export function detileImage(src: Pixels, size: number): Pixels {
  const out = new Uint8ClampedArray(size * size * 4);
  const read = (u: number, v: number): number => (Math.floor(fract(v) * src.height) * src.width + Math.floor(fract(u) * src.width)) * 4;
  for (let y = 0; y < size; y++) {
    const v = ((y + 0.5) / size) * DETILE_TILES;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * DETILE_TILES, d = detileAt(u, v, DETILE_TILES);
      const p = read(u + d.a[0], v + d.a[1]), q = read(u + d.b[0], v + d.b[1]), o = (y * size + x) * 4;
      for (let c = 0; c < 4; c++) out[o + c] = src.data[p + c]! * (1 - d.w) + src.data[q + c]! * d.w;
    }
  }
  return { width: size, height: size, data: out };
}

/** The same in the shader: `detiled(map, tileCoords)` reads the map; with uTexDetile off it is a plain texture read. */
export const DETILE_GLSL = /* glsl */ `
uniform int uTexDetile;
float dtHash(vec2 c) { c = mod(c, 3000.0); return fract(sin(c.x * 127.1 + c.y * 311.7) * 43758.5453); }
vec4 detiled(sampler2D tex, vec2 q) {
  if (uTexDetile == 0) return texture2D(tex, q);
  vec2 i = floor(q), f = smoothstep(0.0, 1.0, q - i);
  float k = 8.0 * mix(mix(dtHash(i), dtHash(i + vec2(1, 0)), f.x), mix(dtHash(i + vec2(0, 1)), dtHash(i + vec2(1, 1)), f.x), f.y);
  float n = floor(k);
  vec2 dx = dFdx(q), dy = dFdy(q);
  return mix(textureGrad(tex, q + sin(vec2(3.0, 7.0) * n), dx, dy), textureGrad(tex, q + sin(vec2(3.0, 7.0) * (n + 1.0)), dx, dy), smoothstep(0.2, 0.8, k - n));
}
`;
