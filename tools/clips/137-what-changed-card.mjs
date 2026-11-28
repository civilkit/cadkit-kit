// "What changed this turn" card (0.8.25): a real chat turn. The chat is linked to the local service (pairing code, edits allowed) and the owner's own Claude Code edits
// a 60 x 40 x 10 mm plate: a 20 mm block on top and a 6 mm hole through the middle. When the turn ends the card lists what was changed and added and has one "Undo this turn" button;
// a real left click on it takes everything the turn added back in one step. Needs the local service running (never committed): CK_PAIR_CODE=<code from `ck-mcp.mjs --pair`>.
// The wait for the model is real; stretches where nothing arrives are cut out of the clip (about 1 s of each kept).
import { writeFileSync } from 'node:fs';
import { openDoc, kit, PRESET, realButtons } from './clipkit.mjs';
import { rectSketch, newDoc } from '../doc_shots_defs.mjs';

export const doc = () => ({ ...newDoc('Plate', [rectSketch('F1', 'Plate outline', 'top', 60, 40, { cx: -30, cy: -20 }), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 10 }]), upAxis: 'z' });
const PROMPT = 'Add a 20 mm thick block on top of the plate (same outline) and a 6 mm hole through the middle of the whole thing.';
const IDLE = 1.0;

export default {
  id: 'what-changed-card',
  viewport: [1600, 1000],
  async run(rec, ctx) {
    const { page } = ctx;
    const code = process.env.CK_PAIR_CODE;
    if (!code) throw new Error('CK_PAIR_CODE is not set');
    const shots = process.env.CLIP_SHOTS;
    const shot = async (n) => { if (shots) writeFileSync(`${shots}/${n}.png`, await page.screenshot()); };
    await ctx.openApp();
    await openDoc(ctx, doc(), { workspace: PRESET, name: 'Plate' });
    await page.eval(`document.querySelector('.start-close')?.click(); 0`);
    const k = kit(rec, ctx); realButtons(page);
    await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
    // off camera: pair, tick Allow edits, back to the first tab
    await page.eval(`document.querySelector('[data-testid="open-chat"]').click()`);
    await rec.waitFor(`!!document.querySelector('[data-testid="chat-code"]')`, 'the set-up card');
    await page.eval(`document.querySelector('[data-testid="chat-code"]').focus(); 0`);
    await page.send('Input.insertText', { text: code });
    await new Promise((r) => setTimeout(r, 300));
    await page.eval(`document.querySelector('[data-testid="chat-link"]').click()`);
    await rec.waitFor(`!!document.querySelector('[data-testid="chat-allow-edit"]')`, 'the link');
    await page.eval(`document.querySelector('[data-testid="left-tab-Outliner"]')?.click(); 0`);
    await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
    await k.settle(800);
    await shot('137a-start');
    if (process.env.STOP === 'a') return { id: 'what-changed-card', dry: true };
    await rec.begin();
    rec.x = 1450; rec.y = 330;
    await k.caption('A 60 x 40 x 10 mm plate. The chat is linked to Claude Code on this computer', 1);
    await rec.wait(1800);
    await k.clickEl(`document.querySelector('[data-testid="open-chat"]')`);
    await rec.waitFor(`!!document.querySelector('[data-testid="chat-input"]')`, 'the chat');
    await rec.wait(600);
    await k.clickEl(`document.querySelector('[data-testid="chat-allow-edit"]')`, 'left', 700);
    await rec.waitFor(`document.querySelector('[data-testid="chat-allow-edit"]').checked`, 'the edit box');
    await k.caption('Allow edits is ticked: the agent may change this document', 2);
    await rec.wait(1500);
    await k.clickEl(`document.querySelector('[data-testid="chat-input"]')`);
    await k.caption('Ask: add a 20 mm block on top and a 6 mm hole through the middle', 3);
    for (let i = 0; i < PROMPT.length; i += 3) { await page.send('Input.insertText', { text: PROMPT.slice(i, i + 3) }); await rec.paint(); await new Promise((r) => setTimeout(r, 40)); }
    await rec.wait(700);
    await shot('137b-typed');
    await k.clickEl(`document.querySelector('[data-testid="chat-send"]')`, 'left', 300);
    await k.caption('Claude Code works on the part (waiting cut)', 4);
    const sig = `(() => { const l = document.querySelector('[data-testid="chat-log"]'); return l ? l.textContent.length + ':' + l.children.length : ''; })()`;
    let last = '', lastChange = Date.now() / 1000, cutFrom = null, n = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 300000) {
      const busy = await page.eval(`!!document.querySelector('[data-testid="chat-working"]') || !!document.querySelector('[data-testid="chat-stop"]')`);
      const s = await page.eval(sig); const nowS = Date.now() / 1000;
      if (s !== last) { if (cutFrom !== null) { rec.skips.push([cutFrom, nowS - 0.3]); cutFrom = null; } last = s; lastChange = nowS; await rec.paint(); }
      else if (nowS - lastChange > IDLE && cutFrom === null && busy) cutFrom = nowS;
      if (!busy && nowS - lastChange > 0.8) break;
      await new Promise((r) => setTimeout(r, 150));
      if (++n % 40 === 0) await shot('137w-' + (n / 40));
    }
    if (cutFrom !== null) rec.skips.push([cutFrom, Date.now() / 1000 - 0.3]);
    const hasCard = await page.eval(`!!document.querySelector('[data-testid="chat-changes"]')`);
    await shot('137c-done');
    if (!hasCard) throw new Error('no change card at the end of the turn');
    await page.eval(`document.querySelector('[data-testid="chat-changes"]').scrollIntoView({ block: 'nearest' }); 0`);
    await k.caption('The turn ends: the card lists what the agent added', 5);
    await rec.wait(800);
    rec.mark('poster');
    await rec.wait(3800);
    await k.clickEl(`document.querySelector('[data-testid="chat-undo-turn"]')`, 'left', 400);
    await rec.waitFor(`document.querySelector('[data-testid="chat-changes"]')?.dataset.undone === 'true'`, 'the undo');
    await k.settle(800);
    await k.caption('Undo this turn: the added features are gone in one step', 6);
    await rec.wait(3500);
    await shot('137d-undone');
    if (process.env.CLIP_DRY) return { id: 'what-changed-card', dry: true };
    return rec.finish('what-changed-card', ctx.outDir, ctx.posterDir);
  },
};
