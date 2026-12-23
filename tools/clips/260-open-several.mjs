// Three parts dropped on the window at once: each opens in a tab of its own.
import { docs, start } from './batch58.mjs';
export default {
  id: 'open-several', viewport: [1600, 1000],
  async run(rec, ctx) {
    const k = await start(rec, ctx, docs.rounded());
    const tabs = () => ctx.page.eval(`document.querySelectorAll('[role=tab]').length`);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Drop several parts on the window at once', 1); await rec.wait(2200);
    const files = [docs.pressFit(), docs.block()].map((d) => [d.name + '.ckpart', JSON.stringify(d)]);
    await k.step(async () => { await ctx.page.eval(`(() => { const dt = new DataTransfer(); for (const [n, s] of ${JSON.stringify(files)}) dt.items.add(new File([s], n, { type: 'application/json' }));
      const at = document.querySelector('canvas'); for (const type of ['dragenter', 'dragover', 'drop']) at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt })); return 1; })()`); }, 400);
    await k.settle(4000); await k.snap('260a'); console.log('tabs', await tabs());
    await k.caption('Each one opens in its own tab', 2); rec.mark('poster'); await rec.wait(2000);
    for (const name of ['Press fit', 'Cover plate', 'Cutter']) {
      await k.clickEl(`[...document.querySelectorAll('[role=tab], .tab, .doc-tab button')].find((e) => e.textContent.includes(${JSON.stringify(name)}) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().top < 120)`, 'left', 500);
      await k.settle(1500);
    }
    await k.snap('260b'); await rec.wait(1000); await k.caption('');
  },
};
