// Cell grid at a plate edge (0.8.31): a grid wider than the plate is refused with a plain note; ticking "Keep cells cut by the face edge" trims the edge cells instead.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const sk = { type: 'sketch', id: 'F1', name: 'Plate outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: -30, y: -20 }, { id: 'p2', x: 30, y: -20 }, { id: 'p3', x: 30, y: 20 }, { id: 'p4', x: -30, y: 20 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] };
export const doc = () => ({ ...newDoc('Plate', [sk, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 5 },
  { type: 'cellGrid', id: 'G', name: 'Cell grid', face: 'F2.C1', shape: 'hex', size: 8, web: 2, stagger: true, margin: 3, angle: 0, area: { width: 40, height: 24, offset: [0, 0] }, depth: 'through', keepPartial: false }]), upAxis: 'z' });

export default {
  id: 'cell-grid-keep-partial',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    for (let i = 0; i < Number(process.env.CG_TURN || 1); i++) { await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /turn view (left|right)/i.test(x.getAttribute('aria-label') || '')); b?.click(); return 1; })()`); await new Promise((r) => setTimeout(r, 900)); }
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    const CARD = `[data-testid=editor-card]`;
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A honeycomb of vents inside a plate', 1);
    await hold(3500);
    await k.caption('Open the Cell grid and make the area wider than the plate', 2);
    const row = `[...document.querySelectorAll('.tree .row')].find((e) => /cell grid/i.test(e.querySelector('.row-name')?.textContent ?? ''))`;
    const r = await k.rect(row);
    await k.glide(r.x, r.y, 3);
    await k.step(() => page.eval(`(${row}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Cell grid editor', 30000);
    await k.settle(1500);
    const F = `document.querySelector('${CARD} label[data-path="area.width"] input')`;
    const f = await k.rect(F);
    await k.click(f.x, f.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '70' }), 500);
    await k.step(() => page.key('Tab'), 250);
    await rec.waitFor(`/does not build/.test(document.querySelector('${CARD}')?.textContent || '')`, 'the refusal note', 120000);
    await k.settle(1200);
    await k.snap('102a-refused');
    rec.mark('poster');
    await k.caption('Off: a grid that crosses the plate edge does not build, and the note says so', 3);
    await hold(5500);
    await k.caption('Tick "Keep cells cut by the face edge"', 4);
    const K = `document.querySelector('${CARD} label[data-path="keepPartial"] input')`;
    const kr = await k.rect(K);
    await k.click(kr.x, kr.y, 'left', 600);
    await rec.waitFor(`/trimmed|cells cut|partial/i.test(document.querySelector('${CARD}')?.textContent || '') && !/does not build/.test(document.querySelector('${CARD}')?.textContent || '')`, 'the trimmed grid', 120000);
    await k.settle(2500);
    await k.snap('102b-trimmed');
    await k.caption('On: the edge cells are trimmed to the plate and the grid builds', 5);
    await hold(7000);
    if (process.env.CLIP_DRY) return { id: 'cell-grid-keep-partial', dry: true };
    return rec.finish('cell-grid-keep-partial', ctx.outDir, ctx.posterDir);
  },
};
