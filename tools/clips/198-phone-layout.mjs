// The phone layout (0.8.40), on an emulated phone (430 x 900 css px, real touch events, the yellow dot is the finger): six tool categories along the bottom, each
// opening a grid of its tools; Tree and Properties in the top bar; a face tapped and Shell picked from the Modify grid: the one-line hint card at the top and big
// OK and Cancel buttons at the bottom while the command is open; the wall field takes its digits from the on-screen number pad; OK; then the Undo and Redo pad
// at the bottom left. Load-tolerant (see clipkit.mjs). Probe with STOP=a..d and CLIP_SNAPS.
import { kit } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Box', [rectSketch('F1', 'Outline', 'front', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Box', op: 'add', sketch: 'F1', end: 'blind', depth: 25 }]), upAxis: 'z' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'phone-layout',
  device: 'tablet',
  viewport: [430, 900],
  width: 860,
  async run(rec, ctx) {
    const { page } = ctx;
    const D = doc();
    const items = { 'cad.autosave.v1': JSON.stringify({ name: D.name, doc: D, savedAt: Date.now() }), 'cad.theme': '"light"' };
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); const it = ${JSON.stringify(items)}; for (const k in it) localStorage.setItem(k, it[k]); } catch {}` });
    await page.goto(ctx.base);
    await rec.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore')`, 'the restore box');
    await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Restore').click()`);
    await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '') && document.querySelectorAll('canvas').length > 0`, 'the part to load', 120000);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast,.tip{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await sleep(1500);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const touch = (type, pts) => page.touch(type, pts);
    const tap = async (x, y, hold = 700) => { await k.step(async () => { rec.x = x; rec.y = y; await page.mouse('mouseMoved', x, y).catch(() => {}); await touch('touchStart', [{ x, y }]); await sleep(80); await touch('touchEnd'); await sleep(250); }, hold); };
    const tapEl = async (expr, hold = 700) => { const r = await k.rect(expr); await tap(r.x, r.y, hold); };
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    // the caption pill sits just under the top bar, narrow enough for the phone
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{left:215px !important;bottom:auto !important;top:var(--cap-top,54px) !important;max-width:400px !important;width:max-content !important;font-size:15px !important;padding:8px 14px 8px 10px !important;border-radius:18px !important}'; document.head.appendChild(st); return 1; })()`);
    const cap = async (text, n, top = 54) => { await rec.skip(() => page.eval(`document.documentElement.style.setProperty('--cap-top', '${top}px'); 0`)); await k.caption(text, n); };
    const vis = `[...document.querySelectorAll('button, input')].filter(b=>b.getBoundingClientRect().width>0).map(b=>{const r=b.getBoundingClientRect();return (b.getAttribute('aria-label')||b.textContent.trim()||b.tagName).slice(0,22)+'@'+Math.round(r.x+r.width/2)+','+Math.round(r.y+r.height/2)+(b.dataset.act?'['+b.dataset.act+']':'')+(b.dataset.cmd?'{'+b.dataset.cmd+'}':'')+(b.dataset.key?'<'+b.dataset.key+'>':'')}).join(' | ')`;
    const dump = async (n) => { if (process.env.STOP) console.error(n, await page.eval(vis)); };
    const BTN = (label) => `[...document.querySelectorAll('button')].find((b) => b.getBoundingClientRect().width > 0 && (b.getAttribute('aria-label') === '${label}' || b.textContent.trim() === '${label}'))`;
    await page.eval(`document.querySelector('button[aria-label="Zoom to fit"]')?.click(); 0`);
    await k.settle();
    await k.snap('p0');
    await dump('P0');
    if (process.env.STOP === 'a') return { dry: true };
    if (!process.env.STOP) await rec.begin();
    rec.x = 215; rec.y = 600;

    // 1. the bottom bar: six categories, each a grid of its tools
    await cap('On a phone: six tool categories along the bottom', 1);
    await hold(2200);
    await tapEl(BTN('Create'), 600);
    await k.snap('p1-create');
    await cap('Each opens a grid of every tool in it', 2);
    rec.mark('poster');
    await hold(2200);
    await tapEl(BTN('Modify'), 600);
    await k.snap('p2-modify');
    await hold(1800);
    await tapEl(BTN('Modify'), 500);        // closes the grid again
    await dump('P2');
    // 2. tree and properties in the top bar
    await cap('Tree and Properties sit in the top bar', 3);
    await tapEl(BTN('Tree'), 600);
    await k.settle(800);
    await k.snap('p3-tree');
    await hold(2200);
    await tapEl(BTN('Tree'), 600);
    await k.settle(800);
    if (process.env.STOP === 'b') return { dry: true };

    // 3. a command: the hint card and OK / Cancel
    await cap('Tap the top face, then Modify > Shell', 4);
    const [fx, fy] = P('FACE', '200,470');
    await tap(fx, fy, 700);
    await k.settle(600);
    await k.snap('p4-face');
    await tapEl(BTN('Modify'), 600);
    await tapEl(`document.querySelector('.tool-grid [data-cmd="add-shell"]')`, 600);
    await k.waitUi(`!!document.querySelector('[data-testid="phone-edit-bar"]')`, 'the edit bar', 150000);
    await k.settle();
    await k.snap('p5-shell');
    await dump('P5');
    if (process.env.STOP === 'c') return { dry: true };
    await cap('A hint card on top, big OK and Cancel at the bottom', 5, 124);
    await hold(2600);

    // 4. the number pad
    await cap('Tap a value: the on-screen number pad types it', 6, 124);
    const FLD = `document.querySelector('.sheet [data-path="thickness"] input')`;
    await tapEl(FLD, 700);
    await k.waitUi(`!!document.querySelector('[data-testid="numpad"]')`, 'the number pad', 20000);
    await k.snap('p6-pad');
    await dump('P6');
    if (process.env.STOP === 'd') return { dry: true };
    await hold(1000);
    await tapEl(`document.querySelector('[data-testid="numpad"] [data-key="del"]')`, 400);
    await tapEl(`document.querySelector('[data-testid="numpad"] [data-key="del"]')`, 400);
    await tapEl(`document.querySelector('[data-testid="numpad"] [data-key="del"]')`, 400);
    await tapEl(`document.querySelector('[data-testid="numpad"] [data-key="3"]')`, 600);
    await k.snap('p7-typed');
    await cap('3 mm: the walls follow as you type', 7, 124);
    await hold(2200);
    await cap('OK builds it', 8, 124);
    await tapEl(`document.querySelector('[data-testid="phone-edit-bar"] [data-act="ok"]')`, 700);
    await k.waitUi(`!document.querySelector('[data-testid="phone-edit-bar"]')`, 'the editor to close', 150000);
    await k.settle();
    await k.snap('p9-built');
    await hold(2200);

    // 5. the undo pad
    await cap('Undo and Redo: the pad at the bottom left', 9);
    await hold(800);
    await tapEl(`document.querySelector('.undo-card [data-act="undo"]')`, 700);
    await k.settle();
    await k.snap('p10-undo');
    await hold(1600);
    await tapEl(`document.querySelector('.undo-card [data-act="redo"]')`, 700);
    await k.settle();
    await k.snap('p11-redo');
    await hold(2200);
    if (process.env.CLIP_DRY || process.env.STOP) return { id: 'phone-layout', dry: true };
    return rec.finish('phone-layout', ctx.outDir, ctx.posterDir);
  },
};
