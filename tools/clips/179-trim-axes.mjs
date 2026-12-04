// Trim at the origin axes: with Include axes ticked, the Y axis cuts a line that crosses it.
import { kit } from './clipkit.mjs';
import { hold } from './scfile.mjs';
import { loadDoc } from './docload.mjs';

const DOC = { format: 'ck-part', version: 1, name: 'Axes', features: [
  { type: 'sketch', id: 'F1', name: 'Profile', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: -40, y: 20 }, { id: 'b', x: 40, y: 20 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }], constraints: [] },
] };

export default {
  id: 'trim-axes',
  viewport: [1400, 900],
  async run(rec, ctx) {
    const { page } = ctx;
    await loadDoc(ctx, DOC);
    const k = kit(rec, ctx);
    // enter the sketch and square the view up off camera
    const row = JSON.parse(await page.eval(`JSON.stringify(document.querySelector('.tree .row[data-id="F1"]').getBoundingClientRect().toJSON())`));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: row.x + 60, y: row.y + row.height / 2 });
    for (const c of [1, 2]) { await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: row.x + 60, y: row.y + row.height / 2, button: 'left', buttons: 1, clickCount: c }); await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: row.x + 60, y: row.y + row.height / 2, button: 'left', buttons: 0, clickCount: c }); }
    await rec.waitFor(`/Editing/.test(document.body.textContent)`, 'the sketch', 30000);
    await new Promise((r) => setTimeout(r, 3000));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800, y: 700 }); await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 800, y: 700, button: 'left', buttons: 1, clickCount: 1 }); await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 800, y: 700, button: 'left', buttons: 0, clickCount: 1 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'n', code: 'KeyN', text: 'n' }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'n', code: 'KeyN' });
    await new Promise((r) => setTimeout(r, 1500));
    await rec.begin();
    rec.x = 1000; rec.y = 700;
    await k.caption('A line that crosses the Y axis', 1);
    await hold(rec, 2200);
    await k.caption('Trim (T): the axes do not cut until Include axes is ticked', 2);
    await k.key('t');
    await hold(rec, 1500);
    await k.glide(641, 509, 4);
    await hold(rec, 1500);
    await k.caption('Tick Include axes: now the Y axis cuts too', 3);
    await k.clickEl(`document.querySelector('[data-sketch-flag="trimAxes"]')`, 'left', 600);
    await k.glide(641, 509, 3);
    await hold(rec, 2200);
    rec.mark('poster');
    await k.caption('Click: the part left of the axis goes, and the new end sits on the axis', 4);
    await k.click(641, 509, 'left', 900);
    await hold(rec, 4500);
    if (process.env.CLIP_DRY) return { id: 'trim-axes', dry: true };
    return rec.finish('trim-axes', ctx.outDir, ctx.posterDir);
  },
};
