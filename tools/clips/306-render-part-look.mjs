// Photo preview: click a part to change its look there, give the look to every identical part, and focus with depth of field.
import { renderStart, sample, TID } from './renderkit.mjs';

export default {
  id: 'render-part-look', viewport: [1400, 900],
  async run(rec, ctx) {
    const s = await renderStart(rec, ctx, sample('coupling-sample'));
    const { k, ev, shot, traced, fire, click } = s;
    await rec.begin();
    await k.caption('Photo preview: click a part to change its look', 1); await shot(2);
    await click(668, 590); await traced();
    await shot(2); await k.snap('306-picked');
    await k.caption('All identical parts: the four bolts change together', 2);
    await ev(`document.querySelector('[data-path="allIdentical"] input').click()`); await traced(); await shot(1);
    await fire(`document.querySelector('[data-testid="rprops-part"] .body-look input[type=color]')`, 'input', '#c23b22'); await traced();
    rec.mark('poster'); await shot(3); await k.snap('306-red');
    await ev(`document.querySelector('[data-testid="rprops-part-done"]').click()`);
    await k.caption('Depth of field: switch it on and click what should be sharp', 3);
    await ev(`${TID('rprops-dof')}.click()`); await traced();
    await click(668, 590); await traced();
    await fire(TID('rprops-dof-blur'), 'input', '0.07'); await traced();
    await ev(`(()=>{const d=document.querySelector('[data-testid="rprops-part-done"]'); d?.click(); ${TID('rprops-dof')}.scrollIntoView({block:'center'})})()`); await traced();
    await shot(3.5); await k.snap('306-dof');
  },
};
