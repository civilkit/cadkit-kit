// Partial fillet: Start and End offset stop the round short of the ends of its edge.
import { box, part, openFeature, enter, confirm } from './editorKit.mjs';

const doc = () => part('Block', [...box, { type: 'fillet', id: 'F3', name: 'Fillet', radius: 7, edges: [{ faces: ['F2.C1', 'F2.S.e1'], at: [0, -20, 16] }] }]);

export default {
  id: 'partial-fillet', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { k, open } = await openFeature(rec, ctx, doc(), 'Fillet');
    await k.snap('255a'); await rec.begin(); rec.x = 1200; rec.y = 700;
    await k.caption('A fillet along a whole edge: double-click it to edit', 1);
    await rec.wait(1200); await open();
    await k.caption('Start offset: the round begins further along the edge', 2);
    await enter(k, ctx, 'startOffset', '12');
    await k.caption('End offset: and stops before the other end', 3);
    await enter(k, ctx, 'endOffset', '8');
    await k.snap('255b'); rec.mark('poster'); await rec.wait(2500);
    await confirm(k); await rec.wait(1500); await k.caption('');
  },
};
