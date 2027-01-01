// A plate edge rounded into a drafted boss. CLIP_PART=before records the same part on the previous kernel.
import { newDoc } from '../doc_shots_defs.mjs';
import { begin } from './rel872.mjs';
const old = process.env.CLIP_PART === 'before';
const doc = newDoc('Plate and boss', [
  { type: 'sketch', id: 'F1', name: 'Plate outline', plane: { kind: 'std', id: 'top' }, points: [[0, 0], [60, 0], [60, 20], [0, 20]].map(([x, y], i) => ({ id: 'p' + i, x, y })),
    entities: [0, 1, 2, 3].map((i) => ({ id: 'e' + i, type: 'line', p1: 'p' + i, p2: 'p' + ((i + 1) % 4) })), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 8 },
  { type: 'sketch', id: 'F3', name: 'Boss outline', plane: { kind: 'std', id: 'top' }, points: [{ id: 'c', x: 60, y: 12 }], entities: [{ id: 'k', type: 'circle', c: 'c', r: 15 }], constraints: [] },
  { type: 'extrude', id: 'F4', name: 'Drafted boss', op: 'add', sketch: 'F3', end: 'blind', depth: 14, draft: 15 },
  { type: 'fillet', id: 'F9', name: 'Fillet', radius: 7, edges: [{ faces: ['F2.C1', 'F2.S.e0'], at: [23.506, 8, 0] }] },
]);
export default { id: 'boss-round', viewport: [1600, 1000], async run(rec, ctx) {
  const { k, hold, page } = await begin(rec, ctx, doc, 'Plate and boss');
  if (process.env.CUBE) { const [cx, cy] = process.env.CUBE.split(',').map(Number); for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.mouse(t, cx, cy); await k.settle(2500); }
  const [zx, zy, n] = (process.env.ZOOM ?? '985,720,-12').split(',').map(Number);
  await k.zoom(zx, zy, n); await k.settle(2500); await page.mouse('mouseMoved', 1590, 990);
  console.log('TREE', await page.eval(`document.querySelector('footer, [class*=status]')?.textContent`));
  await k.snap('1');
  await rec.begin();
  await k.caption(old ? 'Before: a 7 mm round into a drafted boss cuts a slot out of the boss' : 'Now: the round ends cleanly on the boss');
  rec.mark('poster'); await hold(4500);
  if (process.env.CLIP_DRY) return { id: 'boss-round', dry: true };
  return rec.finish('boss-round', ctx.outDir, ctx.posterDir);
} };
