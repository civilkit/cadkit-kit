// Image to trace, placed from the tree (0.8.48): right-click the Front plane, "Add image on this plane"; the panel docks like the other editors;
// the image stays on its plane in 3D and is dragged there; the tree row has an eye and its own right-click menu; in a sketch on that plane it drags too.
// The picture is a plain line drawing made outside the repository (CLIP_IMAGE_FILE). Positions are for 1600 x 1000.
import { readFileSync } from 'node:fs';
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const FILE = process.env.CLIP_IMAGE_FILE;
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
const ref = (id) => `document.querySelector('[data-ref="${id}"]')`;
const menuItem = (re) => `[...document.querySelectorAll('.ctx-menu button, .ctx-menu [role=menuitem]')].find((b) => ${re}.test(b.textContent))`;
export const doc = () => ({ ...newDoc('Bracket', [
  rectSketch('F1', 'Base', 'front', 80, 40, { cx: -40, cy: -50 }), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 6 },
]), upAxis: 'z' });

export default {
  id: 'image-on-plane',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Bracket' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    if (!FILE) throw new Error('set CLIP_IMAGE_FILE to the line drawing (a PNG) to place');
    const b64 = readFileSync(FILE).toString('base64');
    const name = FILE.split('/').pop();
    await page.eval(`(() => { const orig = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return orig.call(this); const bin = atob(${JSON.stringify(b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], ${JSON.stringify(name)}, { type: 'image/png' })); Object.defineProperty(this, 'files', { value: dt.files }); setTimeout(() => { this.onchange && this.onchange(); this.dispatchEvent(new Event('change')); }, 50); }; return 0; })()`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1000, 560, Number(process.env.IP_ZOOM || 6));
    await k.settle(600);
    await page.eval(`(() => { const h = document.querySelector('.lc-group.closed[data-group="origin"]'); h?.click(); return 1; })()`);
    await k.settle(500);
    await k.snap('234a-start');
    const fr = await k.rect(ref('front'));
    if (process.env.CLIP_PROBE) {
      await page.eval(`(() => { const e = ${ref('front')}; e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: ${fr.x + 40}, clientY: ${fr.y + fr.h / 2}, button: 2 })); return 1; })()`);
      await k.settle(500);
      await k.snap('234p-menu');
      await page.eval(`(${menuItem('/image/i')})?.click(); 0`);
      await k.settle(1500);
      await k.snap('234p-added');
      return { id: 'image-on-plane', probe: true, front: fr };
    }
    const [dx0, dy0] = P('IP_DRAG0', '1025,691');
    const [dx1, dy1] = P('IP_DRAG1', '1170,720');
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('Right-click a plane in the tree', 1);
    await hold(1200);
    await k.rightClick(fr.x - 40, fr.y);
    await hold(600);
    await k.caption('Add image on this plane', 2);
    await k.clickEl(menuItem('/image/i'), 'left', 900);
    await k.waitUi(`!!document.querySelector('[data-testid="ul-panel"]')`, 'the image panel');
    await k.settle(800);
    await k.snap('234b-added');
    await k.caption('Its panel docks like the other editors', 3);
    await hold(2200);
    await k.caption('It stays on its plane in 3D: drag it into place', 4);
    await k.drag(dx0, dy0, dx1, dy1);
    await k.settle(600);
    await k.snap('234c-dragged');
    rec.mark('poster');
    await hold(1800);
    await k.clickEl(`document.querySelector('[data-testid="ul-panel"] .fedit-close, [data-testid="ul-panel"] [aria-label="Close"]')`, 'left', 600);
    await k.settle(500);
    await k.caption('Its row in the tree: the eye hides and shows it', 5);
    const row = `document.querySelector('[data-ref^="underlay:"]')`;
    const eye = `document.querySelector('[data-ref^="underlay:"] [data-act="toggle-ref"]')`;
    await k.clickEl(eye, 'left', 1200);
    await k.snap('234d-hidden');
    await k.clickEl(eye, 'left', 1200);
    await k.caption('Right-click it to edit, hide, replace or delete', 6);
    const rr = await k.rect(row);
    await k.rightClick(rr.x - 40, rr.y, 2200);
    await k.snap('234e-rowmenu');
    await k.click(200, 860, 'left', 400);   // a click on the empty tree closes the menu
    await k.caption('In a sketch on that plane, open it and drag it there too', 7);
    const fr2 = await k.rect(ref('front'));
    await k.rightClick(fr2.x - 40, fr2.y, 500);
    await k.clickEl(menuItem('/sketch/i'), 'left', 900);
    await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch');
    await k.settle(800);
    await k.snap('234f-sketch');
    const [sx0, sy0] = P('IP_SDRAG0', '1129,768');
    const [sx1, sy1] = P('IP_SDRAG1', '1010,690');
    await k.clickEl(`[...document.querySelectorAll('.slot')].find((s) => /^\\s*Select\\s*$/.test(s.textContent))`, 'left', 500);
    await k.clickEl(row, 'left', 700);   // the image's panel open: it can be dragged
    await k.waitUi(`!!document.querySelector('[data-testid="ul-panel"]')`, 'the image panel');
    await k.drag(sx0, sy0, sx1, sy1);
    await k.settle(600);
    await k.snap('234g-sketchdrag');
    await hold(2500);
    if (process.env.CLIP_DRY) return { id: 'image-on-plane', dry: true };
    return rec.finish('image-on-plane', ctx.outDir, ctx.posterDir);
  },
};
