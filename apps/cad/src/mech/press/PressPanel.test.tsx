import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/preact';
import { PressPanel } from './PressPanel';
import { createPressStore, type PressDeps } from './store';
import type { Joints } from './model';

afterEach(cleanup);

const joints: Joints = { bodies: [{ name: 'F2', components: ['F2'], origin: [0, 0, 0] }], joints: [{ type: 'hinge', a: 0, b: null, at: [0, 0, 0], axis: [0, 1, 0], mate: 'F9', min: 0, max: 40 }], unmapped: [{ mate: 'F10', reason: 'mbdRun has no screw joint' }] };
const run = { frames: Array.from({ length: 41 }, (_, i) => { const half = (i * Math.PI) / 360; return { held: true, balanced: true, bodies: [{ pos: [0, 0, 0], rot: [Math.cos(half), 0, Math.sin(half), 0] }], joints: [{}, { effort: 120000 }], probes: [] }; }), error: null };
const names = { F2: 'Lever', F9: 'Main pivot', F10: 'Screw' };
function panel(o: Partial<PressDeps> = {}) {
  const deps: PressDeps = { docKey: 'a', setup: null, joints: async () => joints, run: async () => run, show: vi.fn(), save: vi.fn(), up: () => 'z', ...o };
  const store = createPressStore();
  store.attach(deps);
  const r = render(<PressPanel store={store} names={names} />);
  const settle = () => act(async () => { await new Promise((res) => setTimeout(res, 0)); });
  const press = async (label: RegExp | string) => { await act(async () => { fireEvent.click(r.getByRole('button', { name: label })); }); await settle(); };
  const pick = async (what: RegExp, point: [number, number, number]) => { await press(what); await act(async () => { await store.picked({ comp: 'F2', point }); }); };
  return { r, store, deps, press, pick };
}

describe('the effort curve panel', () => {
  it('reads the joints, names them as the tree does and says what it cannot map', async () => {
    const p = panel();
    await p.press('Read joints from mates');
    expect((p.r.getByLabelText('Drive') as HTMLSelectElement).selectedOptions[0]!.textContent).toBe('Main pivot (hinge)');
    expect(p.r.getByText(/Screw/)).toBeTruthy();
    expect(p.r.container.textContent).not.toMatch(/mbdRun/);   // the kernel's own words are not for the user
    expect(p.r.getByText('Pick where the weight sits.')).toBeTruthy();
  });
  it('with a weight gives the torque at the joint; with a handle, the force there', async () => {
    const p = panel();
    await p.press('Read joints from mates');
    await p.pick(/Pick point: weight/, [-400, 0, 0]);
    expect(p.r.getByTestId('press-peak').textContent).toContain('120 N m');
    await p.pick(/Pick point: handle/, [600, 0, 0]);
    expect(p.r.getByTestId('press-peak').textContent).toMatch(/200 N .*25% of the weight/);
    expect(p.r.container.querySelector('[data-curve="press"]')).toBeTruthy();
  });
  it('the slider moves the parts and Reset puts them back', async () => {
    const p = panel();
    await p.press('Read joints from mates');
    await p.pick(/Pick point: weight/, [-400, 0, 0]);
    await act(async () => { fireEvent.input(p.r.getByLabelText('Position'), { target: { value: '15' } }); });
    expect(vi.mocked(p.deps.show).mock.lastCall![0]).not.toBeNull();
    await p.press('Reset');
    expect(p.deps.show).toHaveBeenLastCalledWith(null);
  });
  it('reads out the force at the slider position, with a zero line and the range on the chart', async () => {
    const p = panel();
    await p.press('Read joints from mates');
    await p.pick(/Pick point: weight/, [-400, 0, 0]);
    await p.pick(/Pick point: handle/, [600, 0, 0]);
    await act(async () => { fireEvent.input(p.r.getByLabelText('Position'), { target: { value: '15' } }); });
    expect(p.r.getByTestId('press-now').textContent).toMatch(/At 15°: \d+ N/);
    const curve = p.r.container.querySelector('[data-curve="press"]')!.closest('.mech-curve')!;
    expect(curve.querySelector('[data-zero]')).toBeTruthy();
    expect(curve.textContent).toContain('0°');
    expect(curve.textContent).toContain('40°');
  });
  it('warns when the range goes past the limits of the mate', async () => {
    const p = panel();
    await p.press('Read joints from mates');
    expect(p.r.queryByText(/beyond the limits/)).toBeNull();
    await act(async () => { await p.store.setRange(0, 90); });
    expect(p.r.getByText(/beyond the limits/)).toBeTruthy();
  });
});
