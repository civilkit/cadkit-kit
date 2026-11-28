// Third-party plugin (0.8.22): the TechSquid hex nut plugin is installed from its .zip in the Plugins panel (the confirm card names it and its version),
// its "Nut only" form is opened, the size is set to M6 and Add builds the nut; the status bar shows Errors 0. The zip is chosen off camera (a headless
// browser has no file dialog); the plugin is untrusted third-party code and runs only inside the app's sandbox. Set CK_NUTS_ZIP to the zip path.
// Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const ZIP = process.env.CK_NUTS_ZIP || '';
const SIZE = `[...document.querySelectorAll('[data-testid=plugin-panel] select')].find((s) => /M1\\.6/.test(s.textContent))`;

export default {
  id: 'plugin-hex-nut',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    if (!ZIP) throw new Error('set CK_NUTS_ZIP to the nuts plugin zip');
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Nut', []), upAxis: 'z' }, { workspace: null });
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
    await k.snap('121a-panel');
    await hold(1800);
    // the zip is picked off camera
    await rec.skip(async () => {
      const doc = await page.send('DOM.getDocument');
      const q = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-testid=plugin-file]' });
      await page.send('DOM.setFileInputFiles', { files: [ZIP], nodeId: q.nodeId });
      await rec.waitFor(`!!${TID('plugin-confirm')}`, 'the confirm card', 60000);
    });
    await k.waitUi(`!!${TID('plugin-install')}`, 'the install button');
    await k.step(() => page.eval(`${TID('plugin-confirm')}.scrollIntoView({ block: 'start' }); 0`), 300, false);
    const title = await text(`${TID('plugin-confirm')}.innerText.split('\\n')[0]`);
    console.error('confirm title', title);
    await k.caption(`The install card names the plugin: ${title}`, 2);
    await k.snap('121b-confirm');
    await hold(3800);
    await k.clickEl(TID('plugin-install'), 'left', 700);
    await k.waitUi(`!!${TID('plugin-item-techsquidtv.techsquid-nuts-make-nut')}`, 'the installed plugin', 60000);
    await k.settle(600);
    await k.step(() => page.eval(`(${TID('plugin-item-techsquidtv.techsquid-nuts-make-nut')}).scrollIntoView({ block: 'center' }); 0`), 300, false);
    await k.caption('Installed: its Hex nut command is in the list', 3);
    await k.snap('121c-installed');
    await hold(2500);
    await k.clickEl(TID('plugin-item-techsquidtv.techsquid-nuts-make-nut'), 'left', 800);
    await k.waitUi(`!!${TID('plugin-apply')}`, 'the nut form', 60000);
    await k.settle(600);
    await k.choose(SIZE, /^M6/, 700);
    const create = await text(`document.querySelector('[data-testid=plugin-panel] select')?.selectedOptions[0]?.textContent.trim()`);
    const size = await text(`(${SIZE}).selectedOptions[0].textContent.trim()`);
    console.error('create', create, 'size', size);
    await k.caption(`The Hex nut form: ${create}, size ${size}`, 4);
    await k.snap('121d-form');
    await hold(3800);
    await k.clickEl(TID('plugin-apply'), 'left', 700);
    await k.waitUi(`!!document.querySelector('.tree .row[data-id]') && !${TID('plugin-panel')}`, 'the nut', 120000);
    await k.settle(1500);
    await k.hop(1520, 880);
    await noTip();
    const err = await text(`(document.querySelector('.status')?.innerText.match(/Errors\\s*(\\d+)/) || [])[1]`);
    console.error('errors', err);
    await k.caption(`Add: the nut is in the part, Errors ${err}`, 5);
    await k.snap('121e-added');
    rec.mark('poster');
    await hold(6000);
    if (process.env.CLIP_DRY) return { id: 'plugin-hex-nut', dry: true };
    return rec.finish('plugin-hex-nut', ctx.outDir, ctx.posterDir);
  },
};
