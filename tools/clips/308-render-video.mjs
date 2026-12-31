// Photo preview > Video: a ray-traced turntable, each frame traced on screen and saved as a video.
import { renderStart, sample, TID } from './renderkit.mjs';
import { sleep } from './lib.mjs';

export default {
  id: 'render-video', viewport: [1400, 900],
  async run(rec, ctx) {
    await ctx.page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.showSaveFilePicker = undefined;' });
    const s = await renderStart(rec, ctx, sample('coupling-sample'));
    const { k, ev, shot, fire } = s;
    await ev(`[...document.querySelectorAll('.fedit-sec-head')].find((e)=>/Video/.test(e.textContent)).click()`); await sleep(500);
    await fire(`document.querySelector('[data-path="video-seconds"] input')`, 'input', '2');
    await ev(`document.querySelector('[data-path="video-seconds"] input').dispatchEvent(new Event('change',{bubbles:true}))`);
    await ev(`document.querySelector('[data-act="render-video"]').scrollIntoView({block:'end'})`); await sleep(500);
    await rec.begin();
    await k.caption('Video: a ray-traced turntable or motion study', 1); await shot(2.5);
    await ev(`document.querySelector('[data-act="render-video"]').click()`);
    await k.caption('Every frame is traced in full, then saved as a video', 2);
    const status = () => ev(`${TID('photo-status')}?.textContent || ''`);
    let last = '';
    for (let i = 0; i < 900; i++) {
      const now = await status();
      if (now !== last && /frame/i.test(now)) { last = now; await shot(0.3); if (/ 3 of /.test(now)) { rec.mark('poster'); await k.snap('308-early'); } if (/ 14 of /.test(now)) await k.snap('308-mid'); }
      if (!(await ev(`!!document.querySelector('[data-act="cancel-video"]')`))) break;
      await sleep(300);
    }
    // no wait for a new picture: the finished still is back the moment the video is saved
    await k.caption('Done: the video is saved to your computer', 3); await shot(2.5); await k.snap('308-end');
    console.log('after the video', await ev(`${TID('photo-indicator')}?.dataset.state`));
  },
};
