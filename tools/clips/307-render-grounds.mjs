// Photo preview: what the part stands on (soft shadow, white or dark gloss floor, the environment's own ground) and your own HDRI.
import { renderStart, sample, TID } from './renderkit.mjs';

/** A small Radiance panorama made here, a workshop studio: a smooth concrete floor with pools of light, walls that grade up into a
 *  dim ceiling, and four softboxes. No hard edges anywhere. */
function panorama() {
  const W = 1024, H = 512, head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`), body = Buffer.alloc(W * H * 4);
  const soft = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const around = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  // [azimuth, elevation, half width, half height (radians), strength, tint]
  const boxes = [[-2.3, 0.55, 0.4, 0.22, 6, [1, 0.95, 0.88]], [0.7, 0.4, 0.22, 0.3, 3.5, [0.9, 0.95, 1]], [2.4, 1.15, 0.6, 0.18, 4, [1, 1, 1]], [-0.6, 1.0, 0.45, 0.25, 4, [1, 0.97, 0.93]]];
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const az = (x / W) * 2 * Math.PI - Math.PI, el = (0.5 - (y + 0.5) / H) * Math.PI;
    const wall = 0.3 + 0.22 * soft(0, 0.5, el) - 0.34 * soft(0.5, 1.4, el) + 0.03 * Math.sin(3 * az + 1);
    let floor = 0.2 + 0.08 * soft(-1.4, -0.3, el);
    for (const [pa, pe, r] of [[-2.3, -0.55, 0.9], [0.7, -0.7, 0.8], [2.6, -1.0, 0.6]]) floor += 0.13 * Math.exp(-((around(az, pa) * Math.cos(el)) ** 2 + (el - pe) ** 2) / (r * r * 0.35));
    floor *= 1 + 0.04 * Math.sin(5 * az) * Math.sin(7 * el) + 0.03 * Math.sin(11 * az + 4 * el);
    const up = soft(-0.12, 0.12, el), v = floor + (wall - floor) * up;
    const c = [v * (1.04 - 0.02 * up), v, v * (0.94 + 0.06 * up)];
    for (const [ba, be, bw, bh, k, tint] of boxes) {
      const m = (1 - soft(bw * 0.7, bw * 1.3, Math.abs(around(az, ba)))) * (1 - soft(bh * 0.7, bh * 1.3, Math.abs(el - be)));
      for (let n = 0; n < 3; n++) c[n] += k * m * tint[n];
    }
    for (let n = 0; n < 3; n++) c[n] *= 1.8;
    const e = Math.floor(Math.log2(Math.max(...c))) + 1, f = 256 / 2 ** e;
    body[o] = c[0] * f; body[o + 1] = c[1] * f; body[o + 2] = c[2] * f; body[o + 3] = e + 128;
  }
  return Buffer.concat([head, body]).toString('base64');
}

export default {
  id: 'render-grounds', viewport: [1400, 900],
  async run(rec, ctx) {
    const s = await renderStart(rec, ctx, sample('coupling-sample'), { preview: false });
    const { k, ev, shot, traced, fire } = s;
    const ground = async (v) => { await fire(TID('rprops-ground'), 'change', v); await traced(); };
    await k.zoom(700, 420, 3);   // out, to see the floor and what it reflects
    await s.photo();
    await rec.begin();
    await k.caption('Ground: a soft shadow under the part', 1); await shot(2);
    await k.caption('A white floor', 2); await ground('white'); await shot(2); await k.snap('307-white');
    await k.caption('A dark gloss floor that reflects it', 3); await ground('dark'); rec.mark('poster'); await shot(3); await k.snap('307-dark');
    await k.caption('Or load your own HDRI and stand the part in it', 4);
    await ground('hdri');
    await ev(`(()=>{const bin=atob('${panorama()}'); const u=Uint8Array.from(bin,(c)=>c.charCodeAt(0)); const d=new DataTransfer(); d.items.add(new File([u],'workshop.hdr')); const e=${TID('rprops-hdri-file')}; e.files=d.files; e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await traced(); await shot(3.5); await k.snap('307-hdri');
  },
};
