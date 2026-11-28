// A library assembly keeps its Motion on insert (0.8.26): the Sand3D "Louvered shutter assembly" is added from Catalog > Libraries (the articulated-objects library of the civilkit-sand3d-parts repository, a network fetch),
// inserted on a face of a plate, and the Motion tab lists its hinges as sliders: one slider moves the louvres. Needs the network. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Plate', [rectSketch('F1', 'Plate outline', 'top', 120, 80, { cx: -60, cy: -40 }), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 6 }]), upAxis: 'z' });
const LIB = 'https://raw.githubusercontent.com/civilkit/civilkit-sand3d-parts/main/libraries/sand3d-articulated/library.json';
const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'library-assembly-motion',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const btn = (re) => `[...document.querySelectorAll('button')].find((b) => ${re}.test(b.textContent.trim()) && b.offsetParent)`;
    await k.settle(800);
    await k.snap('141a-start');
    if (process.env.STOP === 'a') return { id: 'library-assembly-motion', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A plate. Catalog > Libraries: add the Sand3D articulated parts', 1);
    await hold(1800);
    await k.clickEl(`document.querySelector('button[aria-label="Catalog"]')`, 'left', 700);
    await k.waitUi(`!!${btn('/^Libraries$/')} || !!document.querySelector('[role=tab]')`, 'the Catalog panel');
    await k.snap('141b-catalog');
    await k.clickEl(`[...document.querySelectorAll('button, [role=tab]')].find((b) => /^Libraries$/.test(b.textContent.trim()))`, 'left', 700);
    await k.waitUi(`!!document.querySelector('[data-testid=library-section]')`, 'the Libraries tab');
    await k.clickEl(`document.querySelector('.lib-addbtn')`, 'left', 600);
    await k.waitUi(`!!document.querySelector('[data-testid=lib-add]')`, 'the add form');
    await k.clickEl(`document.querySelector('[data-testid=lib-add] input[type=text]')`, 'left', 400);
    await rec.skip(() => page.send('Input.insertText', { text: LIB }));
    await rec.wait(900);
    await k.clickEl(btn('/^Fetch$/'), 'left', 500);
    await k.waitUi(`!!document.querySelector('[data-testid=lib-found]')`, 'the library preview', 60000);
    await k.snap('141c-found');
    await hold(1500);
    const acc = await text(`!!document.querySelector('.lib-accept input')`);
    if (acc === 'true') await k.clickEl(`document.querySelector('.lib-accept input')`, 'left', 500);
    await k.clickEl(btn('/^Add library$/'), 'left', 700);
    await k.waitUi(`!!document.querySelector('[data-part], .cat-card')`, 'the library parts', 60000);
    await k.settle(1000);
    await k.snap('141d-parts');
    console.error('CARDS', await text(`[...document.querySelectorAll('[data-part]')].slice(0, 20).map((e) => e.dataset.part + ':' + e.innerText.replace(/\\s+/g, ' ')).join(' ## ')`));
    if (process.env.STOP === 'd') return { id: 'library-assembly-motion', dry: true };
    await k.caption('Find the Louvered shutter assembly', 2);
    await k.clickEl(`[...document.querySelectorAll('.cat-card, [data-part]')].find((e) => /Louvered shutter/i.test(e.textContent))`, 'left', 900);
    await k.settle(800);
    await k.snap('141e-card');
    await hold(1200);
    await k.caption('Click the part, then a face of the plate: it is fetched and placed there', 3);
    const [fx, fy] = P('FACE', '880,560');
    await k.click(fx, fy, 'left', 1200);
    if (await text(`!!document.querySelector('[data-testid=lib-confirm]')`) === 'true') { await k.snap('141f-licence'); await hold(1500); await k.clickEl(`document.querySelector('[data-testid=lib-confirm] button')`, 'left', 900); await k.click(fx, fy, 'left', 1200); }
    await k.settle(3000);
    await k.hop(1450, 330);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(1500);
    await noTip();
    await k.snap('141g-inserted');
    if (process.env.STOP === 'g') return { id: 'library-assembly-motion', dry: true };
    await k.caption('The shutter is in the plate, mates and all', 4);
    await hold(2500);
    await k.caption('Motion sliders: the library part kept its hinges', 5);
    await k.key('f');
    await k.waitUi(`!!document.querySelector('[role=dialog] input, .cmdk input, input[placeholder*="Search"]')`, 'the command search');
    await k.step(() => page.send('Input.insertText', { text: 'Motion sliders' }), 900);
    await k.step(() => page.key('Enter'), 300);
    await k.waitUi(`!!document.querySelector('input[type=range]')`, 'the sliders', 60000);
    await k.settle(800);
    await k.snap('141h-motion');
    console.error('SLIDERS', await text(`[...document.querySelectorAll('input[type=range]')].map((i) => i.getAttribute('aria-label')).join(' | ')`));
    // the eight louvre hinges (sliders 2 to 9) are set to the same angle, so the whole shutter opens and closes
    const setv = (v) => page.eval(`(() => { const els = [...document.querySelectorAll('input[type=range]')].slice(1); for (const el of els) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(String(v))}); el.dispatchEvent(new Event('input', { bubbles: true })); } return els.length; })()`);
    const sweep = async (from, to) => { for (let i = 0; i <= 12; i++) { await k.step(() => setv(from + ((to - from) * i) / 12), 90); } };
    await k.caption('Drag the louvre hinges (here all eight together): the slats tilt', 5);
    await sweep(0, 50);
    await k.snap('141i-moved');
    rec.mark('poster');
    await hold(3500);
    await k.caption('The sliders come with the library part: nothing to set up', 6);
    await sweep(50, 0);
    await hold(2500);
    if (process.env.CLIP_DRY) return { id: 'library-assembly-motion', dry: true };
    return rec.finish('library-assembly-motion', ctx.outDir, ctx.posterDir);
  },
};
