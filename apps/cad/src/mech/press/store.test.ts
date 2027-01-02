import { describe, it, expect, vi } from 'vitest';
import { createPressStore, type PressDeps } from './store';
import type { Joints } from './model';

const joints: Joints = { bodies: [{ name: 'F2', components: ['F2'], origin: [0, 0, 0] }], joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F9', min: 0, max: 40 }], unmapped: [] };
/** 41 frames, the body turned a little more in each about y, the drive holding 1000 N mm. */
const run = { frames: Array.from({ length: 41 }, (_, i) => { const half = (i * Math.PI) / 360; return { held: true, balanced: true, bodies: [{ pos: [0, 0, 0], rot: [Math.cos(half), 0, Math.sin(half), 0] }], joints: [{}, { effort: 1000 }], probes: [] }; }), error: null };
function deps(o: Partial<PressDeps> = {}): PressDeps {
  return { docKey: 'a', setup: null, joints: vi.fn(async () => joints), run: vi.fn(async () => run), show: vi.fn(), save: vi.fn(), up: () => 'z', ...o };
}
const ready = async (d = deps()) => { const s = createPressStore(); s.attach(d); await s.read(); return { s, d }; };

describe('the press store', () => {
  it('reads the joints and starts on the first, over its own limits', async () => {
    const { s } = await ready();
    expect(s.state.value.joint).toBe('F9');
    expect([s.state.value.from, s.state.value.to]).toEqual([0, 40]);
    expect(s.state.value.problem).toBe('noWeight');
  });
  it('says when there is nothing to drive', async () => {
    const { s } = await ready(deps({ joints: async () => ({ bodies: [], joints: [], unmapped: [] }) }));
    expect(s.state.value.problem).toBe('noJoint');
    const none = await ready(deps({ joints: async () => null }));
    expect(none.s.state.value.problem).toBe('noKernel');
  });
  it('solves once a weight is picked, and keeps what was chosen with the file', async () => {
    const { s, d } = await ready();
    s.startPick('weight');
    await s.picked({ comp: 'F2', point: [-400.004, 0, 0] });
    expect(s.state.value.weight).toEqual({ component: 'F2', at: [-400, 0, 0], kg: 80 });
    expect(s.state.value.points).toHaveLength(41);
    expect(s.state.value.problem).toBeNull();
    expect(d.save).toHaveBeenLastCalledWith({ press: expect.objectContaining({ joint: 'F9', from: 0, to: 40 }) });
  });
  it('moves the real parts to the slider value', async () => {
    const { s, d } = await ready();
    s.startPick('weight'); await s.picked({ comp: 'F2', point: [-400, 0, 0] });
    s.moveTo(40);
    const pose = vi.mocked(d.show).mock.lastCall![0]!;
    expect([...pose.keys()]).toEqual(['F2']);
    expect(pose.get('F2')!.r[0]).toBeCloseTo(Math.cos((40 * Math.PI) / 180));
    s.reset();
    expect(d.show).toHaveBeenLastCalledWith(null);
  });
  it('reports a linkage that stops short, and keeps the part of the curve it got', async () => {
    const short = { frames: run.frames.slice(0, 11), error: { code: 'unsolved', frame: 11, message: 'out of reach' } };
    const { s } = await ready(deps({ run: async () => short }));
    s.startPick('weight'); await s.picked({ comp: 'F2', point: [-400, 0, 0] });
    expect(s.state.value.problem).toBe('reach');
    expect(s.state.value.points).toHaveLength(11);
    expect(s.state.value.points.at(-1)!.x).toBeCloseTo(10);
  });
  it('takes back what was saved with the file', async () => {
    const saved = { press: { joint: 'F9', from: 5, to: 25, weight: { component: 'F2', at: [1, 0, 0], kg: 60 } } };
    const { s } = await ready(deps({ setup: saved }));
    expect([s.state.value.from, s.state.value.to, s.state.value.weight!.kg]).toEqual([5, 25, 60]);
    expect(s.state.value.points).toHaveLength(41);
  });
  it('forgets everything in another document', async () => {
    const { s } = await ready();
    s.attach(deps({ docKey: 'b' }));
    expect(s.state.value.joints).toBeNull();
  });
  it('reads the joints again after the model is edited, keeping what was chosen', async () => {
    const saved = { press: { joint: 'F9', from: 5, to: 25 } };
    const d = deps({ setup: saved, shape: 'one' });
    const { s } = await ready(d);
    const again = vi.fn(async () => joints);
    s.attach(deps({ setup: saved, shape: 'two', joints: again }));
    await new Promise((res) => setTimeout(res, 0));
    expect(again).toHaveBeenCalled();
    expect([s.state.value.from, s.state.value.to]).toEqual([5, 25]);
  });
});

const weighted = async (d = deps()) => { const r = await ready(d); r.s.startPick('weight'); await r.s.picked({ comp: 'F2', point: [-400, 0, 0] }); return r; };
describe('what the panel leaves alone and what it follows', () => {
  it('leaving a panel that posed nothing does not touch a pose someone else is showing', async () => {
    const { s, d } = await ready();
    s.show(true); s.show(false);
    expect(d.show).not.toHaveBeenCalled();
  });
  it('leaving puts its own pose back and drops a pick that was waiting', async () => {
    const { s, d } = await weighted();
    s.show(true); s.moveTo(40); s.startPick('handle'); s.show(false);
    expect(d.show).toHaveBeenLastCalledWith(null);
    expect([s.state.value.picking, s.state.value.at]).toEqual([null, null]);
  });
  it('picks on the parts as assembled', async () => {
    const { s } = await weighted();
    s.moveTo(40); s.startPick('handle');
    expect(s.state.value.at).toBeNull();
  });
  it('follows a pose reset from outside', async () => {
    const { s, d } = await weighted();
    s.moveTo(40);
    const shown = vi.mocked(d.show).mock.calls.length;
    s.poseCleared();
    expect([s.state.value.at, s.state.value.frame]).toEqual([null, null]);
    expect(d.show).toHaveBeenCalledTimes(shown);
  });
  it('follows the file when what is saved changes under it (undo, or another document under the same name)', async () => {
    const { s, d } = await weighted();
    await s.setMass(60);
    const before = { press: { joint: 'F9', from: 0, to: 40, weight: { component: 'F2', at: [-400, 0, 0], kg: 80 } } };
    s.attach({ ...d, setup: before });
    await vi.waitFor(() => expect(s.state.value.weight?.kg).toBe(80));
    s.attach({ ...d, setup: null });
    await vi.waitFor(() => expect(s.state.value.weight).toBeNull());
  });
  it('a file that has a setup opens to its curve', async () => {
    const s = createPressStore();
    s.attach(deps({ setup: { press: { joint: 'F9', from: 0, to: 40, weight: { component: 'F2', at: [1, 0, 0], kg: 60 } } } }));
    s.show(true);
    await vi.waitFor(() => expect(s.state.value.points).toHaveLength(41));
  });
  it('says when the handle is on a part that cannot move', async () => {
    const { s } = await weighted();
    s.startPick('handle'); await s.picked({ comp: 'F1', point: [0, 0, 0] });
    expect(s.state.value.problem).toBe('handleOnGround');
    expect(s.state.value.points).toHaveLength(41);
  });
});

describe('picking with the parts somewhere else on screen', () => {
  it('puts any pose back first, whoever put it up', async () => {
    const assemble = vi.fn();
    const { s } = await weighted(deps({ assemble }));
    s.startPick('handle');
    expect(assemble).toHaveBeenCalled();
    assemble.mockClear(); s.startPick('handle');   // cancelling moves nothing
    expect(assemble).not.toHaveBeenCalled();
  });
  it('is refused in the exploded view, saying why', async () => {
    const { s } = await weighted(deps({ exploded: () => true }));
    s.startPick('handle');
    expect([s.state.value.picking, s.state.value.problem]).toEqual([null, 'exploded']);
  });
});
