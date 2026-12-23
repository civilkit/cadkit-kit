// A new mate starts picking at once: click a shaft, then the rim of a hole.
import { readFileSync } from 'node:fs';
import { button, start } from './batch58.mjs';

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const sample = JSON.parse(readFileSync(new URL('../../apps/cad/public/samples/assembly-block-bolt.ckpart', import.meta.url), 'utf8'));
const doc = { ...sample, name: 'Block and bolt', features: sample.features.filter((f) => f.type !== 'mate') };

export default {
  id: 'mate-pick', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, doc);
    await k.key('z'); await k.settle(1500); await k.zoom(900, 560, 3); await k.settle(800);
    await k.clickEl(`[...document.querySelectorAll('button')].find((b) => /Search commands/.test(b.textContent))`, 'left', 500); await k.typeOut('mate', 40); await k.step(async () => { await ctx.page.eval(`[...document.querySelectorAll('.pal .it')].find((e) => e.querySelector('span').textContent === 'Mate').click()`); await k.sleep(900); }, 300);
    await rec.begin(); rec.x = 1100; rec.y = 700; await k.snap('267a');
    await k.caption('A new mate starts picking straight away', 1); await rec.wait(900);
    await k.clickEl(button('New mate'), 'left', 900); await k.settle(1500); await k.snap('267b'); await rec.wait(1200);
    await k.choose(`document.querySelector('select option[value="concentric"]').closest('select')`, /Concentric/, 500);
    await k.caption('Click the bolt shaft', 2);
    await k.click(...P('E1', '800,640'), 'left', 900); await k.settle(1500); await k.snap('267c'); rec.mark('poster'); await rec.wait(900);
    await k.caption('Then the hole: its rim will do. The mate previews at once', 3);
    await k.click(...P('E2', '1189,495'), 'left', 900); await k.settle(2500); await k.snap('267d'); await rec.wait(2500);
    await k.caption('');
  },
};
