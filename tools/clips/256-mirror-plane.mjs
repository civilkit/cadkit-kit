// Mirror plane: an existing mirror's plane can be changed in its editor.
import { rect, part, openFeature, choose, confirm } from './editorKit.mjs';

const doc = () => part('Plate', [
  rect('F1', 'top', 60, 60, -30, -30), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 6 },
  { ...rect('F3', 'top', 12, 12, 10, 8) }, { type: 'extrude', id: 'F4', name: 'Boss', op: 'add', sketch: 'F3', end: 'blind', depth: 20 },
  { type: 'mirror', id: 'F5', name: 'Mirror', seeds: ['F4'], plane: { kind: 'std', id: 'right' }, body: false },
]);

export default {
  id: 'mirror-plane', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { k, open } = await openFeature(rec, ctx, doc(), 'Mirror');
    await k.snap('256a'); await rec.begin(); rec.x = 1200; rec.y = 700;
    await k.caption('A boss and its mirror image', 1);
    await rec.wait(1200); await open();
    await k.caption('Mirror plane: choose another one', 2);
    await choose(k, 'plane', /Top/, 1500); await k.settle(1500);
    await k.snap('256b'); rec.mark('poster'); await rec.wait(2000);
    await choose(k, 'plane', /Right/, 1500); await k.settle(1500); await rec.wait(1000);
    await choose(k, 'plane', /Top/, 1500); await k.settle(1500);
    await confirm(k); await rec.wait(1500); await k.caption('');
  },
};
