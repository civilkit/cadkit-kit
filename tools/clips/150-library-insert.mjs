// Inserting from the library ends click-to-place (0.8.28): the bundled "Assembly: hinge door" card is clicked (the status says click a face to place it), then Insert is pressed:
// the part is inserted and the card is no longer armed, so a click in the view places nothing. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const doc = () => ({ ...newDoc('Plate', [rectSketch('F1', 'Plate outline', 'top', 120, 80, { cx: -60, cy: -40 }), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 6 }]), upAxis: 'z' });
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'library-insert',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const btn = (re) => `[...document.querySelectorAll('button')].find((b) => ${re}.test(b.textContent.trim()) && b.offsetParent)`;
    await k.settle(800);
    await k.snap('150a-start');
    if (process.env.STOP === 'a') return { id: 'library-insert', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A plate. Catalog > Libraries', 1);
    await hold(1800);
    await k.clickEl(`document.querySelector('button[aria-label="Catalog"]')`, 'left', 700);
    await k.waitUi(`!!${btn('/^Libraries$/')} || !!document.querySelector('[role=tab]')`, 'the Catalog panel');
    await k.clickEl(`[...document.querySelectorAll('button, [role=tab]')].find((b) => /^Libraries$/.test(b.textContent.trim()))`, 'left', 700);
    await k.waitUi(`!!document.querySelector('[data-testid=library-section]')`, 'the Libraries tab');
    await k.settle(800);
    await k.caption('Search the library for the hinge door', 2);
    await k.clickEl(`document.querySelector('input[placeholder^="Search all libraries"]')`, 'left', 500);
    for (const ch of 'hinge door') await k.step(() => page.send('Input.insertText', { text: ch }), 120);
    await k.settle(900);
    await k.snap('150b-libs');
    console.error('CARDS', await text(`[...document.querySelectorAll('.cat-card, [data-part]')].map((e) => e.className + ':' + e.innerText.replace(/\\s+/g, ' ')).join(' ## ')`));
    if (process.env.STOP === 'b') return { id: 'library-insert', dry: true };
    await k.caption('Click the card: the status says to click a face to place it', 3);
    await k.clickEl(`[...document.querySelectorAll('.cat-card, [data-part]')].find((e) => /Assembly: hinge door/i.test(e.textContent))`, 'left', 900);
    await k.settle(800);
    await k.glide(...P('FACE', '1000,560'), 4);
    await rec.wait(1200);
    await k.snap('150c-card');
    console.error('INSERTBTN', await text(`[...document.querySelectorAll('button')].filter((b) => b.offsetParent && /insert/i.test(b.textContent)).map((b) => b.textContent.trim()).join(' | ')`));
    console.error('STATUS', await text(`document.body.innerText.match(/[^\\n]*[Cc]lick a face[^\\n]*/)?.[0]`));
    if (process.env.STOP === 'c') return { id: 'library-insert', dry: true };
    await hold(3500);
    await k.caption('Press Insert instead', 4);
    await k.clickEl(btn('/^Insert$/'), 'left', 900);
    await k.settle(2500);
    await k.glide(...P('FACE', '1000,560'), 3);
    await noTip();
    await k.snap('150d-inserted');
    console.error('AFTERINS', await text(`document.querySelector('.status')?.textContent`));
    await k.caption('Inserted: no ghost follows the pointer', 5);
    await hold(3500);
    await k.caption('Click in the view: nothing is placed', 6);
    const [fx, fy] = P('FACE', '1000,560');
    await k.click(fx, fy, 'left', 1200);
    await k.settle(1500);
    await noTip();
    await k.snap('150e-clicked');
    console.error('AFTERCLICK', await text(`document.querySelector('.status')?.textContent`), await text(`[...document.querySelectorAll('.tree .row[data-id]')].length`));
    rec.mark('poster');
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'library-insert', dry: true };
    return rec.finish('library-insert', ctx.outDir, ctx.posterDir);
  },
};
