// Mates from a SolidWorks assembly become hinges: tick the box, then drive them from the Motion tab.
// The assembly is made up in code (tools/clips/assets/chain.sldasm, two hinges); its parts are the kernel's small test cube.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { button, docs, start } from './batch58.mjs';
import { fit, importButton } from './asmkit.mjs';

const tick = `document.querySelector('[data-testid=asm-import] input[type=checkbox]')`;
const slide = (i, v) => `(() => { const e = document.querySelectorAll('.tree-wrap input[type=range]')[${i}]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '${v}'); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`;

export default {
  id: 'asm-motion', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, docs.block());
    const sld = process.env.CLIP_SLD_DIR ?? resolve('..', '..', 'rebuild', 'crates', 'ck-sldprt', 'tests', 'fixtures');
    const cube = readFileSync(resolve(sld, 'sw2022_cube_10mm.sldprt')).toString('base64');
    const files = [['Linkage.SLDASM', readFileSync(new URL('./assets/chain.sldasm', import.meta.url)).toString('base64')], ...['Base', 'Pan', 'Tilt'].map((n) => [n + '.SLDPRT', cube])];
    await page.eval(`(() => { const dt = new DataTransfer(); for (const [n, b64] of ${JSON.stringify(files)}) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); dt.items.add(new File([u], n)); } window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return 1; })()`);
    await k.waitUi(`!!document.querySelector('[data-testid=asm-import] [data-part]')`, 'the import dialog'); await k.settle(800);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Importing a mated assembly: turn mates into joints', 1); await rec.wait(1200);
    await k.clickEl(tick, 'left', 800); await k.settle(800); await k.clickEl(importButton, 'left', 900);
    await k.waitUi(`!document.querySelector('[data-testid=asm-import]')`, 'the import', 120000); await k.settle(3000); await fit(ctx, k);
    await k.clickEl(button('Motion'), 'left', 600); await k.settle(1200);
    await k.clickEl(`[...document.querySelectorAll('.ribbon button')].find((b) => b.textContent.trim() === 'Sliders')`, 'left', 600); await k.settle(2000); await fit(ctx, k);
    // room for the swing: fit frames the parts where they stand
    await k.zoom(1000, 380, 24); await k.settle(1500);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{bottom:auto !important;top:170px !important}'; document.head.appendChild(st); return 1; })()`);
    await k.caption('Each hinge gets a slider', 2); await k.snap('293a'); await rec.wait(1500);
    for (const v of [20, 40, 60, 80, 100]) { await page.eval(slide(0, v)); await k.settle(350); await rec.wait(150); }
    await k.caption('Turning the first carries the part on the second', 3); await k.settle(600); await k.snap('293b'); rec.mark('poster'); await rec.wait(1800);
    for (const v of [-20, -45, -70]) { await page.eval(slide(1, v)); await k.settle(350); await rec.wait(150); }
    await k.settle(600); await k.snap('293c'); await rec.wait(1800);
    await k.caption('');
  },
};
