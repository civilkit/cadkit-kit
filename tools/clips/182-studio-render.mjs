// Studio render, the optional look for the 3D view (off by default): a turned goblet in the normal dark view, then View > Background > Studio render (a light backdrop, a contact shadow, smoothed shading on curved faces, AO once the view is still), a short turn, and the edge lines brought back with Studio: faint edges.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

// a goblet profile on the Top plane, turned about the vertical axis (x = 0)
const P = [['O', 0, 0], ['a', 14, 0], ['b', 14, -3], ['c', 3, -5], ['d', 3, -24], ['e', 22, -34], ['f', 24, -52], ['g', 0, -52], ['up', 0, -60]];
const sk = { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'top' }, points: P.map(([id, x, y], i) => ({ id, x, y, ...(i === 0 ? { fixed: true } : {}) })),
  entities: [['e1', 'O', 'a'], ['e2', 'a', 'b'], ['e3', 'b', 'c'], ['e4', 'c', 'd'], ['e5', 'd', 'e'], ['e6', 'e', 'f'], ['e7', 'f', 'g'], ['e8', 'g', 'O'], ['e9', 'O', 'up']].map(([i, p, q]) => ({ id: i, type: 'line', p1: p, p2: q })), constraints: [] };
export const doc = () => ({ ...newDoc('Goblet', [sk, { type: 'revolve', id: 'F2', name: 'Goblet', op: 'add', sketch: 'F1', axis: 'e9', angle: 360, end: 'blind' }]), upAxis: 'z' });
const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
const menuItem = (re) => `[...document.querySelectorAll('[role=menuitem],[role=menuitemcheckbox]')].find((b) => ${re}.test(b.textContent))`;
const openBackground = `document.querySelector('.slot-more[aria-label*="Gradient"], .slot-more[aria-label*="Studio render"], .slot-more[aria-label*="Theme"], .slot-more[aria-label*="Light"], .slot-more[aria-label*="Dark"]')`;

export default {
  id: 'studio-render',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Goblet' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('The normal 3D view: edge lines, a flat-shaded look on curves', 1);
    await hold(3500);
    await k.caption('View > Background > Studio render: an optional look, off until you choose it', 2);
    await k.clickEl(`[...document.querySelectorAll('[role=tab]')].find((b) => b.textContent.trim() === 'View')`, 'left', 700);
    await k.clickEl(openBackground, 'left', 800);
    await k.clickEl(menuItem('/Studio render/'), 'left', 700);
    await k.waitUi(ready, 'the studio look'); await k.settle(2500);
    await k.click(1400, 700, 'left', 400);
    await hold(3000);
    await k.caption('A light backdrop, a soft shadow under the part, smoothed curves, AO when the view is still', 3);
    await hold(3500);
    await k.caption('Turn it: the plain look while moving, the refined one once it stops', 4);
    await k.drag(900, 640, 1010, 600, 10);
    await k.settle(2500);
    await hold(2500);
    await k.caption('Studio: faint edges brings the edge lines back, lightly', 5);
    await k.clickEl(openBackground, 'left', 800);
    await k.clickEl(menuItem('/faint edges/'), 'left', 700);
    await k.settle(2500);
    await k.click(1400, 700, 'left', 400);
    rec.mark('poster');
    await hold(4500);
    await k.caption('A display setting kept on this device: the part, drawings and exports are unchanged', 6);
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'studio-render', dry: true };
    return rec.finish('studio-render', ctx.outDir, ctx.posterDir);
  },
};
