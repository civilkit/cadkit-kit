// Control net curvature (0.8.45): pick a face, open Control net, drag a point of its net: the exact curvature colours follow while the point moves, and Put the points back restores the face.
// Needs a kernel with surfaceNet and netCurvature. Preview only: the part is not changed.
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const top = { kind: 'std', id: 'top' };
const ring = (id, name, plane, r) => ({ type: 'sketch', id, name, plane, points: [{ id: 'p1', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r }], constraints: [] });
export const doc = () => ({ ...newDoc('Vase', [
  ring('F1', 'Base ring', top, 22), { type: 'plane', id: 'F2', name: 'Waist plane', mode: 'offset', base: top, offset: 30 }, ring('F3', 'Waist ring', { kind: 'feature', id: 'F2' }, 12),
  { type: 'plane', id: 'F4', name: 'Top plane', mode: 'offset', base: top, offset: 60 }, ring('F5', 'Top ring', { kind: 'feature', id: 'F4' }, 18),
  { type: 'loft', id: 'F6', name: 'Vase', op: 'add', sketches: ['F1', 'F3', 'F5'] }]), upAxis: 'z' });

export default {
  id: 'net-curvature',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Vase' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await k.settle();
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A freeform surface: a vase lofted through three rings', 1);
    await hold(2500);
    await k.click(800, 520, 'left', 700);
    await k.caption('Pick its face, then search for Control net', 2);
    await k.clickEl(`[...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /^Search commands$/.test((e.textContent || '').trim()) && e.getBoundingClientRect().width > 0)`, 'left', 500);
    await k.typeOut('Control net', 90);
    await k.step(() => page.key('Enter'), 600);
    await k.waitUi(`!!document.querySelector('[data-testid=net-bar]') && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the control net');
    await k.settle(2500);
    await hold(3000);
    rec.mark('poster');
    await k.caption('Drag a point of the net: the exact curvature colours follow as it moves', 3);
    const x0 = 937, y0 = 512;
    await k.glide(x0, y0, 3);
    await k.step(() => page.mouse('mousePressed', x0, y0), 60, false);
    for (let i = 1; i <= 10; i++) await k.step(async () => { await page.mouse('mouseMoved', x0 + 6 * i, y0 - 18 * i); rec.x = x0 + 6 * i; rec.y = y0 - 18 * i; }, 450);
    await k.step(() => page.mouse('mouseReleased', x0 + 60, y0 - 180), 300);
    await k.settle(2500);
    await hold(3500);
    await k.caption('On release the colours are refined; the part itself is not changed', 4);
    await hold(3500);
    await k.clickEl(`document.querySelector('[data-testid=net-reset]')`, 'left', 600);
    await k.settle(2500);
    await hold(3000);
    if (process.env.CLIP_DRY) return { id: 'net-curvature', dry: true };
    return rec.finish('net-curvature', ctx.outDir, ctx.posterDir);
  },
};
