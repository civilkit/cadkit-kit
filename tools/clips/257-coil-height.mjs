// Coil: its length can be given as a height, and its centre typed, in the editor.
import { part, openFeature, enter, choose, confirm } from './editorKit.mjs';

const doc = () => part('Spring', [{ type: 'coil', id: 'F1', name: 'Coil', op: 'add', center: [0, 0, 0], axis: 'z', radius: 10, wireRadius: 1.5, pitch: 6, revolutions: 4, leftHand: false }]);

export default {
  id: 'coil-height', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { k, open } = await openFeature(rec, ctx, doc(), 'Coil');
    await k.snap('257a'); await rec.begin(); rec.x = 1200; rec.y = 700;
    await k.caption('A coil of four turns: double-click it to edit', 1);
    await rec.wait(1200); await open();
    await k.caption('Length given by: Height', 2);
    await choose(k, 'lengthBy', /Height/); await k.settle(1500);
    await enter(k, ctx, 'height', '48');
    await k.key('z'); await k.settle(1500);
    await k.caption('Its centre can be typed too', 3);
    await enter(k, ctx, 'center.0', '8');
    await k.snap('257b'); rec.mark('poster'); await rec.wait(2500);
    await confirm(k); await rec.wait(1500); await k.caption('');
  },
};
