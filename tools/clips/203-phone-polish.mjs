// Phone polish (0.8.41), on an emulated phone (430 x 900 css px, real touch events, the yellow dot is the finger): the Start card's plane buttons stay on one line (Front, Top, Right); the Layers
// flyout is a column of labelled buttons beside the rail instead of a row over the pill and rail; the command hint card stays clear of the view cube. Load-tolerant (see clipkit.mjs).
import { kit } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Box', [rectSketch('F1', 'Outline', 'front', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Box', op: 'add', sketch: 'F1', end: 'blind', depth: 25 }]), upAxis: 'z' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);

export default {
  id: 'phone-polish',
  device: 'tablet',
  viewport: [430, 900],
  width: 860,
  async run(rec, ctx) {
    const { page } = ctx;
    const D = doc();
    const k = kit(rec, ctx);
    const touch = (type, pts) => page.touch(type, pts);
    const tap = async (x, y, hold = 700) => { await k.step(async () => { rec.x = x; rec.y = y; await page.mouse('mouseMoved', x, y).catch(() => {}); await touch('touchStart', [{ x, y }]); await sleep(80); await touch('touchEnd'); await sleep(250); }, hold); };
    const tapEl = async (expr, hold = 700) => { const r = await k.rect(expr); await tap(r.x, r.y, hold); };
    const hold = async (ms) => { await rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`)); for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const BTN = (label) => `[...document.querySelectorAll('button')].find((b) => b.getBoundingClientRect().width > 0 && (b.getAttribute('aria-label') === '${label}' || b.textContent.trim() === '${label}'))`;
    const capStyle = () => page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast,.tip{display:none !important} #__cap{left:215px !important;bottom:auto !important;top:var(--cap-top,54px) !important;max-width:400px !important;width:max-content !important;font-size:15px !important;padding:8px 14px 8px 10px !important;border-radius:18px !important}'; document.head.appendChild(st); return 1; })()`);
    const cap = async (text, n, top = 54) => { await rec.skip(() => page.eval(`document.documentElement.style.setProperty('--cap-top', '${top}px'); 0`)); await k.caption(text, n); };

    // 1. a new part: the Start card, its three plane buttons on one line
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('cad.theme', '"light"'); } catch {}` });
    await page.goto(ctx.base);
    await rec.waitFor(`!!document.querySelector('.start-card')`, 'the start card', 120000);
    await capStyle();
    await sleep(1200);
    await k.snap('q0');
    if (process.env.STOP === 'a') return { dry: true };
    if (!process.env.STOP) await rec.begin();
    rec.x = 215; rec.y = 600;
    await cap('The Start card fits the phone: Front, Top or Right', 1, 54);
    rec.mark('poster');
    await hold(3200);

    // a part to work on (off the clock: a page load with the box restored)
    await rec.skip(async () => {
      const items = { 'cad.autosave.v1': JSON.stringify({ name: D.name, doc: D, savedAt: Date.now() }), 'cad.theme': '"light"' };
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); const it = ${JSON.stringify(items)}; for (const k in it) localStorage.setItem(k, it[k]); } catch {}` });
      await page.goto(ctx.base);
      await rec.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore')`, 'the restore box');
      await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Restore').click()`);
      await rec.waitFor(`/ready/i.test(document.querySelector('.status')?.textContent || '') && document.querySelectorAll('canvas').length > 0`, 'the part to load', 120000);
      await capStyle();
      await sleep(1500);
      await page.eval(`document.querySelector('.start-close')?.click(); 0`);
      await page.eval(`document.querySelector('button[aria-label="Zoom to fit"]')?.click(); 0`);
    });
    await k.settle();
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 }).catch(() => {});
    await k.snap('q1');

    // 2. the Layers flyout
    await cap('Layers: labelled buttons beside the rail', 2);
    await tapEl(BTN('Layers'), 800);
    await k.waitUi(`!!document.querySelector('.rail-fly')`, 'the layers flyout', 20000);
    await k.snap('q2');
    await hold(3200);
    await tapEl(BTN('Layers'), 600);
    await k.settle(600);
    if (process.env.STOP === 'b') return { dry: true };

    // 3. a command: the hint card clear of the view cube
    await cap('Hints stay clear of the view cube', 3, 124);
    const [fx, fy] = P('FACE', '200,470');
    await tap(fx, fy, 700);
    await k.settle(600);
    await tapEl(BTN('Modify'), 600);
    await tapEl(`document.querySelector('.tool-grid [data-cmd="add-shell"]')`, 600);
    await k.waitUi(`!!document.querySelector('[data-testid="phone-edit-bar"]')`, 'the edit bar', 150000);
    await k.settle();
    await k.snap('q3');
    await hold(3500);
    if (process.env.CLIP_DRY || process.env.STOP) return { id: 'phone-polish', dry: true };
    return rec.finish('phone-polish', ctx.outDir, ctx.posterDir);
  },
};
