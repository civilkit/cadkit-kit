// Printed hinge, from a part with two sketches (a plate outline and a line across it): in the Sheet metal tab, Rules opens the rules editor and the
// process is set to Printed hinge, with a hinge web of 0.1 mm (under one print layer, on purpose, so the check has something to find). Base makes the
// plate, Hinge adds a hinge line along the sketch line, and the Fold amount slider of its editor is dragged from 1 to 0 and back to 1: the flap unfolds
// flat and folds up again. Check fold adds the fold check; ticking Stop at the first error runs its preview, whose list shows the thin web (a warning,
// so the check still passes; the list stays empty until the form changes, kit 206b2b34). Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const W = 50, H = 30, Y = 10;   // the plate is 100 x 60, the hinge line runs across it 10 mm above the middle
const outline = {
  type: 'sketch', id: 'F1', name: 'Plate outline', plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: -W, y: -H }, { id: 'p2', x: W, y: -H }, { id: 'p3', x: W, y: H }, { id: 'p4', x: -W, y: H }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [],
};
const crease = {
  type: 'sketch', id: 'F2', name: 'Fold line', plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'q0', x: -W, y: Y }, { id: 'q1', x: W, y: Y }],
  entities: [{ id: 'l1', type: 'line', p1: 'q0', p2: 'q1' }], constraints: [],
};
export const doc = () => ({ ...newDoc('Folding plate', [outline, crease]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const FIELD = (p) => `document.querySelector('${CARD} label[data-path="${p}"] input')`;
const SELECT = (p) => `document.querySelector('${CARD} label[data-path="${p}"] select')`;
const SLIDER = `document.querySelector('${CARD} [data-testid="fold-fraction"]')`;

export default {
  id: 'printed-hinge',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Folding plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const k = kit(rec, ctx);
    await k.settle();
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const btn = (label) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${label}' && b.getBoundingClientRect().width > 0)`;
    const ok = async () => {
      await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 400);
      await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
      await k.settle();
    };
    const typeInto = async (EXPR, text) => {
      const r = await k.rect(EXPR);
      await k.click(r.x, r.y, 'left', 250);
      await k.step(() => page.eval(`(() => { const i = ${EXPR}; i.focus(); i.select(); })()`), 200);
      await k.typeOut(text, 110);
      await k.step(() => page.key('Tab'), 200);
      await rec.skip(() => page.eval(`document.activeElement?.blur?.(); 0`));
      await k.settle(1000);
      await noTip();
    };
    // drag the Fold amount slider from its current end to `to` (0 or 1) in n steps; each step waits (off the clock) for the view to rebuild
    const slide = async (from, to, n = 10) => {
      const r = await k.rect(SLIDER);
      const x0 = r.x - r.w / 2 + 8, x1 = r.x + r.w / 2 - 8;
      const xa = x0 + (x1 - x0) * from, xb = x0 + (x1 - x0) * to;
      await k.glide(xa, r.y, 3);
      await k.step(() => page.mouse('mousePressed', xa, r.y), 60, false);
      for (let i = 1; i <= n; i++) {
        const x = xa + (xb - xa) * (i / n);
        await rec.skip(async () => { await page.mouse('mouseMoved', x, r.y); rec.x = x; await k.sleep(300); await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the fold', 60000); await k.sleep(500); await rec.paint(); });
        await rec.wait(260);
      }
      await k.step(() => page.mouse('mouseReleased', xb, r.y), 200);
      await k.settle(800);
    };
    const probe = !!process.env.CLIP_PROBE;
    if (!probe) await rec.begin();
    rec.x = 1100; rec.y = 650;

    // 1. the rules: printed hinge, with a web thinner than one layer
    await k.caption('A plate outline and a line across it, drawn as sketches', 1);
    k.log('cap 1 frames ' + rec.frames.length);
    await k.snap('p0-start');
    await hold(1800);
    await k.caption('Sheet metal tab, Rules: set the process to Printed hinge', 2);
    k.log('cap 2 frames ' + rec.frames.length);
    await k.clickEl(btn('Sheet metal'), 'left', 400);
    await k.clickEl(btn('Rules'), 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the rules editor');
    await k.settle();
    await k.choose(SELECT('kind'), /Printed hinge/, 1000);
    await k.snap('p1-rules');
    await hold(1200);
    await k.caption('Hinge web 0.1 mm: thinner than one print layer, on purpose', 3);
    k.log('cap 3 frames ' + rec.frames.length);
    await typeInto(FIELD('hingeThickness'), '0.1');
    await k.snap('p2-web');
    await hold(1200);
    await ok();

    // 2. the plate and the hinge
    await k.caption('Base: the plate is made from the outline', 4);
    k.log('cap 4 frames ' + rec.frames.length);
    await k.clickEl(btn('Base'), 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the base flange editor');
    await k.settle();
    await ok();
    await rec.skip(async () => { await page.eval(`document.querySelector('button[aria-label="Home view"]')?.click(); 0`); await k.sleep(900); await page.eval(`(document.querySelector('button[aria-label="Zoom to fit"]') || document.querySelector('button[aria-label="Fit"]'))?.click(); 0`); await k.sleep(1200); await rec.paint(); });
    await k.snap('p3-plate');
    await hold(1200);
    await k.caption('Hinge: a hinge line along the sketch line folds one side up 90°', 5);
    k.log('cap 5 frames ' + rec.frames.length);
    await k.clickEl(btn('Hinge'), 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the hinge line editor');
    await k.settle();
    await k.hop(1300, 900);
    await k.snap('p4-hinge');
    await hold(1800);

    // 3. the fold amount slider: flat and back
    await k.caption('Drag Fold amount to 0: the plate lies flat, as printed', 6);
    k.log('cap 6 frames ' + rec.frames.length);
    await slide(1, 0);
    await k.snap('p5-flat');
    await hold(1500);
    await k.caption('And back to 1: it folds up along the hinge again', 7);
    k.log('cap 7 frames ' + rec.frames.length);
    await slide(0, 1);
    await k.snap('p6-folded');
    await hold(1500);
    await ok();

    // 4. the fold check
    await k.caption('Check fold: it folds the plate from flat in small steps', 8);
    k.log('cap 8 frames ' + rec.frames.length);
    await k.clickEl(btn('Check fold'), 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the fold check editor');
    await k.settle();
    await hold(1200);
    // the list fills on the editor's first preview, which (kit 206b2b34) only runs after a change in the form: tick Stop at the first error
    await k.caption('Tick Stop at the first error: the problem list shows the thin web', 9);
    k.log('cap 9 frames ' + rec.frames.length);
    await k.clickEl(`document.querySelector('${CARD} label[data-path="strict"] input')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('${CARD} [data-testid="fold-issues"], ${CARD} [data-note="clean"]')`, 'the check result', 120000);
    await k.settle();
    await rec.skip(() => page.eval(`document.querySelector('${CARD} [data-testid="fold-issues"], ${CARD} [data-note="clean"]')?.scrollIntoView({ block: 'center' }); 0`));
    await k.hop(1300, 900);
    await noTip();
    await k.snap('p7-check');
    k.log('poster frames ' + rec.frames.length);
    rec.mark('poster');
    await hold(3500);
    if (process.env.CLIP_DRY || process.env.CLIP_PROBE) return { id: 'printed-hinge', dry: true };
    return rec.finish('printed-hinge', ctx.outDir, ctx.posterDir);
  },
};
