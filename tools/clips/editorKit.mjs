// Shared by the clips of the editor options: open a part, double-click a feature in the tree, set values in its card.
import { openDoc, kit, realButtons, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

export const CARD = `[data-testid=editor-card]`;
export const rect = (id, plane, w, h, cx, cy) => ({ type: 'sketch', id, plane: { kind: 'std', id: plane }, constraints: [], points: [{ id: 'a', x: cx, y: cy }, { id: 'b', x: cx + w, y: cy }, { id: 'c', x: cx + w, y: cy + h }, { id: 'd', x: cx, y: cy + h }], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([i, p1, p2]) => ({ id: i, type: 'line', p1, p2 })) });
export const part = (name, features) => ({ ...newDoc(name, features), upAxis: 'z', seq: 40 });
export const box = [rect('F1', 'top', 40, 40, -20, -20), { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 16 }];

export async function openFeature(rec, ctx, doc, name) {
  const { page } = ctx;
  realButtons(page);
  await ctx.openApp();
  await openDoc(ctx, doc, { name: doc.name, workspace: { ...PRESET, leftCollapsed: false } });
  await page.eval(`document.querySelector('.start-close')?.click(); (() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); })(); 0`);
  const k = kit(rec, ctx);
  await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
  await k.settle(2000);
  const row = `[...document.querySelectorAll('.tree .row[data-id]')].find((r) => r.textContent.includes('${name}'))`;
  const open = async () => {
    const [x, y] = await rec.rect(row);
    await k.glide(x, y, 4);
    await k.step(async () => {
      for (const clickCount of [1, 2]) for (const [type, buttons] of [['mousePressed', 1], ['mouseReleased', 0]]) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount });
      await k.sleep(600);
    }, 300);
    await k.waitUi(`!!document.querySelector('${CARD}')`, 'the editor', 60000);
    await k.settle(1800);
  };
  return { k, open };
}

const field = (path) => `document.querySelector('${CARD} [data-path="${path}"] input, ${CARD} input[data-path="${path}"]')`;
/** Click a number field of the card, type the value and leave it. */
export async function enter(k, ctx, path, value) {
  await k.clickEl(field(path), 'left', 200);
  await k.step(() => ctx.page.eval(`${field(path)}.select(); 0`), 120);
  await k.typeOut(value, 220);
  await k.step(() => ctx.page.key('Tab'), 300);
  await k.settle(1200);
}
export const choose = (k, path, label, hold = 900) => k.choose(`document.querySelector('${CARD} [data-path="${path}"] select')`, label, hold);
export const confirm = (k) => k.clickEl(`document.querySelector('${CARD} .fedit-confirm')`, 'left', 900);
