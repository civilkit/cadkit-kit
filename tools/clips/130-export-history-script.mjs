// Export history as script (0.8.24): a 5-feature bracket (sketch, extrude, hole centres, hole, rim fillet). Export > "Export history as script" writes the history as a script file (kept by the clip, the
// browser's download cannot be seen); a new part is opened, the file is opened in the Script tab and run: the same feature tree appears. Load-tolerant (see clipkit.mjs).
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const OUT = resolve(process.env.UX_TMP ?? tmpdir(), 'clip-history-script');
const rim = (a, x, y) => ({ faces: ['F2.C1', 'F2.S.' + a], at: [x, y, 12] });
export const doc = () => ({ ...newDoc('Bracket', [
  rectSketch('F1', 'Plate outline', 'front', 60, 40, { cx: -30, cy: -20 }),
  { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 12 },
  { type: 'sketch', id: 'F3', name: 'Hole centres', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'h1', x: -15, y: 0 }, { id: 'h2', x: 15, y: 0 }], entities: [{ id: 'e1', type: 'point', p: 'h1' }, { id: 'e2', type: 'point', p: 'h2' }], constraints: [] },
  { type: 'hole', id: 'F4', name: 'Mounting holes', sketch: 'F3', kind: 'simple', standard: 'iso', size: 'M5', fit: 'normal', end: 'through' },
  { type: 'fillet', id: 'F6', name: 'Rim fillet', radius: 3, edges: [rim('e1', 0, -20), rim('e2', 30, 0), rim('e3', 0, 20), rim('e4', -30, 0)] },
]), upAxis: 'z' });

export default {
  id: 'export-history-script',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Bracket' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { if (b && /javascript|text/.test(b.type)) window.__script = b; return o(b); }; return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const text = (expr) => rec.skip(() => page.eval(`String((${expr}) ?? '')`));
    const tree = () => text(`[...document.querySelectorAll('.tree .row[data-id]')].map((r) => r.querySelector('.row-name')?.textContent.trim()).join(' | ')`);
    await k.settle();
    const tree1 = await tree();
    console.error('TREE1', tree1);
    await k.snap('130a-start');
    if (process.env.STOP === 'a') return { id: 'export-history-script', dry: true };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A bracket with five features in its history', 1);
    await hold(3500);
    await k.caption('Export > Export history as script', 2);
    await k.clickEl(`document.querySelector('[aria-label="Export"]')`, 'left', 900);
    await k.waitUi(`!!document.querySelector('.export-pop')`, 'the export menu');
    await k.snap('130b-menu');
    rec.mark('poster');
    await hold(3500);
    await k.clickEl(`[...document.querySelectorAll('.export-row')].find((b) => /history as script/i.test(b.textContent))`, 'left', 700);
    await k.waitUi(`!!window.__script`, 'the exported file', 60000);
    const code = await rec.skip(() => page.eval(`window.__script.text()`));
    mkdirSync(OUT, { recursive: true });
    const file = resolve(OUT, 'bracket.script.js');
    writeFileSync(file, code);
    console.error('SCRIPT', code.length, 'chars');
    await hold(2000);
    // a new part, the Script tab, the file opened and run
    await k.caption('A new part: open the script in the Script tab and run it', 3);
    await k.step(() => page.eval(`(() => { const b = [...document.querySelectorAll('button, [role=tab]')].find((e) => e.textContent.trim() === '+' || /^(New part|New tab)$/i.test(e.getAttribute('aria-label') || '')); b?.click(); return !!b; })()`), 600, false);
    await k.settle();
    await k.waitUi(`/ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the new part');
    await k.clickEl(`document.querySelector('[data-testid="left-tab-Script"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('.script-panel textarea')`, 'the script panel');
    await rec.skip(async () => {
      const root = (await page.send('DOM.getDocument', {})).root.nodeId;
      const { nodeId } = await page.send('DOM.querySelector', { nodeId: root, selector: '.script-panel input[type=file]' });
      await page.send('DOM.setFileInputFiles', { files: [file], nodeId });
    });
    await k.settle(1000);
    await k.snap('130c-script');
    await k.caption('The history is a script: every feature keeps its id', 4);
    await hold(6000);
    await k.caption('Run it', 5);
    await k.clickEl(`[...document.querySelectorAll('.script-panel button')].find((b) => b.textContent.trim() === 'Run')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('[data-testid=script-ok]')`, 'the run to finish', 180000);
    await k.settle();
    await k.hop(1400, 900);
    await noTip();
    await k.step(() => page.eval(`document.querySelector('[data-testid="left-tab-Features"]')?.click(); 0`), 600, false);
    await k.settle();
    const tree2 = await tree();
    console.error('TREE2', tree2, 'SAME', tree1 === tree2);
    await k.snap('130d-built');
    await k.caption('Run: the same five features, the same tree', 6);
    await hold(5000);
    if (process.env.CLIP_DRY) return { id: 'export-history-script', dry: true };
    return rec.finish('export-history-script', ctx.outDir, ctx.posterDir);
  },
};
