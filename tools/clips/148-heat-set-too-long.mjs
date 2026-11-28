// Heat-set insert longer than a blind hole (0.8.28): the panel refuses it in words and the deeper-hole option fixes it. Opens like 144 (0.8.27): "Fasten this hole" on a blind hole offers "Use a heat-set insert instead"; it opens the Heat-set insert panel on that hole with the nearest size,
// and Add insert seats it. Load-tolerant (see clipkit.mjs).
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { doc } from './144-heat-set-blind.mjs';

const N = (n, d) => Number(process.env[n] ?? d);
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'heat-set-too-long',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    await k.settle(800);
    await k.snap('148a-start');
    if (process.env.STOP === 'a') return { id: 'heat-set-too-long', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A plate with a blind M5 hole, to be 3D printed', 1);
    await rec.wait(2200);
    const [hx, hy] = P('HOLE', '882,538');
    await k.caption('Right-click the hole wall: Add fastener to hole', 2);
    await k.rightClick(hx, hy, 1400);
    await k.snap('148b-menu');
    await k.clickEl(k.menuItem('/^Add fastener to hole$/'), 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid="fasten-wizard"] select')`, 'the dialog');
    await rec.wait(1500);
    await k.snap('148c-dialog');
    await k.caption('A blind M5 hole, 8 mm deep: Use a heat-set insert instead', 3);
    await rec.wait(3500);
    await k.clickEl(`document.querySelector('[data-testid="fasten-insert"]')`, 'left', 300);
    await k.waitUi(`!!document.querySelector('[data-testid="insert-wizard"]')`, 'the insert panel');
    await k.settle(900);
    console.error('CB', await text(`(() => { const c = document.querySelector('[data-testid="insert-wizard"] [data-path="hole"] input'); return c.checked + ' disabled ' + c.disabled; })()`));
    console.error('ISSUE', await text(`[...document.querySelectorAll('[data-testid="insert-wizard"] *')].filter((e) => e.children.length === 0 && /longer|issue|must/i.test(e.textContent)).map((e) => e.className + ':' + e.textContent).join(' ## ')`));
    console.error('REFUSAL', await text(`document.querySelector('[data-testid="insert-wizard"]')?.innerText.match(/The [^.]*insert is longer[^.]*\\./)?.[0]`));
    console.error('APPLY', await text(`document.querySelector('[data-testid="insert-apply"]').disabled`));
    await k.snap('148d-panel');
    console.error('SUMMARY', await text(`document.querySelector('[data-testid="insert-wizard"]')?.innerText.replace(/\\s+/g, ' ')`));
    const PANEL = `document.querySelector('[data-testid="insert-wizard"]')`;
    console.error('PANEL', await text(`(${PANEL})?.innerText.replace(/\\s+/g, ' ')`));
    console.error('CB', await text(`(() => { const c = document.querySelector('[data-testid="insert-wizard"] [data-path="hole"] input'); return c.checked + ' disabled ' + c.disabled; })()`));
    console.error('ISSUE', await text(`[...document.querySelectorAll('[data-testid="insert-wizard"] *')].filter((e) => e.children.length === 0 && /longer|issue|must/i.test(e.textContent)).map((e) => e.className + ':' + e.textContent).join(' ## ')`));
    console.error('REFUSAL', await text(`document.querySelector('[data-testid="insert-wizard"]')?.innerText.match(/The [^.]*insert is longer[^.]*\\./)?.[0]`));
    console.error('APPLY', await text(`document.querySelector('[data-testid="insert-apply"]').disabled`));
    await k.snap('148d-panel');
    await k.caption('The panel opens on the M5 insert, 9.5 mm long: longer than the 8 mm hole', 4);
    await rec.wait(3000);
    await k.caption('The refusal says why, in words, and Add insert is greyed', 5);
    rec.mark('poster');
    await rec.wait(6500);
    await k.snap('148e-refused');
    await k.caption('Pick a smaller size: M3', 6);
    await k.choose(`document.querySelector('[data-testid="insert-wizard"] select')`, '/^M3$/', 900);
    await k.settle(900);
    await k.hop(1450, 330);
    console.error('ISSUE2', await text(`document.querySelector('[data-testid="insert-wizard"] .thread-fit')?.innerText`));
    console.error('APPLY2', await text(`document.querySelector('[data-testid="insert-apply"]').disabled`), await text(`document.querySelector('[data-testid="insert-wizard"] [data-path="length"] input')?.value`));
    await k.snap('148f-fixed');
    await k.caption('Now the hole is already wider than an M3 insert needs: refused again, in words', 7);
    console.error('PANEL2', await text(`(${PANEL})?.innerText.replace(/\\s+/g, ' ')`));
    await k.snap('148f-fixed');
    await rec.wait(7500);
    if (process.env.CLIP_DRY) return { id: 'heat-set-too-long', dry: true };
    return rec.finish('heat-set-too-long', ctx.outDir, ctx.posterDir);
  },
};
