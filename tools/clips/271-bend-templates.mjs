// Bending templates: one full-size line for each wire, with the crossings marked.
import { unzipSync, strFromU8 } from 'fflate';
import { openPanel, openTank, savedBase64, showFile, wm } from './wireclips.mjs';

export default {
  id: 'bend-templates', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await openTank(rec, ctx, { mode: 'frame', framePattern: 'sections', spacing: 60, wire: 3 });
    await openPanel(k); await k.waitUi(wm('tpl-svg'), 'the wires');
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('A wire frame in flat sections', 1); await rec.wait(1800);
    await k.caption('Bending templates: PDF, SVG or DXF', 2);
    await k.clickEl(wm('tpl-svg'), 'left', 900); await k.settle(1500);
    const files = unzipSync(Buffer.from(await savedBase64(ctx), 'base64'));
    await showFile(k, ctx, strFromU8(files['page-1.svg']), `Page 1 of ${Object.keys(files).length}, printed full size`);
    await k.caption('Lay the wire on the paper and bend it to the line. Ticks show where others cross', 3); await k.snap('271a'); rec.mark('poster'); await rec.wait(4200);
    await k.caption('');
  },
};
