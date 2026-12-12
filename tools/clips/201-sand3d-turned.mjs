// Sand3D programs (0.8.41): five complex programs, dropped on the window one after the other (the same route as any dropped file), each open
// as a parametric assembly with its parts and mates in the tree: a roller conveyor, a tool cabinet, a drum fan, a pallet jack and a wheel dolly.
// The programs (tools/clips/assets/*.py) are NVIDIA SimReady assets rewritten as Sand3D programs, CC BY 4.0 (attribution in each file's header).
// The build of each (30 to 50 s) is cut out of the clip; the notice of each import stays on screen. Load-tolerant (see clipkit.mjs).
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const ID = 'sand3d-turned';
const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), 'assets');
const SCENES = [
  ['roller_conveyor.py', 'A roller conveyor: 49 parts, each roller turns on its own joint'],
  ['tool_cabinet.py', 'A rolling tool cabinet: drawers that slide, casters that turn'],
  ['drum_fan.py', 'A drum fan on its wheeled frame'],
  ['pallet_jack.py', 'A pallet jack, with its handle and wheels as moving parts'],
  ['wheel_dolly.py', 'A wheel dolly: a curved platform on four swivel casters'],
];

export default {
  id: ID,
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Part1', []), upAxis: 'z' }, { workspace: null });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const drop = (name) => {
      const b64 = readFileSync(resolve(ASSETS, name)).toString('base64');
      return page.eval(`(() => { const bin = atob(${JSON.stringify(b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], ${JSON.stringify(name)})); for (const t of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); return 0; })()`);
    };
    await k.settle();
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('Complex Sand3D programs now open as parametric parts', 1);
    await hold(3000);
    let n = 2;
    for (const [file, caption] of SCENES) {
      await rec.skip(async () => {
        await drop(file);
        // the notice comes once the exact solids are built (a rough preview shows first for a big program)
        await rec.waitFor(`[...document.querySelectorAll('.toast')].some((e) => e.textContent.includes(${JSON.stringify(file)}))`, `the notice of ${file}`, 240000);
        await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '')`, `${file} to build`, 240000);
        await k.sleep(1200);
        await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
        await k.sleep(1500);
      });
      await k.hop(1450, 330);
      await k.caption(caption, n);
      console.error(file, await page.eval(`[...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ')`));
      await k.snap(`201-${file.replace('.py', '')}`);
      if (file === 'tool_cabinet.py') rec.mark('poster');
      await hold(6500);
      n++;
    }
    if (process.env.CLIP_DRY) return { id: ID, dry: true };
    return rec.finish(ID, ctx.outDir, ctx.posterDir);
  },
};
