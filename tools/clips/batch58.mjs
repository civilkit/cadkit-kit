// Parts and setup shared by the 0.8.58 clips (260 and up): a plate with a round, and a plate with a pin pressed into it.
import { openDoc, kit, realButtons, PRESET } from './clipkit.mjs';

const rect = (id, x, y, w, h) => ({ type: 'sketch', id, plane: { kind: 'std', id: 'top' },
  points: [{ id: 'a', x, y }, { id: 'b', x: x + w, y }, { id: 'c', x: x + w, y: y + h }, { id: 'd', x, y: y + h }],
  entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] });
const part = (name, features, more = {}) => ({ format: 'ck-part', version: 1, name, seq: features.length + 1, rollback: null, counters: {}, material: 'aluminium', upAxis: 'z', features, ...more });
const plate = () => [rect('F1', 0, 0, 60, 30), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }];

export const docs = {
  rounded: () => part('Cover plate', [...plate(), { type: 'fillet', id: 'F3', name: 'Top edges', radius: 4, edges: [{ faces: ['F2.C1', 'F2.S.e1'], at: [30, 0, 10] }, { faces: ['F2.C1', 'F2.S.e3'], at: [30, 30, 10] }] }]),
  block: () => part('Cutter', [rect('F1', 10, 0, 12, 24), { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 8 }]),
  pressFit: () => part('Press fit', [...plate(),
    { type: 'sketch', id: 'F3', plane: { kind: 'std', id: 'top' }, points: [{ id: 'c', x: 15, y: 15 }], entities: [{ type: 'circle', id: 'e1', c: 'c', r: 6 }], constraints: [] },
    { type: 'extrude', id: 'F4', name: 'Pin', op: 'newBody', body: 'Pin', sketch: 'F3', end: 'blind', depth: 22 },
    { type: 'sketch', id: 'F5', plane: { kind: 'std', id: 'top' }, points: [{ id: 'c', x: 45, y: 15 }], entities: [{ type: 'circle', id: 'e1', c: 'c', r: 5 }], constraints: [] },
    { type: 'extrude', id: 'F6', name: 'Post', op: 'newBody', body: 'Post', sketch: 'F5', end: 'blind', depth: 16 }]),
  spare: () => part('Bracket', [rect('F1', 0, 0, 60, 30), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: '=thick' }],
    { variables: [{ name: 'thick', expr: '10', unit: 'mm' }, { name: 'old_width', expr: '80', unit: 'mm' }, { name: 'gap', expr: '2', unit: 'mm' }, { name: 'gap2', expr: 'gap*2', unit: 'mm' }] }),
};

/** Open a part with the full ribbon, fitted, and hand back the step helpers. */
export async function start(rec, ctx, doc, ws = {}) {
  realButtons(ctx.page);
  await openDoc(ctx, doc, { workspace: { ...PRESET, ribbon: 'full', toolRail: false, ...ws } });
  const k = kit(rec, ctx);
  await ctx.page.eval(`document.querySelector('.start-close')?.click(); 0`);
  await k.settle(1000);
  await ctx.page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
  await k.settle(1500);
  return k;
}
export const button = (text) => `[...document.querySelectorAll('button, [role=tab], summary')].find((b) => (b.textContent.trim() === ${JSON.stringify(text)} || b.getAttribute('aria-label') === ${JSON.stringify(text)}) && b.getBoundingClientRect().width > 0)`;
