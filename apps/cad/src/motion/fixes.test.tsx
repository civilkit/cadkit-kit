// The faults found by hand on 23 Dec: typing a decimal, undo of motion edits, delete without asking, Find limits after "Use as range", study clearance.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { createMotionStore } from './store';
import { MotionPanel } from './MotionPanel';
import { MotionTimeline } from './MotionTimeline';
import { fakeDeps } from './testkit';
import type { MotionDoc } from '@kit/motion';
import '../i18n';

const flush = () => new Promise((r) => setTimeout(r, 0));
async function ready() {
  const store = createMotionStore();
  const undo: MotionDoc[] = [], quiet: MotionDoc[] = [];
  const f = fakeDeps({ save: (m, step) => { (step ? undo : quiet).push(m); } });
  store.attach(f.deps);
  store.use();
  await flush();
  return { store, ...f, undo, quiet };
}
const hosts: HTMLElement[] = [];
const mount = async (el: preact.ComponentChild) => { const host = document.body.appendChild(document.createElement('div')); hosts.push(host); await act(async () => { render(el, host); await flush(); }); return host; };
afterEach(() => { hosts.splice(0).forEach((h) => { render(null, h); h.remove(); }); });
const type = async (el: HTMLInputElement, text: string) => act(async () => { el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); await flush(); });

describe('typing a driver value', () => {
  it('leaves the box as typed while it is being typed in', async () => {
    const { store } = await ready();
    const host = await mount(<MotionPanel store={store} />);
    const box = host.querySelector('[data-driver="F3"] input[type=number]') as HTMLInputElement;
    await act(async () => { box.focus(); });
    await type(box, '1'); await type(box, '12');
    await type(box, '');   // what a number box reports for "12."
    await act(async () => { store.problem.value = 'noKernel'; await flush(); });   // the panel redraws (as it does when the pose comes back)
    expect(box.value).toBe('');   // and leaves the half-typed text alone
    await type(box, '12.5');
    expect(box.value).toBe('12.5');
    expect(store.values.value.F3).toBe(12.5);
  });
  it('does not take the browser\'s own text undo as a new value', async () => {
    const { store } = await ready();
    const host = await mount(<MotionPanel store={store} />);
    const box = host.querySelector('[data-driver="F3"] input[type=number]') as HTMLInputElement;
    const ev = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'historyUndo' });
    box.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });
});

describe('motion edits are undo steps', () => {
  it('a study, a key and a delete are each one step; a solve is none', async () => {
    const { store, undo, quiet } = await ready();
    store.newStudy();
    store.addKey('F3');
    store.deleteStudy();
    expect(undo).toHaveLength(3);
    store.newStudy(); store.addKey('F3');
    const n = undo.length;
    await store.build();
    expect(undo).toHaveLength(n);
    expect(quiet.length).toBeGreaterThan(0);
  });
  it('the edits of one gesture are one step, from before it to after it', async () => {
    const { store, undo, quiet } = await ready();
    store.newStudy();
    const n = undo.length;
    store.beginEdit();
    for (const v of [1, 2, 3]) store.setValue('F3', v);
    expect(undo).toHaveLength(n);
    store.endEdit();
    expect(undo).toHaveLength(n + 1);
    expect((undo.at(-1)!.studies as Array<{ tracks: unknown[] }>)[0].tracks).toHaveLength(1);
    expect((quiet.at(-1)!.studies as Array<{ tracks: unknown[] }>)[0].tracks).toHaveLength(0);   // put back first, so the step's "before" is the state before the gesture
  });
  it('a gesture that changes nothing is no step', async () => {
    const { store, undo } = await ready();
    store.beginEdit(); store.endEdit();
    expect(undo).toHaveLength(0);
  });
  it('an undo is taken up even when the panel was not redrawn since the edit', async () => {
    const { store, deps, undo } = await ready();
    store.newStudy(); store.addKey('F3');
    store.attach({ ...deps, motion: undo.at(-1) });
    const before = undo.at(-1);
    store.removeKey('F3', 0);   // no redraw between the edit and the undo
    store.attach({ ...deps, motion: structuredClone(before) });
    expect(store.study()!.tracks.flatMap((x) => x.keys)).toHaveLength(1);
  });
  it('Delete study asks before it deletes', async () => {
    const { store } = await ready();
    store.newStudy();
    const host = await mount(<MotionTimeline store={store} hasClip={false} />);
    const del = () => host.querySelector('[data-study-delete]') as HTMLButtonElement;
    await act(async () => { del().click(); await flush(); });
    expect(store.studies()).toHaveLength(1);
    await act(async () => { del().click(); await flush(); });
    expect(store.studies()).toHaveLength(0);
  });
});

describe('Find limits after "Use as range"', () => {
  it('looks past the saved range, so it still meets the stop', async () => {
    const { store, calls } = await ready();
    await store.findLimits('F3');
    const first = calls.sweeps.map((s) => (s as { to: number }).to);
    store.useAsRange('F3');
    calls.sweeps.length = 0;
    await store.findLimits('F3');
    expect(calls.sweeps.map((s) => (s as { to: number }).to)).toEqual(first);
  });
});

describe('clearance', () => {
  it('a study is made with the panel\'s clearance and follows it', async () => {
    const { store, calls } = await ready();
    store.setClearance(2);
    store.newStudy();
    expect(store.study()!.clearance).toBe(2);
    store.setClearance(0.5);
    expect(store.study()!.clearance).toBe(0.5);
    store.addKey('F3');
    await store.build();
    expect(calls.solves.at(-1)!.opts).toMatchObject({ clearance: 0.5 });
  });
});

describe('after deleting a key', () => {
  it('the view follows what is left of the study', async () => {
    const { store } = await ready();
    store.newStudy();
    store.addKeyAt('F3', 0);
    store.time.value = 2;
    store.setValue('F3', 6);
    await flush();
    store.removeKey('F3', 1);
    await flush(); await flush();
    expect(store.values.value.F3).toBe(0);
  });
});

describe('the trail', () => {
  it('stays while keys are set', async () => {
    const { store } = await ready();
    store.newStudy();
    store.setTrail('F2', [0, 0, 0]);
    await flush();
    store.setValue('F3', 4);
    await flush();
    expect(store.trailTarget.value).not.toBeNull();
  });
});

describe('another document', () => {
  it('starts at no clearance', async () => {
    const { store, deps } = await ready();
    store.attach({ ...deps, doc: 'Gear train' });
    store.setClearance(2);
    store.attach({ ...deps, doc: 'Gear train', docKey: 'k2' });
    expect(store.clearance.value).toBe(2);   // a mate edited: kept
    store.attach({ ...deps, doc: 'Hinge door', docKey: 'k3' });
    expect(store.clearance.value).toBe(0);
  });
});

describe('a folded timeline with no study', () => {
  it('still offers New study', async () => {
    const { store } = await ready();
    store.newStudy();
    const host = await mount(<MotionTimeline store={store} hasClip={false} />);
    await act(async () => { (host.querySelector('.mtl-fold') as HTMLButtonElement).click(); await flush(); });
    await act(async () => { store.deleteStudy(); await flush(); });
    expect(host.querySelector('.motion-tl')!.classList.contains('folded')).toBe(false);
  });
});
