// Shared by the boundary and thicken clips: the sheets, opening them, and clicking a world point of the model.
import { openDoc, kit, realButtons, PRESET } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

// An arc in an upright plane, from (20, 0) to (-20, 0) of the plane with height h, extruded into a sheet.
const sheet = (n, origin, xDir, h, depth) => [
  { type: 'plane', id: 'P' + n, mode: 'frame', origin, xDir, yDir: [0, 0, 1] },
  { type: 'sketch', id: 'S' + n, plane: { kind: 'feature', id: 'P' + n }, constraints: [], points: [{ id: 'c', x: 0, y: (h * h - 400) / (2 * h) }, { id: 'a', x: 20, y: 0 }, { id: 'b', x: -20, y: 0 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] },
  { type: 'surfaceExtrude', id: 'F' + n, sketch: 'S' + n, end: 'blind', depth },
];
// An arc of a 30 mm ball at longitude `lon`, from latitude a to b, revolved `angle` degrees round the upright axis.
const D = Math.PI / 180;
const ball = (n, lon, a, b, angle) => [
  { type: 'plane', id: 'P' + n, mode: 'frame', origin: [0, 0, 0], xDir: [Math.cos(lon * D), Math.sin(lon * D), 0], yDir: [0, 0, 1] },
  { type: 'sketch', id: 'S' + n, plane: { kind: 'feature', id: 'P' + n }, constraints: [], points: [{ id: 'c', x: 0, y: 0 }, { id: 'a', x: 30 * Math.cos(a * D), y: 30 * Math.sin(a * D) }, { id: 'b', x: 30 * Math.cos(b * D), y: 30 * Math.sin(b * D) }, { id: 't', x: 0, y: 0.5 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }, { id: 'ax', type: 'line', p1: 'c', p2: 't', construction: true }] },
  { type: 'surfaceRevolve', id: 'F' + n, sketch: 'S' + n, axis: 'ax', end: 'blind', angle },
];
const part = (name, feats) => ({ ...newDoc(name, feats), upAxis: 'z', seq: 40 });
export const boundaryDoc = {
  two: () => part('Two sheets', [...sheet(1, [0, -20, 0], [1, 0, 0], 12, 15), ...sheet(2, [0, 20, 12], [-1, 0, 0], 8, 15)]),
  // four arcs meeting at (+-20, +-20, 0), each extruded outwards
  four: () => part('Four sheets', [...sheet(1, [0, -20, 0], [1, 0, 0], 12, 10), ...sheet(2, [20, 0, 0], [0, 1, 0], 7, 10), ...sheet(3, [0, 20, 0], [-1, 0, 0], 8, 10), ...sheet(4, [-20, 0, 0], [0, -1, 0], 7, 10)]),
  // a patch of a ball: the four sheets round it carry straight on, so all four sides can be tangent
  cap: () => part('Ball patch', [...ball(1, -38, -15, 15, 18), ...ball(2, -20, -33, -15, 40), ...ball(3, 20, -15, 15, 18), ...ball(4, -20, 15, 33, 40)]),
  fourEdges: [[0, -20, 12], [20, 0, 7], [0, 20, 8], [-20, 0, 7]],
  faceAt: [[0, -27, 12], [0, 27, 20]],
};
export const CARD = `[data-testid=editor-card]`;

export async function open(rec, ctx, doc, workspace = { ...PRESET, ribbon: 'full', leftCollapsed: true, toolRail: false }) {
  const { page } = ctx;
  realButtons(page);
  await ctx.openApp();
  await openDoc(ctx, doc, { name: doc.name, workspace });
  await page.eval(`document.querySelector('.start-close')?.click(); (() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); })(); 0`);
  const k = kit(rec, ctx);
  await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
  await k.settle(2000);
  return k;
}

/** A world point in client pixels, from the app's camera (perspective, 45 degrees, Z up). */
export async function screen(page, p) {
  return JSON.parse(await page.eval(`(() => { const c = window.__ckBench.camera(), r = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0].getBoundingClientRect();
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
    const f = unit(sub(c.target, c.pos)), s = unit(cross(f, [0, 0, 1])), u = cross(s, f), d = sub(${JSON.stringify(p)}, c.pos), k = c.zoom / Math.tan(Math.PI / 8) / dot(d, f);
    return JSON.stringify([r.left + r.width / 2 + dot(d, s) * k * r.height / 2, r.top + r.height / 2 - dot(d, u) * k * r.height / 2]); })()`));
}

export async function pick(k, ctx, p, shift = false) {
  const [x, y] = await screen(ctx.page, p);
  const modifiers = shift ? 8 : 0;
  await k.glide(x, y, 4);
  await k.step(async () => {
    const send = (type, button, buttons) => ctx.page.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, modifiers, clickCount: type === 'mouseMoved' ? 0 : 1 });
    await send('mouseMoved', 'none', 0);
    await send('mousePressed', 'left', 1);
    await send('mouseReleased', 'left', 0);
    await k.sleep(300);
  }, 400);
}

export async function hover(k, expr) { const r = await k.rect(expr); await k.glide(r.x, r.y, 3); }

const shown = (text) => `[...document.querySelectorAll('button, [role=tab], [role=menuitem]')].find((b) => b.textContent.trim() === '${text}' && b.getBoundingClientRect().width > 0)`;
export async function button(k, text) {
  await k.clickEl(shown('Surfaces'), 'left', 600);
  await k.clickEl(shown(text), 'left', 700);
}
export async function boundaryButton(k) {
  await button(k, 'Boundary');
  await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Boundary surface editor', 120000);
  await k.settle(1800);
}
