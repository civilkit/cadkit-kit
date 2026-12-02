// Cell grid "Fit to the area" (0.8.32): a honeycomb whose cells are sized from the plate, the rim and the counts, so no cell is cut and a solid rim stays all round.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

const sk = { type: 'sketch', id: 'F1', name: 'Plate outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: -40, y: -25 }, { id: 'p2', x: 40, y: -25 }, { id: 'p3', x: 40, y: 25 }, { id: 'p4', x: -40, y: 25 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [] };
export const doc = () => ({ ...newDoc('Plate', [sk, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 5 },
  { type: 'cellGrid', id: 'G', name: 'Cell grid', face: 'F2.C1', shape: 'hex', size: 8, web: 2.4, stagger: true, margin: 2, angle: 0, rows: 4, columns: 6, depth: 'through', keepPartial: false }]), upAxis: 'z' });

export default {
  id: 'cell-grid-fit',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    const CARD = `[data-testid=editor-card]`;
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    // type a number into a field of the editor card
    const type = async (path, value) => {
      const F = `document.querySelector('${CARD} label[data-path="${path}"] input')`;
      const f = await k.rect(F);
      await k.click(f.x, f.y, 'left', 300);
      await k.step(() => page.eval(`(() => { const i = ${F}; i.focus(); i.select(); })()`), 250);
      await k.step(() => page.send('Input.insertText', { text: String(value) }), 500);
      await k.step(() => page.key('Tab'), 350);
    };
    await rec.begin();
    rec.x = 1300; rec.y = 800;
    await k.caption('A vent grid with an uneven border: the cells do not fill the plate', 1);
    await hold(4000);
    await k.caption('Open the Cell grid and choose Fit to the area', 2);
    const row = `[...document.querySelectorAll('.tree .row')].find((e) => /cell grid/i.test(e.querySelector('.row-name')?.textContent ?? ''))`;
    const r = await k.rect(row);
    await k.glide(r.x, r.y, 3);
    await k.step(() => page.eval(`(${row}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 600);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Cell grid editor', 30000);
    await k.settle(1500);
    const sel = `document.querySelector('${CARD} label[data-path="fill"] select')`;
    await k.step(() => page.eval(`(() => { const s = ${sel}; s.value = 'fit'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`), 900);
    await rec.waitFor(`!!document.querySelector('${CARD} [data-testid="cell-grid-fit"]')`, 'the fit readout', 60000);
    await k.settle(1500);
    await k.snap('103a-fit-on');
    await k.caption('Give the plate size, a rim and the number of cells', 3);
    await type('area.width', 80);
    await type('area.height', 50);
    await type('margin', 2);
    await type('columns', 10);
    await type('rows', 5);
    await rec.waitFor(`/Cell size\\s*6\\.3/.test(document.querySelector('${CARD} [data-testid="cell-grid-fit"]')?.textContent || '')`, 'the fitted size', 120000);
    await rec.waitFor(`/50 \\(10 across/.test(document.querySelector('${CARD}')?.textContent || '')`, 'the cell count', 120000);
    await k.settle(5000);
    await k.snap('103b-fitted');
    rec.mark('poster');
    await k.glide(1450, 900, 3);
    await k.caption('The editor works out the cell size and the wall: 50 whole cells, a 2 mm rim all round', 4);
    await hold(7000);
    if (process.env.CLIP_DRY) return { id: 'cell-grid-fit', dry: true };
    return rec.finish('cell-grid-fit', ctx.outDir, ctx.posterDir);
  },
};
