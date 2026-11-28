// Python CAD import (0.8.24): a Python CAD program (two_link_arm.py, path in PYCAD_FILE) is dropped on the window, the same route as any dropped file. The notice says it was imported from a Python CAD program, the arm
// opens as an assembly (orange and blue links on a dark base) with its hinge mates; on the Motion tab the shoulder study is scrubbed (the hinge turns) and the elbow study is picked. Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const FILE = process.env.PYCAD_FILE;
const BTNTXT = (t) => `[...document.querySelectorAll('[role=tab], .tab, button')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(t)}) && e.getBoundingClientRect().width > 0)`;
const SCRUB = `document.querySelector('.mtl-scrub')`;
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'python-cad-import',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    if (!FILE) throw new Error('set PYCAD_FILE to packages/pycad/samples/two_link_arm.py');
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Part1', []), upAxis: 'z' }, { workspace: null });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const setv = (sel, v) => page.eval(`(() => { const el = ${sel}; if (!el) return 0; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(v))}); el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    const b64 = readFileSync(FILE).toString('base64'), name = basename(FILE);
    await k.settle();
    await k.snap('132a-empty');
    if (process.env.STOP === 'a') return { id: 'python-cad-import', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A Python CAD program, two_link_arm.py, dropped on the window', 1);
    await hold(2500);
    await rec.skip(async () => {
      await page.eval(`(() => { const bin = atob(${JSON.stringify(b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], ${JSON.stringify(name)})); for (const t of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); return 0; })()`);
      await rec.waitFor(`/Python CAD/.test(document.body.innerText)`, 'the import notice', 120000);
      await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the part to build', 120000);
      await k.sleep(1500);
    });
    await k.zoom(N('ZX', 1130), N('ZY', 680), N('ZN', -3));
    await k.settle(600);
    await k.hop(1450, 330);
    console.error('NOTICE', await page.eval(`document.querySelector('.toast')?.innerText`));
    await k.snap('132b-imported');
    rec.mark('poster');
    await k.caption('Imported from a Python CAD program: the arm opens as an assembly', 2);
    await hold(4000);
    await k.caption('The tree lists base, lower_link, upper_link and the shoulder and elbow mates', 3);
    await hold(3500);
    await k.caption('Motion tab, front view: the stored studies are shoulder and elbow', 4);
    await k.clickEl(BTNTXT('Motion'), 'left', 700);
    await k.waitUi(`!!${SCRUB}`, 'the timeline', 90000);
    await k.settle(800);
    await k.key('2');
    await k.step(() => page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`), 500, false);
    await k.zoom(N('MX', 800), N('MY', 250), N('MN', 12));
    await k.settle(800);
    await k.hop(1450, 330);
    await k.snap('132d-motion');
    console.error('STUDIES', await page.eval(`[...document.querySelectorAll('.mtl-bar select')].map((s) => [...s.options].map((o) => o.textContent).join(',')).join(' | ')`));
    await hold(2500);
    await k.caption('Scrub the shoulder study: the lower link turns on its hinge', 5);
    const bar = await k.rect(SCRUB);
    const x0 = bar.x - bar.w / 2 + 8, x1 = bar.x + bar.w / 2 - 8;
    await k.drag(x0, bar.y, x0 + (x1 - x0) * N('SC1', 0.37), bar.y, 8);
    await k.hop(1450, 330);
    await k.settle(800);
    await k.snap('132e-scrub1');
    await hold(2500);
    await k.drag(x0 + (x1 - x0) * N('SC1', 0.37), bar.y, x1, bar.y, 8);
    await k.hop(1450, 330);
    await k.settle(800);
    await k.snap('132f-scrub2');
    await hold(2500);
    await k.caption('Pick the elbow study', 6);
    await k.choose(`document.querySelector('.mtl-bar select')`, /Elbow/i, 900);
    await k.settle(1000);
    await k.hop(1450, 330);
    await k.snap('132g-elbow');
    await hold(2000);
    await k.caption('Scrub the elbow study: the upper link bends at its hinge', 7);
    const bar2 = await k.rect(SCRUB);
    const y0 = bar2.x - bar2.w / 2 + 8, y1 = bar2.x + bar2.w / 2 - 8;
    await k.drag(y0, bar2.y, y0 + (y1 - y0) * N('SC2', 0.5), bar2.y, 8);
    await k.hop(1450, 330);
    await k.settle(800);
    await k.snap('132h-elbow-scrub');
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'python-cad-import', dry: true };
    return rec.finish('python-cad-import', ctx.outDir, ctx.posterDir);
  },
};
