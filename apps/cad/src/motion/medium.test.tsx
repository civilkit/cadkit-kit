// Medium and low faults from the 23 Dec hand test of Motion.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { createMotionStore, type MotionDeps } from './store';
import { MotionPanel } from './MotionPanel';
import { MotionTimeline } from './MotionTimeline';
import { PosedBadge } from './PosedBadge';
import { fakeDeps, frame } from './testkit';
import { limitOps } from './limits';
import { computeSafeInsets } from '../safeInsets';
import '../i18n';

const flush = () => new Promise((r) => setTimeout(r, 0));
async function ready(over: Partial<MotionDeps> = {}) {
  const store = createMotionStore();
  const f = fakeDeps(over);
  store.attach(f.deps);
  store.use();
  await flush();
  return { store, ...f };
}
/** A distance mate that is 3 mm in the assembled pose, and that cannot be solved beyond 20. */
const at3 = (): MotionDeps['solve'] => async (poses) => ({ drivers: [{ mate: 'F3', kind: 'distance', unit: 'mm', value: 3 }], poses: poses.map((p) => {
  const v = p.F3 ?? 3;
  return v > 20 ? { ok: false, places: [], error: 'mateConflict', mate: 'F3' } : { ok: true, places: [{ id: 'F1', place: frame(0) }, { id: 'F2', place: frame(v) }] };
}) });
const hosts: HTMLElement[] = [];
const mount = async (el: preact.ComponentChild) => { const host = document.body.appendChild(document.createElement('div')); hosts.push(host); await act(async () => { render(el, host); await flush(); }); return host; };
afterEach(() => { hosts.splice(0).forEach((h) => { render(null, h); h.remove(); }); });

describe('a driver starts at the mate\'s own value (M1)', () => {
  it('the slider and the box show 3, not 0', async () => {
    const { store } = await ready({ solve: at3() });
    const host = await mount(<MotionPanel store={store} />);
    expect((host.querySelector('[data-driver="F3"] input[type=range]') as HTMLInputElement).value).toBe('3');
    expect((host.querySelector('[data-driver="F3"] input[type=number]') as HTMLInputElement).value).toBe('3');
    expect(host.querySelector('[data-driver="F3"] .fedit-unit')!.textContent).toBe('mm');
  });
  it('Find limits sweeps from 3, and a first key at a later time starts at 3', async () => {
    const { store, calls } = await ready({ solve: at3() });
    await store.findLimits('F3');
    expect(calls.sweeps.map((s) => (s as { from: number }).from)).toEqual([3, 3]);
    store.newStudy();
    await store.seek(2);
    store.setValue('F3', 10);
    expect(store.study()!.tracks[0]!.keys.map((k) => [k.t, k.v])).toEqual([[0, 3], [2, 10]]);
  });
});

describe('a value the mates cannot reach (M9)', () => {
  it('goes back to the last value that solved and says which mate stops it', async () => {
    const { store } = await ready({ solve: at3() });
    store.setValue('F3', 12);
    await flush(); await flush();
    store.setValue('F3', 50);
    await flush(); await flush();
    expect(store.values.value.F3).toBe(12);
    const host = await mount(<MotionPanel store={store} />);
    const note = host.querySelector('[role="alert"]')!.textContent!;
    expect(note).toContain('cannot all hold');
    expect(note).toContain('Slide');
    expect(note).toContain('12');
  });
});

describe('Copy range to a limit (M8)', () => {
  it('sets min and max on a hinge, slot or slide mate itself', () => {
    for (const kind of ['hinge', 'slot', 'slide']) {
      const mate = { type: 'mate', id: 'F3', kind, a: 'x', b: 'y' };
      expect(limitOps(mate, -5.00004, 110)).toEqual([{ op: 'replace', id: 'F3', feature: { ...mate, min: -5, max: 110 } }]);
    }
  });
  it('adds a limits mate for a distance or angle mate', () => {
    expect(limitOps({ type: 'mate', id: 'F3', kind: 'angle', a: 'x', b: 'y' }, 0, 90)).toEqual([{ op: 'add', feature: { type: 'mate', kind: 'limits', of: 'angle', min: 0, max: 90, a: 'x', b: 'y' } }]);
  });
  it('gives null for a mate that cannot hold a range', () => {
    expect(limitOps({ type: 'mate', id: 'F3', kind: 'gear', a: 'x', b: 'y' }, 0, 1)).toBeNull();
    expect(limitOps(undefined, 0, 1)).toBeNull();
  });
});

describe('the timeline over the view (M6)', () => {
  it('counts as covered space at the bottom, so the model is centred above it', () => {
    const base = { layout: 'desktop' as never, width: 1400, leftPanel: null, editorCard: null, rightPanel: null };
    expect(computeSafeInsets({ ...base, bottom: 320 }).bottom).toBe(320);
    expect(computeSafeInsets(base).bottom).toBe(0);
  });
});

describe('a posed view outside the Motion tab (M4)', () => {
  it('says so, with a Reset that puts the parts back', async () => {
    const { store } = await ready({ solve: at3() });
    const host = await mount(<PosedBadge store={store} />);
    expect(host.textContent).toBe('');
    await act(async () => { store.setValue('F3', 12); await flush(); await flush(); });
    expect(host.textContent).toContain('motion pose');
    await act(async () => { (host.querySelector('button') as HTMLButtonElement).click(); await flush(); });
    expect(store.pose.value).toBeNull();
    expect(host.textContent).toBe('');
  });
});

describe('small faults', () => {
  const none: Partial<MotionDeps> = { solve: async (poses) => ({ drivers: [], poses: poses.map(() => ({ ok: true, places: [] })) }) };
  it('New study is off when nothing can be driven, and says why (M10)', async () => {
    const { store } = await ready(none);
    const host = await mount(<MotionTimeline store={store} hasClip={false} />);
    const b = [...host.querySelectorAll('button')].find((x) => x.textContent === 'New study') as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toMatch(/mate/i);
  });
  it('a key added on a track takes the value of the motion at that time (L1)', async () => {
    const { store } = await ready();
    store.setEase('linear');
    store.newStudy();
    store.addKeyAt('F3', 0);
    await store.seek(4);
    store.setValue('F3', 8);
    store.addKeyAt('F3', 2);
    expect(store.study()!.tracks[0]!.keys.find((k) => k.t === 2)!.v).toBeCloseTo(4, 6);
  });
  it('a refused duration goes back, and keys past the end are reported (L2)', async () => {
    const { store } = await ready();
    store.newStudy();
    await store.seek(4);
    store.setValue('F3', 8);
    const host = await mount(<MotionTimeline store={store} hasClip={false} />);
    const box = host.querySelector('input[aria-label="Duration (s)"]') as HTMLInputElement;
    await act(async () => { box.value = '-3'; box.dispatchEvent(new Event('change', { bubbles: true })); await flush(); });
    expect(box.value).toBe('4');
    await act(async () => { box.value = '2'; box.dispatchEvent(new Event('change', { bubbles: true })); await flush(); });
    expect(host.querySelector('[data-past-end]')!.textContent).toContain('1');
  });
  it('Min and Max are shown rounded (L3), and an empty found range cannot be used (L4)', async () => {
    const { store } = await ready({ sweep: async (req) => ({ driver: 'F3', from: 0, to: req.to, reached: 0, stop: { reason: 'contact', value: 0 }, startContacts: [], posesSolved: 1 }) as never });
    store.setRange('F3', { min: -109.996875, max: 109.996875 });
    await store.findLimits('F3');
    const host = await mount(<MotionPanel store={store} />);
    expect((host.querySelector('input[aria-label="Max"]') as HTMLInputElement).value).toBe('109.997');
    const use = [...host.querySelectorAll('button')].find((x) => x.textContent === 'Use as range') as HTMLButtonElement;
    expect(use.disabled).toBe(true);
    expect(use.title).toMatch(/no range/i);
  });
  it('does not say the mate kind twice (L5)', async () => {
    const { store } = await ready({ features: [{ id: 'F3', type: 'mate', kind: 'gear', name: 'Gear 20:40' }] as never, nameOf: () => 'Gear 20:40' });
    expect(store.label('F3')).toBe('Gear 20:40');
  });
});
