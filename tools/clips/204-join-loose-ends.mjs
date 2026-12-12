// Join loose ends (0.8.42): a sketch on the Top plane has a profile of four lines with a 0.34 mm gap at one corner and one line drawn twice; Extrude says the profile is open;
// "Join loose ends" in that card closes the corner and removes the duplicate, and the extrude preview appears. Load-tolerant (see clipkit.mjs).
import { sketchTop, SLOT } from './sketchkit.mjs';

const CARD = `[data-testid=editor-card]`;

export default {
  id: 'sketch-join-loose-ends',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { k, clickMm, esc, page } = await sketchTop(rec, ctx, 'Plate');
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const card = () => text(`document.querySelector('${CARD}')?.innerText.replace(/\\s+/g, ' ')`);
    await k.snap('204a-start');
    await rec.begin();
    rec.x = 700; rec.y = 500;
    await rec.wait(1000);
    await k.caption('Draw a profile from separate lines', 1);
    await k.clickEl(SLOT('line'), 'left', 500);
    // three chained lines: bottom, right, top
    await clickMm(-20, -15); await clickMm(20, -15); await clickMm(20, 15); await clickMm(-20, 15); await esc();
    // the left side as its own line, stopping 0.34 mm short of the bottom-left corner (Alt: no snapping, so the end stays off the corner)
    await clickMm(-20, 15); await clickMm(-20, -14.66, 1); await esc();
    await k.hop(130, 700);
    await k.snap('204b-gap');
    await hold(1500);
    await k.caption('One line is drawn twice by mistake', 2);
    await clickMm(-20, -15); await clickMm(20, -15); await esc();
    await k.snap('204c-dup');
    await hold(1500);
    await k.caption('Finish the sketch, press Extrude', 3);
    await k.clickEl(`document.querySelector('[data-action="sketch-ok"]')`, 'left', 700);
    await k.waitUi(`!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch to close');
    await k.settle();
    await k.clickEl(`document.querySelector('button[aria-label="Extrude"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Extrude editor', 150000);
    await k.settle();
    await k.hop(1450, 330);
    await noTip();
    const before = await card();
    console.error('CARD', before);
    if (!/open/i.test(before)) throw new Error('no open-profile card: ' + before);
    await k.snap('204d-open');
    rec.mark('poster');
    await k.caption('The profile is open: the corner has a gap', 4);
    await hold(3500);
    await k.caption('Join loose ends', 5);
    await k.clickEl(`document.querySelector('${CARD} [data-act="join"]')`, 'left', 700);
    // the rebuild can keep a loaded machine busy for a while: poll until the page answers and the card has no open-profile warning
    let after = 'open';
    for (let i = 0; i < 40 && /open/i.test(after); i++) { await rec.wait(1500); after = await card().catch(() => 'open'); }
    await k.hop(1450, 330);
    await noTip();
    after = await card();
    console.error('AFTER', after);
    if (/open/i.test(after)) throw new Error('profile still open after Join: ' + after);
    await k.snap('204e-joined');
    await k.caption('The profile closes and the extrude previews', 6);
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'sketch-join-loose-ends', dry: true };
    return rec.finish('sketch-join-loose-ends', ctx.outDir, ctx.posterDir);
  },
};
