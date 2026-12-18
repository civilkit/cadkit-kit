// Accent colour (0.8.48): Settings has an Accent colour swatch; the app's highlight colour follows as you pick (buttons, the active mode, pills,
// the tree row and the selection chip), with the refreshed look of the token passes. Theme default goes back. The native colour picker cannot be filmed, so the
// script sets the swatch's value the way a pick does (an input event). Positions are for 1600 x 1000.
import { openDoc, kit, PRESET } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const doc = () => ({ ...newDoc('Block', [
  rectSketch('F1', 'Base', 'front', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
]), upAxis: 'z' });
const SW = `document.querySelector('.set-accent input[type=color]')`;
const COLOURS = (process.env.AC_COLOURS || '#7c3aed,#0f9d58,#e8590c').split(',');

export default {
  id: 'accent-colour',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.removeItem('cad.accent'); } catch {}` });
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Block' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    const pick = (hex) => k.step(async () => { await page.eval(`(() => { const i = ${SW}; i.value = ${JSON.stringify(hex)}; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`); }, 300);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1000, 600, Number(process.env.AC_ZOOM || 6));
    await k.settle(600);
    await k.snap('236a-start');
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('Pick a face: the mode, the tool pills and the tree row use the accent colour', 1);
    await k.click(...(process.env.AC_FACE || '1060,470').split(',').map(Number), 'left', 400);
    await hold(1800);
    await k.caption('Settings: Accent colour', 2);
    await k.clickEl(`document.querySelector('button[aria-label="Workspace settings"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('#settab-general')`, 'the settings');
    if (!(await page.eval(`!!(${SW})`))) await k.clickEl(`document.querySelector('#settab-general')`, 'left', 500);
    await k.waitUi(`!!(${SW})`, 'the accent swatch');
    await rec.skip(() => page.eval(`(${SW}).scrollIntoView({ block: 'center' }); 0`));
    await k.settle(400);
    await k.glide(...(await (async () => { const r = await k.rect(SW); return [r.x, r.y]; })()), 3);
    await k.snap('236b-settings');
    if (process.env.CLIP_PROBE) { await pick(COLOURS[0]); await k.settle(300); await k.snap('236p-picked'); return { id: 'accent-colour', probe: true }; }
    await hold(1200);
    await k.caption('Pick a colour: the app follows at once', 3);
    for (const c of COLOURS) { await pick(c); await hold(1600); }
    await k.snap('236c-picked');
    await k.clickEl(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.trim() === 'Close')`, 'left', 500);
    await k.waitUi(`!document.querySelector('.set-accent')`, 'the settings to close').catch(() => {});
    await k.settle(500);
    await k.caption('Buttons, the active mode, the tree and the selection chip all follow', 4);
    await k.glide(1015, 104, 4);
    await hold(1200);
    await k.glide(1200, 600, 4);
    await k.snap('236d-closed');
    rec.mark('poster');
    await hold(2200);
    await k.caption('Theme default puts the theme colour back', 5);
    await k.clickEl(`document.querySelector('button[aria-label="Workspace settings"]')`, 'left', 700);
    await k.waitUi(`!!document.querySelector('#settab-general')`, 'the settings');
    if (!(await page.eval(`!!(${SW})`))) await k.clickEl(`document.querySelector('#settab-general')`, 'left', 500);
    await k.waitUi(`!!(${SW})`, 'the accent swatch');
    await rec.skip(() => page.eval(`(${SW}).scrollIntoView({ block: 'center' }); 0`));
    await k.clickEl(`[...document.querySelectorAll('.set-accent button')].find((b) => /theme default/i.test(b.textContent))`, 'left', 900);
    await hold(1800);
    await k.snap('236e-reset');
    if (process.env.CLIP_DRY) return { id: 'accent-colour', dry: true };
    return rec.finish('accent-colour', ctx.outDir, ctx.posterDir);
  },
};
