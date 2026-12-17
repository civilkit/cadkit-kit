// Generates apps/cad/public/rayzee/studio_env.hdr: the viewport's procedural studio light (packages/viewport/src/studioEnv.ts, GLSL
// studio(d): a soft grey dome with six soft boxes) sampled as an equirectangular 1024 x 512 Radiance RGBE image for Photo preview
// (Rayzee uses an environment image; the viewport builds the same light as a PMREM from a sphere shader). No third-party image is
// used: the pixels come from our own studio function, so the file is covered by the repository licence alongside the code.
//   node tools/gen_studio_env.mjs [out.hdr]        the studio light
//   node tools/gen_studio_env.mjs --dark [out.hdr]  the Dark studio light and backdrop (dark_studio_env.hdr)
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 1024, H = 512;
const dark = process.argv.includes('--dark');
const envOf = (d) => (dark ? darkStudio(d) : studio(d));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// same softbox and studio as packages/viewport/src/studioEnv.ts
function softbox(d, c, up, hw, hh, soft) {
  const t = dot(d, c); if (t <= 0) return 0;
  const x = norm(cross(up, c)); const y = cross(c, x);
  const p = [d[0] / t - c[0], d[1] / t - c[1], d[2] / t - c[2]];
  const u = Math.abs(dot(p, x)), v = Math.abs(dot(p, y));
  const m = (1 - sm(hw - soft, hw + soft, u)) * (1 - sm(hh - soft, hh + soft, v));
  return m * (1 - 0.15 * (u * u / (hw * hw) + v * v / (hh * hh)));
}
const Y = [0, 1, 0], Z = [0, 0, 1];
function studio(d) {
  const h = d[1];
  let c = mix([0.34, 0.35, 0.37], [0.72, 0.74, 0.78], sm(0.05, 0.95, h));
  const floorC = mix([0.2, 0.205, 0.21], [0.4, 0.405, 0.41], sm(-0.2, -1.0, h));
  c = mix(floorC, c, sm(-0.05, 0.05, h));
  const k = 1 - 0.6 * Math.exp(-h * h * 700); c = c.map((v) => v * k);
  const add = (s) => { c = c.map((v, i) => v + s[i]); };
  add([1.9, 1.92, 1.98].map((v) => v * softbox(d, norm([0.2, 0.25, 1.0]), Y, 0.9, 0.7, 0.5)));
  add([7, 7, 7].map((v) => v * softbox(d, norm([-0.97, 0.08, -0.12]), Y, 0.16, 0.9, 0.05)));
  add([6, 6, 6].map((v) => v * softbox(d, norm([0.94, 0.14, -0.3]), Y, 0.14, 0.85, 0.05)));
  add([5, 5, 5].map((v) => v * softbox(d, norm([0.05, 0.97, 0.25]), Z, 0.7, 0.3, 0.08)));
  add([2.0, 2.02, 2.1].map((v) => v * softbox(d, norm([0.72, 0.28, 0.63]), Y, 0.28, 0.4, 0.05)));
  add([2.6, 2.6, 2.6].map((v) => v * softbox(d, norm([-0.2, 0.42, -0.88]), Y, 0.4, 0.22, 0.05)));
  return c;
}
// Dark studio: a dark navy-to-slate seamless cyclorama lit by one large soft key from the upper left, a broad cool fill from the right and
// a soft overhead glow. Seen from a framed iso view (camera above, looking down about 35 degrees), the lower hemisphere is the backdrop:
// dark navy near the horizon (the top of the picture), a slate-blue pool around and behind the object, deepening to dark slate at the
// bottom, so the floor and wall merge with no horizon line.
function darkStudio(d) {
  const h = d[1];
  const navy = [0.0045, 0.007, 0.014], slate = [0.060, 0.085, 0.125], pool = [0.16, 0.205, 0.28], deep = [0.014, 0.021, 0.036];
  let c;
  if (h >= 0) c = mix(navy, [0.010, 0.015, 0.026], sm(0, 0.5, h));
  else {
    const t = -h;
    c = mix(navy, slate, sm(0.22, 0.32, t));
    c = mix(c, pool, sm(0.30, 0.44, t));
    c = mix(c, deep, sm(0.50, 0.92, t));
  }
  c = c.slice();
  const add = (s) => { c = c.map((v, i) => v + s[i]); };
  add([4.4, 4.3, 4.15].map((v) => v * softbox(d, norm([0.50, 0.78, 0.38]), Y, 0.55, 0.42, 0.35)));   // large soft key, upper left
  add([0.85, 0.92, 1.05].map((v) => v * softbox(d, norm([0.62, 0.30, -0.72]), Y, 0.85, 0.6, 0.5)));    // broad cool fill from the right
  add([1.1, 1.12, 1.18].map((v) => v * softbox(d, norm([0.05, 0.98, 0.15]), Z, 0.85, 0.5, 0.45)));     // soft overhead glow
  const up = sm(-0.05, 0.45, h) * (1 - 0.65 * sm(0.25, 0.95, h));
  c = c.map((v, i) => v + [0.10, 0.12, 0.155][i] * up);
  return c;
}
// Equirect: row 0 = zenith (+Y), column centre -Z (three's equirect mapping u = atan2(z, x) / 2pi + 0.5, v = asin(y) / pi + 0.5)
const px = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) {
  const v = (y + 0.5) / H; const elev = (0.5 - v) * Math.PI;
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W; const az = (u - 0.5) * 2 * Math.PI;
    const ce = Math.cos(elev);
    const d = [ce * Math.cos(az), Math.sin(elev), ce * Math.sin(az)];
    const [r, g, b] = envOf(d);
    const m = Math.max(r, g, b);
    const o = (y * W + x) * 4;
    if (m < 1e-32) { px[o] = px[o + 1] = px[o + 2] = px[o + 3] = 0; continue; }
    const e = Math.floor(Math.log2(m)) + 1; const sc = 256 / Math.pow(2, e);
    px[o] = Math.min(255, Math.floor(r * sc)); px[o + 1] = Math.min(255, Math.floor(g * sc)); px[o + 2] = Math.min(255, Math.floor(b * sc)); px[o + 3] = e + 128;
  }
}
// Radiance RLE per scanline and channel
const out = [];
const header = `#?RADIANCE\n# CAD Kit studio environment (generated from the viewport studio light)\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`;
out.push(Buffer.from(header, 'ascii'));
function channel(vals) {
  const o = []; let i = 0;
  const runAt = (k) => { let r = 1; while (k + r < vals.length && vals[k + r] === vals[k] && r < 127) r++; return r; };
  while (i < vals.length) {
    const run = runAt(i);
    if (run >= 4) { o.push(128 + run, vals[i]); i += run; }
    else {
      const start = i;
      while (i < vals.length && i - start < 128) { if (runAt(i) >= 4 && i > start) break; if (runAt(i) >= 4 && i === start) break; i++; }
      if (i === start) { const r = runAt(i); o.push(128 + r, vals[i]); i += r; }
      else { o.push(i - start); for (let k = start; k < i; k++) o.push(vals[k]); }
    }
  }
  return o;
}
for (let y = 0; y < H; y++) {
  out.push(Buffer.from([2, 2, W >> 8, W & 255]));
  for (let ch = 0; ch < 4; ch++) {
    const vals = new Uint8Array(W);
    for (let x = 0; x < W; x++) vals[x] = px[(y * W + x) * 4 + ch];
    out.push(Buffer.from(channel(vals)));
  }
}
const buf = Buffer.concat(out);
const def = resolve(dirname(fileURLToPath(import.meta.url)), dark ? '../apps/cad/public/rayzee/dark_studio_env.hdr' : '../apps/cad/public/rayzee/studio_env.hdr');
const dest = resolve(process.argv.slice(2).filter((a) => !a.startsWith('--'))[0] || def);
writeFileSync(dest, buf);
console.log('wrote', dest, buf.length, 'bytes');
