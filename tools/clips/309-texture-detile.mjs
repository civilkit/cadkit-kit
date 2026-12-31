// A texture repeated over a large plate shows the same knot in rows; Hide the repeat pattern breaks the grid up.
import { deflateSync, crc32 } from 'node:zlib';
import { renderStart, sample } from './renderkit.mjs';
import { sleep } from './lib.mjs';

/** A tile of pale timber with two knots, made here (it wraps at its edges). */
function timber() {
  const N = 256, raw = Buffer.alloc(N * (N * 3 + 1));
  const wrap = (d) => Math.min(Math.abs(d), N - Math.abs(d));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let k = 0.93 + 0.07 * Math.sin((2 * Math.PI * (y * 9)) / N + 2 * Math.sin((2 * Math.PI * x) / N));
    for (const [cx, cy, r] of [[80, 100, 30], [190, 205, 11]]) { const q = Math.hypot(wrap(x - cx) / 1.8, wrap(y - cy)) / r; if (q < 1) k *= 0.3 + 0.7 * q ** 3; }
    [216, 178, 128].forEach((c, i) => { raw[y * (N * 3 + 1) + 1 + x * 3 + i] = c * k; });
  }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(8 + body.length); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body) >>> 0, 4 + body.length); return out; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}

export default {
  id: 'texture-detile', viewport: [1400, 900],
  async run(rec, ctx) {
    const doc = sample('assembly-slider-crank');
    doc.name = 'Timber base';
    doc.textures = [{ id: 'own_timber', name: 'Timber', map: { mime: 'image/png', data: timber() } }];
    doc.appearance['@body:F2.C0@F1.1'] = { color: '#ffffff', finish: 'matte', texture: { source: 'file', id: 'own_timber', name: 'Timber', scale: 40 } };
    const s = await renderStart(rec, ctx, doc, { preview: false });
    const { k, ev, shot, traced, click } = s;
    // from the top, where rows of the same knot are plain to see
    await s.click(1312, 212); await sleep(1500);
    await ev(`document.querySelector('button[aria-label="Fit"]')?.click()`); await sleep(1500);
    await s.photo();
    await click(1000, 590); await sleep(500);
    await ev(`document.querySelector('[data-path="detile"]').scrollIntoView({block:'center'})`); await traced();
    await rec.begin();
    await k.caption('A repeated texture shows the same knot in rows', 1); await shot(3); await k.snap('309-off');
    await k.caption('Tick Hide the repeat pattern', 2); await shot(1);
    await ev(`document.querySelector('[data-path="detile"] input').click()`); await traced();
    await k.caption('The grid is gone; the tile keeps its size', 3); rec.mark('poster'); await shot(4); await k.snap('309-on');
  },
};
