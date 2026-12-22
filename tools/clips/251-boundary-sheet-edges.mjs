// Boundary surface through four sheet edges, with the row numbers on the edges.
import { boundaryDoc, open, pick, boundaryButton, hover, CARD } from './boundarySheets.mjs';

export default {
  id: 'boundary-sheet-edges', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await open(rec, ctx, boundaryDoc.four());
    await k.snap('251a'); await rec.begin(); rec.x = 1300; rec.y = 800;
    await k.caption('Open edges of sheets can be picked: Shift+click them in order round the loop', 1);
    await rec.wait(1200);
    for (const [i, p] of boundaryDoc.fourEdges.entries()) await pick(k, ctx, p, i > 0);
    await rec.wait(800); await k.snap('251b');
    await k.caption('Surfaces > Boundary', 2);
    await boundaryButton(k);
    await k.snap('251c'); rec.mark('poster'); await rec.wait(2000);
    await k.caption('Each edge carries its row number, and hovering a row lights it', 3);
    for (let i = 0; i < 4; i++) { await hover(k, `document.querySelector('[data-path="boundaries.${i}"]')`); await rec.wait(900); }
    await k.snap('251d');
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 900);
    await rec.wait(1500); await k.caption('');
  },
};
