// A bicycle frame layout in the Frame tool against the real kernel: which joints cut wrong. Each case prints what the kernel reported
// (end kinds, cut angles) and which member bodies overlap (a cut too short) so the failures can be listed; the expectations are what a
// builder needs (nothing overlaps, every end is cut to the tube it meets).
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from '../controller';
import { readFrames } from './frameLib';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
type P = [number, number, number];
const tube = (d: number, t = 1.5) => ({ kind: 'roundTube', d, t, id: `rt-${d}`, label: `Round ${d}x${t}` });
const rect = (w: number, h: number, t = 2) => ({ kind: 'rectTube', w, h, t, r: 0, id: `rc-${w}x${h}`, label: `Rect ${w}x${h}` });

async function build(lines: P[][], profile: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store, view, kernel });
  await c.load(emptyPart('Bike') as unknown as PartDoc);
  const feature = { type: 'frame', id: 'F1', profile, corner: 'mitre', lines, ...extra };
  const r = await c.commit([{ op: 'add', feature }] as never, 'frame');
  if (!r.ok) return { ok: false as const, r, c };
  const fr = readFrames(await c.frameReports())[0];
  const hits = ((await c.interference())?.pairs ?? []).filter((p) => !/\.H\d+\./.test(p.a));
  return { ok: true as const, r, c, fr, hits };
}
// what a builder needs at every end: nothing overlaps another member, and an end that meets a round tube or a tube of another size is a cope
const COPE = new Set(['cope']);
const needs = (x: Awaited<ReturnType<typeof build>>, opts: { cope?: string[] } = {}): void => {
  expect(x.ok, JSON.stringify(x.ok ? '' : x.r)).toBe(true);
  if (!x.ok) return;
  expect(x.hits.map((h) => `${h.a}~${h.b}`), 'members overlap: an end is not cut to the tube it meets').toEqual([]);
  for (const seg of opts.cope ?? []) expect(x.fr.members.find((m) => m.segment === seg)!.ends.some((e) => COPE.has(e)), `${seg} is cut with a plane: round tubes need a cope (fish-mouth)`).toBe(true);
};
const show = (name: string, x: Awaited<ReturnType<typeof build>>): void => {
  if (!x.ok) { console.log('FRAME', name, 'REFUSED', JSON.stringify(x.r).slice(0, 300)); return; }
  console.log('FRAME', name, x.fr.members.map((m) => `${m.segment}:${m.ends.join('/')}:${m.angles.map((a) => a.toFixed(1)).join('/')}:${m.length.toFixed(1)}`).join('  '), '| overlaps', x.hits.length, x.hits.map((h) => `${h.a}~${h.b}`).slice(0, 6).join(','));
};

// side view, mm: BB at the origin, rear axle 420 back, head tube top 620 up and 410 forward
const BB: P = [0, 0, 0], ST_TOP: P = [-170, 0, 560], HT_TOP: P = [410, 0, 640], HT_BOT: P = [440, 0, 520];
const onST = (f: number): P => [BB[0] + (ST_TOP[0] - BB[0]) * f, 0, BB[2] + (ST_TOP[2] - BB[2]) * f];
const DROP_L: P = [-420, 65, 0], DROP_R: P = [-420, -65, 0];

describe('bicycle frame in the Frame tool', { skip: !process.env.CK_WASM }, () => {
  it('A: equal round tubes at 90 and 60 deg mitre', async () => {
    show('A-equal90', await build([[[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [300, 0, 300]]], tube(30)));
    show('A-equal60', await build([[[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [450, 0, 260]]], tube(30)));
    needs(await build([[[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [450, 0, 260]]], tube(30)));   // works today
  }, 300000);
  it('B: unequal round tubes (top tube 31.8 onto a 44 head tube) mitre', async () => {
    const x = await build([[[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [300, 0, 300]]], tube(30), { corner: 'cope', members: [{ segment: 'L0', profile: tube(44) }] });
    show('B-unequal', x);
    needs(x, { cope: ['L1'] });   // the smaller tube (L1, 30) is coped onto the 44 tube; L0 runs through
  }, 300000);
  it('C: main triangle, round tubes of one size, butt: seat tube through, down tube + chain stays at the BB', async () => {
    const lines: P[][] = [[BB, ST_TOP], [BB, HT_BOT], [onST(0.9), HT_TOP], [HT_BOT, HT_TOP]];
    const x = await build(lines, tube(32), { corner: 'butt' });
    show('C-main', x);
    show('C-main-mitre', await build(lines, tube(32)));
    needs(x, { cope: ['L1', 'L2'] });   // down tube and top tube on the round seat tube
  }, 300000);
  it('D: chain stays and seat stays (seat stays end on the seat tube axis, both sides)', async () => {
    const lines: P[][] = [[BB, ST_TOP], [BB, DROP_L], [BB, DROP_R], [DROP_L, onST(0.85)], [DROP_R, onST(0.85)]];
    const x = await build(lines, tube(26), { corner: 'butt' });
    show('D-stays', x);
    show('D-stays-mitre', await build(lines, tube(26)));
    needs(x, { cope: ['L1', 'L3'] });
  }, 300000);
  it('E: stays end beside the seat tube (centre lines miss it: real frames weld on the surface)', async () => {
    const side = (f: number, y: number): P => [onST(f)[0], y, onST(f)[2]];
    const lines: P[][] = [[BB, ST_TOP], [DROP_L, side(0.85, 16)], [DROP_R, side(0.85, -16)]];
    const x = await build(lines, tube(26), { corner: 'butt' });
    show('E-offset', x);
    needs(x);
  }, 300000);
  it('F: rectangular tubes (a box frame) at 70 deg with different widths', async () => {
    const x = await build([[[0, 0, 0], [400, 0, 0]], [[400, 0, 0], [537, 0, 376]]], rect(40, 25), { members: [{ segment: 'L1', profile: rect(25, 25) }] });
    show('F-rect', x);
    needs(x);   // works today for an overlap check; a rectangular mitre of unequal sections still steps
  }, 300000);
  it('G: two tubes onto the same side of a third (top tube and seat stays meet the seat tube at one node)', async () => {
    const n = onST(0.9);
    const x = await build([[BB, ST_TOP], [n, HT_TOP], [n, DROP_L]], tube(30), { corner: 'butt' });
    show('G-two-on-one', x);
    needs(x);   // the two ends at one point on the seat tube are treated as a corner with each other, not as tees on it
  }, 300000);
  it('H: what the panel sends today works: a member with its own section, and a joint that says which tube runs through', async () => {
    const lines: P[][] = [[[0, 0, 0], [300, 0, 0]], [[300, 0, 0], [300, 0, 300]]];
    const x = await build(lines, rect(40, 25), { members: [{ segment: 'L1', profile: rect(25, 25), rotate: 90 }], joints: [{ segments: ['L0', 'L1'], corner: 'butt', through: 'L1' }] });
    show('H-own-section', x);
    needs(x);
    if (!x.ok) return;
    expect(x.fr.members.map((m) => [m.segment, m.profile, m.ends])).toEqual([['L0', 'rc-40x25', ['free', 'butt']], ['L1', 'rc-25x25', ['through', 'free']]]);
  }, 300000);
});
