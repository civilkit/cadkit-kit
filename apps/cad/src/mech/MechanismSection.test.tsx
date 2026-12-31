import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { signal } from '@preact/signals';
import type { StressStore } from './stress/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MechanismSection, MotionSections } from './MechanismSection';
import { createMechStore, type MechDeps } from './store';
import { sampleSetup } from './sample';
import type { Request } from './suspension';

afterEach(cleanup);
const c = sampleSetup().corner;
const run = async (q: Request) => ({
  frames: Array.from({ length: q.steps }, (_, i) => ({ t: i, held: true, bodies: q.bodies.map((b) => ({ pos: b.origin, rot: [1, 0, 0, 0] })), probes: [{ camber: -1.25, toe: 0.5, caster: 4.5, centre: c.wheelCentre }], joints: [{ reaction: [0, 3, 4] }, { reaction: [6, 0, 8] }, {}, {}, { tension: 512.4 }, { tension: -2000 }] })),
  error: null,
});
const make = (setup: unknown) => {
  const store = createMechStore(), open = vi.fn();
  const deps: MechDeps = { docKey: 'a', setup, run: vi.fn(run), show: vi.fn(), save: vi.fn() };
  store.attach(deps);
  store.sampleOpener(open);
  return { store, open, deps };
};

describe('the suspension section', () => {
  it('with no setup it offers the sample in one click', () => {
    const { store, open } = make(undefined);
    const v = render(<MechanismSection store={store} />);
    expect(v.queryByRole('slider', { name: 'Wheel travel' })).toBeNull();
    fireEvent.click(v.getByTestId('mech-sample'));
    expect(open).toHaveBeenCalled();
  });

  it('shows sliders, the wheel angles and forces, and curves over travel', async () => {
    const { store, deps } = make(sampleSetup());
    const v = render(<MechanismSection store={store} />);
    fireEvent.input(v.getByRole('slider', { name: 'Wheel travel' }), { target: { value: '20' } });
    await waitFor(() => expect(v.getByTestId('mech-camber').textContent).toContain('-1.25'));
    expect(v.getByTestId('mech-toe').textContent).toContain('0.50');
    expect(v.getByTestId('mech-caster').textContent).toContain('4.50');
    await waitFor(() => expect(v.getByTestId('mech-force-tieRod').textContent).toContain('512 N'));
    expect(v.getByTestId('mech-force-spring').textContent).toContain('2000 N');
    await waitFor(() => expect(v.container.querySelectorAll('svg[data-curve]').length).toBe(3));
    expect(deps.run).toHaveBeenCalled();
  });

  it('a hardpoint typed in is saved', async () => {
    const { store, deps } = make(sampleSetup());
    const v = render(<MechanismSection store={store} />);
    fireEvent.click(v.getByTestId('mech-points-toggle'));
    fireEvent.change(v.getByLabelText('Upper ball joint z'), { target: { value: '460' } });
    await waitFor(() => expect(deps.save).toHaveBeenCalled());
  });
});

describe('where the section sits in Motion', () => {
  const order = (setup: unknown) => {
    const { store } = make(setup);
    return render(<MotionSections mech={store} motion={<div data-testid="drive">drive</div>} />).container;
  };
  const first = (el: Element) => el.querySelector('[data-testid="drive"], input[type=range][aria-label="Wheel travel"], [data-testid="mech-sample"]')!;

  it('comes first once the file has a suspension, so its sliders are not below panels that need mates', () => {
    expect(first(order(sampleSetup())).getAttribute('aria-label')).toBe('Wheel travel');
  });
  it('stays after the mate panels when the file has none', () => {
    expect(first(order(undefined)).getAttribute('data-testid')).toBe('drive');
  });
});

describe('using your own assembly', () => {
  it('offers to set up on the open assembly when it has parts', async () => {
    const { store, deps } = make(undefined);
    store.attach({ ...deps, names: { F1: 'Frame' } });
    const v = render(<MechanismSection store={store} />);
    fireEvent.click(v.getByTestId('mech-create'));
    await waitFor(() => expect(store.setup.value).not.toBeNull());
  });
  it('has no such button for a file without parts', () => {
    const { store } = make(undefined);
    expect(render(<MechanismSection store={store} />).queryByTestId('mech-create')).toBeNull();
  });
  it('lists the parts of each role by name and starts picking from a button', () => {
    const { store, deps } = make(sampleSetup());
    store.attach({ ...deps, names: { F2: 'Knuckle', F3: 'Rim' } });
    const v = render(<MechanismSection store={store} />);
    fireEvent.click(v.getByTestId('mech-points-toggle'));
    expect(v.getByTestId('mech-role-upright').textContent).toContain('Knuckle, Rim');
    fireEvent.click(v.getByLabelText('Pick parts: Upright'));
    expect(store.picking.value).toEqual({ kind: 'part', role: 'upright' });
    expect(v.getByTestId('mech-picking')).toBeTruthy();
    fireEvent.click(v.getByLabelText('Pick point: Upper ball joint'));
    expect(store.picking.value).toEqual({ kind: 'point', name: 'upperBall' });
  });
});

describe('the section uses the app\'s panel controls', () => {
  // the stylesheet styles selects under .fedit and text/number boxes under .fedit-fld or an expression box; anything else is a bare browser control
  const bare = (el: Element) => [...el.querySelectorAll('select, input:not([type="range"]):not([type="checkbox"])')]
    .filter((c) => !(c.closest('.fedit') && (c.tagName === 'SELECT' || c.closest('.fedit-fld') || c.closest('.expr-box'))))
    .map((c) => c.outerHTML.slice(0, 90));
  const stress = () => ({ busy: signal(false), result: signal(null), problem: signal(null), material: signal('steel'), run: vi.fn(), clear: vi.fn() }) as unknown as StressStore;

  it('has no bare browser control, with the hardpoints open and the stress check shown', async () => {
    const { store } = make(sampleSetup());
    const v = render(<MechanismSection store={store} stress={stress()} />);
    fireEvent.click(v.getByTestId('mech-points-toggle'));
    await waitFor(() => expect(v.container.querySelectorAll('svg[data-curve]').length).toBe(3));
    expect(v.container.querySelectorAll('select, input').length).toBeGreaterThan(10);
    expect(bare(v.container)).toEqual([]);
    expect([...v.container.querySelectorAll('button')].filter((b) => !['btn', 'fedit-help-btn', 'fedit-seg-btn', 'expr-sign', 'expr-kb', 'expr-mkvar'].some((c) => b.classList.contains(c))).map((b) => b.textContent)).toEqual([]);
  });

  it('a long part name gets the whole width of the panel', () => {
    const { store } = make(sampleSetup());
    const v = render(<MechanismSection store={store} stress={stress()} />);
    expect(v.getByLabelText('Part').closest('.fedit-fld.seg-wide')).not.toBeNull();
  });

  it('travel can be typed as well as dragged', async () => {
    const { store, deps } = make(sampleSetup());
    const v = render(<MechanismSection store={store} />);
    fireEvent.input(v.getByRole('textbox', { name: 'Wheel travel' }), { target: { value: '15' } });
    await waitFor(() => expect(store.travel.value).toBe(15));
    expect((v.getByRole('slider', { name: 'Wheel travel' }) as HTMLInputElement).value).toBe('15');
    expect(deps.run).toHaveBeenCalled();
  });
});
