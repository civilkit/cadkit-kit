// The Hole tool on a curved face puts the hole where the face was clicked (0.8.24), and a red diamond handle on the surface slides it round the face (drag); the X / Y / Z fields of the Place section follow.
// A rod (radius 10, height 40). Hole is clicked, the round side picked at a point; the diamond is dragged to another point; Add. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const circle = { type: 'sketch', id: 'F1', name: 'Rod outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'p1', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'p1', r: 10 }], constraints: [] };
export const doc = () => ({ ...newDoc('Rod', [circle, { type: 'extrude', id: 'F2', name: 'Rod', op: 'add', sketch: 'F1', end: 'blind', depth: 40 }]), upAxis: 'z' });
const CARD = `[data-testid=editor-card]`;
const N = (n, d) => Number(process.env[n] ?? d);
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;

export default {
  id: 'hole-where-clicked',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Rod' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const fields = () => text(`['atX','atY','atZ'].map((p) => document.querySelector('${CARD} label[data-path="' + p + '"] input')?.value).join(' / ')`);
    await k.settle();
    await k.snap('127a-start');
    if (process.env.STOP === 'a') return { id: 'hole-where-clicked', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A rod: radius 10 mm, height 40 mm', 1);
    await hold(2500);
    await k.caption('Hole tool: click the round side of the rod', 2);
    await k.clickEl(`document.querySelector('.slot[data-slot="hole"] .slot-btn') || ${TID('slot-hole')}`, 'left', 600);
    await k.settle(600);
    await k.click(N('PICK_X', 860), N('PICK_Y', 470), 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Hole panel', 150000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    console.error('FIELDS0', await fields());
    await k.snap('127b-placed');
    await k.caption('The hole is placed at the click, not in the middle of the face', 3);
    rec.mark('poster');
    await hold(3500);
    await k.caption('Drag the red diamond: the hole slides round the surface', 4);
    {
      const x0 = N('H_X', 991), y0 = N('H_Y', 430), x1 = N('T_X', 1160), y1 = N('T_Y', 520), n = 5;
      await k.glide(x0, y0, 3);
      await k.step(() => page.mouse('mousePressed', x0, y0), 60, false);
      for (let i = 1; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
        await k.step(async () => { await page.mouse('mouseMoved', x, y); rec.x = x; rec.y = y; await k.sleep(1200); }, 600);
      }
      await k.step(() => page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', buttons: 0, clickCount: 1 }), 300);
    }
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    console.error('FIELDS1', await fields());
    await k.snap('127c-dragged');
    await hold(2500);
    await k.caption('The X, Y, Z fields follow the hole', 5);
    await hold(2500);
    await k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 600);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    await k.snap('127d-built');
    const err = await text(`(document.querySelector('.status')?.innerText.match(/Errors\\s*(\\d+)/) || [])[1]`);
    await k.caption(`Add: the hole is built where it was placed, Errors ${err}`, 6);
    await hold(4500);
    if (process.env.CLIP_DRY) return { id: 'hole-where-clicked', dry: true };
    return rec.finish('hole-where-clicked', ctx.outDir, ctx.posterDir);
  },
};
