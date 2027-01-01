// Domes on a rectangular face: automatic, elliptical, smooth and dished.
import { newDoc } from '../doc_shots_defs.mjs';
import { begin } from './rel872.mjs';
const sk = { type: 'sketch', id: 'F1', name: 'Rectangle', plane: { kind: 'std', id: 'top' },
  points: [[-25, -15], [25, -15], [25, 15], [-25, 15]].map(([x, y], i) => ({ id: 'p' + i, x, y })),
  entities: [0, 1, 2, 3].map((i) => ({ id: 'e' + i, type: 'line', p1: 'p' + i, p2: 'p' + ((i + 1) % 4) })), constraints: [] };
const doc = newDoc('Dome', [sk, { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 12 }, { type: 'dome', id: 'F3', name: 'Dome', face: 'F2.C1', height: 8 }]);
export default { id: 'dome-shapes', viewport: [1600, 1000], async run(rec, ctx) {
  const { k, hold, edit, card, page } = await begin(rec, ctx, doc, 'Dome');
  await edit('F3');
  await k.zoom(900, 560, 6); await k.settle(2000);
  console.log('CARD', await card());
  console.log('OPTS', await page.eval(`JSON.stringify([...document.querySelectorAll('[data-testid=editor-card] select')].map((s) => [s.closest('[data-path]')?.dataset.path, [...s.options].map((o) => o.value + ':' + o.text)]))`));
  await k.snap('1-auto');
  const shape = async (label) => { await k.step(() => page.eval(`(() => { const s = document.querySelector('[data-testid=editor-card] select'); const o = [...s.options].find((o) => o.text === '${label}'); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`), 300); await k.settle(3000); };
  await rec.begin(); rec.x = 1300; rec.y = 700;
  await k.caption('A dome on a rectangular face', 1); await hold(2800); rec.mark('poster');
  await k.caption('Shape: Smooth, tangent to the sides', 2); await shape('Smooth'); await hold(2500); await k.snap('3-smooth');
  console.log('CARD', await card());
  const flip = `document.querySelector('[data-testid=editor-card] [data-path="flip"] input')`;
  await k.caption('Or reverse it into a dish', 3); await k.clickEl(flip, 'left', 500); await k.settle(3000); await hold(3000); await k.snap('4-dish');
  await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 700); await k.settle(2500); await hold(2000); await k.snap('5-done');
  if (process.env.CLIP_DRY) return { id: 'dome-shapes', dry: true };
  return rec.finish('dome-shapes', ctx.outDir, ctx.posterDir);
} };
