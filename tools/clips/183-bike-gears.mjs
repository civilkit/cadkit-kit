// Bicycle gears and chain: the wizard from command search, the chainring and a cassette of sprockets previewed, then the chain (Simple) with its link count and length, then Add.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Drivetrain', []), upAxis: 'z' });
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
const setSel = (path, v) => `(() => { const e = document.querySelector('[data-path=${path}] select'); if (!e) return false; e.value = '${v}'; e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`;

export default {
  id: 'bike-gears',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Drivetrain' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('Bicycle gears and chain: a new wizard, from command search', 1);
    await k.click(1400, 22, 'left', 600);
    await page.send('Input.insertText', { text: 'Bicycle' });
    await rec.wait(900);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await k.waitUi(`!!document.querySelector('[data-testid=bike-wizard]')`, 'the wizard');
    await k.waitUi(ready, 'the preview'); await k.settle(2500);
    await hold(3000);
    await k.caption('A chainring with its bolt circle, and a cassette of sprockets, ISO 606 tooth form', 2);
    await hold(4500);
    await k.caption('Cassette: pick a range or type the tooth counts; every size is a field', 3);
    await k.clickEl(`document.querySelector('[data-testid=bike-next]')`, 'left', 700);
    await hold(4000);
    await k.caption('Chain: off by default. Simple draws plates; Full links adds rollers and pins', 4);
    await k.clickEl(`document.querySelector('[data-testid=bike-next]')`, 'left', 700);
    await page.eval(setSel('chainMode', 'simple'));
    await k.waitUi(ready, 'the chain'); await k.settle(3000);
    rec.mark('poster');
    await hold(4500);
    await k.caption('The link count is a whole even number; the centre distance is set to fit, and the chain length is reported', 5);
    await hold(5000);
    await k.caption('Add puts it all in the part, in one folder and one undo step', 6);
    await k.clickEl(`document.querySelector('[data-testid=bike-apply]')`, 'left', 700);
    await k.waitUi(ready, 'the part'); await k.settle(3000);
    await hold(3500);
    if (process.env.CLIP_DRY) return { id: 'bike-gears', dry: true };
    return rec.finish('bike-gears', ctx.outDir, ctx.posterDir);
  },
};
