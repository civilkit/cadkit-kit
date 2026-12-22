// Variable chamfer: the Chamfer type list, then a different distance at each end of the edge.
import { box, part, openFeature, enter, choose, confirm } from './editorKit.mjs';

const doc = () => part('Block', [...box, { type: 'chamfer', id: 'F3', name: 'Chamfer', chamferType: 'equal', distance: 4, edges: [{ faces: ['F2.C1', 'F2.S.e1'], at: [0, -20, 16] }] }]);

export default {
  id: 'variable-chamfer', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { k, open } = await openFeature(rec, ctx, doc(), 'Chamfer');
    await k.snap('254a'); await rec.begin(); rec.x = 1200; rec.y = 700;
    await k.caption('An equal chamfer on one edge: double-click it to edit', 1);
    await rec.wait(1200); await open();
    await k.caption('Chamfer type: Variable', 2);
    await choose(k, 'chamferType', /Variable/); await k.settle(1500);
    await k.caption('A distance for each end of the edge', 3);
    await enter(k, ctx, 'startDistance', '10');
    await enter(k, ctx, 'endDistance', '1');
    await k.snap('254b'); rec.mark('poster'); await rec.wait(2500);
    await confirm(k); await rec.wait(1500); await k.caption('');
  },
};
