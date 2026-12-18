// Shrinkwrap to SubD (0.8.49): a reference mesh (a toy car body made in code, tools/clips/meshgen.mjs) is wrapped with a clean all-quad SubD
// cage from its mesh panel: Open half-shell (mirrored), Medium density, 2 mm thick, inward. The result is a SubD body you edit like any other.
// Positions are for 1600 x 1000.
import { kit } from './clipkit.mjs';
import { newDoc } from '../doc_shots_defs.mjs';
import { meshRecord, podMesh } from './meshgen.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TID = (id) => `document.querySelector('[data-testid="${id}"]')`;
export const podDoc = () => ({ ...newDoc('Car body', []), upAxis: 'z', meshes: [meshRecord('m1', 'Car body scan', podMesh())] });

/** Open a part whose only content may be a reference mesh (the app offers it for restore), with the given workspace. Off camera. */
export async function openMeshDoc(ctx, doc, workspace) {
  const { page, base, rec } = ctx;
  const items = { 'cad.autosave.v1': JSON.stringify({ name: doc.name, doc, savedAt: Date.now() }), 'cad.workspace': JSON.stringify(workspace) };
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); const it = ${JSON.stringify(items)}; for (const k in it) localStorage.setItem(k, it[k]); } catch {}` });
  await page.goto(base);
  await rec.waitFor(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore')`, 'the restore box');
  await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Restore').click()`);
  await rec.waitFor(`!!document.querySelector('[data-ref^="mesh:"]') && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the mesh to load', 120000);
  await rec.waitFor(`!document.querySelector('.toast')`, 'the restore notice to go', 20000).catch(() => {});
  await sleep(1200);
}

export default {
  id: 'shrinkwrap',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const { PRESET } = await import('./clipkit.mjs');
    await openMeshDoc(ctx, podDoc(), PRESET);
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx);
    const hold = async (ms) => { for (let t = 0; t < ms; t += 500) await rec.wait(500); };
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle();
    await k.zoom(1050, 560, Number(process.env.SW_ZOOM || -5));
    await k.settle(600);
    await k.snap('237a-start');
    const row = `document.querySelector('[data-ref^="mesh:"]')`;
    const pick = (sel, re) => k.choose(sel, re, 600);
    if (process.env.CLIP_PROBE) {
      await k.clickEl(row, 'left', 400);
      await k.waitUi(`!!${TID('mesh-shrinkwrap')}`, 'the mesh panel');
      await k.clickEl(TID('mesh-shrinkwrap'), 'left', 400);
      await k.settle(500);
      await k.snap('237p-opts');
      await k.clickEl(TID('sw-create'), 'left', 400);
      await k.waitUi(`!!document.querySelector('.tree .row[data-id]') && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the SubD body', 180000);
      await k.settle(1500);
      await k.snap('237p-made');
      return { id: 'shrinkwrap', probe: true };
    }
    await rec.begin();
    rec.x = 1250; rec.y = 820;
    await k.caption('A reference mesh: a scan or an STL of a car body', 1);
    await hold(2000);
    await k.caption('Its panel: Shrinkwrap to SubD', 2);
    await k.clickEl(row, 'left', 600);
    await k.waitUi(`!!${TID('mesh-shrinkwrap')}`, 'the mesh panel');
    await k.clickEl(TID('mesh-shrinkwrap'), 'left', 900);
    await k.waitUi(`!!${TID('sw-create')}`, 'the shrinkwrap options');
    await k.settle(400);
    await k.caption('Open half-shell, mirrored on the centre line; density and thickness', 3);
    await pick(TID('sw-mode'), '/half-shell/i');
    await pick(TID('sw-density'), '/medium/i');
    await hold(2600);
    await k.snap('237b-opts');
    await k.caption('Create SubD: a clean all-quad cage wrapped onto the mesh', 4);
    await k.clickEl(TID('sw-create'), 'left', 600);
    await k.waitUi(`!!document.querySelector('.tree .row[data-id]') && /ready/i.test(document.querySelector('.status')?.textContent || '')`, 'the SubD body', 180000);
    await k.settle(1500);
    await k.snap('237c-made');
    await hold(1600);
    await k.caption('Hide the mesh: a SubD body, mirrored on the centre line, 2 mm thick', 5);
    await k.clickEl(`document.querySelector('[data-ref^="mesh:"] [data-act="toggle-ref"]')`, 'left', 600);
    await k.settle(800);
    await k.snap('237d-hidden');
    await hold(2400);
    await k.caption('Skin view: the smooth surface; edit its cage like any SubD', 6);
    await k.clickEl(`document.querySelector('[data-testid="subd-panel"] [data-display="skin"]')`, 'left', 600);
    await k.settle(800);
    await k.snap('237e-skin');
    rec.mark('poster');
    await hold(3200);
    if (process.env.CLIP_DRY) return { id: 'shrinkwrap', dry: true };
    return rec.finish('shrinkwrap', ctx.outDir, ctx.posterDir);
  },
};
