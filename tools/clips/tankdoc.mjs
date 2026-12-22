// A part document with one SubD feature shaped like a motorcycle petrol tank (tools/clips/meshgen.mjs tankCage), for the SubD clips.
import { newDoc } from '../doc_shots_defs.mjs';
import { tankCage } from './meshgen.mjs';

export const tankDoc = (nx = 6, ny = 4, nz = 4) => ({
  ...newDoc('Fuel tank', [{ id: 'F1', name: 'Tank', type: 'subd', op: 'newBody', level: 1, cage: tankCage(nx, ny, nz), creases: [], corners: [] }]),
  upAxis: 'z',
});

const P = (n, d) => (process.env[n] ?? d).split(',').map(Number);
/** Open the tank, fit and zoom to it, turn to a low three-quarter view, hide the skin's face-edge lines (Layers > Edges), select the
 *  feature (Edit SubD opens) and pick Edges mode. All off camera. `k` is the clip's kit(rec, ctx). */
export async function openTankInEditSubd(ctx, k) {
  const { page } = ctx;
  const { loadDoc } = await import('./docload.mjs');
  await loadDoc(ctx, tankDoc());
  await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.start-card,.toast{display:none !important}'; document.head.appendChild(st); document.querySelector('.start-close')?.click(); return 1; })()`);
  // the body must be built before Fit measures it (a slow rebuild left the camera far off)
  await k.waitUi(`/Faces\\s+[1-9]/.test(document.querySelector('.status')?.textContent || '')`, 'the tank body');
  await k.settle(1500);
  await page.eval(`[...document.querySelectorAll('.rail-btn')].find((x) => /fit/i.test(x.getAttribute('aria-label') || ''))?.click(); 0`);
  await k.settle(800);
  const z = P('TANK_ZOOMAT', '1050,560');
  await k.zoom(z[0], z[1], Number(process.env.TANK_ZOOM || -5));
  await k.settle(600);
  const o = P('TANK_ORBIT', '1400,300,1250,312');
  await k.drag(o[0], o[1], o[2], o[3], 14); await k.settle(800);
  await page.eval(`document.querySelector('.rail-layers')?.click(); 0`); await k.settle(300);
  await page.eval(`(() => { const b = document.querySelector('[data-layer="edges"]'); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); return 1; })()`); await k.settle(300);
  await page.eval(`document.querySelector('.rail-layers')?.click(); 0`); await k.settle(300);
  await k.clickEl(`document.querySelector('.tree .row[data-id="F1"]')`, 'left', 300, -100);   // on the name, clear of the row's buttons
  await k.waitUi(`!!document.querySelector('[data-mode="edge"]')`, 'Edit SubD');
  await k.settle(600);
  await k.clickEl(`document.querySelector('[data-mode="edge"]')`, 'left', 500);
}
