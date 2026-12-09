// Python CAD editor (0.8.39): a Sand3D program opens in the code editor beside the model (Split); one number is changed and Run applies only that change to the part.
import { openDoc, kit } from './clipkit.mjs';
const PROGRAM = `import sand3d as s3d

# a plate with a tube standing on it
plate = s3d.box("Plate", 60, 40, 5)
tube = s3d.at(s3d.cylinder("Tube", 8, 30), z=5)
s3d.join(plate, tube)
`;
export const doc = () => ({ format: 'ck-part', version: 1, name: 'Plate and tube', script: PROGRAM, scriptLang: 'sand3d', features: [
  { type: 'sketch', id: 'F1', name: 'Seed', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }, { id: 'c', x: 10, y: 10 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'c' }, { id: 'e3', type: 'line', p1: 'c', p2: 'a' }], constraints: [] },
] });
export default {
  id: 'python-editor',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc());
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    const TA = `document.querySelector('.script-panel textarea')`;
    await page.eval(`document.querySelector('[data-testid="left-tab-Script"]')?.click(); 0`);
    await k.settle(800);
    if (process.env.CLIP_PROBE) return { id: 'python-editor', probe: true };
    await rec.begin();
    rec.x = 1100; rec.y = 700;
    await k.caption('The Script tab is too narrow for a program: open it Split, beside the model', 1);
    await hold(2500);
    await k.clickEl(`document.querySelector('[data-act="code-split"]')`, 'left', 600);
    await k.waitUi(`!!${TA}`, 'the code pane'); await k.settle(1000);
    await k.caption('The panel stays where it was and grows to half the window. The language (Python, Sand3D) is found from the import', 2);
    await hold(3000);
    await k.caption('Run builds the part from the program', 3);
    await k.clickEl(`document.querySelector('.script-panel .btn.primary')`, 'left', 600);
    await k.waitUi(ready, 'the first build'); await k.settle(2500);
    await k.snap('run1');
    await hold(2500);
    await k.caption('Change the tube height from 30 to 50 ...', 4);
    await page.eval(`(() => { const t = ${TA}; t.focus(); const i = t.value.indexOf('8, 30'); t.setSelectionRange(i + 3, i + 5); })()`);
    await k.step(() => page.send('Input.insertText', { text: '50' }), 600);
    await hold(1500);
    await k.caption('... and Run again: only the tube is rebuilt, the plate is kept', 5);
    await k.clickEl(`document.querySelector('.script-panel .btn.primary')`, 'left', 600);
    await k.waitUi(ready, 'the rerun'); await k.settle(2500);
    await k.snap('run2');
    rec.mark('poster');
    await hold(3500);
    await k.caption('The Examples menu has short Python samples to start from', 6);
    await k.choose(`document.querySelector('.script-panel select')`, /Twisted tower/, 1200);
    await hold(2000);
    await k.caption('Run builds the sample: a tower twisting a quarter turn', 7);
    await k.clickEl(`document.querySelector('.script-panel .btn.primary')`, 'left', 600);
    await k.waitUi(ready, 'the sample build'); await k.settle(2500);
    await k.step(async () => { await page.eval(`[...document.querySelectorAll('.rail-btn')].find((b) => /^fit/i.test(b.getAttribute('aria-label') || ''))?.click(); 0`); }, 1800);
    await k.snap('run3');
    await hold(3000);
    await k.caption('Full puts the code over the whole model view; Back to tab returns it to the side panel', 8);
    await k.clickEl(`document.querySelector('[data-act="code-full"]')`, 'left', 600);
    await k.settle(1500);
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'python-editor', dry: true };
    return rec.finish('python-editor', ctx.outDir, ctx.posterDir);
  },
};
