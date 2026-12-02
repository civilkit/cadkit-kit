// Knurl on a cone standing on the vertical (Z) axis of a Z-up part (0.8.31; the first take lay on its Y axis): a plain frustum, the Knurl wizard reads the tapered face (radius at each end), a diamond knurl wraps the taper, then the same band is reopened as a pyramid.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const sk = { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'top' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: 16, y: 0 }, { id: 'b', x: 8, y: -26 }, { id: 'c', x: 0, y: -26 }, { id: 'up', x: 0, y: -32 }],
  entities: [['e1', 'O', 'a'], ['e2', 'a', 'b'], ['e3', 'b', 'c'], ['e4', 'c', 'O'], ['e5', 'O', 'up']].map(([i, p, q]) => ({ id: i, type: 'line', p1: p, p2: q })), constraints: [] };
export const doc = () => ({ ...newDoc('Taper', [sk, { type: 'revolve', id: 'F2', name: 'Taper', op: 'add', sketch: 'F1', axis: 'e5', angle: 360, end: 'blind' }]), upAxis: 'z' });
const FACE = [Number(process.env.KC_X || 940), Number(process.env.KC_Y || 584)];

export default {
  id: 'knurl-cone-z',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Taper' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A plain cone: 32 mm across the base, 16 mm at the top', 1);
    await k.snap('99a-cone');
    await hold(3500);
    await k.caption('Knurl: pick the tapered face', 2);
    await k.click(FACE[0], FACE[1], 'left', 700);
    await k.step(() => page.eval(`[...document.querySelectorAll('button, [role=button], input')].find((e) => /search commands/i.test((e.getAttribute('aria-label') || '') + (e.placeholder || '') + e.textContent))?.click(); 0`), 500);
    await k.waitUi(`!!document.querySelector('input[type=search], .palette input, [role=dialog] input')`, 'the command search');
    await k.typeOut('knurl', 120);
    await rec.wait(700);
    await k.snap('99x-search');
    await rec.key('Enter');
    await k.waitUi(`!!document.querySelector('[data-testid="knurl-wizard"]')`, 'the Knurl wizard', 30000);
    await k.waitUi(`!!document.querySelector('[data-testid="knurl-target"]')`, 'the cone to be read', 30000);
    await k.settle(1500);
    await k.snap('99b-picked');
    rec.mark('poster');
    await k.caption('The wizard reads the cone: radius at each end', 3);
    await hold(4500);
    await k.caption('Diamond knurl wraps the taper', 4);
    await k.clickEl(`document.querySelector('[data-testid="knurl-apply"]')`, 'left', 400);
    await k.waitUi(`!document.querySelector('[data-testid="knurl-wizard"]')`, 'the wizard to close', 120000);
    await k.settle(1500);
    await k.snap('99c-diamond');
    await hold(5000);
    await k.caption('Reopen the band and switch it to pyramid', 5);
    const row = `[...document.querySelectorAll('.tree .row')].find((e) => /knurl/i.test(e.querySelector('.row-name')?.textContent ?? ''))`;
    const r = await k.rect(row);
    await k.glide(r.x, r.y, 3);
    await k.step(() => page.eval(`(${row}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 600);
    await k.waitUi(`!!document.querySelector('[data-testid="knurl-wizard"]')`, 'the wizard to reopen', 30000);
    await k.settle(800);
    await k.choose(`document.querySelector('.fedit-fld[data-path="pattern"] select')`, /pyramid/i, 1200);
    await k.settle(2500);
    await k.snap('99d-pyramid');
    await hold(3000);
    await k.clickEl(`document.querySelector('[data-testid="knurl-apply"]')`, 'left', 400);
    await k.waitUi(`!document.querySelector('[data-testid="knurl-wizard"]')`, 'the wizard to close', 120000);
    await k.settle(1500);
    await k.glide(1300, 800, 4);
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'knurl-cone-z', dry: true };
    return rec.finish('knurl-cone-z', ctx.outDir, ctx.posterDir);
  },
};
