// Partial inserts (0.8.47): an assembly of a base plate and a bracket whose part has a feature that does not build (an extrude of a
// sketch that is not there). The bracket keeps its place, drawn in amber as far as its part builds, next to the base plate in its own
// colour; its row in the tree says "shown as far as it builds". Load-tolerant (see clipkit.mjs). Needs a kernel wasm with partial
// inserts (kernel main 5980f637 or later).
import { kit, openDoc, PRESET, realButtons } from './clipkit.mjs';

const TOP = { kind: 'std', id: 'top' };
const rect = (sk, ext, x, y, w, h, depth) => [
  { type: 'sketch', id: sk, plane: TOP, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b], i) => ({ id: 'p' + i, x: a, y: b })),
    entities: [0, 1, 2, 3].map((i) => ({ type: 'line', id: 'e' + i, p1: 'p' + i, p2: 'p' + ((i + 1) % 4) })), constraints: [] },
  { type: 'extrude', id: ext, op: 'add', sketch: sk, end: 'blind', depth },
];
const plate = { format: 'ck-part', version: 1, name: 'Base plate', material: 'steel', features: rect('F1', 'F2', -20, -20, 80, 60, 5) };
const bracket = { format: 'ck-part', version: 1, name: 'Bracket', material: 'steel',
  features: [...rect('F1', 'F2', 0, 0, 40, 30, 10), { type: 'extrude', id: 'F3', name: 'Boss', op: 'add', sketch: 'NOPE', end: 'blind', depth: 5 }] };
export const doc = () => ({ format: 'ck-part', version: 1, kind: 'assembly', name: 'Partial insert', features: [
  { type: 'insertPart', id: 'F1', name: 'Base plate', part: plate, fixed: true },
  { type: 'insertPart', id: 'F2', name: 'Bracket', part: bracket, fixed: true, dz: 5 },
] });

/** Opens the assembly framed, with tips and toasts hidden; shared with 228-partial-warnings. */
export async function openPartial(rec, ctx) {
  const { page } = ctx;
  realButtons(page);
  await openDoc(ctx, doc(), { workspace: { ...PRESET, ribbon: 'full', toolRail: false }, name: 'Partial insert' });
  const k = kit(rec, ctx);
  await page.eval(`document.querySelector('.start-close')?.click(); 0`);
  await page.eval(`(() => { const st = document.createElement('style'); st.textContent = '.toast{display:none !important}'; document.head.appendChild(st); return 1; })()`);
  await page.eval(`document.querySelector('button[aria-label="Fit"]')?.click(); 0`);
  await k.settle(800);
  const noTip = () => rec.skip(() => page.eval(`document.querySelectorAll('.tip').forEach((e) => e.remove()); 0`));
  const hold = async (ms) => { await noTip(); for (let t = 0; t < ms * 0.35; t += 250) await rec.wait(250); };
  return { k, hold };
}

export default {
  id: 'partial-insert',
  viewport: [1600, 1000],
  dpr: 1,
  async run(rec, ctx) {
    const { page } = ctx;
    const { k, hold } = await openPartial(rec, ctx);
    const ROW = `document.querySelector('.tree .row[data-id="F2"]')`;
    await rec.begin();
    rec.x = 1400; rec.y = 900;
    await k.caption('A base plate and a bracket whose part has a feature that does not build', 1);
    await hold(4600);
    await k.snap('227a-open');
    await k.caption('The bracket keeps its place, drawn in amber as far as it builds', 2);
    await k.glide(980, 470, 5);
    await hold(3400);
    await k.hop(1400, 900);
    await k.caption('Its row in the tree says so; the reason is under the ? mark', 3);
    const r = await k.rect(ROW);
    await k.glide(r.x + 60, r.y + 70, 5);   // below the notice, not over it
    rec.mark('poster');
    await k.snap('227b-row');
    await hold(4200);
    if (process.env.CLIP_DRY) return { id: 'partial-insert', dry: true, card: await page.eval(`${ROW}?.parentElement?.innerText.replace(/\\s+/g, ' ').slice(0, 200)`) };
    return rec.finish('partial-insert', ctx.outDir, ctx.posterDir);
  },
};
