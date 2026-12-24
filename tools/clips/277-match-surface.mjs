// Match surface (0.8.40): a flat surface and a block with a curved top, with a gap between them. Edge mode, the open edge of the flat surface is picked, then the edge it must meet
// (the top edge of the block); Surfaces tab, Edit, Match surface moves the edge across. The continuity is then switched G0, G1, G2 with Zebra stripes on, so the
// stripes show the join go from a kink (G0) to smooth stripes that still bend (G1) to stripes that run straight on (G2). Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

// the fixed shape: a block whose top is an arc (centre (-15, -20), radius 25, from (0, 0) over to (-30, 0)), sketched in the Front plane and
// extruded 30 mm; the top edge at x = 0 runs down with a slope and a curvature. It is a solid, not a second sheet, because in kit 206b2b34 the
// editor's live preview of a part with no solid drops the surface bodies (the view goes blank while the continuity is changed).
const pt = (id, x, y) => ({ id, x, y });
// the surface to move: a flat 5 x 5 patch, gently tilted, from x = GAP to GAP + 30: a gap and an angle to the block's top
const GAP = Number(process.env.GAP ?? 8);
const moving = [0, 1, 2, 3, 4].map((i) => [0, 1, 2, 3, 4].map((j) => { const x = GAP + 7.5 * i; return [x, -2 - 0.2 * (x - GAP), 7.5 * j]; }));
export const doc = () => newDoc('Match surface', [
  { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'front' }, points: [pt('c', -15, -20), pt('a', 0, 0), pt('b', -30, 0), pt('d', -30, -8), pt('e', 0, -8)],
    entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'd' }, { id: 'e3', type: 'line', p1: 'd', p2: 'e' }, { id: 'e4', type: 'line', p1: 'e', p2: 'a' }], constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Curved block', op: 'add', sketch: 'F1', end: 'blind', depth: 30 },
  { type: 'surfacePatch', id: 'F3', name: 'Flat surface', points: moving },
  // a freeform on the patch (no edits: the same net) only so the view shows the sheets: kit 206b2b34 draws surface bodies only when the part
  // has a feature of its SURFACE_TYPES list or a freeform, and surfacePatch and matchSurface are not on it
  { type: 'freeform', id: 'F4', name: 'Control points', faces: ['F3.S.top'], edges: [] },
], { seq: 5 });

const N = (n, d) => Number(process.env[n] ?? d);
// width x height of a JPEG screencast frame (its SOF marker)
const jpegSize = (b64) => {
  const b = Buffer.from(b64, 'base64');
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return '?';
};

export default {
  id: 'match-surface',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: { selectionBar: true }, name: 'Match surface' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const k = kit(rec, ctx);
    await k.settle();
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const btn = (label) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${label}' && b.getBoundingClientRect().width > 0)`;
    const clickMod = async (x, y, modifiers) => { await k.glide(x, y, 3); await k.step(async () => { for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers }); }, 700); };
    const CARD = `[data-testid=editor-card]`;
    const LEVEL = `document.querySelector('${CARD} select')`;
    const [tx, ty] = [N('TX', 768), N('TY', 541)];   // the open edge of the flat surface (its edge nearest the gap)
    const [rx, ry] = [N('RX', 773), N('RY', 445)];   // the edge of the curved surface it must meet
    // a few screencast frames came at another size (a zoomed-in flash for one frame when a select or the ribbon changed): keep only frames of the first frame's size
    let size = null, dropped = 0;
    rec.frames.push = function (f) { const d = jpegSize(f.data); size ??= d; if (d !== size) { dropped++; return this.length; } return Array.prototype.push.call(this, f); };
    await rec.begin();
    rec.x = 1150; rec.y = 760;

    // 1. the two surfaces
    await k.caption('A curved block and a flat surface, with a gap between them', 1);
    await hold(2000);

    // 2. zebra stripes, to see the join
    await k.caption('Display, Analysis: Zebra stripes show how smoothly surfaces join', 2);
    await k.clickEl(`document.querySelector('.view-rail .display-btn')`, 'left', 600);
    await k.waitUi(`!!document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'the Display panel');
    await k.clickEl(`document.querySelector('.dm-tabs [data-tab="analysis"]')`, 'left', 600);
    await k.choose(`document.querySelector('#dm-analysis')`, '/Zebra/', 1200);
    await k.snap('m2-zebra');
    await k.clickEl(`document.querySelector('.view-rail .display-btn')`, 'left', 400);
    await k.settle(600);
    await k.snap('m2b-closed');
    await hold(1500);

    // 3. the two edges
    await k.caption('Edge mode: click the open edge of the flat surface', 3);
    await k.clickEl(`[...document.querySelectorAll('.selmodes button')].find((b) => /Edge/.test(b.textContent))`, 'left', 500);
    await clickMod(tx, ty, 0);
    await k.settle(600);
    await k.snap('m3-target');
    await hold(1500);
    await k.caption('Shift-click the edge it should meet: the top edge of the block', 4);
    await clickMod(rx, ry, 8);
    await k.settle(600);
    await k.snap('m4-reference');
    await hold(1500);

    // 4. Match surface
    await k.caption('Surfaces tab, Match: the surface moves to meet the curved top', 5);
    await k.clickEl(btn('Surfaces'), 'left', 500);
    await k.clickEl(`document.querySelector('[data-testid="cmd-add-match-surface"]')`, 'left', 600);
    await k.waitUi(`!!document.querySelector('${CARD} select')`, 'the Match surface editor');
    await k.settle(1200);
    await k.hop(1300, 900);
    await k.snap('m5-match');
    await hold(2500);

    // 5. G0, G1, G2
    await k.caption('G0: the edges touch, but the stripes break at the join (a crease)', 6);
    await k.choose(LEVEL, '/^G0/', 600);
    await k.hop(1300, 900);
    await k.snap('m6-g0');
    await hold(3200);
    await k.caption('G1: tangent, no crease, but the stripes still bend at the join', 7);
    await k.choose(LEVEL, '/^G1/', 600);
    await k.hop(1300, 900);
    await k.snap('m7-g1');
    await hold(3200);
    await k.caption('G2: same curvature, the stripes run smoothly across the join', 8);
    await k.choose(LEVEL, '/^G2/', 600);
    await k.hop(1300, 900);
    await k.snap('m8-g2');
    await hold(1500);
    rec.mark('poster');
    await hold(2000);

    // 6. confirm
    await k.caption('Confirm: Match surface is added to the feature tree', 9);
    await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 500);
    await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
    await k.settle();
    await k.hop(1300, 900);
    await noTip();
    await k.snap('m9-done');
    await hold(2000);
    console.error(`frames of another size dropped: ${dropped} (kept size ${size})`);
    if (process.env.CLIP_DRY) return { id: 'match-surface', dry: true };
    return rec.finish('match-surface', ctx.outDir, ctx.posterDir);
  },
};
