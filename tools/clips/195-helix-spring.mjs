// Helix spring, from an empty part: a circle is sketched on the Top plane (centre on the origin, radius typed) and the sketch finished; Helix (Features tab) winds a
// helix on it and Add a wire along the helix is ticked, so the live preview shows the spring. The pitch is raised, the revolutions raised, the pitch lowered and
// the wire made thicker, the preview spring following each change; Done makes the solid spring in one step. Load-tolerant (see clipkit.mjs).
// The wire is ticked first: in a part with no solid the preview of the helix curve alone did not follow the pitch and revolutions (kit main 602a3d7d).
import { openDoc, kit } from './clipkit.mjs';
import { SLOT } from './sketchkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Spring', []), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const FIELD = (p) => `document.querySelector('${CARD} label[data-path="${p}"] input')`;
const N = (n, d) => Number(process.env[n] ?? d);

export default {
  id: 'helix-spring',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Spring' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const k = kit(rec, ctx);
    await k.settle();
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const btn = (label) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${label}' && b.getBoundingClientRect().width > 0)`;
    // type a value into an editor field, Tab out, and wait (off the clock) until the preview has been rebuilt
    const typeInto = async (EXPR, text) => {
      const r = await k.rect(EXPR);
      await k.click(r.x, r.y, 'left', 250);
      await k.step(() => page.eval(`(() => { const i = ${EXPR}; i.focus(); i.select(); })()`), 200);
      await k.typeOut(text, 110);
      await k.step(() => page.key('Tab'), 200);
      await rec.skip(() => page.eval(`document.activeElement?.blur?.(); 0`));
      await k.settle(1200);
      await noTip();
    };
    const probe = !!process.env.CLIP_PROBE;
    if (!probe) await rec.begin();
    rec.x = 1100; rec.y = 650;

    // 1. a circle on the Top plane
    await k.caption('An empty part: new sketch on the Top plane', 1);
    await k.clickEl(`document.querySelector('.slot[data-slot="new-sketch"] .slot-more') || document.querySelector('.slot[data-slot="new-sketch"] .slot-btn')`, 'left', 400);
    await k.waitUi(`!!document.querySelector('.slot-flyout [data-testid="cmd-sketch-new-top"]')`, 'the plane list');
    await k.clickEl(`document.querySelector('[data-testid="cmd-sketch-new-top"]')`, 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch');
    await k.settle();
    // where the sketch origin is on screen, from the status bar's pointer readout (off the clock)
    const { ox, oy, kk } = await rec.skip(async () => {
      const readout = async (x, y) => { await page.mouse('mouseMoved', x, y); await k.sleep(350); return (await page.eval(`(document.querySelector('.status')?.textContent.match(/(-?[0-9.]+) mm, (-?[0-9.]+) mm/) || []).slice(1, 3).join(',')`)).split(',').map(Number); };
      const a = await readout(500, 300), b = await readout(1300, 700);
      const kk = 800 / (b[0] - a[0]);
      return { ox: 500 - a[0] * kk, oy: 300 + a[1] * kk, kk };
    });
    await k.hop(1100, 650);
    await k.caption('Circle: click the centre on the origin, type the radius 10', 2);
    await k.clickEl(SLOT('circle'), 'left', 400);
    await k.glide(ox, oy, 4);
    await k.step(async () => { await page.mouse('mousePressed', ox, oy); await page.mouse('mouseReleased', ox, oy); await k.sleep(800); }, 300);
    await k.glide(ox + 8 * kk, oy, 3);
    await k.step(() => page.eval(`document.activeElement?.blur?.(); 0`), 150);
    for (const ch of '10') await k.step(() => page.key(ch), 350);
    await k.step(() => page.key('Enter'), 300);
    await k.settle(600);
    await k.step(async () => { await page.key('Escape'); await k.sleep(700); }, 200);
    await k.snap('h1-circle');
    await hold(1200);
    await k.caption('Finish the sketch, then turn to the 3D view', 3);
    await k.clickEl(`document.querySelector('[data-action="sketch-ok"]')`, 'left', 400);
    await k.waitUi(`!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch to close');
    await k.settle();
    await k.clickEl(`document.querySelector('button[aria-label="Home view"]')`, 'left', 400);
    await k.settle(1500);
    await k.snap('h2-home');

    // 2. the helix, with the wire: the preview shows the spring
    await k.caption('Features tab, then Helix: the preview shows the coil', 4);
    await k.clickEl(btn('Features'), 'left', 400);
    await k.clickEl(btn('Helix'), 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Helix editor');
    await k.settle();
    await k.hop(1300, 900);
    await k.snap('h3-helix');
    await hold(1500);
    await k.caption('Tick Add a wire along the helix: the preview shows the spring', 5);
    await k.clickEl(`document.querySelector('[data-hw="on"]')`, 'left', 300);
    await k.settle(1200);
    await k.hop(1300, 900);
    await k.snap('h4-wire');
    await hold(1500);
    // the first solid in the empty part fits the view to it (once): zoom out to leave room for the longest spring of the clip
    await k.zoom(N('ZX', 1090), N('ZY', 930), N('ZN', 20));
    await k.settle(600);

    // 3. pitch and revolutions, then height and revolutions
    await k.caption('A larger pitch: the turns open up and the spring gets longer', 6);
    await typeInto(FIELD('pitch'), '4');
    await k.hop(1300, 900);
    await k.snap('h5-pitch');
    await hold(1500);
    await k.caption('More revolutions: longer still', 7);
    await typeInto(FIELD('revolutions'), '8');
    await k.hop(1300, 900);
    await k.snap('h6-revs');
    await hold(1500);
    await k.caption('A smaller pitch: the turns close up and the spring gets shorter', 8);
    await typeInto(FIELD('pitch'), '2.5');
    await k.hop(1300, 900);
    await k.snap('h7-tight');
    await hold(1500);

    // 4. a thicker wire
    await k.caption('A thicker wire: the preview spring follows', 9);
    await typeInto(`document.querySelector('[data-hw="diameter"]')`, '2');
    await k.hop(1300, 900);
    await k.snap('h8-thick');
    await hold(1800);

    // 5. confirm
    await k.caption('Confirm: the solid spring is made in one step', 10);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 500);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1500, 900);
    await noTip();
    await k.snap('h9-done');
    rec.mark('poster');
    await hold(3000);
    if (process.env.CLIP_DRY || process.env.CLIP_PROBE) return { id: 'helix-spring', dry: true };
    return rec.finish('helix-spring', ctx.outDir, ctx.posterDir);
  },
};
