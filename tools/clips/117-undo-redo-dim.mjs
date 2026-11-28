// Undo and Redo follow what can be undone (0.8.21): on a part just opened both are dim on the Home ribbon; an edit lights Undo; undoing it lights Redo.
// The captions state each button's state as read from the page. Load-tolerant (see clipkit.mjs).
import { openDoc, kit } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

const plate = rectSketch('F1', 'Plate outline', 'front', 30, 30, { cx: -15, cy: -15 });
export const doc = () => ({ ...newDoc('Plate', [plate, { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 8 }]), upAxis: 'z' });
const U = `document.querySelector('button[aria-label^="Undo"]')`, R = `document.querySelector('button[aria-label^="Redo"]')`;

export default {
  id: 'undo-redo-dim',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: null, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
    const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
    const st = () => rec.skip(() => page.eval(`({ u: !(${U}).disabled, r: !(${R}).disabled })`));
    const word = (s) => ({ u: s.u ? 'lit' : 'dim', r: s.r ? 'lit' : 'dim' });
    await page.eval(`[...document.querySelectorAll('[role=tab], button')].find((b) => b.textContent.trim() === 'Home')?.click(); 0`);
    await k.settle();
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    const s0 = await st(); console.error('state0', JSON.stringify(s0));
    await k.caption(`A part just opened: Undo is ${word(s0).u}, Redo is ${word(s0).r}`, 1);
    await k.snap('117a-open');
    rec.mark('poster');
    await hold(5000);
    await k.caption('Make an edit: change the plate depth to 12 mm', 2);
    await k.clickEl(k.row(/^Plate$/), 'left', 500);
    await k.clickEl(`document.querySelector('.tree .row.sel .row-edit, .tree .row[aria-selected=true] .row-edit, .tree .row-edit')`, 'left', 500);
    const D = `document.querySelector('[data-testid=editor-card] label[data-path="depth"] input')`;
    await k.waitUi(`!!${D}`, 'the Extrude editor', 60000);
    const r = await k.rect(D);
    await k.click(r.x, r.y, 'left', 300);
    await k.step(() => page.eval(`(() => { const i = ${D}; i.focus(); i.select(); })()`), 250);
    await k.step(() => page.send('Input.insertText', { text: '12' }), 500);
    await k.step(() => page.key('Tab'), 250);
    await k.settle(1500);
    await k.snap('117b-box');
    await k.clickEl(`document.querySelector('[data-testid=editor-card] .fedit-confirm') || document.querySelector('.fedit-confirm')`, 'left', 600);
    await k.settle(2000);
    await k.hop(1400, 900);
    await noTip();
    const s1 = await st(); console.error('state1', JSON.stringify(s1));
    await k.caption(`After the edit: Undo is ${word(s1).u}, Redo is ${word(s1).r}`, 3);
    await k.snap('117c-edited');
    await hold(5000);
    await k.clickEl(U, 'left', 500);
    await k.settle(1500);
    await k.hop(1400, 900);
    await noTip();
    const s2 = await st(); console.error('state2', JSON.stringify(s2));
    await k.caption(`After Undo: Undo is ${word(s2).u}, Redo is ${word(s2).r}`, 4);
    await k.snap('117d-undone');
    await hold(6000);
    if (process.env.CLIP_DRY) return { id: 'undo-redo-dim', dry: true };
    return rec.finish('undo-redo-dim', ctx.outDir, ctx.posterDir);
  },
};
