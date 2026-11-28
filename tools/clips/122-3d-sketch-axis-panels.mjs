// 3D Sketch axis panels (0.8.23): a new 3D sketch shows red X, green Y and blue Z glass panels standing at the last point, the chosen one stronger.
// The X / Y / Z chips under "Where you click" (and the keys X, Y, Z) choose the panel the next point lands on; a short polyline is clicked with
// points on different panels, then the sketch is created and the 3D path is shown. Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const PT = (n, d) => [Number(process.env[n + '_X'] || d[0]), Number(process.env[n + '_Y'] || d[1])];
const DEF = { P1: [760, 700], P2: [1000, 620], P3: [1100, 450], P4: [1260, 520] };

export default {
  id: '3d-sketch-axis-panels',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Path', []), upAxis: 'z' }, { workspace: null });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const AX = (a) => `document.querySelector('[data-testid="sk3d-panel"] [data-axis="${a}"]')`;
    await k.settle();
    await k.snap('122a-start');
    if (process.env.STOP === 'a') return { id: '3d-sketch-axis-panels', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.clickEl(TID('ribbon-tab-Home'), 'left', 500).catch(() => {});
    await k.caption('Start a 3D Sketch', 1);
    await k.clickEl(`${TID('cmd-add-sketch3d')}`, 'left', 700);
    await k.waitUi(`!!${TID('sk3d-panel')}`, 'the 3D sketch panel');
    await k.settle();
    await k.clickEl(`document.querySelector('[data-testid="sk3d-panel"] [data-mode="line"]')`, 'left', 400);
    await k.zoom(Number(process.env.ZX || 900), Number(process.env.ZY || 560), Number(process.env.ZN || 30));
    await k.settle(800);
    await k.hop(1400, 900);
    await k.snap('122b-panel');
    await hold(2500);
    const p1 = PT('P1', DEF.P1);
    await k.caption('Line: click the first point on the ground', 2);
    await k.click(p1[0], p1[1], 'left', 700);
    await k.hop(1400, 900);
    await k.snap('122c-first');
    rec.mark('poster');
    await k.caption('Red X, green Y and blue Z panels stand at the last point; the blue one is chosen', 3);
    await hold(5000);
    await k.caption('Choose the red X panel (chip X, or key X) and click', 4);
    await k.clickEl(AX('x'), 'left', 600);
    const p2 = PT('P2', DEF.P2);
    await k.click(p2[0], p2[1], 'left', 700);
    await k.hop(1400, 900);
    await k.snap('122d-x');
    await hold(3500);
    await k.caption('Choose the green Y panel (key Y) and click', 5);
    await k.key('y');
    const p3 = PT('P3', DEF.P3);
    await k.click(p3[0], p3[1], 'left', 700);
    await k.hop(1400, 900);
    await k.snap('122e-y');
    await hold(3500);
    await k.caption('Choose the blue Z panel (key Z) and click', 6);
    await k.key('z');
    const p4 = PT('P4', DEF.P4);
    await k.click(p4[0], p4[1], 'left', 700);
    await k.hop(1400, 900);
    await k.snap('122f-z');
    await hold(3000);
    const n = await text(`${TID('sk3d-status')}?.innerText.split('.')[0]`);
    console.error('status', n);
    await k.caption('Create: the 3D path stays in the part', 7);
    await k.clickEl(TID('sk3d-end'), 'left', 500).catch(() => {});
    await k.clickEl(TID('sk3d-apply'), 'left', 700);
    await k.waitUi(`!${TID('sk3d-panel')}`, 'the panel to close', 120000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    await k.snap('122g-done');
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: '3d-sketch-axis-panels', dry: true };
    return rec.finish('3d-sketch-axis-panels', ctx.outDir, ctx.posterDir);
  },
};
