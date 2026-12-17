// Partial inserts, the numbers (0.8.47): the same assembly as 227-partial-insert. The bill of materials and Mass properties are opened
// from the command search; both say that not every part builds and that their numbers cover only what builds (Export says the same
// after writing a file). Load-tolerant (see clipkit.mjs). Needs a kernel wasm with partial inserts (kernel main 5980f637 or later).
import { openPartial } from './227-partial-insert.mjs';

export default {
  id: 'partial-warnings',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    const { k, hold } = await openPartial(rec, ctx);
    const search = async (text, re) => {
      await k.key('f');
      await k.waitUi(`!!document.querySelector('.pal input')`, 'the command search', 10000);
      await k.step(() => page.send('Input.insertText', { text }), 500);
      await k.clickEl(`[...document.querySelectorAll('.plist [role=option]')].find((e) => ${re}.test(e.textContent || ''))`, 'left', 400);
    };
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('The bracket does not fully build: the numbers say so', 1);
    await hold(2400);
    await k.caption('Bill of materials: the totals leave out what does not build', 2);
    await search('bill of materials', /bill of materials/i);
    await k.waitUi(`!!document.querySelector('.asm-note.warn')`, 'the parts list warning', 30000);
    await k.settle(900);
    const w = await k.rect(`document.querySelector('.asm-note.warn')`);
    await k.glide(w.x + 60, w.y + 45, 5);   // below the note, not over it
    rec.mark('poster');
    await k.snap('228a-bom');
    await hold(4200);
    await k.caption('Mass properties: mass counts only what builds', 3);
    await search('mass properties', /mass properties/i);
    await k.waitUi(`!!document.querySelector('.insp-note.warn')`, 'the mass warning', 30000);
    await k.settle(1500);
    const m = await k.rect(`[...document.querySelectorAll('.insp-note.warn')].find((e) => /builds/.test(e.textContent || ''))`);
    await k.glide(m.x + 60, m.y + 40, 5);
    await k.snap('228b-mass');
    await hold(4200);
    if (process.env.CLIP_DRY) return { id: 'partial-warnings', dry: true };
    return rec.finish('partial-warnings', ctx.outDir, ctx.posterDir);
  },
};
