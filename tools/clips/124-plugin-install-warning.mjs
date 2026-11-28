// Plugin install warning (0.8.23): the confirm card of a third-party plugin names the plugin, its owner and licence, and now warns which commands the plugin asks for
// that this app does not run yet (an entry that uses one stops with an error). The zip is chosen off camera (a headless browser has no file dialog); the plugin is
// installed only through the app's install box and is not run. Set CK_PLUGIN_ZIP to the zip path. Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const ZIP = process.env.CK_PLUGIN_ZIP || '';

export default {
  id: 'plugin-install-warning',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    if (!ZIP) throw new Error('set CK_PLUGIN_ZIP to the plugin zip');
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Part', []), upAxis: 'z' }, { workspace: null });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.settle();
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await k.clickEl(TID('ribbon-tab-Features'), 'left', 500);
    await k.clickEl(`document.querySelector('.slot[data-slot="plugins"] .slot-btn') || document.querySelector('.slot[data-slot="plugins"]')`, 'left', 700);
    await k.waitUi(`!!${TID('plugin-panel')}`, 'the plugin panel');
    await k.caption('The Plugins panel: allow plugins from other people', 1);
    await k.clickEl(TID('plugin-thirdparty'), 'left', 700);
    await k.waitUi(`!!${TID('plugin-file')}`, 'the install box');
    await hold(1200);
    await rec.skip(async () => {
      const doc = await page.send('DOM.getDocument');
      const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-testid=plugin-file]' });
      await page.send('DOM.setFileInputFiles', { files: [ZIP], nodeId: q.nodeId });
      await rec.waitFor(`!!${TID('plugin-confirm')}`, 'the confirm card', 120000);
    });
    await k.waitUi(`!!${TID('plugin-install')}`, 'the install button');
    await k.step(() => page.eval(`${TID('plugin-confirm')}.scrollIntoView({ block: 'start' }); 0`), 300, false);
    await k.hop(1400, 900);
    const card = await text(`${TID('plugin-confirm')}.innerText`);
    console.error('CARD', JSON.stringify(card));
    await k.snap('124a-card');
    const warn = await text(`!!${TID('plugin-warning')}`);
    console.error('warning shown', warn);
    await k.caption('The install card names the plugin and its owner', 2);
    rec.mark('poster');
    await hold(4500);
    await k.step(() => page.eval(`(() => { const w = [...document.querySelectorAll('[data-testid=plugin-warning]')].find((e) => /does not run/.test(e.textContent)) || ${TID('plugin-warning')}; w?.scrollIntoView({ block: 'center' }); })()`), 300, false);
    await k.caption('A warning lists the commands it asks for that this app does not run yet', 3);
    await k.snap('124b-warning');
    await hold(6500);
    await k.clickEl(TID('plugin-install-cancel'), 'left', 700);
    await k.caption('Cancel: nothing is installed', 4);
    await k.snap('124c-cancel');
    await hold(2500);
    if (process.env.CLIP_DRY) return { id: 'plugin-install-warning', dry: true };
    return rec.finish('plugin-install-warning', ctx.outDir, ctx.posterDir);
  },
};
