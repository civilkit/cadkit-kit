// Python CAD with a torus, an ellipse and an intersect (0.8.31): a small program (tools/clips/assets/torus_plate.py) is dropped on the window, the same route as any dropped file.
// The plate builds with a ring (torus) joined to it, an oval boss (ellipse extrude) and a rounded block (box intersect cylinder); the import report says what was built. Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { basename, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const FILE = process.env.PYCAD_FILE ?? resolve(dirname(fileURLToPath(import.meta.url)), 'assets/torus_plate.py');
export default {
  id: 'python-torus-ellipse',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Part1', []), upAxis: 'z' }, { workspace: null });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const b64 = readFileSync(FILE).toString('base64'), name = basename(FILE);
    await k.settle();
    if (process.env.STOP === 'a') return { id: 'python-torus-ellipse', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption(`A small Python CAD program, ${name}, dropped on the window`, 1);
    await hold(2800);
    await rec.skip(async () => {
      await page.eval(`(() => { const bin = atob(${JSON.stringify(b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], ${JSON.stringify(name)})); for (const t of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); return 0; })()`);
      await rec.waitFor(`/Python CAD/.test(document.body.innerText)`, 'the import notice', 120000);
      await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the part to build', 120000);
      await k.sleep(1500);
    });
    await k.settle(600);
    await k.hop(1450, 330);
    console.error('NOTICE', await page.eval(`document.querySelector('.toast')?.innerText`));
    await k.snap('166a-imported');
    rec.mark('poster');
    await k.caption('Import report: 8 steps built (it asks you to check the key sizes)', 2);
    await hold(3800);
    await k.caption('It builds as normal: a ring (torus), an oval boss (ellipse), a rounded block (intersect)', 3);
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'python-torus-ellipse', dry: true };
    return rec.finish('python-torus-ellipse', ctx.outDir, ctx.posterDir);
  },
};
