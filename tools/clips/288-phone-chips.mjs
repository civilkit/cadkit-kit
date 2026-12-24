// On a phone the face buttons no longer cover an open command.
import { docs, start } from './batch58.mjs';

export default {
  id: 'phone-chips', viewport: [1200, 900],
  async run(rec, ctx) {
    const { page } = ctx;
    const k = await start(rec, ctx, docs.pressFit());
    await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await k.settle(2500);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`); await k.settle(1500);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '#__cap{width:max-content !important;max-width:360px !important;bottom:14px !important;font-size:14px !important}'; document.head.appendChild(st); return 1; })()`);
    await rec.begin(); rec.x = 195; rec.y = 500;
    await k.caption('Tap a face: sketch on it', 1); await k.click(195, 380, 'left', 700); await k.settle(1500); await k.snap('288a'); await rec.wait(2000);
    await k.caption('With Fillet open the buttons stay out of the way', 2);
    await page.eval(`document.querySelector('[aria-label="Search commands"]')?.click(); 0`); await page.key('f'); await k.settle(800);
    await k.typeOut('fillet', 40); await k.settle(800); await page.eval(`document.querySelector('.pal .it')?.click(); 0`); await k.settle(2000);
    await k.snap('288b'); rec.mark('poster'); await rec.wait(2500);
    await k.caption('');
  },
};
