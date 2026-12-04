// Sketch on a face at an offset, in one step: At an offset... makes a Plane feature that far from the face and starts the sketch on it.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { loadDoc } from './docload.mjs';

const DOC = { format: 'ck-part', version: 1, name: 'Plate', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 80, y: 0 }, { id: 'c', x: 80, y: 50 }, { id: 'd', x: 0, y: 50 }], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 12 },
] };

export default {
  id: 'sketch-face-offset',
  viewport: [1400, 900],
  async run(rec, ctx) {
    const { page } = ctx;
    await loadDoc(ctx, DOC);
    const k = kit(rec, ctx);
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('Select a face of the plate', 1);
    await k.click(700, 450, 'left', 900);
    await k.caption('At an offset... asks how far from the face the sketch plane should be', 2);
    await k.clickEl(`document.querySelector('[data-act="sketch-offset"]')`, 'left', 900);
    await hold(rec, 1800);
    await k.caption('Negative goes into the part, positive away from it. Sketch', 3);
    await k.clickEl(`document.querySelector('[data-testid="face-offset"] button[type="submit"]')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('.tree .row[data-id="F3"]') && /Editing/.test(document.body.textContent)`, 'the sketch', 60000); await k.settle(2000);
    rec.mark('poster');
    await k.caption('The plane is an ordinary feature in the tree, and the sketch is on it', 4);
    await hold(rec, 5000);
    if (process.env.CLIP_DRY) return { id: 'sketch-face-offset', dry: true };
    return rec.finish('sketch-face-offset', ctx.outDir, ctx.posterDir);
  },
};
