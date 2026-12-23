// An SVG drawing laid on the mesh like fabric: load, resize, then it is on the flat blank too.
import { tankDoc } from './tankdoc.mjs';
import { button, start } from './batch58.mjs';

// a small honeycomb, made here so the clip needs no file
const hex = () => {
  const r = 9, paths = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 14; col++) {
    const cx = col * r * 1.5, cy = row * r * Math.sqrt(3) + (col % 2) * r * Math.sqrt(3) / 2;
    paths.push('M' + Array.from({ length: 6 }, (_, i) => `${(cx + 0.82 * r * Math.cos(i * Math.PI / 3)).toFixed(2)} ${(cy + 0.82 * r * Math.sin(i * Math.PI / 3)).toFixed(2)}`).join('L') + 'Z');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="140mm" viewBox="-10 -10 200 140"><path d="${paths.join('')}" fill="none" stroke="black"/></svg>`;
};
const field = (id) => `document.querySelector('[data-wm="${id}"]')`;

export default {
  id: 'mesh-pattern', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, { ...tankDoc(), wireMesh: { cell: 12, wire: 1.2, side: '+z' } });
    // the file picker cannot be driven here: hand it the drawing when it opens
    await page.eval(`(() => { const click = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return click.call(this); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(hex())}], 'honeycomb.svg', { type: 'image/svg+xml' })); this.files = dt.files; setTimeout(() => this.onchange(), 50); }; return 1; })()`);
    await k.clickEl(button('Evaluate'), 'left', 300); await k.clickEl(button('Wire mesh'), 'left', 500); await k.settle(2500);
    await page.eval(`${field('load')}.scrollIntoView({ block: 'center' }); 0`);
    await rec.begin(); rec.x = 900; rec.y = 700;
    await k.caption('Wire mesh on a tank. Now load an SVG drawing onto it', 1); await rec.wait(1600); await k.snap('269a');
    await k.clickEl(field('load'), 'left', 900); await k.settle(1500); await k.snap('269b'); rec.mark('poster');
    await k.caption('It goes on like fabric, shown in blue', 2); await rec.wait(2400);
    await k.caption('Change its size or move it', 3);
    await k.step(async () => { await page.eval(`(() => { const e = ${field('scale')}; e.value = '60'; e.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`); await k.sleep(900); }, 600); await k.settle(1200); await k.snap('269c'); await rec.wait(1800);
    await k.caption('The flat blank (SVG, DXF) carries the pattern on its own layer', 4);
    await page.eval(`${field('svg')}.scrollIntoView({ block: 'center' }); 0`); await rec.wait(2600); await k.snap('269d');
    await k.caption('');
  },
};
