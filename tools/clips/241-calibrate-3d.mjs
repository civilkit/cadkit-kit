// Image to trace in 3D (0.8.49): Calibrate works in the 3D view too, not only in a sketch: two clicks on the drawing's dimension ends, the real
// distance (80 mm), and the image is scaled about the first point; Centre puts it back on the origin. The image lies on the ground plane (Top Plane
// of a z-up part). The drawing comes from CLIP_IMAGE_FILE (a PNG made outside the repository). Positions are for 1600 x 1000 (the two
// calibration points: CA_A and CA_B).
import { readFileSync } from 'node:fs';
import { kit, PRESET, openDoc } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const FILE = process.env.CLIP_IMAGE_FILE;
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
const ref = (id) => `document.querySelector('[data-ref="${id}"]')`;
const menuItem = (re) => `[...document.querySelectorAll('.ctx-menu button, .ctx-menu [role=menuitem]')].find((b) => ${re}.test(b.textContent))`;
const PLANE = process.env.CA_PLANE || 'front';   // the tree's Top Plane (XY) of a z-up part: the ground

export default {
  id: 'calibrate-3d',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    if (!FILE) throw new Error('set CLIP_IMAGE_FILE to the line drawing (a PNG) to place');
    await ctx.openApp();
    await openDoc(ctx, { ...newDoc('Bracket', []), upAxis: 'z' }, { workspace: PRESET, name: 'Bracket' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const b64 = readFileSync(FILE).toString('base64');
    const name = FILE.split('/').pop();
    await page.eval(`(() => { const orig = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return orig.call(this); const bin = atob(${JSON.stringify(b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], ${JSON.stringify(name)}, { type: 'image/png' })); Object.defineProperty(this, 'files', { value: dt.files }); setTimeout(() => { this.onchange && this.onchange(); this.dispatchEvent(new Event('change')); }, 50); }; return 0; })()`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`(() => { const h = document.querySelector('.lc-group.closed[data-group="origin"]'); h?.click(); return 1; })()`);
    await k.settle();
    // the image, off camera: right-click the plane in the tree, Add image on this plane
    const fr = await k.rect(ref(PLANE));
    await k.rightClick(fr.x - 40, fr.y, 200);
    await k.clickEl(menuItem('/image/i'), 'left', 200);
    await k.waitUi(`!!${TID('ul-panel')}`, 'the image panel');
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1050, 560, Number(process.env.CA_ZOOM || 8));
    // a smaller start (60 mm wide), so the whole drawing is in view and Calibrate visibly grows it
    const wIn = `[...document.querySelectorAll('[data-testid="ul-panel"] input')].find((i) => i.getAttribute('aria-label') === 'Width')`;
    await page.eval(`(() => { const i = ${wIn}; i.focus(); i.select(); return 1; })()`);
    await page.send('Input.insertText', { text: process.env.CA_WIDTH || '60' });
    await page.key('Enter');
    await k.hop(1450, 860);   // off the tree, so no plane row is hovered (and lit) in the view
    await k.settle(600);
    await k.snap('241a-start');
    if (process.env.CLIP_PROBE) return { id: 'calibrate-3d', probe: true };
    const [ax, ay] = P('CA_A', '715,554');
    const [bx, by] = P('CA_B', '975,389');
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('An image to trace, on the ground plane in the 3D view', 1);
    await hold(2200);
    await k.caption('Calibrate now works in the 3D view: click two points you know the distance between', 2);
    await k.clickEl(TID('ul-calibrate'), 'left', 900);
    await k.waitUi(`!!${TID('ul-cal')}`, 'the calibrate step');
    await k.click(ax, ay, 'left', 1100);
    await k.click(bx, by, 'left', 1100);
    await k.waitUi(`!!${TID('ul-real')}`, 'the distance box');
    await k.caption('Type the real distance: 80 mm', 3);
    await k.clickEl(TID('ul-real'), 'left', 400);
    await k.typeOut('80', 450);
    await k.snap('241c-real');
    await hold(1800);
    await k.clickEl(TID('ul-cal-apply'), 'left', 900);
    await k.settle(800);
    await k.caption('Scaled to true size about the first point', 4);
    await k.snap('241d-scaled');
    rec.mark('poster');
    await hold(2400);
    await k.caption('Centre puts it back on the origin', 5);
    await k.clickEl(TID('ul-centre'), 'left', 900);
    await k.settle(600);
    await k.snap('241e-centred');
    await hold(2400);
    if (process.env.CLIP_DRY) return { id: 'calibrate-3d', dry: true };
    return rec.finish('calibrate-3d', ctx.outDir, ctx.posterDir);
  },
};
