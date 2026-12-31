// A picture of your own as the surface texture of a body, with a normal map for relief. The pictures (glazed tiles) are drawn here in
// code and handed to the app in place of the file picker.
import { button, start } from './batch58.mjs';
import { fit } from './asmkit.mjs';

// (flat faces only: a box-projected picture stretches on rounded ones)
const step = [[0, 0], [200, 0], [200, 60], [110, 60], [110, 110], [0, 110]];
const doc = { format: 'ck-part', version: 1, name: 'Stepped plinth', upAxis: 'z', features: [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'xz' }, points: step.map(([x, y], k) => ({ id: 'p' + k, x, y })), entities: step.map((_, k) => ({ type: 'line', id: 'e' + k, p1: 'p' + k, p2: 'p' + ((k + 1) % step.length) })), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'blind', depth: 120 },
] };

// 4 x 4 glazed tiles with grout between them; the second picture is the same height field as a normal map (OpenGL: green up).
const picker = `(() => {
  const N = 512, T = N / 4, G = 7, B = 14;
  const height = (x, y) => { const d = Math.min(x % T, T - (x % T), y % T, T - (y % T)); return d < G ? 0 : Math.min(1, (d - G) / B); };
  const hue = ['#2f7d8c', '#35899a', '#2a6f80', '#3b93a1', '#2e8290'];
  const draw = (kind) => { const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
    if (kind === 0) {
      g.fillStyle = '#d8d2c4'; g.fillRect(0, 0, N, N);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = hue[(i * 3 + j * 7) % hue.length]; g.beginPath(); g.roundRect(i * T + G, j * T + G, T - 2 * G, T - 2 * G, 10); g.fill(); }
    } else {
      const im = g.createImageData(N, N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = (height((x + 1) % N, y) - height((x + N - 1) % N, y)) * 3, dy = (height(x, (y + 1) % N) - height(x, (y + N - 1) % N)) * 3;
        const l = Math.hypot(-dx, dy, 1), k = 4 * (y * N + x);
        im.data[k] = 127.5 - 127.5 * dx / l; im.data[k + 1] = 127.5 + 127.5 * dy / l; im.data[k + 2] = 127.5 + 127.5 / l; im.data[k + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    }
    return cv; };
  const real = HTMLInputElement.prototype.click; let n = 0;
  HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return real.call(this);
    const kind = n++; draw(kind).toBlob((b) => { const dt = new DataTransfer(); dt.items.add(new File([b], kind ? 'Tiles normal.png' : 'Tiles.png', { type: 'image/png' })); this.files = dt.files; this.onchange(); }); };
  return 1;
})()`;

const slide = (label, v) => `(() => { const e = [...document.querySelectorAll('.body-look input[type=range]')].find((x) => x.getAttribute('aria-label') === ${JSON.stringify(label)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '${v}'); e.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`;
const reveal = (sel) => `(() => { document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'end' }); return 1; })()`;

export default {
  id: 'own-texture', viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, doc);
    await page.eval(picker);
    await k.clickEl(button('Bodies'), 'left', 600); await k.settle(1000); await fit(ctx, k);
    await rec.begin(); rec.x = 700; rec.y = 600;
    await k.caption('A texture from your own picture: pick the body', 1); await rec.wait(900);
    await k.clickEl(`document.querySelector('.body-list .body-name')`, 'left', 600); await k.settle(700);
    await page.eval(reveal('.body-look .texture-picker')); await rec.wait(600);
    await k.clickEl(button('Choose a texture...'), 'left', 600); await k.settle(800);
    await k.caption('Use my own picture', 2); await k.snap('298a'); await rec.wait(700);
    await k.clickEl(button('Use my own picture...'), 'left', 600); await k.settle(2500);
    await page.eval(reveal('.body-look .tex-block')); await k.settle(500); await k.snap('298b'); await rec.wait(1500);
    await k.caption('Set the size', 3);
    for (const v of [300, 220, 160]) { await page.eval(slide('Texture size', v)); await k.settle(600); await rec.wait(250); }
    await k.snap('298c'); await rec.wait(1200);
    await k.caption('Add a normal map for relief. It is all saved in the part file', 4);
    await k.clickEl(`document.querySelector('.body-look [data-path="texture-normal"] [data-act="add-map"]')`, 'left', 600); await k.settle(2500);
    await page.eval(slide('Relief', 1)); await k.settle(1200); await k.snap('298d'); rec.mark('poster'); await rec.wait(3000);
    await k.caption('');
  },
};
