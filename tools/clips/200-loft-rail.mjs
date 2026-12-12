// What's new 0.8.40 clip 'loft-rail' (id kept as the demo's, see below). Release file: loft-rail.mp4/.webm = the recording sped up 1.35x and trimmed to the first 76 s (it ends before section 6, the refused corner, whose wording changed after the recording), 1440 px wide.
// Record only this one: node tools/clips/record.mjs --dir dist-local --profile <scratch dir> --only loft-rail-demo
// Env: LOFTDEMO_OUT folder for the mp4 (default <worktree>/_loftdemo), CLIP_SNAPS folder for still frames, CLIP_PROBE (no recording),
// LOFTDEMO_ONLY=1..6 (one section only, for probing). The 2026-12-10 recording came out at 122 s and was sped up 1.35x afterwards with
// ffmpeg (setpts=PTS/1.35) to about 91 s.
// Sections: 1) two sketches (a line and a tangent arc) joined into one curve; 2) a loft between a small circle and a rounded
// rectangle with the joined curve as its centre line, then the circle made larger; 3) a 3D sketch as the centre line;
// 4) Blend curve across gaps on a joined curve whose pieces do not touch; 5) a joined curve as a guide of a bottle loft;
// 6) a corner between two pieces of the centre line, refused with a plain message.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { mp4Args, webmArgs } from './encode.mjs';
import { newDoc } from '../doc_shots_defs.mjs';

// ---- the parts (the same geometry as the kernel's loft rail demos) ----
const P = (id, x, y, fixed) => (fixed ? { id, x, y, fixed: true } : { id, x, y });
const L = (id, a, b) => ({ type: 'line', id, p1: a, p2: b });
const A = (id, c, a, b) => ({ type: 'arc', id, c, p1: a, p2: b });
const sk = (id, name, plane, points, entities, constraints = []) => ({ type: 'sketch', id, name, plane, points, entities, constraints });
const std = (id) => ({ kind: 'std', id });
const feat = (id) => ({ kind: 'feature', id });
const off = (id, name, base, d) => ({ type: 'plane', id, name, mode: 'offset', base: std(base), offset: d });
const circle = (id, name, plane, x, y, r) => sk(id, name, plane, [P('c', x, y, true)], [{ type: 'circle', id: 'e1', c: 'c', r }], [{ id: 'k1', type: 'diameter', refs: ['e1'], value: 2 * r }]);
function rrect(id, name, plane, cx, cy, hx, hy, r) {
  const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy;
  const pts = [P('a1', x0 + r, y0), P('a2', x1 - r, y0), P('b1', x1, y0 + r), P('b2', x1, y1 - r), P('c1', x1 - r, y1), P('c2', x0 + r, y1), P('d1', x0, y1 - r), P('d2', x0, y0 + r),
    P('k1', x1 - r, y0 + r), P('k2', x1 - r, y1 - r), P('k3', x0 + r, y1 - r), P('k4', x0 + r, y0 + r)];
  const ents = [L('e1', 'a1', 'a2'), A('r1', 'k1', 'a2', 'b1'), L('e2', 'b1', 'b2'), A('r2', 'k2', 'b2', 'c1'), L('e3', 'c1', 'c2'), A('r3', 'k3', 'c2', 'd1'), L('e4', 'd1', 'd2'), A('r4', 'k4', 'd2', 'a1')];
  return sk(id, name, plane, pts, ents);
}
const sc = (sketch, entity) => ({ kind: 'sketchCurve', sketch, entity });
const part = (name, features) => ({ ...newDoc(name, features) });

// 1-2: a line and a tangent arc (R 50) in two sketches, joined; a 12 mm circle and a 30 x 20 rounded rectangle; no loft yet
export const docA = () => part('Duct', [
  sk('F1', 'Line', std('front'), [P('a', 0, 0), P('b', 0, 40)], [L('e1', 'a', 'b')]),
  sk('F2', 'Tangent arc', std('front'), [P('c', 50, 40), P('p', 50, 90), P('q', 0, 40)], [A('e1', 'c', 'p', 'q')]),
  { type: 'compositeCurve', id: 'F3', name: 'Rail', curves: [sc('F1', 'e1'), sc('F2', 'e1')] },
  circle('F4', 'Small circle', std('top'), 0, 0, 6),
  off('F5', 'End plane', 'right', 50),
  rrect('F6', 'Rounded rectangle', feat('F5'), 0, 90, 15, 10, 5),
]);
// 3: a 3D sketch path (up, a bend, a bend out of that plane, up)
export const docB = () => part('Space duct', [
  { type: 'sketch3d', id: 'F1', name: '3D path', points: [
    { id: 'a', x: 0, y: 0, z: 0 }, { id: 'b', x: 0, y: 30, z: 0 }, { id: 'k1', x: 25, y: 30, z: 0 }, { id: 'c', x: 25, y: 55, z: 0 },
    { id: 'k2', x: 25, y: 55, z: 25 }, { id: 'd', x: 50, y: 55, z: 25 }, { id: 'e', x: 50, y: 55, z: 60 }],
    entities: [L('l1', 'a', 'b'), A('r1', 'k1', 'b', 'c'), A('r2', 'k2', 'c', 'd'), L('l2', 'd', 'e')], constraints: [] },
  circle('F2', 'Small circle', std('top'), 0, 0, 6),
  off('F3', 'End plane', 'front', 60), rrect('F4', 'Rounded square', feat('F3'), 50, 55, 10, 10, 4),
  { type: 'loft', id: 'F5', name: 'Duct', op: 'add', sketches: ['F2', 'F4'], centreLine: { curve: 'F1' } },
]);
// 4: two lines that do not touch, joined (Blend off at first), the loft along them
export const docD = () => part('Bridged duct', [
  sk('F1', 'Line in', std('front'), [P('a', 0, 0), P('b', 0, 30)], [L('e1', 'a', 'b')]),
  sk('F2', 'Line out', std('front'), [P('a', 30, 60), P('b', 60, 60)], [L('e1', 'a', 'b')]),
  { type: 'compositeCurve', id: 'F3', name: 'Rail', curves: [sc('F1', 'e1'), sc('F2', 'e1')] },
  circle('F4', 'Circle', std('top'), 0, 0, 8),
  off('F5', 'End plane', 'right', 60), rrect('F6', 'Rounded rectangle', feat('F5'), 0, 60, 10, 6, 3),
  { type: 'loft', id: 'F7', name: 'Duct', op: 'add', sketches: ['F4', 'F6'], centreLine: { curve: 'F3' } },
]);
// 5: a bottle (30 mm circle to a 40 x 24 rounded rectangle 80 mm up); a side guide of three short lines joined with blends
const xz = std('xz');
export const docC = () => part('Bottle', [
  circle('F1', 'Base', std('front'), 0, 0, 15),
  off('F2', 'Shoulder plane', 'front', 80), rrect('F3', 'Neck', feat('F2'), 0, 0, 20, 12, 6),
  sk('F4', 'Guide foot', xz, [P('a', 15, 0), P('b', 15, 15)], [L('e1', 'a', 'b')]),
  sk('F5', 'Guide belly', xz, [P('a', 28, 42), P('b', 28, 52)], [L('e1', 'a', 'b')]),
  sk('F6', 'Guide top', xz, [P('a', 20, 72), P('b', 20, 80)], [L('e1', 'a', 'b')]),
  { type: 'compositeCurve', id: 'F7', name: 'Side guide', curves: [sc('F4', 'e1'), sc('F5', 'e1'), sc('F6', 'e1')], bridge: true },
  { type: 'loft', id: 'F8', name: 'Bottle', op: 'add', sketches: ['F1', 'F3'] },
]);
// 6: a line and a second line meeting it at a corner, joined, as the centre line
export const docE = () => part('Corner rail', [
  sk('F1', 'Line up', std('front'), [P('a', 0, 0), P('b', 0, 30)], [L('e1', 'a', 'b')]),
  sk('F2', 'Line across', std('front'), [P('a', 0, 30), P('b', 40, 30)], [L('e1', 'a', 'b')]),
  { type: 'compositeCurve', id: 'F3', name: 'Rail with a corner', curves: [sc('F1', 'e1'), sc('F2', 'e1')] },
  circle('F4', 'Circle', std('top'), 0, 0, 6),
  off('F5', 'End plane', 'right', 40), circle('F6', 'End circle', feat('F5'), 0, 30, 6),
  { type: 'loft', id: 'F7', name: 'Duct', op: 'add', sketches: ['F4', 'F6'] },
]);

const CARD = `[data-testid=editor-card]`;
const here = dirname(fileURLToPath(import.meta.url));

/** The clip's own encode: no speed-up and no 4 MB cap (this is a demo, not a What's new clip). Same frame timing as lib.mjs. */
function encodeDemo(rec, id, outDir) {
  const t0 = rec.marks.begin, t1 = rec.marks.end;
  const inSkip = (t) => rec.skips.some(([a, b]) => t >= a && t <= b);
  const fr = rec.frames.filter((f) => f.t >= t0 && f.t <= t1 && !inSkip(f.t));
  if (fr.length < 5) throw new Error(`${id}: only ${fr.length} frames were captured`);
  const dir = mkdtempSync(join(process.env.UX_TMP ?? tmpdir(), 'clip-'));
  const lost = (t) => rec.skips.filter(([a, b]) => b <= t).reduce((s, [a, b]) => s + (b - a), 0);
  const lines = [];
  fr.forEach((f, i) => { writeFileSync(join(dir, `f${i}.jpg`), Buffer.from(f.data, 'base64')); const next = fr[i + 1] ? fr[i + 1].t - lost(fr[i + 1].t) : f.t - lost(f.t) + 0.5; const dur = Math.min(Math.max(next - (f.t - lost(f.t)), 0.01), 1.5); lines.push(`file 'f${i}.jpg'`, `duration ${dur.toFixed(4)}`); });
  lines.push(`file 'f${fr.length - 1}.jpg'`);
  writeFileSync(join(dir, 'list.txt'), lines.join('\n') + '\n');
  const total = lines.filter((l) => l.startsWith('duration')).reduce((s, l) => s + +l.split(' ')[1], 0);
  mkdirSync(outDir, { recursive: true });
  const vf = `scale=${rec.width}:-2:flags=lanczos:in_range=pc:out_range=tv,setsar=1,fps=${rec.fps}`;
  const report = { id, frames: fr.length, seconds: +total.toFixed(1) };
  for (const [ext, args] of [['mp4', mp4Args(23, rec.fps)], ['webm', webmArgs(36, rec.fps)]]) {
    const f = join(outDir, `${id}.${ext}`);
    const r = spawnSync('nice', ['-n', '10', 'ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', vf, ...args, f], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`ffmpeg ${ext}: ${r.stderr}`);
    report[ext] = `${f} (${Math.round(statSync(f).size / 1024)} KB)`;
  }
  rmSync(dir, { recursive: true });
  return report;
}

export default {
  id: 'loft-rail-demo',
  viewport: [1600, 1000],
  dpr: 1,
  width: 1600,
  fps: 22,
  async run(rec, ctx) {
    const { page } = ctx;
    const probe = !!process.env.CLIP_PROBE;
    const only = process.env.LOFTDEMO_ONLY ? Number(process.env.LOFTDEMO_ONLY) : 0;
    const want = (n) => !only || only === n;
    const k = kit(rec, ctx);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const ready = `/ready/i.test(document.querySelector('.status')?.textContent || '') && !document.querySelector('.busy-overlay')`;
    const btn = (label) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${label}' && b.getBoundingClientRect().width > 0)`;
    const log = (...a) => console.error('[demo]', ...a);
    const info = (expr) => rec.skip(() => page.eval(expr));
    let begun = false;
    // open a part off the clock (a page load); the screencast is started again after the load
    const load = async (doc) => {
      await rec.skip(async () => {
        await openDoc(ctx, doc, { workspace: PRESET, name: doc.name });
        await page.eval(`document.querySelector('.start-close')?.click(); 0`);
        await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
        await k.settle();
        if (begun) await page.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 }).catch(() => {});   // it normally keeps running across the load
      });
    };
    const begin = async () => { if (!probe && !begun) { await rec.begin(); begun = true; } };
    const openEditor = async (id) => {
      await k.step(() => page.eval(`document.querySelector('.tree .row[data-id=${id}]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 600);
      await k.waitUi(`!!document.querySelector('${CARD}')`, 'the editor of ' + id);
      await k.settle(1200);
    };
    const confirm = async () => {
      await k.clickEl(`document.querySelector('[data-testid="feature-ok"]')`, 'left', 500);
      await k.waitUi(`!document.querySelector('${CARD}')`, 'the editor to close', 120000);
      await k.settle(1500);
    };
    const errors = () => info(`JSON.stringify({ status: document.querySelector('.status')?.textContent, alerts: document.querySelector('.st-alerts')?.innerText, rows: [...document.querySelectorAll('.tree .row[data-id]')].map((r) => r.dataset.id + ':' + r.className + ':' + (r.querySelector('.row-name')?.textContent || '')) , notes: [...document.querySelectorAll('${CARD} .fedit-note, ${CARD} [role=alert]')].map((e) => e.innerText) })`);
    // Home view, turned about the vertical by the turntable for `turn` ms (12 s a turn) so a front-plane rail faces the camera more, then fitted
    const home = async (turn = 0) => { await rec.skip(async () => { await page.eval(`document.querySelector('button[aria-label="Home view"]')?.click(); 0`); await k.sleep(900); if (turn && TURNSEQ.length) { for (const b of TURNSEQ) { await page.eval(`document.querySelector('button[aria-label="${b}"]').click(); 0`); await k.sleep(700); } } else if (turn) { await page.eval(`window.__ckTurntable.start(12, ${turn < 0}); 0`); await k.sleep(Math.abs(turn)); await page.eval(`window.__ckTurntable.stop(); 0`); await k.sleep(300); } await page.eval(`document.querySelector('button[aria-label="Zoom to fit"]')?.click(); 0`); }); await k.settle(1200); };
    const TURN = Number(process.env.TURN ?? -1000);
    const TURNSEQ = (process.env.TURNSEQ ?? '').split(',').filter(Boolean);
    await ctx.openApp();

    // ---- 1 and 2 ----
    if (want(1) || want(2)) {
      await load(docA());
      await home(TURN);
      await k.zoom(Number(process.env.ZX ?? 960), Number(process.env.ZY ?? 300), Number(process.env.ZN ?? 12));
      await begin();
      rec.x = 1100; rec.y = 700;
      await k.caption('Two sketches: a straight line, and an arc tangent to its end', 1);
      await k.snap('s1a');
      await hold(3000);
      await k.caption('A composite curve joins them into one curve: the line, then the arc', 2);
      await openEditor('F3');
      await k.hop(1100, 700);
      await k.snap('s1b');
      log('s1b', await errors());
      await hold(3500);
      await k.step(() => page.eval(`document.querySelector('[data-testid="feature-cancel"]')?.click() ?? document.querySelector('${CARD} .fedit-cancel')?.click(); 0`), 300);
      await k.key('Escape');
      await k.settle(800);
      if (process.env.STOP === '1') return { id: 'loft-rail-demo', dry: true };
      // a loft from the Features tab
      await k.caption('Loft from the small circle to the rounded rectangle', 3);
      await k.clickEl(btn('Features'), 'left', 400);
      await k.clickEl(btn('Loft'), 'left', 600);
      await k.waitUi(`!!document.querySelector('${CARD}')`, 'the Loft editor');
      await k.settle(1500);
      await k.snap('s2a');
      log('s2a', await errors(), await info(`[...document.querySelectorAll('${CARD} select')].map((s) => s.dataset.path + '=' + s.value + ' [' + [...s.options].map((o) => o.value + ':' + o.textContent).join(', ') + ']').join(' || ')`));
      await hold(2500);
      if (process.env.STOP === '2a') return { id: 'loft-rail-demo', dry: true };
      await k.caption('Centre line: pick the composite curve. The tube follows the rail', 4);
      await k.choose(`document.querySelector('${CARD} select[data-path="centreLine"]')`, /Rail/, 600);
      await k.waitUi(ready, 'the preview'); await k.settle(1500);
      await k.snap('s2b');
      log('s2b', await errors());
      await hold(3500);
      await confirm();
      await home(TURN);
      await k.snap('s2c');
      log('s2c', await errors());
      await hold(2500);
      // the circle made larger: its sketch dimension, typed
      await k.caption('Make the circle larger: the loft follows the new size', 5);
      await k.step(() => page.eval(`document.querySelector('.tree .row[data-id="F4"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 400);
      await k.waitUi(`!!document.querySelector('[data-action="sketch-ok"]') && document.querySelectorAll('.annot.dimension').length >= 1`, 'the circle sketch', 150000);
      await k.settle();
      const CHIP = `[...document.querySelectorAll('.annot.dimension')].find((e) => /12/.test(e.textContent))`;
      const r = await k.rect(CHIP);
      await k.glide(r.x, r.y, 4);
      await k.step(() => page.eval(`(${CHIP}).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 0`), 500);
      await k.waitUi(`!!document.querySelector('.dimedit input')`, 'the value box', 60000);
      await k.step(() => page.eval(`(() => { const i = document.querySelector('.dimedit input'); i.focus(); i.select(); })()`), 300);
      await k.typeOut('22', 300);
      await k.step(() => page.key('Enter'), 400);
      await k.settle(1000);
      await k.snap('s2d');
      await hold(1200);
      await k.clickEl(`document.querySelector('[data-action="sketch-ok"]')`, 'left', 400);
      await k.waitUi(`!document.querySelector('[data-action="sketch-ok"]')`, 'the sketch to close');
      await k.settle(1500);
      await home(TURN);
      await k.hop(1300, 820);
      await noTip();
      await k.snap('s2e');
      log('s2e', await errors());
      await hold(3500);
    }
    // ---- 3 ----
    if (want(3)) {
      await load(docB());
      await home();
      await begin();
      await k.caption('A 3D sketch as the centre line: the duct turns out of one plane into another', 6);
      await k.snap('s3a');
      log('s3a', await errors());
      await hold(2500);
      await openEditor('F5');
      await k.hop(1100, 700);
      await k.snap('s3b');
      await hold(2500);
      await k.step(() => page.eval(`document.querySelector('[data-testid="feature-cancel"]')?.click(); 0`), 300);
      await k.key('Escape');
      await k.settle(800);
      // one turn of the view (the app's own turntable, 9 s a turn)
      await rec.skip(() => page.eval(`window.__ckTurntable.start(9); 0`));
      await hold(9000);
      await k.waitUi(`!window.__ckTurntable.running()`, 'the turn to end', 20000);
      await k.snap('s3c');
    }
    // ---- 4 ----
    if (want(4)) {
      await load(docD());
      await home(TURN);
      await k.zoom(Number(process.env.ZX ?? 960), Number(process.env.ZY ?? 300), Number(process.env.ZN ?? 12));
      await begin();
      await k.caption('Two lines that do not touch: the joined curve is refused, so the loft cannot follow it', 7);
      await k.snap('s4a');
      log('s4a', await errors());
      await hold(3000);
      await openEditor('F3');
      await k.caption('Tick Blend curve across gaps: a smooth blend fills the gap', 8);
      await k.clickEl(`document.querySelector('${CARD} [data-path="bridge"] input')`, 'left', 400);
      await k.waitUi(ready, 'the preview'); await k.settle(1500);
      await k.snap('s4b');
      log('s4b', await errors());
      await hold(2500);
      await confirm();
      await home(TURN);
      await k.caption('The loft now runs along the blended rail', 9);
      await k.snap('s4c');
      log('s4c', await errors());
      await hold(3500);
    }
    // ---- 5 ----
    if (want(5)) {
      await load(docC());
      await home();
      await begin();
      await k.caption('A bottle: a plain loft from a circle to a rounded rectangle', 10);
      await k.snap('s5a');
      await hold(2500);
      await openEditor('F8');
      await k.caption('Add a guide: the joined side curve shapes one side', 11);
      await k.clickEl(`document.querySelector('${CARD} [data-path="guides"] [data-act="add"]')`, 'left', 400);
      await k.settle(800);
      await k.choose(`document.querySelector('${CARD} select[data-path="guides.0"]')`, /Side guide/, 600);
      await k.waitUi(ready, 'the preview'); await k.settle(1500);
      await k.snap('s5b');
      log('s5b', await errors());
      await hold(3000);
      await confirm();
      await home();
      await k.snap('s5c');
      log('s5c', await errors());
      await hold(3000);
    }
    // ---- 6 ----
    if (want(6)) {
      await load(docE());
      await home();
      await begin();
      await k.caption('A centre line with a sharp corner between its two pieces', 12);
      await k.snap('s6a');
      log('s6a', await errors());
      await hold(2500);
      await openEditor('F7');
      await k.caption('Pick it as the centre line: the loft is refused', 13);
      await k.choose(`document.querySelector('${CARD} select[data-path="centreLine"]')`, /Rail with a corner/, 600);
      await k.settle(1500);
      await k.snap('s6b');
      log('s6b', await errors(), await info(`!!document.querySelector('[data-testid=problem-badge]')`));
      await hold(2500);
      await k.caption('The problem says why, and what to do about it', 14);
      await k.clickEl(`document.querySelector('[data-testid=problem-badge]')`, 'left', 600);
      await k.settle(1000);
      await k.snap('s6c');
      log('s6c', await info(`document.body.innerText.match(/.{0,200}(corner|tangent).{0,300}/gi)?.join(' ## ')`));
      await hold(4500);
    }
    if (probe || process.env.CLIP_DRY) return { id: 'loft-rail-demo', dry: true };
    rec.mark('end'); await rec.paint(); await page.send('Page.stopScreencast'); rec.live = false;
    return encodeDemo(rec, 'loft-rail-demo', resolve(process.env.LOFTDEMO_OUT || join(here, '../../_loftdemo')));
  },
};
